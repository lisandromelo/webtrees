'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const code=['gedcom.js','data.js','app.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n').replace(/init\(\);\s*$/,'');
const tokenA='a'.repeat(64),tokenB='b'.repeat(64),tokenC='c'.repeat(64);
const fixture=`0 HEAD
1 CHAR UTF-8
1 _MELO_ROOT @I1@
1 _MELO_ROOT @I2@
0 @I1@ INDI
1 NAME Ana /Exemplo/
1 SEX F
1 _MELO_PHOTO ${tokenA}
1 _MELO_PHOTO ${tokenB}
1 _MELO_PHOTO ${tokenA}
1 _MELO_PHOTO https://example.invalid/track
1 _MELO_PHOTO ${tokenC}
2 RESN privacy
0 @I2@ INDI
1 NAME Paulo /Exemplo/
1 SEX M
0 @I3@ INDI
1 NAME Filha /Exemplo/
0 @F1@ FAM
1 HUSB @I2@
1 WIFE @I1@
1 CHIL @I3@
0 TRLR
`;
function setup({status=200,photoStatus=200,header=true}={}){
 const calls=[],listeners={},elements=new Map();let writes=0;
 function element(id){if(!elements.has(id))elements.set(id,{id,innerHTML:'',textContent:'',disabled:false,value:'',open:false,classList:{add(){},remove(){},toggle(){}},focus(){},setAttribute(){},addEventListener(){},showModal(){this.open=true},close(){this.open=false}});return elements.get(id);}
 const ctx={URL,TextDecoder,Uint8Array,AbortController,setTimeout,clearTimeout,requestAnimationFrame(){},console,
  document:{querySelector:element,querySelectorAll:()=>[],addEventListener(type,fn){listeners[type]=fn}},
  window:{MELO_WEBTREES_ENDPOINT:'../index.php?route=%2Fmodule%2F_melo-pwa_%2Fgedcom%2Fexample',isSecureContext:true,addEventListener(){},scrollTo(){}},
  location:{href:'http://localhost/pwa/index.html',origin:'http://localhost',hash:''},
  localStorage:{getItem:()=>null,setItem(){writes++}},navigator:{},
  fetch:async(url,options)=>{
   assert.equal(url.origin,'http://localhost');assert.equal(options.credentials,'same-origin');assert.equal(options.cache,'no-store');assert.equal(options.redirect,'error');
   const route=url.searchParams.get('route');calls.push(route);
   const companion=route.includes('_melo-pwa-photos_'),n=companion?photoStatus:status;
   return {status:n,ok:n===200,headers:{get:key=>key==='X-Melo-Photos'?(companion&&header&&n===200?'1':null):n===200?'text/x-gedcom':'text/plain'},arrayBuffer:async()=>new TextEncoder().encode(fixture).buffer};
  }
 };
 vm.createContext(ctx);vm.runInContext(code,ctx);ctx.fixture=fixture;
 return {run:x=>vm.runInContext(x,ctx),calls,element,listeners,writes:()=>writes};
}
(async()=>{
 const a=setup();
 // An imported GEDCOM cannot make arbitrary network requests or supply tokens.
 assert.equal(a.run('Gedcom.parse(fixture).persons[0].photoTokens'),undefined);
 assert.equal(a.run('Gedcom.parse(fixture,true).persons[0].photoTokens.length'),2);
 await a.run('init()');
 assert.deepEqual(a.calls,['/module/_melo-pwa-photos_/gedcom/example']);
 assert.equal(a.run('entryStep'),'identity');assert.equal(a.run('realSource.photoStatus'),'available');
 assert.equal(a.run('people[0].photos.length'),2);assert.equal(a.run('people[0].photoTokens'),undefined);
 assert.equal(a.run('people[1].photos.length'),0);
 const full=new URL(a.run('people[0].photos[0].large'));
 assert.equal(full.origin,'http://localhost');assert.equal(full.searchParams.get('route'),'/module/_melo-pwa-photos_/photo/example');
 assert.equal(full.searchParams.get('token'),tokenA);assert.equal(full.searchParams.get('size'),'large');
 assert.match(a.run('avatar(people[0])'),/data-photo-image/);
 assert.match(a.run('avatar(people[0])'),/avatar-initials/);
 assert.doesNotMatch(a.run('avatar(people[1])'),/data-photo-image/);
 a.run('state.personId=people[0].id;state.treeId=people[0].id;finishEntry(true)');
 assert.match(a.run('treeView()'),/data-photo-image/);
 assert.match(a.run('profileView()'),/Fotografias/);
 assert.equal((a.run('profileView()').match(/class="photo-card"/g)||[]).length,2);
 assert.equal((a.run('memoriesView()').match(/class="photo-card"/g)||[]).length,2);
 a.run('viewPhoto(people[0].id,0)');
 assert.match(a.element('#dialog').innerHTML,/Foto 1 de 2/);
 assert.match(a.element('#dialog').innerHTML,/size=large/);
 a.run('viewPhoto(people[0].id,1)');
 assert.match(a.element('#dialog').innerHTML,/Foto 2 de 2/);
 assert.equal(a.writes(),0);
 // Missing module, stale old server response, and a denied session.
 const old=setup({photoStatus:404});await old.run('init()');assert.equal(old.calls.length,2);assert.equal(old.run('realSource.photoStatus'),'unavailable');assert.equal(old.run('personPhotos(people[0]).length'),0);
 const noHeader=setup({header:false});await noHeader.run('init()');assert.equal(noHeader.calls.length,2);assert.equal(noHeader.run('personPhotos(people[0]).length'),0);
 const denied=setup({photoStatus:403});await denied.run('init()');assert.equal(denied.calls.length,1);assert.equal(denied.run('entryStep'),'error');
 assert.match(denied.element('#app').innerHTML,/Acesso restrito/);
 // Offline assets must never include photo endpoints or private tokens.
 const assets=vm.runInNewContext(fs.readFileSync(path.join(root,'sw.js'),'utf8')+';ASSETS',{self:{addEventListener(){}}});
 assert(!assets.some(x=>x.includes('index.php')||x.includes('token=')));
 console.log('Fotos: origem única, tokens autorizados, imagens na árvore e perfil, galeria, ampliação, fallback, privacidade da importação e ausência de persistência.');
})().catch(err=>{console.error(err);process.exitCode=1});
