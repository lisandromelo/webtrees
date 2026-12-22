'use strict';
const icons={home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',tree:'<rect x="9" y="2" width="6" height="6" rx="1.5"/><rect x="2" y="16" width="6" height="6" rx="1.5"/><rect x="16" y="16" width="6" height="6" rx="1.5"/><path d="M12 8v4M5 16v-4h14v4"/>',people:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-4"/><circle cx="9" cy="7" r="4"/><path d="M16 3a4 4 0 0 1 0 8"/>',relation:'<circle cx="5" cy="5" r="3"/><circle cx="19" cy="19" r="3"/><path d="M8 5h6a5 5 0 0 1 0 10h-3a2 2 0 0 0 0 4h5"/>',photo:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',quiz:'<path d="M12 22v-3M8 22h8M8 3h8v7a4 4 0 0 1-8 0zM8 5H4v2a4 4 0 0 0 4 4M16 5h4v2a4 4 0 0 1-4 4"/>',search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',chevron:'<path d="m9 18 6-6-6-6"/>',arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',check:'<path d="m5 12 4 4L19 6"/>',menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',leaf:'<path d="M12 21V8m0 4C5 12 3 8 3 3c5 0 9 2 9 9Zm0 4c7 0 9-4 9-9-5 0-9 2-9 9Z"/>',refresh:'<path d="M20 7v5h-5M4 17v-5h5M4 12a8 8 0 0 1 13.7-5.7L20 9M4 15l2.3 2.7A8 8 0 0 0 20 12"/>',book:'<path d="M12 7C8 4 5 4 2 5v14c4-1 7 0 10 2 3-2 6-3 10-2V5c-3-1-6-1-10 2v14"/>'};
const icon=n=>'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">'+(icons[n]||icons.info)+'</svg>';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const readLocal=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const writeLocal=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
const nav=[['home','home','Início'],['tree','tree','Árvore'],['people','people','Pessoas'],['relation','relation','Parentesco'],['memories','photo','Memórias'],['quiz','quiz','Quiz familiar']];
const state={page:'home',personId:'a1',me:readLocal('melo.me',null),treeId:'a1',treeMode:'desc',treeSpouses:true,zoom:1,query:'',gen:0,group:'generation',a:null,b:null,relation:false,quizIndex:0,answers:[],quizDone:false,quizBest:readLocal('melo.best',0)};
let people=[],memories=[],questions=[],installEvent=null,toastTimer;
let realSource=null,pendingImport=null,identityChoice=null;
let entryStep=null,entryError="";
let treeExpanded=false;
let entryIdentityMode="name",entryIdentityQuery="",entryTreeBefore=null;
const selectingIdentityTree=()=>entryStep==="identity"&&entryIdentityMode==="tree";
let coverBlobUrl=null,coverRequest=null,coverVariant=0,coverVariants=8;
const MAX_COVER_VARIANTS=8;
const isReal=()=>!!realSource;
const spouses=p=>p?.spouses??(p?.spouse?[p.spouse]:[]);
const genKey=p=>p.gen??-999;
const genLabel=g=>g===-999?'Sem geração definida':g<0?Math.abs(g)+'ª geração anterior':g+'ª geração';
const generations=()=>[...new Set(people.map(genKey))].sort((a,b)=>(a===-999?1e9:a)-(b===-999?1e9:b));
const rootPerson=()=>get(realSource?.root||'a1')||people[0];
const secondRoot=()=>get(realSource?.roots?.[1])||get(spouses(rootPerson())[0]);
const defaultA=()=>isReal()?rootPerson()?.id:'c1';
const defaultB=a=>!isReal()&&a!=='c3'?'c3':(people.find(p=>p.id!==a)?.id||a);
const get=id=>people.find(p=>p.id===id);
const children=id=>people.filter(p=>p.parents.includes(id));
const initials=p=>p.name.split(' ').map(w=>w[0]).filter(Boolean).filter((x,i,a)=>i===0||i===a.length-1).join('').toUpperCase();
const first=p=>p?.name.split(' ')[0]||'';
const years=p=>p.death?(p.birth?p.birth+' – '+p.death:'Falec. '+p.death):p.birth?'Nasc. '+p.birth:p.deceased?'Falecido(a)':'Datas não exibidas';
const personPhotos=p=>Array.isArray(p?.photos)?p.photos:[];
function photoImage(src,alt='',lazy=true){
 return '<img data-photo-image src="'+esc(src)+'" alt="'+esc(alt)+'" referrerpolicy="no-referrer" decoding="async" draggable="false"'+(lazy?' loading="lazy"':'')+'>';
}
const avatar=p=>p?'<span class="avatar '+(p.gender==='F'?'f':'')+' '+(p.gen===1?'g1':'')+'"><span class="avatar-initials">'+esc(initials(p))+'</span>'+(personPhotos(p).length?photoImage(personPhotos(p)[0].avatar):'')+'</span>':'<span class="avatar">'+icon('user')+'</span>';
function photoFrame(src,alt='',large=false){
 return '<span class="photo-frame'+(large?' photo-frame-large':'')+'"'+(large?' data-photo-zoom-frame tabindex="0" role="region" aria-label="Fotografia ampliada; use os botões de zoom ou faça o gesto de pinça"':'')+'><span class="photo-placeholder">'+icon('photo')+'<span>Carregando fotografia…</span></span>'+photoImage(src,alt,!large)+'</span>';
}
function photoCard(p,i,showName=false){
 const photo=personPhotos(p)[i];
 return '<button class="photo-card" type="button" data-action="view-photo" data-id="'+esc(p.id)+'" data-i="'+i+'" aria-label="'+esc('Ampliar fotografia '+(i+1)+' de '+p.name)+'">'+photoFrame(photo.thumb,'Fotografia de '+p.name)+(showName?'<span class="photo-caption">'+esc(p.name)+'</span>':'')+'</button>';
}
function profilePhotos(p){
 const photos=personPhotos(p);
 if(!photos.length)return '';
 return '<section class="panel profile-photos section"><div class="section-head"><h2>Fotografias</h2><span class="sub">'+photos.length+' '+(photos.length===1?'foto':'fotos')+'</span></div><div class="photo-grid">'+photos.map((photo,i)=>photoCard(p,i)).join('')+'</div></section>';
}
function photoLinkedPeople(owner,photo){
 // The server emits a common opaque identifier only for the same file.
 // Never infer identity from a name, image content, or visual similarity.
 if(!photo.group)return [owner];
 return people.filter(person=>person.id===owner.id||personPhotos(person).some(item=>item.group===photo.group)).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
}
function photoPeopleSection(owner,photo){
 const linked=photoLinkedPeople(owner,photo);
 return '<section class="photo-people" aria-labelledby="photo-people-title"><div class="section-head"><h3 id="photo-people-title">Pessoas na foto</h3><span class="sub">'+linked.length+' '+(linked.length===1?'pessoa':'pessoas')+'</span></div>'+
 '<p class="sub">'+(photo.group?'Pessoas vinculadas a esta mídia no WebTrees.':'Somente o vínculo deste perfil está disponível.')+'</p><div class="photo-people-list">'+linked.map(person=>'<button type="button" class="photo-person" data-action="profile" data-id="'+esc(person.id)+'" aria-label="'+esc('Ver perfil de '+person.name)+'">'+esc(person.name)+icon('chevron')+'</button>').join('')+'</div></section>';
}
function viewPhoto(id,index){
 const p=get(id),photos=personPhotos(p),photo=photos[index];
 if(!p||!Number.isInteger(index)||!photo)return;
 dialog(p.name,photoFrame(photo.large,'Fotografia de '+p.name,true)+photoZoomControls()+'<div class="photo-viewer-nav">'+btn('Anterior','view-photo','data-id="'+esc(id)+'" data-i="'+(index-1)+'" '+(index===0?'disabled':''),'btn secondary small')+'<span class="sub">Foto '+(index+1)+' de '+photos.length+'</span>'+btn('Próxima','view-photo','data-id="'+esc(id)+'" data-i="'+(index+1)+'" '+(index===photos.length-1?'disabled':''),'btn secondary small')+'</div>'+photoPeopleSection(p,photo));
}
// A viewer's transform is local to its DOM frame. Opening another photo
// creates a fresh frame with the original fitted view; nothing is persisted.
const photoZoomLevels=new WeakMap();
const PHOTO_ZOOM_MAX=4;
function photoZoomControls(){
 return '<div class="photo-zoom-tools" role="group" aria-label="Zoom da fotografia">'+
 '<button class="icon-button" type="button" data-action="photo-zoom" data-step="-0.25" aria-label="Diminuir zoom" disabled>'+icon('minus')+'</button>'+
 '<output class="photo-zoom-value" aria-live="polite">100%</output>'+
 '<button class="icon-button" type="button" data-action="photo-zoom" data-step="0.25" aria-label="Aumentar zoom" disabled>'+icon('plus')+'</button>'+
 '<button class="icon-button" type="button" data-action="photo-zoom-reset" aria-label="Restaurar tamanho original" title="Restaurar tamanho original" disabled>'+icon('refresh')+'</button></div>';
}
function photoZoomState(frame){
 if(!photoZoomLevels.has(frame))photoZoomLevels.set(frame,{scale:1,x:0,y:0,pointers:new Map()});
 return photoZoomLevels.get(frame);
}
function photoZoomImage(frame){
 const img=frame?.querySelector?.('img[data-photo-image]');
 return img?.naturalWidth&&img?.naturalHeight&&frame.clientWidth&&frame.clientHeight?img:null;
}
function updatePhotoZoom(frame){
 const img=photoZoomImage(frame);if(!img)return;
 const z=photoZoomState(frame),w=frame.clientWidth,h=frame.clientHeight;
 const fit=Math.min(w/img.naturalWidth,h/img.naturalHeight);
 const maxX=Math.max(0,(img.naturalWidth*fit*z.scale-w)/2),maxY=Math.max(0,(img.naturalHeight*fit*z.scale-h)/2);
 z.x=Math.max(-maxX,Math.min(maxX,z.x));z.y=Math.max(-maxY,Math.min(maxY,z.y));
 img.style.transform='translate('+z.x+'px,'+z.y+'px) scale('+z.scale+')';
 frame.classList.toggle('is-zoomed',z.scale>1);
 const dialogEl=frame.closest('dialog');
 if(dialogEl){
  dialogEl.querySelector('.photo-zoom-value').textContent=Math.round(z.scale*100)+'%';
  dialogEl.querySelector('[data-action="photo-zoom"][data-step="-0.25"]').disabled=z.scale<=1;
  dialogEl.querySelector('[data-action="photo-zoom"][data-step="0.25"]').disabled=z.scale>=PHOTO_ZOOM_MAX;
  dialogEl.querySelector('[data-action="photo-zoom-reset"]').disabled=z.scale<=1;
 }
}
function zoomPhoto(frame,scale,anchorX=0,anchorY=0,shiftX=0,shiftY=0){
 if(!photoZoomImage(frame)||!Number.isFinite(scale))return;
 const z=photoZoomState(frame),next=Math.max(1,Math.min(PHOTO_ZOOM_MAX,scale)),ratio=next/z.scale;
 z.x=anchorX+(z.x-anchorX)*ratio+shiftX;z.y=anchorY+(z.y-anchorY)*ratio+shiftY;z.scale=next;
 if(next===1){z.x=0;z.y=0}
 updatePhotoZoom(frame);
}
function panPhoto(frame,dx,dy){
 if(!photoZoomImage(frame))return;
 const z=photoZoomState(frame);z.x+=dx;z.y+=dy;updatePhotoZoom(frame);
}
function photoAnchor(frame,x,y){
 const rect=frame.getBoundingClientRect();
 return {x:x-rect.left-rect.width/2,y:y-rect.top-rect.height/2};
}
function activePhotoFrame(){return document.querySelector('#dialog [data-photo-zoom-frame]')}
function photoFrameFromEvent(e){return e.target.closest?.('[data-photo-zoom-frame]')}
function midpoint(a,b){return {x:(a.x+b.x)/2,y:(a.y+b.y)/2}}
function pointerDistance(a,b){return Math.hypot(a.x-b.x,a.y-b.y)}
document.addEventListener('wheel',e=>{
 const frame=photoFrameFromEvent(e);if(!photoZoomImage(frame)||!e.deltaY)return;
 e.preventDefault();
 const anchor=photoAnchor(frame,e.clientX,e.clientY),factor=Math.exp(-e.deltaY*(e.deltaMode===1?.05:e.deltaMode===2?.6:.002));
 zoomPhoto(frame,photoZoomState(frame).scale*factor,anchor.x,anchor.y);
},{passive:false});
document.addEventListener('dblclick',e=>{
 const frame=photoFrameFromEvent(e);if(!photoZoomImage(frame))return;
 const anchor=photoAnchor(frame,e.clientX,e.clientY);
 zoomPhoto(frame,photoZoomState(frame).scale>1?1:2,anchor.x,anchor.y);
});
document.addEventListener('pointerdown',e=>{
 const frame=photoFrameFromEvent(e);if(!photoZoomImage(frame)||e.button!==0)return;
 const z=photoZoomState(frame);if(z.pointers.size>=2)return;
 z.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});frame.setPointerCapture(e.pointerId);
 if(z.scale>1||z.pointers.size>1)e.preventDefault();
 frame.classList.toggle('is-dragging',z.scale>1||z.pointers.size>1);
});
document.addEventListener('pointermove',e=>{
 const frame=photoFrameFromEvent(e);if(!photoZoomImage(frame))return;
 const z=photoZoomState(frame),old=z.pointers.get(e.pointerId);if(!old)return;
 const before=[...z.pointers.values()],next={x:e.clientX,y:e.clientY};
 z.pointers.set(e.pointerId,next);
 if(z.pointers.size===2){
  const after=[...z.pointers.values()],oldDistance=pointerDistance(...before);
  if(oldDistance>0){
   const oldCenter=midpoint(...before),newCenter=midpoint(...after),anchor=photoAnchor(frame,oldCenter.x,oldCenter.y);
   zoomPhoto(frame,z.scale*pointerDistance(...after)/oldDistance,anchor.x,anchor.y,newCenter.x-oldCenter.x,newCenter.y-oldCenter.y);
  }
 }else if(z.scale>1)panPhoto(frame,next.x-old.x,next.y-old.y);
 frame.classList.toggle('is-dragging',z.scale>1||z.pointers.size>1);
});
function endPhotoPointer(e){
 const frame=photoFrameFromEvent(e);if(!frame||!photoZoomLevels.has(frame))return;
 const z=photoZoomState(frame);z.pointers.delete(e.pointerId);
 frame.classList.toggle('is-dragging',z.pointers.size>0&&z.scale>1);
}
for(const event of ['pointerup','pointercancel','lostpointercapture'])document.addEventListener(event,endPhotoPointer);
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&treeExpanded&&(state.page==='tree'||selectingIdentityTree())){toggleTreeExpanded(false);e.preventDefault();return}
 const frame=photoFrameFromEvent(e);if(!photoZoomImage(frame))return;
 const z=photoZoomState(frame),directions={ArrowLeft:[40,0],ArrowRight:[-40,0],ArrowUp:[0,40],ArrowDown:[0,-40]};
 if(e.key==='+'||e.key==='=')zoomPhoto(frame,z.scale+.25);
 else if(e.key==='-')zoomPhoto(frame,z.scale-.25);
 else if(e.key==='0')zoomPhoto(frame,1);
 else if(Object.hasOwn(directions,e.key)&&z.scale>1)panPhoto(frame,...directions[e.key]);
 else return;
 e.preventDefault();
});
window.addEventListener('resize',()=>{const frame=activePhotoFrame();if(photoZoomImage(frame))updatePhotoZoom(frame)});
const btn=(text,action,extra='',cls='btn',ico='')=>'<button type="button" class="'+cls+'" data-action="'+action+'" '+extra+'>'+(ico?icon(ico):'')+esc(text)+'</button>';
const navBtn=([key,ico,label],mobile=false)=>'<button class="'+(mobile?'':'nav-item ') +(state.page===key?'active':'')+'" data-action="nav" data-page="'+key+'" '+(state.page===key?'aria-current="page"':'')+'>'+icon(ico)+'<span>'+label+'</span></button>';
const logo=()=>'<span class="logo-mark"><img src="./assets/crest.webp" alt="" width="35" height="47" decoding="async"></span>';
const title=(t,desc='')=>'<div class="page-head"><div><h1>'+esc(t)+'</h1>'+(desc?'<p>'+esc(desc)+'</p>':'')+'</div></div>';
const options=(id,placeholder='')=>(placeholder?'<option value="">'+placeholder+'</option>':'')+[...people].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')).map(p=>'<option value="'+p.id+'" '+(id===p.id?'selected':'')+'>'+esc(p.name)+' · '+genLabel(genKey(p))+'</option>').join('');
function personCard(p){return '<button class="person-card" data-action="profile" data-id="'+p.id+'">'+avatar(p)+'<span class="person-info"><strong class="name">'+esc(p.name)+'</strong><small>'+years(p)+' · '+genLabel(genKey(p))+'</small></span>'+icon('chevron')+'</button>'}
function navTo(page,params={}){Object.assign(state,params);state.page=page;const hash=page==='profile'?(isReal()?'profile':'profile/'+state.personId):page; if(location.hash.slice(1)!==hash)location.hash=hash;render();window.scrollTo({top:0,behavior:'instant'});}
function toast(msg){const t=document.querySelector('#toast');t.textContent=msg;t.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('visible'),2600)}
function dialog(title,body){const d=document.querySelector('#dialog');d.setAttribute('aria-labelledby','dialog-title');d.innerHTML='<div class="dialog-head"><h2 id="dialog-title">'+esc(title)+'</h2><button class="icon-button" aria-label="Fechar" data-action="close">'+icon('close')+'</button></div>'+body;if(!d.open)d.showModal()}
function closeDialog(){pendingImport=null;const d=document.querySelector('#dialog');if(d.open)d.close();d.innerHTML=''}
function render(){
 if(!selectingIdentityTree()&&(state.page!=='tree'||entryStep))treeExpanded=false;
 if(entryStep){renderEntry();return}
 const me=get(state.me), active=state.page;
 document.querySelector('#app').innerHTML='<aside class="sidebar"><div class="brand">'+logo()+'<div><strong>Família Melo</strong><small>Nossas raízes</small></div></div><nav class="nav" aria-label="Navegação principal">'+nav.map(n=>navBtn(n)).join('')+'</nav><div class="side-bottom"><button class="nav-item" data-action="install">'+icon('download')+' Instalar aplicativo</button><button class="nav-item" data-action="data-source">'+icon('book')+' Fonte genealógica</button><div class="side-note">'+(isReal()?'Dados de sessão · somente leitura':'Versão demonstrativa · dados fictícios')+'</div></div></aside><div class="layout"><header class="header"><button class="mobile-brand" data-action="nav" data-page="home">'+logo()+'<span>Família Melo</span></button><form class="header-search" id="global-search">'+icon('search')+'<label class="sr-only" for="global-q">Buscar um familiar</label><input id="global-q" placeholder="Buscar um familiar..." autocomplete="off"></form><div class="top-actions"><button class="icon-button mobile-extra" data-action="search" aria-label="Buscar">'+icon('search')+'</button><button class="me-button" data-action="identify" aria-label="Escolher minha pessoa de referência">'+avatar(me)+'<span class="me-name">'+(me?esc(first(me)):'Minha identidade')+'<small>'+(me?'Pessoa de referência':'Identifique-se na árvore')+'</small></span>'+icon('chevron')+'</button></div></header><main class="page" id="main"><div class="demo">'+icon('info')+'<span>'+(isReal()?(realSource.mode==='couple'?'webtrees conectado':'GEDCOM do webtrees')+' · '+people.length+' pessoas · somente nesta sessão':'Versão de demonstração — dados e fotografia fictícios')+'</span><button class="source-link" data-action="data-source">'+(isReal()?'Gerenciar dados':window.MELO_WEBTREES_ENDPOINT?'Conectar ao webtrees':'Importar GEDCOM')+'</button></div>'+({home:homeView,tree:treeView,people:peopleView,profile:profileView,relation:relationView,memories:memoriesView,quiz:quizView,more:moreView}[active]||homeView)()+'</main></div><nav class="bottom-nav" aria-label="Navegação móvel">'+nav.slice(0,4).map(n=>navBtn(n,true)).join('')+'<button class="'+(['more','memories','quiz'].includes(active)?'active':'')+'" data-action="nav" data-page="more">'+icon('menu')+'<span>Mais</span></button></nav>';
 if(state.page==='home')loadCover();
 if(state.page==='tree')mountTreeViewport();
}
function mountTreeViewport(){
 const vp=document.querySelector('#tree-viewport');
 if(vp?.querySelector){setupTreeGestures(vp);updateTreeToolbar(vp)}
 requestAnimationFrame(()=>{if(document.querySelector('#tree-viewport')===vp)centerTree()});
}
function clearCover(){
 if(coverRequest)coverRequest.abort();
 coverRequest=null;
 if(coverBlobUrl)URL.revokeObjectURL(coverBlobUrl);
 coverBlobUrl=null;coverVariant=0;coverVariants=MAX_COVER_VARIANTS;
}
function paintCover(){
 const hero=document.querySelector('.hero-img');
 if(!hero)return;
 if(coverBlobUrl&&realSource?.coverUrl){
  const hadFocus=document.activeElement?.dataset?.action==='shuffle-cover';
  hero.setAttribute('role','group');
  hero.setAttribute('aria-label','Capa da Família Melo');
  hero.innerHTML='<img class="hero-mosaic" src="'+esc(coverBlobUrl)+'" alt="Mosaico de fotografias da Família Melo" decoding="async">'+
   '<button type="button" class="cover-shuffle" data-action="shuffle-cover" aria-label="Trocar mosaico"'+(coverRequest?' aria-busy="true" aria-disabled="true"':'')+'>'+icon('refresh')+'<span>'+(coverRequest?'Gerando…':'Trocar mosaico')+'</span></button>';
  hero.classList.add('has-mosaic');
  if(hadFocus)hero.querySelector?.('[data-action="shuffle-cover"]')?.focus({preventScroll:true});
 }
}
function loadCover(shuffle=false){
 const source=realSource;
 if(!source?.coverUrl)return;
 if(shuffle){
  if(!coverBlobUrl||coverRequest)return;
 }else{
  if(coverBlobUrl){paintCover();return}
  if(source.coverAttempted)return;
 }
 source.coverAttempted=true;
 const variant=shuffle?(coverVariant+1)%coverVariants:0;
 const controller=new AbortController();coverRequest=controller;
 if(shuffle&&state.page==='home')paintCover();
 const timer=setTimeout(()=>controller.abort(),12000),endpoint=new URL(source.coverUrl);
 if(variant!==0)endpoint.searchParams.set('variant',String(variant));
 let succeeded=false;
 fetch(endpoint,{credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal})
  .then(async response=>{
   if(!response.ok||!['image/webp','image/jpeg'].includes(response.headers.get('Content-Type')?.split(';')[0]))return;
   const blob=await response.blob();
   if(realSource!==source||controller.signal.aborted||blob.size===0||blob.size>200*1024)return;
   const count=Number(response.headers.get('X-Melo-Cover-Variants'));
   if(Number.isInteger(count)&&count>=2&&count<=MAX_COVER_VARIANTS)coverVariants=count;
   const previous=coverBlobUrl;
   coverBlobUrl=URL.createObjectURL(blob);coverVariant=variant;
   if(previous)URL.revokeObjectURL(previous);
   succeeded=true;
  }).catch(()=>{}).finally(()=>{
   clearTimeout(timer);
   // A replaced data source must not repaint or show an obsolete error.
   if(coverRequest!==controller)return;
   coverRequest=null;
   if(realSource!==source)return;
   if(state.page==='home'&&!entryStep){
    if(coverBlobUrl)paintCover();
    if(shuffle&&!succeeded)toast('Não foi possível trocar o mosaico. Tente novamente.');
   }
  });
}
function homeView(){
 const me=get(state.me);
 const features=[['tree','tree','Árvore familiar','Explore nossas origens e os ramos da família.'],['relation','relation','Meu parentesco','Descubra o que conecta duas pessoas.'],['memories','photo','Memórias','Recordações e fotografias da família.'],['quiz','quiz','Quiz familiar','Teste seus conhecimentos genealógicos.']];
 return '<section class="hero"><div class="hero-copy"><div class="hero-identity"><img class="hero-crest" src="./assets/crest.webp" alt="Brasão da Família Melo" width="64" height="86" decoding="async"><span class="hero-kicker">'+(me?'Olá, '+esc(first(me))+'!':'Bem-vindo à nossa família')+'</span></div><h1>Nossas raízes,<br>nossa história.</h1><p>Conheça as gerações, descubra os parentescos e preserve as histórias que nos unem.</p>'+btn('Explorar a árvore','nav','data-page="tree"','btn light','tree')+'</div><div class="hero-img" role="img" aria-label="Fotografia ilustrativa de uma família reunida numa casa de campo"></div></section>'+(!me?'<section class="identity-banner" aria-label="Minha identidade"><span class="feature-icon">'+icon('user')+'</span><div><strong>Encontre seu lugar na família</strong><p>Selecione seu nome na árvore para descobrir como você é parente das outras pessoas.</p></div>'+btn('Identificar-me','identify','','btn','user')+'</section>':'<section class="identity-banner my-tree-banner" aria-label="Minha árvore">'+avatar(me)+'<div><strong>'+esc(me.name)+'</strong><p>Seus ascendentes e descendentes.</p></div>'+btn('Minha árvore','my-tree','','btn','tree')+'</section>')+'<section class="section"><div class="section-head"><h2>Descubra a família</h2></div><div class="feature-grid">'+features.map(([page,i,t,d])=>'<button class="feature" data-action="nav" data-page="'+page+'"><span class="feature-icon">'+icon(i)+'</span><strong>'+t+'</strong><p>'+d+'</p></button>').join('')+'</div></section><div class="lower-grid section"><section class="panel"><div class="section-head"><h2>Nossas gerações</h2><button class="link" data-action="nav" data-page="people">Ver pessoas</button></div><div class="stat-grid">'+generations().map(g=>'<button class="generation" data-action="generation" data-gen="'+g+'"><strong>'+(g===-999?'—':g<0?Math.abs(g)+'ª ant.':g+'ª')+'</strong><span>'+people.filter(p=>genKey(p)===g).length+'</span><small>pessoas</small></button>').join('')+'</div></section><section class="panel"><div class="section-head"><h2>De onde viemos</h2></div><div class="roots-card">'+avatar(rootPerson())+(secondRoot()?avatar(secondRoot()):'')+'<div><strong>'+esc(isReal()?(realSource.roots?rootPerson().name+' e '+secondRoot().name:rootPerson().name):'Antônio e Rosa')+'</strong><p class="sub">'+(isReal()?'Pessoa de referência selecionada.':'O casal fundador da árvore de exemplo.')+'</p></div></div><div style="margin-top:14px">'+btn('Conhecer as origens','profile','data-id="'+rootPerson().id+'"','btn secondary small')+'</div></section></div><section class="section panel"><div class="section-head"><div><h2>Leve a família com você</h2><p class="sub">Adicione o aplicativo à tela inicial do celular.</p></div><button class="icon-button" aria-label="Instalar aplicativo" data-action="install">'+icon('download')+'</button></div>'+btn('Como instalar','install','','btn secondary small')+'</section>';
}
function peopleView(){return title('Pessoas','Encontre familiares pelo nome e explore as diferentes gerações.')+'<div class="toolbar"><div class="search-box">'+icon('search')+'<input id="people-q" aria-label="Buscar pessoas" placeholder="Digite um nome..." value="'+esc(state.query)+'"></div><div class="pills">'+[0,...generations()].map(g=>'<button class="pill '+(state.gen===g?'active':'')+'" data-action="filter-gen" data-gen="'+g+'">'+(g===0?'Todas':genLabel(g))+'</button>').join('')+'</div></div><div class="pills"><button class="pill '+(state.group==='generation'?'active':'')+'" data-action="group" data-group="generation">Por geração</button><button class="pill '+(state.group==='family'?'active':'')+'" data-action="group" data-group="family">Por família</button></div><div id="people-results">'+peopleResults()+'</div>'}
function peopleResults(){const list=people.filter(p=>(!state.gen||genKey(p)===state.gen)&&norm(p.name).includes(norm(state.query)));if(!list.length)return '<div class="empty">Nenhuma pessoa encontrada.</div>';if(state.group==='generation')return generations().map(g=>{const rows=list.filter(p=>genKey(p)===g);return rows.length?'<div class="group-label">'+genLabel(g)+' · '+rows.length+' '+(rows.length===1?'pessoa':'pessoas')+'</div><div class="people-grid">'+rows.map(personCard).join('')+'</div>':''}).join('');
 const branches=isReal()?realBranches():[['Casal de origem',['a1','a2']],['Família de Carlos e Teresa',['b1','b4','c1','c2','c7','d1','d2']],['Família de Helena e Roberto',['b2','b5','c3','c4','c8','d3','d4']],['Família de Paulo e Lúcia',['b3','b6','c5','c6']]];return branches.map(([label,ids])=>{const rows=list.filter(p=>ids.includes(p.id));return rows.length?'<div class="group-label">'+esc(label)+'</div><div class="people-grid">'+rows.map(personCard).join('')+'</div>':''}).join('')}
