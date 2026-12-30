import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createApp } from '../server.mjs';
import { parseArchive,insertComic,validate,makeAssets,publish,github,ownerId,repoId,repo,today,PublicError } from '../publisher.mjs';

const original=await readFile(new URL('../../comics.js',import.meta.url),'utf8');
const fields={title:'Próba',date:today(),slug:'proba-test',alt:'Test: dwukadrowy pasek.'};
const py=(code,input)=>execFileSync(process.env.PYTHON_BIN??'python3',['-c',code],{input,maxBuffer:2_000_000});
const image=py("from PIL import Image; import sys; Image.new('RGB',(320,260),'#abcd12').save(sys.stdout.buffer,format='PNG')");
const sha=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
test('archive preserves existing entries, puts new on top and refuses duplicate, invalid metadata or JS',()=>{
  const entry=validate(fields);
  const old=parseArchive(original).entries;
  const fresh=parseArchive(insertComic(original,entry)).entries;
  assert.equal(fresh[0].id,entry.id);
  assert.deepEqual(fresh.slice(1),old);
  assert.throws(()=>insertComic(original,{...entry,id:old[0].id}),{status:409});
  assert.throws(()=>validate({...fields,slug:'../x'}),PublicError);
  assert.throws(()=>validate({...fields,date:'2026-02-31'}),PublicError);
  assert.throws(()=>parseArchive('const comics = alert(1);'),PublicError);
});
test('preserves exact source; any selected WebP has identical decoded pixels, thumbnails are correct',async()=>{
  const a=await makeAssets(image,validate(fields));
  assert.deepEqual(a.files.get('assets/'+today().replaceAll('-','_')+'_proba-test.png'),image);
  const selected=a.files.get(a.entry.image);
  const raw="from PIL import Image; import sys,io; sys.stdout.buffer.write(Image.open(io.BytesIO(sys.stdin.buffer.read())).convert('RGBA').tobytes())";
  assert.deepEqual(py(raw,selected),py(raw,image));
  const size=py("from PIL import Image; import sys,io; print(Image.open(io.BytesIO(sys.stdin.buffer.read())).size)",a.files.get(a.entry.thumbnail));
  assert.equal(size.toString().trim(),'(400, 250)');
  await assert.rejects(makeAssets(Buffer.from('<svg></svg>'),validate(fields)),PublicError);
});
function mockGit(conflict=false) {
  const calls=[],blobs=new Map();
  async function request(token,path,{method,body}) {
    assert.equal(token,'mock');calls.push({path,method,body});
    if(path===repo+'/git/ref/heads/main')return {object:{sha:'parent'}};
    if(path===repo+'/git/commits/parent')return {tree:{sha:'base-tree'}};
    if(path===repo+'/git/trees/base-tree?recursive=1')return {tree:[{path:'comics.js'}],truncated:false};
    if(path===repo+'/contents/comics.js?ref=parent')return {type:'file',encoding:'base64',content:Buffer.from(original).toString('base64')};
    if(path===repo+'/git/blobs') {const b=Buffer.from(body.content,'base64'),id=sha(b);blobs.set(id,b);return {sha:id};}
    if(path===repo+'/git/trees')return {sha:'new-tree'};
    if(path===repo+'/git/commits')return {sha:'new-commit'};
    if(path===repo+'/git/refs/heads/main'){if(conflict)throw new PublicError('konflikt',409);return {object:{sha:'new-commit'}};}
    throw new Error('unexpected path '+path);
  }
  return {calls,blobs,request};
}
test('publishes all files and catalog in one commit, never force-pushes',async()=>{
  const m=mockGit();
  const result=await publish({token:'mock',fields,buffer:image,request:m.request});
  assert.equal(result.url,'https://muczek.pl/#proba-test');
  const tree=m.calls.find(c=>c.method==='POST'&&c.path.endsWith('/git/trees')).body;
  assert.equal(tree.base_tree,'base-tree');
  assert.ok(tree.tree.some(x=>x.path.endsWith('_share.jpg')));
  assert.ok(tree.tree.some(x=>x.path==='assets/thumb_proba-test.jpg'));
  const catalog=m.blobs.get(tree.tree.find(x=>x.path==='comics.js').sha);
  assert.equal(parseArchive(catalog.toString()).entries[0].id,'proba-test');
  const commit=m.calls.find(c=>c.method==='POST'&&c.path.endsWith('/git/commits')).body;
  assert.deepEqual(commit.author,{name:'maciekbanas',email:ownerId+'+maciekbanas@users.noreply.github.com'});
  assert.deepEqual(commit.committer,commit.author);
  assert.deepEqual(m.calls.at(-1).body,{sha:'new-commit',force:false});
  assert.equal(m.calls.filter(c=>c.method==='PATCH').length,1);
});
test('conflict produces no forced retry; duplicate does not write anything',async()=>{
  const m=mockGit(true);
  await assert.rejects(publish({token:'mock',fields,buffer:image,request:m.request}),{status:409});
  assert.equal(m.calls.filter(c=>c.method==='PATCH').length,1);
  const dup=mockGit();
  await assert.rejects(publish({token:'mock',fields:{...fields,slug:parseArchive(original).entries[0].id},buffer:image,request:dup.request}),{status:409});
  assert.ok(dup.calls.every(c=>c.method==='GET'));
});
const json=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers:{'Content-Type':'application/json'}});
test('GitHub 409/422 diagnostics identify the step without leaking raw messages',async()=>{
  for(const [path,method,status,message,expected] of [
    ['/git/commits','POST',422,'No email was given SECRET-TOKEN','tworzenie commita; HTTP 422; adres autora/commitera'],
    ['/git/refs/heads/main','PATCH',409,'GH013 repository rule violations SECRET-TOKEN','aktualizacja main; HTTP 409; reguły ochrony gałęzi'],
    ['/git/blobs','POST',422,'unexpected SECRET-TOKEN','zapis pliku; HTTP 422; odrzucenie żądania']
  ]) {
    await assert.rejects(github('SECRET-TOKEN',repo+path,{method,fetcher:async()=>json({message},status)}),error=>{
      assert.equal(error.status,409);
      assert.ok(error.message.includes(expected));
      assert.ok(!error.message.includes('SECRET-TOKEN'));
      return true;
    });
  }
});

