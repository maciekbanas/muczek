import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

export const repo = '/repos/maciekbanas/muczek';
const apiRoot = 'https://api.github.com';
export const ownerId = 74212933;
export const repoId = 1399590995;
export const maxUpload = 20 * 1024 * 1024;
const run = promisify(execFile);
const imageProcessor = fileURLToPath(new URL('./image_assets.py', import.meta.url));

export class PublicError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
export function today() {
  const d = new Intl.DateTimeFormat('sv-SE', { timeZone:'Europe/Warsaw', year:'numeric', month:'2-digit', day:'2-digit' }).format(new Date());
  return d;
}
export function validate(fields) {
  const { title, date, slug, alt } = fields;
  if (typeof title !== 'string' || !title.trim() || title.length > 100) throw new PublicError('Wpisz tytuł (do 100 znaków).');
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0,10) !== date || date > today() || date < '1900-01-01') throw new PublicError('Wybierz prawidłową datę, nie późniejszą niż dzisiaj.');
  if (typeof slug !== 'string' || slug.length > 80 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new PublicError('Adres paska może zawierać tylko małe litery ASCII, cyfry i myślniki.');
  if (typeof alt !== 'string' || !alt.trim() || alt.length > 1500) throw new PublicError('Dodaj opis alternatywny, w tym dialog (do 1500 znaków).');
  return { id: slug, date, title:title.trim(), alt:alt.trim(), compact:true };
}
export function parseArchive(source) {
  // The existing catalog is a JSON array assigned to const comics. Never eval remote JavaScript.
  const m = source.match(/^((?:\s*\/\/[^\n]*\n)*\s*const comics\s*=\s*)(\[[\s\S]*\])\s*;\s*$/);
  let entries;
  try { entries = m && JSON.parse(m[2]); } catch {}
  if (!Array.isArray(entries) || entries.some(v => !v || typeof v.id !== 'string' || typeof v.date !== 'string') ||
      new Set(entries.map(v=>v.id)).size !== entries.length) throw new PublicError('Nie rozpoznano formatu archiwum. Niczego nie zmieniono.',409);
  return { entries, prefix:m[1] };
}
export function insertComic(source, entry) {
  const { entries, prefix } = parseArchive(source);
  if (entries.some(v=>v.id===entry.id)) throw new PublicError('Pasek o takim adresie już istnieje. Niczego nie nadpisano.',409);
  // Newest first; preserve existing order for all older comics including ties.
  const index = entries.findIndex(v=>v.date<=entry.date);
  entries.splice(index < 0 ? entries.length : index, 0, entry);
  return prefix+JSON.stringify(entries,null,2)+';\n';
}
export async function makeAssets(buffer, entry) {
  if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length>maxUpload) throw new PublicError('Dodaj obraz o rozmiarze do 20 MiB.');
  const directory=await mkdtemp(join(tmpdir(),'muczek-image-'));
  try {
    await writeFile(join(directory,'original'),buffer,{mode:0o600});
    const {stdout}=await run(process.env.PYTHON_BIN??'python3',[imageProcessor,directory],{
      timeout:90_000,maxBuffer:16384,env:{PATH:process.env.PATH??'/usr/bin:/bin',PYTHONNOUSERSITE:'1'}
    });
    const data=JSON.parse(stdout);
    if(!['png','jpg','webp'].includes(data.extension))throw new Error('Invalid result');
    const base='assets/'+entry.date.replaceAll('-','_')+'_'+entry.id;
    const original=base+'.'+data.extension,files=new Map([[original,buffer]]);
    let image=original;
    if(data.webp){image=base+'.webp';files.set(image,await readFile(join(directory,'candidate.webp')));}
    const shareImage=base+'_share.jpg', thumbnail='assets/thumb_'+entry.id+'.jpg';
    files.set(shareImage,await readFile(join(directory,'share.jpg')));
    files.set(thumbnail,await readFile(join(directory,'thumb.jpg')));
    return {entry:{...entry,image,shareImage,thumbnail},files,originalBytes:buffer.length,displayBytes:files.get(image).length};
  }catch{throw new PublicError('Nie udało się przygotować obrazu. Użyj pojedynczego PNG, JPEG lub WebP o maks. 16 mln pikseli.');}
  finally{await rm(directory,{recursive:true,force:true});}
}
// Only these fixed labels are shown/logged; never include request bodies, tokens,
// URLs with query strings, or GitHub's raw response.
function githubStage(path,method) {
  if(method==='POST' && path===repo+'/git/blobs') return 'zapis pliku';
  if(method==='POST' && path===repo+'/git/trees') return 'tworzenie drzewa';
  if(method==='POST' && path===repo+'/git/commits') return 'tworzenie commita';
  if(method==='POST' && path===repo+'/git/refs') return 'tworzenie gałęzi';
  if(method==='POST' && path===repo+'/pulls') return 'tworzenie PR';
  if(method==='PUT' && /^\/repos\/maciekbanas\/muczek\/pulls\/\d+\/merge$/.test(path)) return 'scalanie PR';
  return 'odczyt danych';
}
function githubConflictReason(error) {
  const hints=[error?.message,...(Array.isArray(error?.errors)?error.errors.flatMap(e=>[e?.field,e?.code,e?.message]):[])].filter(x=>typeof x==='string').join(' ');
  if(/email|e-mail/i.test(hints)) return 'adres autora/commitera';
  if(/protected|ruleset|repository rule|GH013|GH006|required status check|signed commit/i.test(hints)) return 'reguły ochrony gałęzi';
  if(/fast.forward|reference update failed/i.test(hints)) return 'konflikt gałęzi';
  if(/spam|rate.limit/i.test(hints)) return 'limit żądań';
  return 'odrzucenie żądania';
}
export async function github(token,path,{method='GET',body,fetcher=fetch}={}) {
  const response=await fetcher(apiRoot+path,{
    method, redirect:'error', signal:AbortSignal.timeout(45_000),
    headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',Authorization:'Bearer '+token,'Content-Type':'application/json'},
    ...(body===undefined?{}:{body:JSON.stringify(body)})
  });
  if(!response.ok) {
    if(response.status===401) throw new PublicError('Sesja GitHub wygasła. Zaloguj się ponownie.',401);
    if([403,404].includes(response.status)) {
      const stage=githubStage(path,method);
      throw new PublicError('Brak dostępu ('+stage+'; HTTP '+response.status+'). Sprawdź, czy prywatna GitHub App ma Contents i Pull requests: Read and write oraz czy zaakceptowano zmianę uprawnień.',403);
    }
    if(response.status===405 && method==='PUT') throw new PublicError('GitHub nie zezwala obecnie na scalenie PR (HTTP 405). Sprawdź wymagane kontrole, konflikty i reguły gałęzi.',409);
    if([409,422].includes(response.status)) {
      const stage=githubStage(path,method);
      let reason='odrzucenie żądania';
      try { reason=githubConflictReason(await response.json()); } catch {}
      const detail=stage+'; HTTP '+response.status+'; '+reason;
      console.warn('GitHub publication: '+detail);
      throw new PublicError('GitHub odrzucił zmianę ('+detail+'). Niczego nie nadpisano; sprawdź archiwum przed ponowną próbą.',409);
    }
    throw new PublicError('GitHub chwilowo nie przyjmuje żądania. Sprawdź archiwum przed ponowną próbą.',502);
  }
  return response.json();
}
function verifyBlob(bytes, sha) {
  return createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')===sha;
}
const validSha=value=>typeof value==='string' && /^[a-f0-9]{40}$/.test(value);
const validNumber=value=>Number.isSafeInteger(value)&&value>0;
const prUrl=number=>'https://github.com/maciekbanas/muczek/pull/'+number;
function pending(message,number,status=409) {
  const err=new PublicError(message,status);
  if(validNumber(number))err.pullRequestUrl=prUrl(number);
  return err;
}
const matchesPR=(pr,branch,sha)=>validNumber(pr?.number) && pr?.head?.repo?.id===repoId &&
  pr.head.ref===branch && pr.head.sha===sha && pr?.base?.repo?.id===repoId && pr.base.ref==='main';