const TREE_CARD_W=138,TREE_CARD_H=114,TREE_X_STEP=160,TREE_Y_STEP=156,TREE_LIMIT=1500;
function treeLayoutSimple(root,mode,showSpouses=true,{omitRootPartners=false,limit=TREE_LIMIT}={}){
 // Keep the direct lineage as the only recursively traversed branch. Partners
 // are extra cards within that person's group, never additional branches.
 const byId=new Map(people.map(p=>[p.id,p])),childIds=new Map();
 for(const p of people)for(const parent of p.parents){if(!childIds.has(parent))childIds.set(parent,[]);childIds.get(parent).push(p.id)}
 const primary=[],nodes=[],edges=[],couples=[];
 let truncated=false,maxDepth=0;
 const walk=(id,depth,path=[],coParents=[])=>{
  if(path.includes(id)||!byId.has(id))return null;
  if(primary.length>=limit||depth>35){truncated=true;return null}
  const n={p:byId.get(id),depth,x:0,y:0,partner:false,partners:[],kids:[],coParents};
  primary.push(n);maxDepth=Math.max(maxDepth,depth);
  const direct=mode==='desc'?(childIds.get(id)||[]):n.p.parents;
  const next=[...new Set(direct)].filter(pid=>byId.has(pid));
  n.kids=next.map(pid=>walk(pid,depth+1,[...path,id],mode==='asc'?next.filter(other=>other!==pid):[])).filter(Boolean);
  return n;
 };
 const top=walk(root,0);
 if(!top)return {nodes,edges,couples,width:TREE_X_STEP,height:TREE_Y_STEP,truncated,primaryCount:0};
 nodes.push(...primary);
 if(showSpouses)for(const n of primary){
  if(omitRootPartners&&n===top)continue;
  // In the ancestor view, known parents of the same person are already
  // visible as direct ancestors; don't display the same co-parent twice.
  for(const id of [...new Set(spouses(n.p))]){
   if(id===n.p.id||!byId.has(id)||n.coParents.includes(id))continue;
   if(nodes.length>=limit){truncated=true;break}
   const partner={p:byId.get(id),depth:n.depth,x:0,y:0,partner:true,of:n.p.id,rootPartner:n===top};
   n.partners.push(partner);nodes.push(partner);
  }
 }
 // Allocate the full width of each subtree before positioning a person and
 // their spouse cards, preventing overlap even with several spouses.
 const measure=n=>{
  n.groupWidth=(1+n.partners.length)*TREE_X_STEP;
  const childrenWidth=n.kids.reduce((sum,k)=>sum+measure(k),0);
  n.width=Math.max(n.groupWidth,childrenWidth);
  n.childrenWidth=childrenWidth;
  return n.width;
 };
 const place=(n,left)=>{
  const groupStart=left+(n.width-n.groupWidth)/2;
  n.x=groupStart+TREE_X_STEP/2;
  n.y=(mode==='desc'?n.depth:maxDepth-n.depth)*TREE_Y_STEP+16;
  n.partners.forEach((sp,i)=>{sp.x=n.x+(i+1)*TREE_X_STEP;sp.y=n.y;});
  if(n.partners.length)couples.push([n,...n.partners]);
  let childLeft=left+(n.width-n.childrenWidth)/2;
  for(const k of n.kids){
   place(k,childLeft);childLeft+=k.width;edges.push([n,k]);
   // A spouse has a parent/child line only when that link is actually present
   // in the data (important for people with more than one marriage).
   if(mode==='desc')for(const sp of n.partners)if(k.p.parents.includes(sp.p.id))edges.push([sp,k]);
  }
 };
 measure(top);place(top,0);
 return {nodes,edges,couples,width:top.width,height:(maxDepth+1)*TREE_Y_STEP-16,truncated,primaryCount:primary.length};
}
function treeLayout(root,mode,showSpouses=true){
 if(mode==='both')return hourglassLayout(root,showSpouses);
 if(mode==='desc'&&showSpouses)return descendantFamilyLayout(root);
 return treeLayoutSimple(root,mode,showSpouses);
}
function descendantFamilyLayout(root,limit=TREE_LIMIT){
 const byId=new Map(people.map(p=>[p.id,p])),childrenOf=new Map();
 for(const p of people)for(const id of p.parents){if(!childrenOf.has(id))childrenOf.set(id,[]);childrenOf.get(id).push(p.id)}
 const nodes=[],edges=[],couples=[],familyLinks=[],unionPaths=[];
 const familyGap=32;let maxDepth=0,primaryCount=0,truncated=false;
 function unitsFor(p){
  const direct=new Set(childrenOf.get(p.id)||[]),units=[];
  if(Array.isArray(p.familyUnits)){
   // The live webtrees projection retains every visible FAM record.
   for(const family of p.familyUnits){
    const partners=[...new Set(family.partners)].filter(id=>id!==p.id&&byId.has(id));
    const kids=[...new Set(family.children)].filter(id=>direct.has(id)&&byId.has(id)&&partners.every(partner=>byId.get(id).parents.includes(partner)));
    if(partners.length||kids.length)units.push({partners,kids});
   }
  }else{
   // The fictitious demo has no family records; use its explicit co-parents.
   const grouped=new Map();
   const add=(partners,kid)=>{
    partners=[...new Set(partners)].filter(id=>id!==p.id&&byId.has(id)).sort();
    const key=JSON.stringify(partners);
    if(!grouped.has(key))grouped.set(key,{partners,kids:[]});
    if(kid)grouped.get(key).kids.push(kid);
   };
   for(const id of direct){const child=byId.get(id);if(child)add(child.parents.filter(pid=>pid!==p.id),id)}
   for(const id of spouses(p))if(id!==p.id&&byId.has(id)&&![...grouped.values()].some(f=>f.partners.includes(id)))add([id]);
   units.push(...grouped.values());
  }
  // A single visible parent is never paired with an unrelated spouse.
  const assigned=new Set(units.flatMap(g=>g.kids)),remaining=[...direct].filter(id=>byId.has(id)&&!assigned.has(id));
  if(remaining.length)units.push({partners:[],kids:remaining});
  return units.length?units:[{partners:[],kids:[]}];
 }
 function walk(id,depth,path=[]){
  if(path.includes(id)||!byId.has(id))return null;
  if(depth>35||nodes.length>=limit){truncated=true;return null}
  const p=byId.get(id),main={p,depth,x:0,y:0,partner:false};
  const n={p,depth,main,groups:[],width:0};
  nodes.push(main);primaryCount++;maxDepth=Math.max(maxDepth,depth);
  // The reference is a single card, regardless of its number of families.
  // Reserve its own block for children whose other parent is not visible.
  const units=unitsFor(p),soloKids=[...new Set(units.filter(u=>!u.partners.length).flatMap(u=>u.kids))];
  const partnered=units.filter(u=>u.partners.length);
  if(soloKids.length||!partnered.length)n.groups.push({cards:[main],partners:[],kidIds:soloKids,kids:[],width:0});
  for(const unit of partnered){
   // Do not show an incomplete family as if it had fewer parents.
   if(nodes.length+unit.partners.length>limit){truncated=true;break}
   const partners=unit.partners.map(pid=>({p:byId.get(pid),depth,x:0,y:0,partner:true,of:p.id,rootPartner:depth===0,coParent:!spouses(p).includes(pid)}));
   n.groups.push({cards:[main,...partners],partners,kidIds:unit.kids,kids:[],width:0});
   nodes.push(...partners);
  }
  if(!n.groups.length)n.groups.push({cards:[main],partners:[],kidIds:[],kids:[],width:0});
  for(const group of n.groups)group.kids=group.kidIds.map(kid=>walk(kid,depth+1,[...path,id])).filter(Boolean);
  return n;
 }
 const top=walk(root,0);
 if(!top)return {nodes,edges,couples,familyLinks,unionPaths,width:TREE_X_STEP,height:TREE_Y_STEP,truncated,primaryCount:0};
 function measure(n){
  // A single family keeps the familiar compact couple layout. With several
  // families, use a separate primary block followed by each partner's block.
  n.compact=n.groups.length===1;
  n.hasSolo=n.groups.some(g=>!g.partners.length);
  for(const group of n.groups){
   group.visibleCards=n.compact?group.cards:group.partners.length?group.partners:[n.main];
   group.groupWidth=group.visibleCards.length*TREE_X_STEP;
   group.childrenWidth=group.kids.reduce((sum,k)=>sum+measure(k),0);
   group.width=Math.max(group.groupWidth,group.childrenWidth);
  }
  const extra=!n.compact&&!n.hasSolo?TREE_X_STEP+familyGap:0;
  n.width=extra+n.groups.reduce((sum,g)=>sum+g.width,0)+familyGap*(n.groups.length-1);
  return n.width;
 }
 function place(n,left){
  let groupLeft=left;
  const y=n.depth*TREE_Y_STEP+16;
  if(!n.compact&&!n.hasSolo){
   n.main.x=left+TREE_X_STEP/2;n.main.y=y;
   groupLeft+=TREE_X_STEP+familyGap;
  }
  const taps=[];
  for(const group of n.groups){
   const rowStart=groupLeft+(group.width-group.groupWidth)/2;
   group.visibleCards.forEach((card,i)=>{card.x=rowStart+TREE_X_STEP/2+i*TREE_X_STEP;card.y=y});
   let anchors;
   if(group.partners.length){
    couples.push(group.cards);
    if(n.compact&&group.partners.length===1){
     const sp=group.partners[0],midY=y+TREE_CARD_H/2;
     anchors=[{x:(n.main.x+sp.x)/2,y:midY,junction:true}];
     unionPaths.push('M'+(n.main.x+TREE_CARD_W/2)+' '+midY+'H'+(sp.x-TREE_CARD_W/2));
    }else{
     // Each tap is in the empty gutter immediately before its own partner.
     // Descent starts at this actual union junction, not a shared child bus.
     anchors=group.partners.map(sp=>({x:sp.x-TREE_X_STEP/2,y:y+TREE_CARD_H/2,junction:true}));
     for(let i=0;i<anchors.length;i++)taps.push({anchor:anchors[i],sp:group.partners[i]});
    }
   }else anchors=[{x:n.main.x,y:y+TREE_CARD_H,junction:false}];
   let childLeft=groupLeft+(group.width-group.childrenWidth)/2;
   for(const child of group.kids){
    place(child,childLeft);childLeft+=child.width;
    for(const parent of group.cards)if(child.p.parents.includes(parent.p.id))edges.push([parent,child.main]);
   }
   if(group.kids.length)familyLinks.push({parents:group.cards,children:group.kids.map(k=>k.main),anchors,left:groupLeft,right:groupLeft+group.width});
   groupLeft+=group.width+familyGap;
  }
  if(taps.length){
   // A rail above the cards connects only the unions. Incoming descent from
   // the previous generation reaches the center of the primary's top edge,
   // whereas this rail begins near its right edge.
   const startX=n.main.x+TREE_CARD_W/2-18,railY=y-10;
   unionPaths.push('M'+startX+' '+y+'V'+railY+'H'+Math.max(...taps.map(t=>t.anchor.x))+
    taps.map(({anchor,sp})=>'M'+anchor.x+' '+railY+'V'+anchor.y+'H'+(sp.x-TREE_CARD_W/2)).join(''));
  }
 }
 measure(top);place(top,0);
 return {nodes,edges,couples,familyLinks,unionPaths,width:top.width,height:(maxDepth+1)*TREE_Y_STEP-16,truncated,primaryCount};
}
// Join the existing, independently measured layouts at the reference card.
// Its partners and all descendant family junctions belong to the lower half.
// The upper half has no copy of the reference's spouse group.
function hourglassLayout(root,showSpouses=true){
 const upperLayout=limit=>treeLayoutSimple(root,'asc',showSpouses,{omitRootPartners:true,limit});
 const lowerLayout=limit=>showSpouses?descendantFamilyLayout(root,limit):treeLayoutSimple(root,'desc',false,{limit});
 let upper=upperLayout(Math.ceil(TREE_LIMIT/2));
 const lowerLimit=TREE_LIMIT-upper.nodes.length+1,lower=lowerLayout(lowerLimit);
 // Reserve some room for both directions, then give unused capacity back.
 if(upper.truncated&&lower.nodes.length<lowerLimit)upper=upperLayout(TREE_LIMIT-lower.nodes.length+1);
 const above=upper.nodes.find(n=>!n.partner&&n.depth===0),reference=lower.nodes.find(n=>!n.partner&&n.depth===0);
 if(!above||!reference)return lower;
 const centerX=Math.max(above.x,reference.x),upperX=centerX-above.x,lowerX=centerX-reference.x,lowerY=above.y-reference.y;
 for(const n of upper.nodes)n.x+=upperX;
 for(const n of lower.nodes){n.x+=lowerX;n.y+=lowerY;}
 for(const family of lower.familyLinks||[]){
  family.left+=lowerX;family.right+=lowerX;
  for(const anchor of family.anchors){anchor.x+=lowerX;anchor.y+=lowerY;}
 }
 // All upper edges that previously touched its root now touch the exact
 // same object as the descent edges. Only that common card is rendered.
 const upperEdges=upper.edges.map(edge=>edge.map(n=>n===above?reference:n));
 return {
  nodes:[...upper.nodes.filter(n=>n!==above),...lower.nodes],
  edges:[...upperEdges,...lower.edges],couples:[...upper.couples,...lower.couples],
  simpleEdges:[...upperEdges,...(lower.familyLinks?[]:lower.edges)],
  simpleCouples:[...upper.couples,...(lower.unionPaths?[]:lower.couples)],
  familyLinks:lower.familyLinks||[],unionPaths:lower.unionPaths||[],
  unionOffset:{x:lowerX,y:lowerY},
  width:Math.max(upper.width+upperX,lower.width+lowerX),
  height:Math.max(upper.height,lower.height+lowerY),
  truncated:upper.truncated||lower.truncated,
  primaryCount:upper.primaryCount+lower.primaryCount-1
 };
}
function familyConnectionPaths(family){
 const children=family.children,anchors=family.anchors;
 const middleY=(family.parents[0].y+TREE_CARD_H+children[0].y)/2;
 const xs=[...anchors.map(a=>a.x),...children.map(c=>c.x)];
 let d=anchors.map(a=>'M'+a.x+' '+a.y+'V'+middleY).join('');
 d+='M'+Math.min(...xs)+' '+middleY+'H'+Math.max(...xs);
 d+=children.map(c=>'M'+c.x+' '+middleY+'V'+c.y).join('');
 return '<path class="tree-family-line" d="'+d+'"/>'+anchors.filter(a=>a.junction).map(a=>'<circle class="tree-family-junction" cx="'+a.x+'" cy="'+a.y+'" r="3"/>').join('');
}
function treeVisualGroups(lay){
 const counts=new Map(),solo=new Set();
 for(const group of lay.couples)counts.set(group[0],(counts.get(group[0])||0)+1);
 for(const family of lay.familyLinks||[])if(family.parents.length===1)solo.add(family.parents[0]);
 return lay.couples.filter(group=>group.length===2&&counts.get(group[0])===1&&!solo.has(group[0])
  &&group[0].y===group[1].y&&Math.abs(group[1].x-group[0].x)===TREE_X_STEP);
}
function treeGroupBlocks(groups){
 return groups.map(([a,b])=>'<rect class="tree-family-block" x="'+(Math.min(a.x,b.x)-TREE_CARD_W/2)+'" y="'+a.y+'" width="'+(Math.abs(b.x-a.x)+TREE_CARD_W)+'" height="'+TREE_CARD_H+'" rx="15"/>').join('');
}
function treeDates(p){
 return p.birth||p.death?years(p):'';
}
function treeIcon(name){
 const paths={
  fit:'<path d="M8 3H3v5M16 3h5v5M21 16v5h-5M8 21H3v-5"/><rect x="7" y="8" width="10" height="8" rx="1"/>',
  center:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
  expand:'<path d="M8 3H3v5m13-5h5v5m0 8v5h-5M8 21H3v-5"/>',
  collapse:'<path d="M3 8h5V3m8 0v5h5m0 8h-5v5m-8 0v-5H3"/>'
 };
 return '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[name]+'</svg>';
}
function treeExpandButton(){
 return '<button type="button" class="tree-tool tree-expand" data-action="expand-tree" aria-pressed="'+treeExpanded+'" aria-label="'+(treeExpanded?'Sair da tela cheia':'Tela cheia')+'">'+treeIcon(treeExpanded?'collapse':'expand')+'<span>'+(treeExpanded?'Sair':'Tela cheia')+'</span></button>';
}
function treeView(identitySelection=false){
 const root=get(state.treeId)||people[0],lay=treeLayout(root.id,state.treeMode,state.treeSpouses),z=state.zoom;
 const groups=treeVisualGroups(lay),joined=new Set(groups.flat());
 const directLines=(lay.familyLinks||[]).map(familyConnectionPaths).join('')+(lay.simpleEdges??(lay.familyLinks?[]:lay.edges)).map(([a,b])=>{
  const top=a.y<b.y?a:b,bottom=a.y<b.y?b:a,my=(top.y+TREE_CARD_H+bottom.y)/2;
  return '<path d="M'+top.x+' '+(top.y+TREE_CARD_H)+'V'+my+'H'+bottom.x+'V'+bottom.y+'" class="tree-family-line"/>';
 }).join('');
 const unionLines=(lay.unionPaths||[]).map(d=>'<path class="spouse-line" d="'+d+'"/>').join('');
 const spouseLines=(lay.unionOffset?'<g transform="translate('+lay.unionOffset.x+' '+lay.unionOffset.y+')">'+unionLines+'</g>':unionLines)+(lay.simpleCouples??(lay.unionPaths?[]:lay.couples)).map(group=>{
  const main=group[0],last=group.at(-1);
  if(group.length===2)return '<path class="spouse-line" d="M'+(main.x+TREE_CARD_W/2)+' '+(main.y+TREE_CARD_H/2)+'H'+(last.x-TREE_CARD_W/2)+'"/>';
  // One bracket joins all partners to the reference, instead of implying
  // that the other partners are married to each other.
  const y=main.y-8;
  return '<path class="spouse-line" d="M'+main.x+' '+main.y+'V'+y+'H'+last.x+group.slice(1).map(sp=>'M'+sp.x+' '+y+'V'+sp.y).join('')+'"/>';
 }).join('');
 return (identitySelection?'':title('Árvore genealógica','Selecione uma pessoa, explore os ramos e toque nos cartões para conhecer cada familiar.'))+
 '<div class="tree-controls"><label class="sr-only" for="tree-ref">Pessoa de referência</label><select class="select" id="tree-ref">'+options(root.id)+'</select>'+(!identitySelection&&get(state.me)?btn('Minha árvore','my-tree','','btn secondary small','tree'):'')+'<div class="pills"><button class="pill '+(state.treeMode==='desc'?'active':'')+'" data-action="tree-mode" data-mode="desc" aria-pressed="'+(state.treeMode==='desc')+'">Descendentes</button><button class="pill '+(state.treeMode==='asc'?'active':'')+'" data-action="tree-mode" data-mode="asc" aria-pressed="'+(state.treeMode==='asc')+'">Ascendentes</button><button class="pill '+(state.treeMode==='both'?'active':'')+'" data-action="tree-mode" data-mode="both" aria-label="Ambos: ascendentes e descendentes (ampulheta)" aria-pressed="'+(state.treeMode==='both')+'">Ambos</button></div><label class="tree-spouses-toggle"><input type="checkbox" id="tree-spouses" '+(state.treeSpouses?'checked':'')+'> Mostrar cônjuges</label></div>'+
 '<div class="tree-wrap'+(identitySelection?' identity-tree-wrap':'')+(treeExpanded?' is-expanded':'')+'" id="tree-wrap"><div class="tree-toolbar"><div class="tree-reference"><small>'+(state.treeMode==='both'?'Ampulheta · Referência':'Referência')+'</small><strong>'+esc(root.name)+'</strong>'+(lay.truncated?'<small>Limite de visualização</small>':'')+'</div><div class="tree-toolbar-actions"><div class="zoom" aria-label="Zoom da árvore"><button class="icon-button" data-action="zoom" data-delta="-0.15" aria-label="Diminuir zoom">'+icon('minus')+'</button><small class="tree-zoom-value" aria-live="polite">'+Math.round(z*100)+'%</small><button class="icon-button" data-action="zoom" data-delta="0.15" aria-label="Aumentar zoom" '+(z>=TREE_ZOOM_MAX?'disabled':'')+'>'+icon('plus')+'</button></div><div class="tree-view-tools"><button type="button" class="tree-tool" data-action="fit-tree" aria-label="Ajustar árvore à tela">'+treeIcon('fit')+'<span>Ajustar</span></button><button type="button" class="tree-tool" data-action="reset-zoom" aria-label="Centralizar e restaurar o zoom da pessoa de referência">'+treeIcon('center')+'<span>Centralizar</span></button>'+treeExpandButton()+'</div></div></div>'+
 '<div class="tree-viewport" id="tree-viewport" tabindex="0" role="region" aria-label="Árvore genealógica interativa"><div class="tree-canvas" data-width="'+lay.width+'" data-height="'+lay.height+'" data-scale="'+z+'" style="width:'+Math.ceil(lay.width*z)+'px;height:'+Math.ceil(lay.height*z)+'px"><div class="tree-stage" style="width:'+lay.width+'px;height:'+lay.height+'px;transform:scale('+z+')"><svg class="tree-lines" width="'+lay.width+'" height="'+lay.height+'" aria-hidden="true">'+treeGroupBlocks(groups)+spouseLines+directLines+'</svg>'+
 lay.nodes.map(n=>{
  const focused=!n.partner&&n.p.id===root.id&&n.depth===0,inGroup=joined.has(n),selected=identitySelection&&identityChoice===n.p.id;
  const subtitle=n.partner&&!inGroup?(n.coParent?'Outro genitor':'Cônjuge'):treeDates(n.p);
  return '<button type="button" class="tree-node'+(n.partner?' tree-partner':'')+(focused?' focus':'')+(inGroup?' tree-joined':'')+(identitySelection?' identity-tree-option':'')+(selected?' selected':'')+'" style="left:'+(n.x-TREE_CARD_W/2)+'px;top:'+n.y+'px" data-action="'+(identitySelection?'choose-identity':'profile')+'" data-id="'+esc(n.p.id)+'" '+(identitySelection?'aria-pressed="'+selected+'" ':'')+'title="'+esc(n.p.name+(n.partner?' · '+(n.coParent?'Outro genitor de filhos de ':'Cônjuge de ')+(get(n.of)?.name||''):''))+'" '+(focused?'id="tree-focus"':n.rootPartner?'data-root-partner="true"':'')+'>'+avatar(n.p)+'<strong>'+esc(n.p.name)+(n.p.deceased&&!subtitle?' <span class="tree-deceased" aria-label="Falecido(a)">†</span>':'')+'</strong>'+(subtitle?'<small>'+esc(subtitle)+'</small>':'')+'</button>';
 }).join('')+'</div></div></div>'+
 '<div class="tree-legend">'+icon('info')+'<span>'+(identitySelection?'Toque no seu cartão e confirme a seleção.':(state.treeMode==='both'?'Ascendentes acima · Descendentes abaixo. ':'')+'Deslize ou faça o gesto de pinça.'+(state.treeSpouses?' Dourado: uniões; verde: descendência.':''))+'</span></div>'+(identitySelection?identityConfirmation(true,true):'')+'</div>';

}
const TREE_ZOOM_MIN=.25,TREE_ZOOM_MAX=2.5;
function treeFitScale(vp){
 const canvas=vp?.querySelector?.('.tree-canvas'),width=Number(canvas?.dataset?.width),height=Number(canvas?.dataset?.height);
 if(!(width>0&&height>0&&vp.clientWidth>0&&vp.clientHeight>0))return null;
 const style=window.getComputedStyle?.(vp),pad=key=>parseFloat(style?.[key])||0;
 const w=vp.clientWidth-pad('paddingLeft')-pad('paddingRight'),h=vp.clientHeight-pad('paddingTop')-pad('paddingBottom');
 if(w<=0||h<=0)return null;
 return Math.min(1,w/width,h/height);
}
function treeMinZoom(vp){return Math.min(TREE_ZOOM_MIN,treeFitScale(vp)??TREE_ZOOM_MIN)}
function clampTreeZoom(value,vp){return Math.max(treeMinZoom(vp),Math.min(TREE_ZOOM_MAX,value))}
function updateTreeToolbar(vp){
 const toolbar=vp?.closest?.('.tree-wrap')?.querySelector?.('.tree-toolbar');
 if(!toolbar)return;
 const readout=toolbar.querySelector('.tree-zoom-value'),minus=toolbar.querySelector('[data-delta="-0.15"]'),plus=toolbar.querySelector('[data-delta="0.15"]');
 if(readout)readout.textContent=state.zoom<.1?(state.zoom*100).toFixed(1).replace(/\.0$/,'')+'%':Math.round(state.zoom*100)+'%';
 if(minus)minus.disabled=state.zoom<=treeMinZoom(vp)+1e-9;
 if(plus)plus.disabled=state.zoom>=TREE_ZOOM_MAX;
}
function fitTree(){
 const vp=treeViewport(),fit=treeFitScale(vp);
 if(fit!==null&&zoomTree(vp,fit)){vp.scrollLeft=0;vp.scrollTop=0}
}
function toggleTreeExpanded(expanded=!treeExpanded){
 const vp=treeViewport(),wrap=vp?.closest?.('.tree-wrap'),canvas=vp?.querySelector?.('.tree-canvas');
 if(!wrap?.classList||!canvas||treeExpanded===expanded)return;
 const a=vp.getBoundingClientRect(),before=canvas.getBoundingClientRect();
 const worldX=(a.left+vp.clientWidth/2-before.left)/state.zoom,worldY=(a.top+vp.clientHeight/2-before.top)/state.zoom;
 treeExpanded=expanded;wrap.classList.toggle('is-expanded',expanded);
 const button=wrap.querySelector('[data-action="expand-tree"]');
 if(button){
  button.innerHTML=treeIcon(expanded?'collapse':'expand')+'<span>'+(expanded?'Sair':'Tela cheia')+'</span>';
  button.setAttribute('aria-pressed',String(expanded));button.setAttribute('aria-label',expanded?'Sair da tela cheia':'Tela cheia');
 }
 const b=vp.getBoundingClientRect(),after=canvas.getBoundingClientRect();
 vp.scrollLeft+=after.left+worldX*state.zoom-b.left-vp.clientWidth/2;
 vp.scrollTop+=after.top+worldY*state.zoom-b.top-vp.clientHeight/2;
 updateTreeToolbar(vp);
}
function treeViewport(){return document.querySelector('#tree-viewport')}
function zoomTree(vp,value,anchor,shift={x:0,y:0}){
 const canvas=vp?.querySelector?.('.tree-canvas'),stage=canvas?.querySelector?.('.tree-stage');
 if(!canvas||!stage||!Number.isFinite(value))return false;
 const oldScale=Number(canvas.dataset.scale),scale=clampTreeZoom(value,vp);
 const width=Number(canvas.dataset.width),height=Number(canvas.dataset.height);
 if(!(oldScale>0&&width>0&&height>0))return false;
 if(!anchor){
  const box=vp.getBoundingClientRect();
  anchor={x:box.left+vp.clientWidth/2,y:box.top+vp.clientHeight/2};
 }
 // Preserve the world coordinate under the gesture center, even when the
 // canvas fits in the viewport and its automatic horizontal margin changes.
 const before=canvas.getBoundingClientRect();
 const worldX=(anchor.x-before.left)/oldScale,worldY=(anchor.y-before.top)/oldScale;
 canvas.style.width=Math.ceil(width*scale)+'px';canvas.style.height=Math.ceil(height*scale)+'px';
 stage.style.transform='scale('+scale+')';canvas.dataset.scale=String(scale);state.zoom=scale;
 const after=canvas.getBoundingClientRect();
 vp.scrollLeft+=after.left+worldX*scale-anchor.x-shift.x;
 vp.scrollTop+=after.top+worldY*scale-anchor.y-shift.y;
 updateTreeToolbar(vp);
 return true;
}
function setupTreeGestures(vp){
 // Use touch-action:none only on the tree, with manual one-finger panning
 // and 2-finger pinch. Native scrollbars/wheel remain available on desktop.
 const points=new Map();
 let moving=false,suppressClick=false;
 const capture=id=>{try{vp.setPointerCapture(id)}catch{}};
 const markMoving=()=>{moving=true;suppressClick=true;vp.classList.add('is-panning')};
 vp.addEventListener('pointerdown',e=>{
  if(!points.size){moving=false;suppressClick=false}
  if(!['touch','pen'].includes(e.pointerType)||e.button!==0||points.size>=2)return;
  points.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(points.size===2){markMoving();for(const id of points.keys())capture(id);e.preventDefault()}
 });
 vp.addEventListener('pointermove',e=>{
  const old=points.get(e.pointerId);if(!old)return;
  const next={x:e.clientX,y:e.clientY};
  if(points.size===2){
   const before=[...points.values()];points.set(e.pointerId,next);
   const after=[...points.values()],distance=pointerDistance(...before);
   if(distance>0){
    const oldCenter=midpoint(...before),newCenter=midpoint(...after);
    zoomTree(vp,state.zoom*pointerDistance(...after)/distance,oldCenter,{x:newCenter.x-oldCenter.x,y:newCenter.y-oldCenter.y});
   }
   e.preventDefault();return;
  }
  if(!moving&&Math.hypot(next.x-old.x,next.y-old.y)<5)return;
  if(!moving){markMoving();capture(e.pointerId)}
  points.set(e.pointerId,next);vp.scrollLeft-=next.x-old.x;vp.scrollTop-=next.y-old.y;e.preventDefault();
 });
 const end=e=>{
  if(!points.has(e.pointerId))return;
  points.delete(e.pointerId);
  if(!points.size){moving=false;vp.classList.remove('is-panning')}
 };
 vp.addEventListener('pointerup',end);vp.addEventListener('pointercancel',end);
 vp.addEventListener('lostpointercapture',e=>{if(e.target===vp)end(e)});
 // Panning/pinch must not accidentally open the profile of a card under
 // the fingers. A fresh tap (or keyboard activation) still works normally.
 vp.addEventListener('click',e=>{if(suppressClick&&e.detail!==0){e.preventDefault();e.stopImmediatePropagation();suppressClick=false}},true);
 vp.addEventListener('wheel',e=>{
  if(!e.ctrlKey||!e.deltaY)return;
  e.preventDefault();
  const factor=Math.exp(-e.deltaY*(e.deltaMode===1?.05:e.deltaMode===2?.6:.002));
  zoomTree(vp,state.zoom*factor,{x:e.clientX,y:e.clientY});
 },{passive:false});
}
function openMyTree(){
 const me=get(state.me);if(!me)return;
 closeDialog();navTo('tree',{treeId:me.id,zoom:1,treeMode:'desc'});
}
function centerTree(){
 const vp=document.querySelector('#tree-viewport'),node=document.querySelector('#tree-focus');if(!vp||!node)return;
 const a=node.getBoundingClientRect(),b=vp.getBoundingClientRect();
 const partners=[...vp.querySelectorAll('[data-root-partner]')].map(el=>el.getBoundingClientRect());
 const right=Math.max(a.right,...partners.map(r=>r.right)),left=a.left;
 // Show the reference and spouse together when both fit. For several spouses
 // on a narrow phone, start on the reference card rather than centering away.
 const target=right-left<=b.width-24?(left+right)/2:left+(b.width-24)/2;
 vp.scrollLeft+=target-b.left-b.width/2;
 if(state.treeMode==='both')vp.scrollTop+=(a.top+a.bottom-b.top-b.bottom)/2;
 else if(state.treeMode==='asc')vp.scrollTop=vp.scrollHeight;else vp.scrollTop=0;
}
function profileView(){const p=get(state.personId);if(!p)return title('Pessoa não encontrada');const parents=p.parents.map(get).filter(Boolean),siblings=people.filter(x=>x.id!==p.id&&p.parents.length&&p.parents.some(id=>x.parents.includes(id))),kids=children(p.id),sp=spouses(p).map(get).filter(Boolean),me=get(state.me);const rel=me&&me.id!==p.id?relationship(me.id,p.id):null;
 const group=(name,arr)=>arr.length?'<section class="panel"><h2>'+name+'</h2><div class="person-list">'+arr.map(personCard).join('')+'</div></section>':'';
 return '<button class="back" data-action="nav" data-page="people">'+icon('arrow')+' Pessoas</button><div class="profile-top">'+(personPhotos(p).length?'<button type="button" class="profile-avatar-button" data-action="view-photo" data-id="'+esc(p.id)+'" data-i="0" aria-label="Ampliar retrato">'+avatar(p)+'</button>':avatar(p))+'<div><span class="tag">'+genLabel(genKey(p))+'</span><h1>'+esc(p.name)+'</h1><p class="sub">'+years(p)+(me?.id===p.id?' · Você':rel?' · '+esc(rel.title):'')+'</p></div><div class="profile-actions">'+btn('Ver na árvore','focus-tree','data-id="'+p.id+'"','btn','tree')+btn('Ver parentesco','person-relation','data-id="'+p.id+'"','btn secondary','relation')+'</div></div>'+profilePhotos(p)+'<div class="profile-grid"><section class="panel"><h2>História de vida</h2><p>'+esc(p.bio||(isReal()?'Dados genealógicos resumidos do WebTrees.':'Biografia ainda não adicionada. Este perfil faz parte da árvore de demonstração.'))+'</p><div style="margin-top:14px">'+btn(me?.id===p.id?'Minha pessoa de referência':'Esta pessoa sou eu','set-me','data-id="'+p.id+'"','btn secondary small','user')+'</div></section><section class="panel"><h2>Descendência</h2><div class="stat-grid" style="grid-template-columns:repeat(3,1fr)">'+[1,2,3].map((n)=>{let ids=[p.id];for(let j=0;j<n;j++)ids=[...new Set(ids.flatMap(id=>children(id).map(c=>c.id)))];return '<div class="generation"><strong>'+ids.length+'</strong><small>'+['Filhos','Netos','Bisnetos'][n-1]+'</small></div>'}).join('')+'</div></section>'+group('Pais',parents)+group('Cônjuges',sp)+group('Filhos',kids)+group('Irmãos',siblings)+'</div>'}
