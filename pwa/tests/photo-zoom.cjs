'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const listeners={},root=path.join(__dirname,'..');
function viewport(width=400,height=300,naturalWidth=800,naturalHeight=400){
 const img={naturalWidth,naturalHeight,style:{}},controls=new Map(),classes=new Set();
 const dialogEl={querySelector(key){if(!controls.has(key))controls.set(key,{});return controls.get(key)}};
 const frame={clientWidth:width,clientHeight:height,img,controls,classes,
  querySelector:()=>img,closest:()=>dialogEl,setPointerCapture(){},
  getBoundingClientRect:()=>({left:0,top:0,width,height}),
  classList:{toggle(name,value){if(value)classes.add(name);else classes.delete(name)}}
 };
 return frame;
}
const modal={innerHTML:'',open:false,setAttribute(){},addEventListener(){},showModal(){this.open=true},close(){this.open=false}};
let frame=viewport();
const ctx={localStorage:{getItem:()=>null},window:{addEventListener(){}},document:{querySelector:selector=>selector==='#dialog'?modal:selector.includes('data-photo-zoom-frame')?frame:null,addEventListener(type,fn){listeners[type]=fn}},location:{hash:''},navigator:{},console,frame};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root,'app.js'),'utf8').replace(/init\(\);\s*$/,''),ctx);
const run=x=>vm.runInContext(x,ctx);
run('people=[{id:"g1",name:"Pessoa Exemplo",photos:[{large:"/photo/one"},{large:"/photo/two"}]}];viewPhoto("g1",0);updatePhotoZoom(frame)');
assert.match(modal.innerHTML,/data-photo-zoom-frame/);assert.match(modal.innerHTML,/100%/);assert.match(modal.innerHTML,/aria-label="Aumentar zoom"/);
assert.equal(frame.img.style.transform,'translate(0px,0px) scale(1)');
const button=(action,step)=>listeners.click({target:{closest:()=>({dataset:{action,step},disabled:false})}});
button('photo-zoom','.25');
assert.equal(run('photoZoomState(frame).scale'),1.25);
assert.equal(frame.controls.get('.photo-zoom-value').textContent,'125%');
run('zoomPhoto(frame,2);panPhoto(frame,999,-999)');
assert.equal(run('photoZoomState(frame).x'),200);assert.equal(run('photoZoomState(frame).y'),-50);
const pointer=(type,pointerId,x,y)=>listeners[type]({target:{closest:()=>frame},pointerId,clientX:x,clientY:y,button:0,preventDefault(){}});
button('photo-zoom-reset');
pointer('pointerdown',1,150,150);pointer('pointerdown',2,250,150);
pointer('pointermove',1,100,150);pointer('pointermove',2,300,150);
assert.equal(run('photoZoomState(frame).scale'),2);
pointer('pointerup',2,300,150);pointer('pointermove',1,150,150);
assert.equal(run('photoZoomState(frame).x'),50);
pointer('pointercancel',1,150,150);assert.equal(run('photoZoomState(frame).pointers.size'),0);
listeners.wheel({target:{closest:()=>frame},deltaY:-9999,deltaMode:0,clientX:200,clientY:150,preventDefault(){}});
assert.equal(run('photoZoomState(frame).scale'),4);
assert.equal(frame.controls.get('[data-action="photo-zoom"][data-step="0.25"]').disabled,true);
button('photo-zoom-reset');assert.equal(run('photoZoomState(frame).scale'),1);
assert.equal(run('photoZoomState(frame).x'),0);assert.equal(run('photoZoomState(frame).y'),0);
assert.equal(frame.controls.get('[data-action="photo-zoom-reset"]').disabled,true);
run('zoomPhoto(frame,3);viewPhoto("g1",1)');
assert.match(modal.innerHTML,/Foto 2 de 2/);assert.match(modal.innerHTML,/100%/);
frame=viewport(400,300,400,800);ctx.frame=frame;
run('updatePhotoZoom(frame)');
assert.equal(run('photoZoomState(frame).scale'),1);
run('zoomPhoto(frame,2);panPhoto(frame,999,999)');
assert.equal(run('photoZoomState(frame).x'),0);assert.equal(run('photoZoomState(frame).y'),150);
listeners.dblclick({target:{closest:()=>frame},clientX:200,clientY:150});
assert.equal(run('photoZoomState(frame).scale'),1);
listeners.keydown({target:{closest:()=>frame},key:'+',preventDefault(){}});
assert.equal(run('photoZoomState(frame).scale'),1.25);
console.log('Zoom: botões, roda, pinça, arraste, limites, retrato/paisagem, teclado e reinício ao trocar de foto.');