export async function publish({token,fields,buffer,request=github,wait=sleep}) {
  const entry=validate(fields);
  const api=(path,method='GET',body)=>request(token,repo+path,{method,body});
  const ref=await api('/git/ref/heads/main');
  const parent=ref.object.sha;
  const commit=await api('/git/commits/'+parent);
  const baseTree=commit.tree.sha;
  const tree=await api('/git/trees/'+baseTree+'?recursive=1');
  if(tree.truncated) throw new PublicError('Nie można bezpiecznie zweryfikować ścieżek repozytorium.',409);
  const catalog=await api('/contents/comics.js?ref='+parent);
  if(catalog.type!=='file'||catalog.encoding!=='base64') throw new PublicError('Nie można odczytać archiwum.',409);
  const source=Buffer.from(catalog.content,'base64').toString('utf8');
  if(parseArchive(source).entries.some(c=>c.id===entry.id)) throw new PublicError('Pasek o takim adresie już istnieje. Niczego nie nadpisano.',409);
  // A stable per-strip branch prevents multiple pending PRs for the same slug.
  // Never update a pre-existing branch; reuse it only for identical changes.
  const branch='muczek-admin/publish/'+entry.id;
  const refName='refs/heads/'+branch;
  const matching=await api('/git/matching-refs/heads/'+branch);
  if(!Array.isArray(matching))throw new PublicError('Nie można zweryfikować gałęzi publikacji.',502);
  const existing=matching.find(v=>v.ref===refName);
  const pendingPRs=await api('/pulls?'+new URLSearchParams({state:'open',head:'maciekbanas:'+branch,base:'main'}));
  if(!Array.isArray(pendingPRs))throw new PublicError('Nie można zweryfikować istniejących PR.',502);
  if(pendingPRs.length)throw pending('PR dla tego paska już istnieje. Nie utworzono duplikatu. Otwórz go i sprawdź stan publikacji.',pendingPRs[0].number);
  const prepared=await makeAssets(buffer,entry);
  const paths=new Set(tree.tree.map(x=>x.path));
  for (const path of prepared.files.keys()) if(paths.has(path)) throw new PublicError('Plik już istnieje: '+path+'. Niczego nie nadpisano.',409);
  const payloads=new Map(prepared.files);
  payloads.set('comics.js',Buffer.from(insertComic(source,prepared.entry),'utf8'));
  const elements=[];
  for(const [path,bytes] of payloads) {
    const blob=await api('/git/blobs','POST',{encoding:'base64',content:bytes.toString('base64')});
    if(!verifyBlob(bytes,blob.sha)) throw new PublicError('Nie udało się zweryfikować zapisu. Niczego nie opublikowano.',502);
    elements.push({path,mode:'100644',type:'blob',sha:blob.sha});
  }
  const nextTree=await api('/git/trees','POST',{base_tree:baseTree,tree:elements});
  // The session has already been checked against the immutable owner ID.
  // Specify both identities explicitly so an App user token does not have to
  // infer a private email address. Use GitHub's ID-based noreply address.
  const identity={name:'maciekbanas',email:ownerId+'+maciekbanas@users.noreply.github.com'};
  const title='Dodaj pasek „'+entry.title.replace(/[\r\n]/g,' ')+'”';
  let commitSha;
  if(existing) {
    // Recovery from a failed PR creation (e.g. missing app permission).
    // Only resume the exact same content and parent; never overwrite a ref.
    commitSha=existing.object?.sha;
    if(!validSha(commitSha))throw new PublicError('Nie można zweryfikować istniejącej gałęzi publikacji.',409);
    const previous=await api('/git/commits/'+commitSha);
    if(previous.tree?.sha!==nextTree.sha || previous.parents?.length!==1 || previous.parents[0].sha!==parent)
      throw new PublicError('Istnieje gałąź publikacji o tym adresie z inną zawartością lub starszą wersją archiwum. Sprawdź ją w GitHub przed ponowną próbą.',409);
  } else {
    const nextCommit=await api('/git/commits','POST',{message:title,tree:nextTree.sha,parents:[parent],author:identity,committer:identity});
    commitSha=nextCommit.sha;
    if(!validSha(commitSha))throw new PublicError('Nie można zweryfikować commita publikacji.',502);
  }
  const latest=await api('/git/ref/heads/main');
  if(latest.object.sha!==parent)throw new PublicError('Archiwum zmieniło się w trakcie zapisu. Niczego nie nadpisano; spróbuj ponownie.',409);
  if(!existing)await api('/git/refs','POST',{ref:refName,sha:commitSha});
  let pr;
  try {
    pr=await api('/pulls','POST',{title,head:branch,base:'main',body:'Pasek dodany przez panel administracyjny Muczka. Oryginał, grafika, miniatura oraz katalog w jednym commicie.'});
  }catch(error) {
    // Do not retry an uncertain create. A subsequent request detects an open
    // PR, or resumes the identical commit on the existing branch.
    if(error instanceof PublicError)throw new PublicError(error.message+' Gałąź publikacji została przygotowana; po rozwiązaniu problemu można ponowić próbę z tym samym paskiem.',error.status);
    throw new PublicError('Nie udało się potwierdzić utworzenia PR. Sprawdź otwarte PR przed ponowną próbą.',502);
  }
  if(!matchesPR(pr,branch,commitSha))throw pending('Nie można zweryfikować PR utworzonego dla paska. Nie zlecono scalenia.',pr?.number);
  const number=pr.number;
  const pullPath='/pulls/'+number;
  let mergedSha;
  try {
    // GitHub calculates mergeability asynchronously on new PRs. Poll only
    // read endpoints, then let GitHub enforce its rules on a single merge.
    for(let i=0;i<6 && pr.mergeable==null;i++){
      await wait(800);
      pr=await api(pullPath);
      if(!matchesPR(pr,branch,commitSha))throw pending('PR zmienił się. Nie zlecono scalenia.',number);
    }
    if(pr.state!=='open'||pr.mergeable!==true)throw pending('PR został utworzony, ale GitHub nie potwierdził możliwości bezpiecznego scalenia. Sprawdź PR.',number);
    const beforeMerge=await api('/git/ref/heads/main');
    if(beforeMerge.object.sha!==parent)throw pending('Archiwum zmieniło się w trakcie publikacji. PR pozostawiono do sprawdzenia; nie zlecono scalenia.',number);
    const merged=await api(pullPath+'/merge','PUT',{sha:commitSha,merge_method:'squash',commit_title:title});
    if(merged.merged!==true||!validSha(merged.sha))throw pending('GitHub nie potwierdził scalenia PR. Sprawdź PR przed ponowną próbą.',number);
    mergedSha=merged.sha;
  }catch(error){
    // If the merge response was lost, verify status without submitting again.
    // Success is reported only for this exact PR/head and a known merge SHA.
    try{
      const current=await api(pullPath);
      if(matchesPR(current,branch,commitSha)&&current.merged===true&&validSha(current.merge_commit_sha))mergedSha=current.merge_commit_sha;
    }catch{}
    if(!mergedSha)throw pending((error instanceof PublicError?error.message:'Nie udało się potwierdzić scalenia.')+' Sprawdź stan PR; nie ponawiaj publikacji w ciemno.',number,error instanceof PublicError?error.status:502);
  }
  return { id:entry.id, title:entry.title, url:'https://muczek.pl/#'+entry.id, commit:mergedSha,
    pullRequestUrl:prUrl(number), originalBytes:prepared.originalBytes, displayBytes:prepared.displayBytes };
}