function ancestors(id){const m=new Map([[id,0]]),q=[id];while(q.length){const a=q.shift();for(const p of get(a)?.parents||[]){if(!m.has(p)){m.set(p,m.get(a)+1);q.push(p)}}}return m}
function neighbors(id){const p=get(id);return [...p.parents.map(x=>[x,'pai/mãe']),...children(id).map(x=>[x.id,'filho(a)']),...spouses(p).map(x=>[x,'cônjuge'])];}
function pathBetween(a,b,bloodOnly=false){const queue=[[a]],seen=new Set([a]);while(queue.length){const path=queue.shift(),last=path.at(-1);if(last===b)return path;for(const [n,type] of neighbors(last)){if((!bloodOnly||type!=='cônjuge')&&!seen.has(n)&&get(n)){seen.add(n);queue.push([...path,n])}}}return []}
function relationship(a,b){if(!get(a)||!get(b))return {title:'Selecione duas pessoas',path:[]};if(a===b)return {title:'A mesma pessoa',path:[a]};const pa=get(a),pb=get(b),A=ancestors(a),B=ancestors(b),common=[...A.keys()].filter(id=>B.has(id)).sort((x,y)=>A.get(x)+B.get(x)-A.get(y)-B.get(y));let t='',detail='',path=[];
 if(spouses(pa).includes(b)){t='Cônjuges';detail='As duas pessoas formam um casal.';path=[a,b]}
 else if(common.length){const k=common[0],da=A.get(k),db=B.get(k),female=pb.gender==='F';path=pathBetween(a,b,true);if(db===0)t=pb.gender==='U'?'Ascendente':({1:female?'Mãe':'Pai',2:female?'Avó':'Avô',3:female?'Bisavó':'Bisavô'})[da]||'Ascendente';else if(da===0)t=pb.gender==='U'?'Descendente':({1:female?'Filha':'Filho',2:female?'Neta':'Neto',3:female?'Bisneta':'Bisneto'})[db]||'Descendente';else if(da===1&&db===1)t='Irmãos';else if(db===1)t=pb.gender==='U'?'Parente colateral (ascendente)':da===2?(female?'Tia':'Tio'):(female?'Tia-avó':'Tio-avô');else if(da===1)t=pb.gender==='U'?'Parente colateral (descendente)':db===2?(female?'Sobrinha':'Sobrinho'):(female?'Sobrinha-neta':'Sobrinho-neto');else {const degree=Math.min(da,db)-1;const removal=Math.abs(da-db);t='Primos de '+degree+'º grau'+(removal?' · '+removal+' '+(removal>1?'gerações':'geração')+' de diferença':'')}
 detail=da===0||db===0?pb.name+' está na linha direta de parentesco.':'Ancestral em comum: '+get(k).name+'.';
 }else{path=pathBetween(a,b);if(path.length){t='Parentesco por afinidade';detail='Conexão familiar por meio de casamento.'}else{t='Conexão não encontrada';detail='Não há um caminho entre as duas pessoas nesta árvore.'}}
 return {title:t,detail,path};
}
function edgeLabel(a,b){const A=get(a),B=get(b);if(A.parents.includes(b))return B.gender==='F'?'mãe':B.gender==='M'?'pai':'progenitor(a)';if(B.parents.includes(a))return B.gender==='F'?'filha':B.gender==='M'?'filho':'filho(a)';if(spouses(A).includes(b))return 'cônjuge';return 'familiar'}
function relationView(){const a=state.a||state.me||defaultA(),b=state.b||defaultB(a);state.a=a;state.b=b;const r=state.relation?relationship(a,b):null;return title('Como somos parentes?','Compare duas pessoas e descubra o caminho que as conecta na árvore genealógica.')+'<div class="relation-layout"><div class="panel fields"><div class="field"><label for="rel-a">Pessoa de referência</label><select class="select" id="rel-a">'+options(a)+'</select></div><div class="field"><label for="rel-b">Outra pessoa</label><select class="select" id="rel-b">'+options(b)+'</select></div>'+btn('Descobrir parentesco','find-relation','','btn','relation')+btn('Inverter pessoas','swap-relation','','btn secondary')+'</div><section class="panel relation-result">'+(r?'<div class="match-title"><small>'+esc(first(get(a)))+' e '+esc(first(get(b)))+'</small><h2>'+esc(r.title)+'</h2><p>'+esc(r.detail||'')+'</p></div><div class="path-list">'+r.path.map((id,i)=> (i?'<span class="path-label">'+icon('arrow')+esc(edgeLabel(r.path[i-1],id))+'</span>':'')+'<button class="path-step" data-action="profile" data-id="'+id+'">'+avatar(get(id))+'<span><strong>'+esc(get(id).name)+'</strong><br><small>'+genLabel(genKey(get(id)))+'</small></span></button>').join('')+'</div>':'<div style="padding:32px 12px;color:var(--muted)"><span class="feature-icon" style="margin:0 auto 14px">'+icon('relation')+'</span><h2>Uma história em comum</h2><p style="margin-top:10px">Escolha duas pessoas para visualizar a conexão entre elas.</p></div>')+'</section></div>'}
function memoriesView(){if(isReal()){
 const pictured=people.filter(p=>personPhotos(p).length).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
 if(!pictured.length)return title('Memórias da família','Fotografias vinculadas às pessoas da árvore.')+'<div class="empty">'+(realSource.photoStatus==='available'?'Nenhuma fotografia visível neste ramo.':'As fotografias não estão disponíveis nesta conexão. Atualize os dados pelo WebTrees.')+'</div>';
 return title('Memórias da família','Fotografias vinculadas às pessoas da árvore.')+'<div class="photo-grid">'+pictured.flatMap(p=>personPhotos(p).map((photo,i)=>photoCard(p,i,true))).join('')+'</div>';
 }return title('Memórias da família','Um espaço para preservar fotografias, histórias e lembranças de várias gerações.')+'<div class="memory-grid">'+memories.map(m=>'<button class="memory-card" data-action="memory" data-id="'+m.id+'"><img src="'+m.image+'" alt="Fotografia ilustrativa de um encontro familiar"><div class="memory-copy"><span class="tag">'+esc(m.kind)+'</span><h3 style="margin-top:9px">'+esc(m.title)+'</h3><p>'+esc(m.year)+'</p><p>'+esc(m.description)+'</p></div></button>').join('')+'</div>'}
