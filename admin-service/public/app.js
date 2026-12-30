'use strict';
const $=s=>document.querySelector(s);
const form=$('#comic-form'),status=$('#status'),login=$('#login'),editor=$('#editor'),result=$('#result');
let csrf,sessionDate,imageUrl,slugEdited=false;
function message(text,error=false){status.textContent=text;status.classList.toggle('error',error);}
function slugify(s){return s.toLowerCase().replace(/ł/g,'l').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80).replace(/-+$/,'');}
function updatePreview(){
  $('#preview-title').textContent=form.elements.title.value||'Tytuł paska';
  $('#preview-date').textContent=form.elements.date.value.split('-').reverse().join('.');
  $('#slug-preview').textContent=form.elements.slug.value||'…';
  $('#image-preview').alt=form.elements.alt.value;
}
async function request(path,opts={}){
  const res=await fetch(path,{...opts,headers:{...(opts.headers??{}),...(opts.method==='POST'?{'X-CSRF-Token':csrf}:{})}});
  const body=await res.json();if(!res.ok)throw Object.assign(new Error(body.error??'Wystąpił błąd.'),{status:res.status,pullRequestUrl:body.pullRequestUrl});return body;
}
async function init(){
  try{
    const session=await request('/api/session');
    if(!session.authenticated){login.hidden=false;editor.hidden=true;message('');return;}
    csrf=session.csrf;sessionDate=session.today;form.elements.date.value=sessionDate;form.elements.date.max=sessionDate;login.hidden=true;editor.hidden=false;message('Zalogowano jako '+session.login);updatePreview();
  }catch(e){message('Nie można połączyć się z panelem. Odśwież stronę.',true);}
}
form.elements.title.addEventListener('input',()=>{if(!slugEdited)form.elements.slug.value=slugify(form.elements.title.value);updatePreview();});
form.elements.slug.addEventListener('input',()=>{slugEdited=true;updatePreview();});
form.elements.date.addEventListener('input',updatePreview);form.elements.alt.addEventListener('input',updatePreview);
form.elements.image.addEventListener('change',()=>{
  if(imageUrl)URL.revokeObjectURL(imageUrl);
  const file=form.elements.image.files[0];imageUrl=null;
  form.elements.image.setCustomValidity(file?.size>20*1024*1024?'Maksymalny rozmiar to 20 MiB.':'');
  if(file&&file.size<=20*1024*1024){
    imageUrl=URL.createObjectURL(file);$('#image-preview').src=imageUrl;$('#image-preview').hidden=false;$('#placeholder').hidden=true;
  }else{$('#image-preview').removeAttribute('src');$('#image-preview').hidden=true;$('#placeholder').hidden=false;}
});
form.addEventListener('submit',async e=>{
  e.preventDefault();if(!form.reportValidity())return;
  const submit=$('#publish'),logout=$('#logout');submit.disabled=true;logout.disabled=true;
  $('#pending-pr').hidden=true;
  message('Przygotowuję grafikę, tworzę i scalam PR. Nie zamykaj karty…');
  try{
    const data=await request('/api/publish',{method:'POST',body:new FormData(form)});
    $('#result-link').href=data.url;$('#commit-link').href='https://github.com/maciekbanas/muczek/commit/'+data.commit;
    $('#pr-link').href=data.pullRequestUrl;$('#pr-link').hidden=!data.pullRequestUrl;
    result.hidden=false;form.hidden=true;$('#publication-controls').hidden=true;message('Zapisano „'+data.title+'”. Trwa wdrożenie.');result.scrollIntoView({block:'nearest'});
  }catch(err){
    message(err.status===401?'Sesja wygasła. Otwórz panel ponownie w nowej karcie i zaloguj się.':err.message||'Nie udało się potwierdzić publikacji. Sprawdź archiwum przed ponowną próbą.',true);
    if(/^https:\/\/github\.com\/maciekbanas\/muczek\/pull\/\d+$/.test(err.pullRequestUrl??'')){$('#pending-pr').href=err.pullRequestUrl;$('#pending-pr').hidden=false;}
  }finally{submit.disabled=false;logout.disabled=false;}
});
$('#another').addEventListener('click',()=>{form.reset();form.elements.date.value=sessionDate;slugEdited=false;form.elements.image.dispatchEvent(new Event('change'));updatePreview();result.hidden=true;form.hidden=false;$('#publication-controls').hidden=false;message('Gotowy do dodania kolejnego paska.');form.elements.title.focus();});
$('#logout').addEventListener('click',async()=>{try{await request('/api/logout',{method:'POST'});location.reload();}catch(e){message(e.message,true);}});
init();
