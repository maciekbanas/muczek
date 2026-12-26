import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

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
  if(method==='PATCH' && path===repo+'/git/refs/heads/main') return 'aktualizacja main';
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
    if([403,404].includes(response.status)) throw new PublicError('Brak dostępu do repozytorium. Sprawdź instalację i uprawnienia GitHub App.',403);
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
export async function publish({token,fields,buffer,request=github}) {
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
  const nextCommit=await api('/git/commits','POST',{message:'Dodaj pasek „'+entry.title.replace(/[\r\n]/g,' ')+'”',tree:nextTree.sha,parents:[parent],author:identity,committer:identity});
  // No force, no partial publishing. A concurrent change is rejected by GitHub.
  const latest=await api('/git/ref/heads/main');
  if(latest.object.sha!==parent)throw new PublicError('Archiwum zmieniło się w trakcie zapisu. Niczego nie nadpisano; spróbuj ponownie.',409);
  await api('/git/refs/heads/main','PATCH',{sha:nextCommit.sha,force:false});
  return { id:entry.id, title:entry.title, url:'https://muczek.pl/#'+entry.id, commit:nextCommit.sha,
    originalBytes:prepared.originalBytes, displayBytes:prepared.displayBytes };
}