function quizView(){if(!questions.length)return title('Quiz familiar','As perguntas serão geradas quando houver vínculos suficientes.')+'<div class="empty">Não há perguntas disponíveis para este ramo.</div>';const score=state.answers.reduce((n,a,i)=>n+(a===questions[i].correct?1:0),0);if(state.quizDone)return title('Quiz familiar','')+'<section class="panel quiz center stack"><span class="feature-icon" style="margin:auto;width:64px;height:64px">'+icon('quiz')+'</span><h1>'+score+'/'+questions.length+'</h1><h2>'+(score===questions.length?'Parabéns! Você acertou todas!':'Muito bem!')+'</h2><p class="sub">Seu melhor resultado neste dispositivo: '+state.quizBest+'/'+questions.length+'.</p>'+btn('Jogar novamente','restart-quiz')+btn('Explorar a árvore','nav','data-page="tree"','btn secondary')+'</section>';
const q=questions[state.quizIndex],answered=state.answers.length>state.quizIndex,chosen=state.answers[state.quizIndex];return title('Quiz familiar','Teste seus conhecimentos sobre a árvore selecionada.')+'<section class="panel quiz"><div style="display:flex;justify-content:space-between"><strong>Pergunta '+(state.quizIndex+1)+' de '+questions.length+'</strong><small>'+score+' acertos</small></div><div class="progress"><span style="width:'+100*(state.quizIndex+Number(answered))/questions.length+'%"></span></div><h2 class="question">'+esc(q.q)+'</h2><div class="answers">'+q.options.map((o,i)=>'<button class="answer '+(answered&&i===q.correct?'correct':answered&&i===chosen?'wrong':'')+'" data-action="answer" data-i="'+i+'" '+(answered?'disabled':'')+'><span class="answer-letter">'+String.fromCharCode(65+i)+'</span>'+esc(o)+'</button>').join('')+'</div>'+(answered?'<div class="quiz-feedback"><strong>'+(chosen===q.correct?'Resposta correta!':'Quase lá!')+'</strong><p>'+esc(q.explanation)+'</p></div>'+btn(state.quizIndex===questions.length-1?'Ver resultado':'Próxima pergunta','next-quiz'):'')+'</section>'}
function moreView(){return title('Mais','Memórias, atividades e configurações do aplicativo.')+'<section class="panel stack"><button class="person-card" data-action="data-source"><span class="feature-icon">'+icon('book')+'</span><span class="person-info"><strong>Fonte genealógica</strong><small>'+(isReal()?'Dados carregados nesta sessão':'Carregar exportação do webtrees')+'</small></span>'+icon('chevron')+'</button>'+[['memories','photo','Memórias da família'],['quiz','quiz','Quiz familiar']].map(([page,i,t])=>'<button class="person-card" data-action="nav" data-page="'+page+'"><span class="feature-icon">'+icon(i)+'</span><span class="person-info"><strong>'+t+'</strong></span>'+icon('chevron')+'</button>').join('')+'<button class="person-card" data-action="identify"><span class="feature-icon">'+icon('user')+'</span><span class="person-info"><strong>Minha identidade</strong><small>'+(get(state.me)?esc(get(state.me).name):'Identifique-se na árvore')+'</small></span>'+icon('chevron')+'</button><button class="person-card" data-action="install"><span class="feature-icon">'+icon('download')+'</span><span class="person-info"><strong>Instalar no celular</strong><small>Adicionar à tela inicial</small></span>'+icon('chevron')+'</button></section>'}
function realBranches(){
 const root=rootPerson(), used=new Set(), groups=[];
 const add=(label,ids)=>{const unique=[...new Set(ids)].filter(id=>get(id)&&!used.has(id));unique.forEach(id=>used.add(id));if(unique.length)groups.push([label,unique]);};
 add('Núcleo de referência',realSource.roots||[root.id,...spouses(root)]);
 const branchIds=[...new Set((realSource.roots||[root.id]).flatMap(id=>children(id).map(p=>p.id)))];
 for(const child of branchIds.map(get)){
   const direct=[...Gedcom.descendants(child.id,people).keys()];
   add('Família de '+child.name,direct.flatMap(id=>[id,...spouses(get(id))]));
 }
 if(realSource.mode==='couple')add('Ascendentes do casal',people.filter(p=>p.gen<0).map(p=>p.id));
 add('Outros familiares',people.map(p=>p.id));return groups;
}
function realQuiz(list){
 const byId=new Map(list.map(p=>[p.id,p])),valid=list.filter(p=>p.parents.length&&p.name),out=[];
 const names=[...new Set(list.map(p=>p.name))];
 for(const p of valid){
   if(out.length>=5)break;
   const parents=p.parents.map(x=>byId.get(x)).filter(Boolean);
   if(!parents.length)continue;
   const parent=parents[0],forbidden=new Set([p.name,...parents.map(x=>x.name)]);
   const wrong=names.filter(x=>!forbidden.has(x)).slice(0,3);
   if(wrong.length<3)continue;
   const pos=out.length%4,opts=[...wrong];opts.splice(pos,0,parent.name);
   out.push({q:'Quem aparece como um dos pais de '+p.name+'?',options:opts,correct:pos,explanation:parent.name+' está registrado(a) como um dos pais de '+p.name+'.'});
 }
 return out;
}
function sourceDialog(){
 pendingImport=null;
 if(window.MELO_WEBTREES_ENDPOINT){
  dialog('Conexão com webtrees','<p>Consulte o ramo de Cesário e Rita diretamente no webtrees. A conexão utiliza sua sessão e o recorte configurado no servidor, sem exportação manual.</p>'+(isReal()?'<div class="source-summary"><strong>Dados conectados</strong><p>'+people.length+' pessoas nesta sessão.</p><p>'+ (realSource.photoStatus==='available'?people.reduce((sum,p)=>sum+personPhotos(p).length,0)+' fotografias vinculadas.':'Fotografias indisponíveis nesta conexão.')+'</p></div>':'<p class="sub">Abra o link de convite da família ou utilize uma sessão autorizada do webtrees.</p>')+'<div class="stack" style="margin-top:14px">'+btn(isReal()?'Atualizar dados':'Conectar ao webtrees','connect-webtrees','','btn','refresh')+(isReal()?btn('Desconectar e apagar dados da sessão','clear-source','','btn secondary'):'')+'</div><p id="import-status" class="sub" role="status"></p>');
  return;
 }
 dialog('Fonte genealógica',
  (isReal()?'<div class="source-summary"><strong>'+(realSource.mode==='couple'?'Conectado ao webtrees':'GEDCOM carregado')+'</strong><p>'+people.length+' pessoas · '+esc(rootPerson().name)+' · '+(realSource.mode==='couple'?'Ascendentes e descendentes do casal':realSource.mode==='all'?'Árvore completa':'Descendentes e cônjuges')+'</p></div>':'<p class="sub">A árvore demonstrativa continua disponível. Você pode experimentar a interface com uma exportação do seu webtrees.</p>')+
  '<p>Selecione um arquivo <strong>.ged</strong> exportado pelo webtrees com as regras de privacidade apropriadas. O arquivo será processado no navegador, sem envio ao servidor.</p>'+
  '<label for="ged-file" class="field-label">Arquivo GEDCOM</label><input id="ged-file" class="input file-input" type="file" accept=".ged,.gedcom,text/plain,application/octet-stream">'+
  '<p class="sub">Os dados serão descartados ao fechar ou recarregar o aplicativo. Não são importados documentos, fotografias, notas, nem datas de nascimento de pessoas não marcadas como falecidas.</p><div class="stack" style="margin-top:14px">'+
  btn('Ler arquivo','import-file','','btn','book')+(window.MELO_WEBTREES_ENDPOINT?btn('Conectar ao webtrees','connect-webtrees','','btn secondary','refresh'):'')+
  (isReal()?btn('Voltar à demonstração','clear-source','','btn secondary'):'')+'</div><p id="import-status" class="sub" role="status"></p>');
}
async function importFile(){
 const input=document.querySelector('#ged-file'),file=input?.files?.[0],status=document.querySelector('#import-status');
 if(!file){status.textContent='Selecione um arquivo .ged válido.';return}
 if(file.size>Gedcom.LIMIT){status.textContent='O arquivo excede 20 MB.';return}
 status.textContent='Lendo o GEDCOM localmente...';
 try{
   const data=Gedcom.parse(Gedcom.decode(await file.arrayBuffer()));
   if(!document.querySelector('#dialog').open || document.querySelector('#ged-file')!==input)return;
   showImportOptions(data);
 }catch(e){if(status)status.textContent=e.message||'Não foi possível ler o arquivo.'}
}
function showImportOptions(data){
   pendingImport=data;
   const sorted=[...data.persons].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
   dialog('Selecionar ramo familiar','<div class="source-summary"><strong>'+data.persons.length+' pessoas visíveis</strong><p>'+data.families+' famílias com vínculos visíveis'+(data.excluded?' · '+data.excluded+' registros omitidos':'')+'</p></div><p class="sub">Escolha o antepassado que será a referência da árvore. Nenhuma pessoa é associada automaticamente à sua identidade.</p><label class="field-label" for="import-root">Pessoa de referência</label><select id="import-root" class="select"><option value="">Selecione o antepassado...</option>'+sorted.map(p=>'<option value="'+p.id+'">'+esc(p.name)+(p.birth?' · '+p.birth:'')+' · '+esc(p.id)+'</option>').join('')+'</select><label class="field-label" for="import-scope">Abrangência</label><select id="import-scope" class="select"><option value="desc">Descendentes e seus cônjuges</option><option value="all">Todas as pessoas visíveis na exportação</option></select><div class="stack" style="margin-top:15px">'+btn('Carregar árvore','apply-import','','btn','tree')+btn('Escolher outro arquivo','data-source','','btn secondary')+'</div><p id="import-status" class="sub" role="status"></p>');
}
// The existing genealogical endpoint remains unchanged. The companion
// module uses the same scope and authentication, adding only opaque tokens.
function photoEndpoint(base,action){
 const url=new URL(base.href),pattern=/\/module\/_melo-pwa_\/gedcom(?=\/|$)/i;
 const route=url.searchParams.get('route');
 if(route&&pattern.test(route)){url.searchParams.set('route',route.replace(pattern,'/module/_melo-pwa-photos_/'+action));return url}
 if(pattern.test(url.pathname)){url.pathname=url.pathname.replace(pattern,'/module/_melo-pwa-photos_/'+action);return url}
 return null;
}
function attachPhotos(result,endpoint){
 for(const p of result.people){
  p.photos=(p.photoTokens||[]).map(token=>{
   const urls={group:p.photoGroups?.[token]||null};
   for(const size of ['avatar','thumb','large']){
    const url=new URL(endpoint.href);url.searchParams.set('token',token);url.searchParams.set('size',size);
    urls[size]=url.href;
   }
   return urls;
  });
  delete p.photoTokens;delete p.photoGroups;
 }
 result.photoStatus='available';return result;
}
async function readWebtrees(url,timeoutMs){
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),timeoutMs);
 try{
  const response=await fetch(url,{credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal,headers:{Accept:'text/x-gedcom'}});
  if(response.status===422)throw Error('Não foi possível localizar o casal de referência. Confira a configuração no webtrees.');
  if(response.status===403||response.status===401)throw Error('Acesso restrito. Abra o link de convite da família. Se ele expirou, solicite um novo.');
  if(!response.ok||!response.headers.get('Content-Type')?.includes('text/x-gedcom'))return null;
  return {text:Gedcom.decode(await response.arrayBuffer()),photos:response.headers.get('X-Melo-Photos')==='1'};
 }finally{clearTimeout(timeout)}
}
async function loadWebtrees(){
 const url=new URL(window.MELO_WEBTREES_ENDPOINT,location.href);
 if(url.origin!==location.origin||url.username||url.password)throw Error('A conexão precisa estar hospedada no mesmo endereço do webtrees.');
 try{
  const companion=photoEndpoint(url,'gedcom'),photo=photoEndpoint(url,'photo');
  if(companion&&photo){
   // A missing, disabled or temporarily failing photo module must not
   // prevent use of the already validated genealogy connection.
   try{
    const live=await readWebtrees(companion,15000);
    if(live?.photos){
     const result=attachPhotos(Gedcom.coupleScope(Gedcom.parse(live.text,true)),photo);
     if(result.people.filter(p=>p.photos.length).length>=2)result.coverUrl=photoEndpoint(url,'cover')?.href;
     return result;
    }
   }catch(e){if(/Acesso restrito|casal de referência/.test(e.message))throw e}
  }
  const live=await readWebtrees(url,15000);
  if(!live)throw Error('A rota de leitura ainda não está disponível. Confira se o seu link de convite ou sessão do webtrees está ativo.');
  const result=Gedcom.coupleScope(Gedcom.parse(live.text));result.photoStatus='unavailable';return result;
 }catch(e){
  if(e.name==='AbortError')throw Error('O webtrees demorou para responder. Tente novamente.');
  if(e instanceof TypeError)throw Error('Não foi possível consultar o webtrees. Verifique sua conexão e reabra o link de convite da família.');
  throw e;
 }
}
async function connectWebtrees(){
 const status=document.querySelector('#import-status');
 if(!status)return;
 status.textContent='Consultando o webtrees com a sessão atual...';
 try{
  const result=await loadWebtrees();
  if(!document.querySelector('#dialog').open || document.querySelector('#import-status')!==status)return;
  activateReal(result);
 }catch(e){if(document.querySelector('#import-status')===status)status.textContent=e.message||'Não foi possível consultar o webtrees.'}
}
async function connectAtEntry(){
 entryStep='loading';entryError='';render();
 try{activateReal(await loadWebtrees())}
 catch(e){entryError=e.message||'Não foi possível consultar o webtrees.';entryStep='error';render();focusEntryHeading()}
}
function applyImport(){
 if(!pendingImport)return;
 const root=document.querySelector('#import-root').value,mode=document.querySelector('#import-scope').value,status=document.querySelector('#import-status');
 if(!root){status.textContent='Escolha o antepassado de referência.';return}
 try{
   const result=Gedcom.scope(pendingImport,root,mode);
   activateReal(result);
 }catch(e){status.textContent=e.message}
}
function activateReal(result){
   clearCover();
   realSource={root:result.root,roots:result.roots,mode:result.mode,photoStatus:result.photoStatus,coverUrl:result.coverUrl};people=result.people;memories=[];questions=realQuiz(people);
   pendingImport=null;
   Object.assign(state,{personId:result.root,treeId:result.root,treeMode:'desc',treeSpouses:true,zoom:1,me:null,a:null,b:null,query:'',gen:0,group:'generation',relation:false,quizIndex:0,answers:[],quizDone:false,quizBest:0});
   state.page='home';closeDialog();openIdentityEntry();
}
function restoreDemo(){
 clearCover();
 pendingImport=null;realSource=null;people=demoData.persons;memories=demoData.memories;questions=demoData.quiz;
 Object.assign(state,{personId:'a1',treeId:'a1',treeMode:'desc',treeSpouses:true,zoom:1,me:readLocal('melo.me',null),a:null,b:null,query:'',gen:0,group:'generation',relation:false,quizIndex:0,answers:[],quizDone:false,quizBest:readLocal('melo.best',0)});
 closeDialog();navTo('home');toast('Dados da sessão descartados.');
}

