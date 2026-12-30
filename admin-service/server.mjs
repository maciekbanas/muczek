import express from 'express';
import multer from 'multer';
import { randomBytes,createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname,join,resolve } from 'node:path';
import { PublicError,github,ownerId,repoId,repo,maxUpload,publish,today } from './publisher.mjs';

const dir=dirname(fileURLToPath(import.meta.url));
const nonce=()=>randomBytes(32).toString('base64url');
const sessionTtl=2*60*60*1000;
const oauthTtl=10*60*1000;
const cookies=(req)=>Object.fromEntries((req.headers.cookie??'').split(';').map(s=>s.trim().split('=')).filter(p=>p.length===2));
function configFromEnv(env) {
  const origin=new URL(env.PUBLIC_ORIGIN??'https://admin.muczek.pl').origin;
  if(!origin.startsWith('https://') || !env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) throw new Error('Set HTTPS PUBLIC_ORIGIN, GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET.');
  return {origin,clientId:env.GITHUB_CLIENT_ID,clientSecret:env.GITHUB_CLIENT_SECRET,secure:true};
}
export function createApp(config,{fetcher=fetch,publisher=publish}={}) {
  const app=express(); app.disable('x-powered-by');
  const sessions=new Map(),states=new Map();
  const sessionName=config.secure?'__Host-muczek-session':'muczek-test-session';
  const stateName=config.secure?'__Host-muczek-oauth':'muczek-test-oauth';
  const options={httpOnly:true,sameSite:'lax',secure:config.secure,path:'/'};
  const get=(map,key)=>{const v=map.get(key);if(!v||v.expires<=Date.now()){map.delete(key);return null;}return v;};
  function prune(map,max) {
    for(const [key,value] of map) if(value.expires<=Date.now()) map.delete(key);
    if(map.size>=max) throw new PublicError('Za dużo aktywnych sesji. Spróbuj później.',429);
  }
  const sessionFor=req=>get(sessions,cookies(req)[sessionName]);
  function auth(req,res,next) {
    const session=sessionFor(req);
    if(!session) return next(new PublicError('Zaloguj się przez GitHub.',401));
    req.session=session;next();
  }
  function sameOrigin(req,res,next) {
    if(req.get('Origin')!==config.origin || req.get('X-CSRF-Token')!==req.session.csrf)
      return next(new PublicError('Nieprawidłowe żądanie. Odśwież panel.',403));
    next();
  }
  app.use((req,res,next)=>{
    res.set({'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
      'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow','Cache-Control':'no-store','Permissions-Policy':'camera=(), microphone=(), geolocation=()'});
    if(config.secure) res.set('Strict-Transport-Security','max-age=31536000');
    next();
  });
  app.get('/health',(req,res)=>res.json({ok:true}));
  // Public shell only. The form and GitHub mutation endpoints are gated by the authenticated session.
  app.get('/',(req,res)=>res.sendFile(join(dir,'public','index.html')));
  app.get('/app.js',(req,res)=>res.sendFile(join(dir,'public','app.js')));
  app.get('/style.css',(req,res)=>res.sendFile(join(dir,'public','style.css')));
  app.get('/login',(req,res,next)=>{
    try {
      prune(states,1024);
      const old=cookies(req)[stateName]; if(old)states.delete(old);
      const state=nonce(),verifier=nonce();
      states.set(state,{verifier,expires:Date.now()+oauthTtl});
      res.cookie(stateName,state,{...options,maxAge:oauthTtl});
      const params=new URLSearchParams({client_id:config.clientId,redirect_uri:config.origin+'/oauth/callback',state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',login:'maciekbanas',allow_signup:'false'});
      res.redirect('https://github.com/login/oauth/authorize?'+params);
    } catch(e){next(e);}
  });
  app.get('/oauth/callback',async(req,res,next)=>{
    try {
      const key=cookies(req)[stateName], pending=get(states,key);
      res.clearCookie(stateName,options);states.delete(key);
      if(!pending || req.query.state!==key || typeof req.query.code!=='string') throw new PublicError('Logowanie nie powiodło się. Wróć do panelu i spróbuj ponownie.',403);
      const response=await fetcher('https://github.com/login/oauth/access_token',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(20_000),
        headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},
        body:new URLSearchParams({client_id:config.clientId,client_secret:config.clientSecret,code:req.query.code,redirect_uri:config.origin+'/oauth/callback',code_verifier:pending.verifier,repository_id:String(repoId)})
      });
      const grant=await response.json();
      if(!response.ok||typeof grant.access_token!=='string'||!Number.isFinite(grant.expires_in)||grant.expires_in<=0) throw new PublicError('GitHub nie przyznał dostępu. Sprawdź konfigurację aplikacji i ponów logowanie.',403);
      const token=grant.access_token;
      const user=await github(token,'/user',{fetcher});
      if(user.id!==ownerId) throw new PublicError('Ten panel jest dostępny wyłącznie dla właściciela Muczka.',403);
      const repository=await github(token,repo,{fetcher});
      if(repository.id!==repoId) throw new PublicError('Nieprawidłowe repozytorium.',403);
      // A GitHub App must be installed on the intended repository with Contents and Pull requests: read/write.
      prune(sessions,128);
      sessions.delete(cookies(req)[sessionName]);
      const sid=nonce(),csrf=nonce(),ttl=Math.min(sessionTtl,grant.expires_in*1000);
      sessions.set(sid,{token,csrf,expires:Date.now()+ttl,login:user.login});
      res.cookie(sessionName,sid,{...options,maxAge:ttl});
      res.redirect('/');
    }catch(e){next(e);}
  });
  app.get('/api/session',(req,res)=>{
    const session=sessionFor(req);
    res.json(session?{authenticated:true,login:session.login,csrf:session.csrf,today:today()}:{authenticated:false});
  });
  app.post('/api/logout',auth,sameOrigin,(req,res)=>{
    sessions.delete(cookies(req)[sessionName]);res.clearCookie(sessionName,options);res.json({ok:true});
  });
  const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:maxUpload,files:1,fields:4,fieldSize:4096,parts:5}}).single('image');
  let busy=false;
  app.post('/api/publish',auth,sameOrigin,(req,res,next)=>{
    if(busy)return next(new PublicError('Trwa publikacja. Poczekaj na jej zakończenie.',409));
    const length=Number(req.get('Content-Length'));
    if(Number.isFinite(length)&&length>maxUpload+32*1024)return next(new PublicError('Maksymalny rozmiar obrazu to 20 MiB.',413));
    busy=true;
    upload(req,res,async err=>{
      try {
        if(err)throw err;
        if(!req.file)throw new PublicError('Wybierz obraz.');
        if(!sessionFor(req))throw new PublicError('Sesja wygasła. Zaloguj się ponownie.',401);
        const result=await publisher({token:req.session.token,fields:req.body,buffer:req.file.buffer,request:(token,path,opts)=>github(token,path,{...opts,fetcher})});
        res.status(201).json(result);
      }catch(e){next(e);}finally{busy=false;}
    });
  });
  app.use((req,res)=>res.status(404).json({error:'Nie znaleziono strony.'}));
  app.use((err,req,res,next)=>{
    if(res.headersSent)return next(err);
    const status=err instanceof PublicError?err.status:err instanceof multer.MulterError?400:500;
    const message=err instanceof PublicError?err.message:err instanceof multer.MulterError?'Nieprawidłowy plik lub za duże żądanie (maks. 20 MiB).':'Wystąpił błąd. Sprawdź, czy pasek nie został już dodany, zanim ponowisz próbę.';
    // Never log tokens, request bodies, OAuth query strings, or GitHub responses.
    if(status===500)console.error('Admin request failed');
    if(req.path==='/oauth/callback'||req.path==='/login')return res.status(status).type('text').send(message+' Wróć na stronę główną panelu.');
    res.status(status).json({error:message,...(err instanceof PublicError && err.pullRequestUrl?{pullRequestUrl:err.pullRequestUrl}:{})});
  });
  return app;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const app=createApp(configFromEnv(process.env));
  const port=Number(process.env.PORT??3000);
  const server=app.listen(port,'0.0.0.0',()=>console.log('Muczek admin listening on '+port));
  server.requestTimeout=120_000;
  server.headersTimeout=30_000;
}
