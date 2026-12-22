'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),listeners={},elements=new Map();
function element(selector){if(!elements.has(selector))elements.set(selector,{innerHTML:'',open:false,setAttribute(){},addEventListener(){},focus(){},showModal(){this.open=true},close(){this.open=false},classList:{add(){},remove(){},toggle(){}}});return elements.get(selector)}
let currentViewport=null;
const ctx={localStorage:{getItem:()=>null,setItem(){}},window:{addEventListener(){},scrollTo(){}},document:{querySelector:s=>s==='#tree-viewport'?currentViewport:element(s),querySelectorAll:()=>[],addEventListener(t,fn){listeners[t]=fn}},location:{hash:''},navigator:{},requestAnimationFrame(){},console};
vm.createContext(ctx);
vm.runInContext(['data.js','app.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n').replace(/init\(\);\s*$/,''),ctx);
const run=s=>vm.runInContext(s,ctx),click=(action,extra={})=>listeners.click({target:{closest:()=>({disabled:false,dataset:{action,...extra}})}});
run('people=demoData.persons;questions=demoData.quiz;memories=demoData.memories;entryStep=null;state.me=null;state.treeId="a1";state.page="home";render()');
assert.doesNotMatch(element('#app').innerHTML,/data-action="my-tree"/);
run('setIdentity("c1");render()');
assert.match(element('#app').innerHTML,/data-action="my-tree"/);
run('state.treeMode="asc";state.zoom=.5');click('my-tree');
assert.equal(run('state.treeId'),'c1');assert.equal(run('state.treeMode'),'desc');assert.equal(run('state.zoom'),1);assert.equal(run('state.page'),'tree');
assert.match(element('#app').innerHTML,/data-action="my-tree"/);assert.match(element('#app').innerHTML,/data-action="tree-mode" data-mode="asc"/);
click('focus-tree',{id:'a1'});click('my-tree');assert.equal(run('state.treeId'),'c1');
run('state.me=null;render()');assert.doesNotMatch(element('#app').innerHTML,/data-action="my-tree"/);
function viewport(){
 const handlers={},controls=new Map(),classes=new Set(),captures=new Set(),stage={style:{}},canvas={dataset:{width:'1000',height:'800',scale:'1'},style:{width:'1000px',height:'800px'},querySelector:()=>stage};
 const toolbar={querySelector(s){if(!controls.has(s))controls.set(s,{});return controls.get(s)}};
 const width=()=>parseFloat(canvas.style.width),height=()=>parseFloat(canvas.style.height);
 let x=100,y=80;const vp={clientWidth:400,clientHeight:300,canvas,stage,handlers,controls,classes,captures,querySelector:()=>canvas,closest:()=>({querySelector:()=>toolbar}),getBoundingClientRect:()=>({left:0,top:0,width:400,height:300}),addEventListener(t,fn){handlers[t]=fn},setPointerCapture(id){captures.add(id)},classList:{add:n=>classes.add(n),remove:n=>classes.delete(n)},get scrollLeft(){return Math.min(x,Math.max(0,width()-400))},set scrollLeft(n){x=Math.max(0,Math.min(n,width()-400))},get scrollTop(){return Math.min(y,Math.max(0,height()-300))},set scrollTop(n){y=Math.max(0,Math.min(n,height()-300))}};
 canvas.getBoundingClientRect=()=>({left:Math.max(0,(400-width())/2)-vp.scrollLeft,top:-vp.scrollTop});
 return vp;
}
function fresh(){currentViewport=viewport();ctx.vp=currentViewport;run('state.zoom=1;setupTreeGestures(vp)');return currentViewport}
let vp=fresh();
run('zoomTree(vp,2,{x:200,y:150})');assert.equal(vp.scrollLeft,400);assert.equal(vp.scrollTop,310);assert.equal(vp.stage.style.transform,'scale(2)');assert.equal(vp.controls.get('.tree-zoom-value').textContent,'200%');
run('zoomTree(vp,99)');assert.equal(run('state.zoom'),2.5);assert(vp.controls.get('[data-delta="0.15"]').disabled);
run('zoomTree(vp,.01)');assert.equal(run('state.zoom'),.25);assert.equal(vp.scrollLeft,0);assert.equal(vp.scrollTop,0);assert(vp.controls.get('[data-delta="-0.15"]').disabled);
vp=fresh();
const pointer=(t,id,x,y)=>vp.handlers[t]({pointerId:id,pointerType:'touch',button:0,clientX:x,clientY:y,target:vp,preventDefault(){}});
const tap=(detail=1)=>{let blocked=false;vp.handlers.click({detail,preventDefault(){blocked=true},stopImmediatePropagation(){blocked=true}});return blocked};
pointer('pointerdown',1,150,150);pointer('pointerdown',2,250,150);assert(vp.captures.has(1)&&vp.captures.has(2));
pointer('pointermove',1,100,150);pointer('pointermove',2,300,150);assert.equal(run('state.zoom'),2);assert.equal(vp.scrollLeft,400);assert.equal(vp.scrollTop,310);
pointer('pointerup',2,300,150);pointer('pointermove',1,150,160);assert.equal(vp.scrollLeft,350);assert.equal(vp.scrollTop,300);
pointer('pointerup',1,150,160);assert(!vp.classes.has('is-panning'));assert(!tap(0));assert(tap());
pointer('pointerdown',3,180,150);pointer('pointerup',3,180,150);assert(!tap());
pointer('pointerdown',4,180,150);pointer('pointermove',4,150,140);assert.equal(vp.scrollLeft,380);assert.equal(vp.scrollTop,310);pointer('pointercancel',4,150,140);assert(!vp.classes.has('is-panning'));
let prevented=false;vp.handlers.wheel({ctrlKey:false,deltaY:-100,clientX:200,clientY:150,preventDefault(){prevented=true}});assert(!prevented);assert.equal(run('state.zoom'),2);
vp.handlers.wheel({ctrlKey:true,deltaY:-1000,deltaMode:0,clientX:200,clientY:150,preventDefault(){prevented=true}});assert(prevented);assert.equal(run('state.zoom'),2.5);
click('zoom',{delta:'-0.15'});assert.equal(run('state.zoom'),2.35);
console.log('Árvore pessoal, pinça ancorada, arraste, limites, botões, touchpad e prevenção de cliques involuntários: OK.');