function identityDetails(p){
 const parents=p.parents.map(get).filter(Boolean).map(x=>x.name),partners=spouses(p).map(get).filter(Boolean).map(x=>x.name);
 return [genLabel(genKey(p)),p.deceased?'Falecido(a)':null,parents.length?'Pais: '+parents.join(' e '):null,partners.length?'Cônjuge(s): '+partners.join(', '):null].filter(Boolean).join(' · ');
}
function identityResults(query){
 const tokens=norm(query).trim().split(/\s+/).filter(Boolean);
 const matches=people.filter(p=>tokens.every(t=>norm(p.name).includes(t))).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
 const visible=matches.slice(0,40);
 return (matches.length?'<p class="identity-count">'+matches.length+' '+(matches.length===1?'pessoa encontrada':'pessoas encontradas')+(matches.length>40?' · refine a busca para ver mais resultados':'')+'</p>':'<p class="identity-count">Nenhuma pessoa encontrada. Tente outro nome ou continue sem se identificar.</p>')+
 visible.map(p=>'<button type="button" class="person-card identity-option'+(identityChoice===p.id?' selected':'')+'" data-action="choose-identity" data-id="'+esc(p.id)+'" aria-pressed="'+(identityChoice===p.id)+'">'+avatar(p)+'<span class="person-info"><strong class="name">'+esc(p.name)+'</strong><small>'+esc(identityDetails(p))+'</small></span><span class="identity-check">'+icon('check')+'</span></button>').join('');
}
function updateIdentityChoice(){
 const confirm=document.querySelector('#identity-confirm');
 if(!confirm)return;
 const p=get(identityChoice);
 confirm.disabled=!p;
 document.querySelector('#identity-selection').textContent=p?'Selecionado: '+p.name:'Selecione seu perfil para confirmar.';
 document.querySelectorAll('.identity-option, .identity-tree-option').forEach(b=>{const selected=b.dataset.id===identityChoice;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected));});
}
function identityConfirmation(entry=false,inTree=false){
 return '<div class="identity-confirmation'+(inTree?' identity-tree-footer':'')+'"><div class="identity-selection" id="identity-selection" role="status"></div><div class="stack identity-actions">'+btn(entry?'Confirmar e entrar':'Confirmar identidade','confirm-identity','id="identity-confirm" disabled','btn','check')+btn(entry?'Continuar sem me identificar':state.me?'Cancelar':'Continuar sem me identificar',entry?'skip-entry':'close','','btn secondary')+(!entry&&state.me?btn('Remover associação','clear-identity','','btn secondary'):'')+'</div></div>';
}
function identityNote(){
 return '<p class="sub identity-note">'+(isReal()?'A identificação vale apenas nesta sessão. Ela não altera o seu cadastro nem suas permissões no webtrees.':'Você está usando dados fictícios. Uma seleção confirmada nesta demonstração fica somente neste dispositivo.')+'</p>';
}
function identityFields(entry=false){
 const query=entry?entryIdentityQuery:'';
 return '<label class="field-label" for="identity-query">Busque pelo seu nome</label><div class="search-box">'+icon('search')+'<input id="identity-query" type="search" placeholder="Digite seu nome ou sobrenome..." value="'+esc(query)+'" autocomplete="off"></div><div id="identity-results" class="identity-results" aria-label="Pessoas encontradas">'+identityResults(query)+'</div>'+identityConfirmation(entry)+identityNote();
}
function identityMethods(){
 return '<div class="identity-methods" role="group" aria-label="Forma de identificação">'+
  ['name','tree'].map(mode=>'<button type="button" id="identity-method-'+mode+'" class="identity-method'+(entryIdentityMode===mode?' active':'')+'" data-action="identity-method" data-mode="'+mode+'" aria-pressed="'+(entryIdentityMode===mode)+'">'+icon(mode==='name'?'search':'tree')+'<span>'+(mode==='name'?'Buscar pelo nome':'Escolher na árvore')+'</span></button>').join('')+'</div>';
}
function setEntryIdentityMode(mode){
 if(entryStep!=='identity'||!['name','tree'].includes(mode)||mode===entryIdentityMode)return;
 if(mode==='tree'&&entryTreeBefore===null){
  entryTreeBefore={treeId:state.treeId,treeMode:state.treeMode,treeSpouses:state.treeSpouses,zoom:state.zoom};
  Object.assign(state,{treeId:rootPerson().id,treeMode:'desc',treeSpouses:true,zoom:.85});
 }
 entryIdentityMode=mode;treeExpanded=false;render();
 document.querySelector('#identity-method-'+mode)?.focus({preventScroll:true});
}
function renderEntry(){
 const intro='<div class="entry-brand">'+logo()+'<span>Família Melo<small>Nossas raízes</small></span></div>';
 let content;
 if(entryStep==='loading'){
  content='<div class="entry-status" role="status">'+icon('tree')+'<h1 id="entry-heading" tabindex="-1">Bem-vindo à família!</h1><p>Carregando a árvore genealógica para você encontrar seu perfil...</p><span class="entry-spinner" aria-hidden="true"></span></div>';
 }else if(entryStep==='error'){
  content='<div class="entry-status">'+icon('info')+'<h1 id="entry-heading" tabindex="-1">Não foi possível carregar a árvore</h1><p role="alert">'+esc(entryError)+'</p><div class="stack">'+btn('Tentar novamente','retry-entry','','btn','refresh')+btn('Explorar a demonstração','demo-entry','','btn secondary')+'</div></div>';
 }else{
  content='<div class="entry-intro"><span class="entry-person">'+icon('user')+'</span><h1 id="entry-heading" tabindex="-1">Quem é você na árvore?</h1><p>'+(isReal()?'Encontre seu perfil na família para descobrir como você é parente dos demais familiares.':'Escolha um perfil fictício para experimentar os parentescos personalizados.')+'</p></div>'+identityMethods()+(selectingIdentityTree()?'<section class="entry-tree" aria-label="Escolher seu perfil na árvore"><p class="entry-tree-help">Explore os ramos e toque no cartão da pessoa que representa você.</p>'+treeView(true)+'</section>'+identityNote():identityFields(true));
 }
 document.querySelector('#app').innerHTML='<main class="entry-shell" aria-labelledby="entry-heading"><section class="entry-card'+(selectingIdentityTree()?' entry-tree-card':'')+'">'+intro+content+'</section></main>';
 if(entryStep==='identity'){updateIdentityChoice();if(selectingIdentityTree())mountTreeViewport()}
}
function focusEntryHeading(){
 document.querySelector('#entry-heading')?.focus({preventScroll:true});
}
function openIdentityEntry(){
 entryIdentityMode='name';entryIdentityQuery='';entryTreeBefore=null;treeExpanded=false;
 identityChoice=get(state.me)?.id??null;
 entryStep='identity';render();window.scrollTo({top:0,behavior:'instant'});focusEntryHeading();
}
function finishEntry(skip=false){
 if(skip){state.me=null;state.a=null;state.relation=false;if(!isReal())writeLocal('melo.me',null)}
 if(entryTreeBefore)Object.assign(state,entryTreeBefore);
 entryTreeBefore=null;entryIdentityMode='name';entryIdentityQuery='';treeExpanded=false;
 entryStep=null;identityChoice=null;navTo('home');
}
function identify(demoExplicit=false){
 // After entering the app, the user can still change the association from the header.
 if(!demoExplicit&&!isReal()&&window.MELO_WEBTREES_ENDPOINT){
  dialog('Quem é você na árvore?','<p>Conecte-se à árvore da Família Melo para encontrar seu nome e descobrir seus parentescos.</p><div class="stack" style="margin-top:14px">'+btn('Conectar ao webtrees','data-source','','btn','tree')+btn('Experimentar com dados fictícios','identify-demo','','btn secondary')+btn('Continuar sem me identificar','close','','btn secondary')+'</div>');
  return;
 }
 identityChoice=get(state.me)?.id??null;
 dialog('Quem é você na árvore?','<p>'+(isReal()?'Encontre seu nome e selecione o perfil correspondente para personalizar seus parentescos.':'Encontre um perfil de exemplo para experimentar os parentescos personalizados. Os nomes são fictícios.')+'</p>'+(get(state.me)?'<div class="identity-tree-shortcut">'+btn('Minha árvore','my-tree','','btn secondary','tree')+'</div>':'')+identityFields());
 updateIdentityChoice();
 document.querySelector('#dialog .dialog-head h2')?.setAttribute('tabindex','-1');
 document.querySelector('#dialog .dialog-head h2')?.focus({preventScroll:true});
}
function setIdentity(id){
 if(!get(id))return false;
 state.me=id;state.a=id;if(state.b===id)state.b=null;state.relation=false;
 if(!isReal())writeLocal('melo.me',id);
 return true;
}
async function install(){if(window.matchMedia('(display-mode: standalone)').matches||navigator.standalone){toast('O aplicativo já está aberto no modo instalado.');return}if(installEvent){await installEvent.prompt();const result=await installEvent.userChoice;installEvent=null;if(result.outcome==='accepted')toast('Instalação solicitada.');return}dialog('Instalar Família Melo','<p>Você pode adicionar o aplicativo à tela inicial sem acessar uma loja de aplicativos.</p><h3>Android (Chrome ou Brave)</h3><ol><li>Abra este endereço no navegador.</li><li>Toque no menu do navegador (⋮).</li><li>Escolha “Instalar aplicativo” ou “Adicionar à tela inicial”.</li></ol><h3>iPhone (Safari)</h3><ol><li>Abra o aplicativo no Safari.</li><li>Toque em Compartilhar.</li><li>Selecione “Adicionar à Tela de Início”.</li></ol><p class="sub">A opção depende do navegador e das permissões da hospedagem. A experiência offline está prevista apenas para os dados demonstrativos.</p>')}
document.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(!b||b.disabled)return;const d=b.dataset;switch(d.action){
 case 'nav':closeDialog();navTo(d.page,d.page==='people'?{query:'',gen:0}:{});break;
 case 'search':navTo('people',{query:'',gen:0});setTimeout(()=>document.querySelector('#people-q')?.focus(),10);break;
 case 'generation':navTo('people',{gen:Number(d.gen),query:'',group:'generation'});break;
 case 'filter-gen':state.gen=Number(d.gen);render();break;
 case 'group':state.group=d.group;render();break;
 case 'profile':closeDialog();navTo('profile',{personId:d.id});break;
 case 'focus-tree':navTo('tree',{treeId:d.id,zoom:1,treeMode:'desc'});break;
 case 'my-tree':openMyTree();break;
 case 'tree-mode':if(['desc','asc','both'].includes(d.mode)){state.treeMode=d.mode;render()}break;
 case 'zoom':zoomTree(treeViewport(),state.zoom+Number(d.delta));break;
 case 'reset-zoom':if(zoomTree(treeViewport(),1))centerTree();break;
 case 'fit-tree':fitTree();break;
 case 'expand-tree':toggleTreeExpanded();break;
 case 'shuffle-cover':loadCover(true);break;
 case 'identify':identify();break;
 case 'identify-demo':identify(true);break;
 case 'retry-entry':if(entryStep==='error')connectAtEntry();break;
 case 'demo-entry':if(entryStep==='error')openIdentityEntry();break;
 case 'identity-method':setEntryIdentityMode(d.mode);break;
 case 'skip-entry':if(entryStep==='identity')finishEntry(true);break;
 case 'choose-identity':if(get(d.id)){identityChoice=d.id;updateIdentityChoice()}break;
 case 'confirm-identity':{if(!setIdentity(identityChoice)){toast('Escolha uma pessoa.');break}if(entryStep==='identity')finishEntry();else{closeDialog();render()}toast('Sua pessoa de referência foi definida.');break}
 case 'clear-identity':state.me=null;state.a=null;state.relation=false;if(!isReal())writeLocal('melo.me',null);closeDialog();render();toast('Seleção removida.');break;
 case 'set-me':if(setIdentity(d.id)){render();toast('Sua pessoa de referência foi definida.')}break;
 case 'person-relation':navTo('relation',{a:state.me||defaultA(),b:d.id,relation:true});break;
 case 'find-relation':state.relation=true;render();break;
 case 'swap-relation':[state.a,state.b]=[state.b,state.a];render();break;
 case 'view-photo':viewPhoto(d.id,Number(d.i));break;
 case 'photo-zoom':{const frame=activePhotoFrame();if(photoZoomImage(frame))zoomPhoto(frame,photoZoomState(frame).scale+Number(d.step));break}
 case 'photo-zoom-reset':{const frame=activePhotoFrame();if(photoZoomImage(frame))zoomPhoto(frame,1);break}
 case 'memory':{const m=memories.find(x=>x.id===d.id);dialog(m.title,'<img src="'+m.image+'" alt="Fotografia fictícia de família"><p><span class="tag">'+esc(m.kind)+'</span></p><p class="sub">'+esc(m.year)+'</p><p>'+esc(m.description)+'</p>');break}
 case 'answer':if(state.answers.length===state.quizIndex){state.answers.push(Number(d.i));render()}break;
 case 'next-quiz':if(state.answers.length<=state.quizIndex)break;if(state.quizIndex===questions.length-1){state.quizDone=true;state.quizBest=Math.max(state.quizBest,state.answers.filter((a,i)=>a===questions[i].correct).length);if(!isReal())writeLocal('melo.best',state.quizBest)}else state.quizIndex++;render();break;
 case 'restart-quiz':state.quizIndex=0;state.answers=[];state.quizDone=false;render();break;
 case 'data-source':sourceDialog();break;
 case 'import-file':importFile();break;
 case 'connect-webtrees':connectWebtrees();break;
 case 'apply-import':applyImport();break;
 case 'clear-source':restoreDemo();break;
 case 'install':install();break;
 case 'close':closeDialog();break;
}});
// Capturing listeners handle lazily loaded images, including those rendered
// after navigation. Initials remain if a portrait is missing or inaccessible.
document.addEventListener('load',e=>{
 const img=e.target;
 if(!img.matches?.('img[data-photo-image]'))return;
 img.classList.add('is-loaded');img.closest('.photo-frame')?.classList.add('is-loaded');
 const frame=img.closest('[data-photo-zoom-frame]');if(frame)updatePhotoZoom(frame);
},true);
document.addEventListener('error',e=>{
 const img=e.target;
 if(!img.matches?.('img[data-photo-image]'))return;
 const frame=img.closest('.photo-frame');
 if(frame){frame.classList.remove('is-loaded');const label=frame.querySelector('.photo-placeholder span');if(label)label.textContent='Fotografia indisponível';}
 img.remove();
},true);
document.addEventListener('input',e=>{if(e.target.id==='people-q'){state.query=e.target.value;document.querySelector('#people-results').innerHTML=peopleResults()}else if(e.target.id==='identity-query'){if(entryStep==='identity')entryIdentityQuery=e.target.value;identityChoice=null;document.querySelector('#identity-results').innerHTML=identityResults(e.target.value);updateIdentityChoice()}});
document.addEventListener('change',e=>{switch(e.target.id){case 'tree-ref':state.treeId=e.target.value;state.zoom=1;render();break;case 'tree-spouses':state.treeSpouses=e.target.checked;render();break;case 'rel-a':state.a=e.target.value;state.relation=false;render();break;case 'rel-b':state.b=e.target.value;state.relation=false;render();break}});
document.addEventListener('submit',e=>{if(e.target.id==='global-search'){e.preventDefault();navTo('people',{query:document.querySelector('#global-q').value,gen:0})}});
document.querySelector('#dialog')?.addEventListener('close',()=>{if(!document.querySelector('#dialog').open){pendingImport=null;if(!entryStep)identityChoice=null;document.querySelector('#dialog').innerHTML=''}});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e});
window.addEventListener('appinstalled',()=>toast('Aplicativo instalado.'));
window.addEventListener('hashchange',()=>{if(entryStep)return;const [page,id]=location.hash.slice(1).split('/');if(page==='profile'&&isReal()&&!id&&get(state.personId)){state.page='profile'}else if(page==='profile'&&get(id)){state.page='profile';state.personId=id}else if(['home','tree','people','relation','memories','quiz','more'].includes(page))state.page=page;else state.page='home';render()});
async function init(){
 entryStep='loading';render();
 [people,memories,questions]=await Promise.all([Genealogy.listPeople(),Genealogy.listMemories(),Genealogy.listQuiz()]);
 if(!get(state.me))state.me=null;
 if('serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('./sw.js').catch(console.warn);
 if(window.MELO_WEBTREES_ENDPOINT)await connectAtEntry();
 else openIdentityEntry();
}
init();