test('HTTP session requires intended GitHub user, valid state and CSRF; upload and logout',async t=>{
  let id=ownerId,seen=null,exchanged=0;
  let cfg={origin:'http://127.0.0.1',clientId:'test-id',clientSecret:'test-secret',secure:false};
  const fetcher=async(url,opts)=>{
    if(url.endsWith('/login/oauth/access_token')){exchanged++;assert.ok(opts.body.get('code_verifier'));assert.equal(opts.body.get('repository_id'),String(repoId));return json({access_token:'mock',expires_in:3600});}
    if(url.endsWith('/user'))return json({id,login:'maciekbanas'});
    if(url.endsWith(repo))return json({id:repoId});
    throw new Error('unexpected call');
  };
  const app=createApp(cfg,{fetcher,publisher:async args=>{seen=args;return {id:args.fields.slug,title:args.fields.title,url:'https://muczek.pl/#proba-test',commit:'abc'};}});
  const server=app.listen(0,'127.0.0.1');t.after(()=>server.close());
  await new Promise(r=>server.once('listening',r));const root='http://127.0.0.1:'+server.address().port;cfg.origin=root;
  const unauth=await fetch(root+'/api/publish',{method:'POST'});assert.equal(unauth.status,401);
  const noState=await fetch(root+'/oauth/callback?state=bad&code=x',{redirect:'manual'});assert.equal(noState.status,403);assert.equal(exchanged,0);
  async function signIn(){
    const login=await fetch(root+'/login',{redirect:'manual'});
    const cookie=login.headers.get('set-cookie').split(';')[0];
    const url=new URL(login.headers.get('location'));
    assert.equal(url.searchParams.get('code_challenge_method'),'S256');
    return fetch(root+'/oauth/callback?code=code&state='+url.searchParams.get('state'),{redirect:'manual',headers:{Cookie:cookie}});
  }
  id=123;assert.equal((await signIn()).status,403);
  id=ownerId;const signed=await signIn();assert.equal(signed.status,302);
  const cookie=signed.headers.getSetCookie().find(s=>s.startsWith('muczek-test-session=')).split(';')[0];
  const session=await (await fetch(root+'/api/session',{headers:{Cookie:cookie}})).json();
  assert.equal(session.authenticated,true);assert.ok(session.csrf);assert.ok(!JSON.stringify(session).includes('mock'));
  const bad=await fetch(root+'/api/publish',{method:'POST',headers:{Cookie:cookie,Origin:'https://evil.example','X-CSRF-Token':session.csrf}});assert.equal(bad.status,403);assert.equal(seen,null);
  const fd=new FormData();for(const [k,v] of Object.entries(fields))fd.set(k,v);
  fd.set('image',new Blob([image],{type:'image/png'}),'comic.png');
  const sent=await fetch(root+'/api/publish',{method:'POST',headers:{Cookie:cookie,Origin:root,'X-CSRF-Token':session.csrf},body:fd});
  assert.equal(sent.status,201,await sent.text());assert.deepEqual(seen.buffer,image);
  assert.equal((await fetch(root+'/api/logout',{method:'POST',headers:{Cookie:cookie,Origin:root,'X-CSRF-Token':session.csrf}})).status,200);
  assert.equal((await (await fetch(root+'/api/session',{headers:{Cookie:cookie}})).json()).authenticated,false);
});
