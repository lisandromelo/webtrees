'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),ctx={window:{addEventListener(){}},document:{querySelector:()=>null,addEventListener(){}},localStorage:{getItem:()=>null},location:{hash:''},navigator:{}};
vm.createContext(ctx);
vm.runInContext(['gedcom.js','data.js','app.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n').replace(/init\(\);\s*$/,''),ctx);
const run=s=>vm.runInContext(s,ctx);
const layout=(id,mode,partners)=>run('treeLayout('+JSON.stringify(id)+','+JSON.stringify(mode)+','+partners+')');
function geometry(lay){
 for(const n of lay.nodes){assert(n.x-69>=0);assert(n.x+69<=lay.width);assert(n.y>=0);assert(n.y+114<=lay.height)}
 const rows=new Map();
 for(const n of lay.nodes){if(!rows.has(n.y))rows.set(n.y,[]);rows.get(n.y).push(n)}
 for(const row of rows.values()){
  row.sort((a,b)=>a.x-b.x);
  for(let i=1;i<row.length;i++)assert(row[i].x-row[i-1].x>=138,'cards collide');
 }
 for(const [a,b] of lay.edges){
  const parent=a.y<b.y?a:b,child=a.y<b.y?b:a;
  assert(child.p.parents.includes(parent.p.id),'invented family connection');
  assert(lay.nodes.includes(a)&&lay.nodes.includes(b),'dangling edge');
 }
 for(const group of lay.couples)for(const card of group)assert(lay.nodes.includes(card),'dangling spouse');
 for(const f of lay.familyLinks||[]){
  assert(f.left>=0&&f.right<=lay.width);
  for(const child of f.children)assert(lay.nodes.includes(child));
  for(const parent of f.parents)assert(lay.nodes.includes(parent));
  for(const anchor of f.anchors){assert(anchor.x>=0&&anchor.x<=lay.width);assert(anchor.y>=0&&anchor.y<=lay.height)}
 }
}
function verify(id,partners){
 const upper=layout(id,'asc',partners),lower=layout(id,'desc',partners),both=layout(id,'both',partners);
 const reference=both.nodes.find(n=>n.p.id===id&&!n.partner);
 assert(reference,'reference exists');
 assert.equal(both.nodes.filter(n=>n.p.id===id&&!n.partner).length,1);
 assert.equal(both.nodes.filter(n=>n.rootPartner).length,lower.nodes.filter(n=>n.rootPartner).length);
 assert.equal(both.primaryCount,upper.primaryCount+lower.primaryCount-1);
 assert.equal(both.nodes.length,upper.nodes.length+lower.nodes.length-1-upper.nodes.filter(n=>n.rootPartner).length);
 assert.equal(both.simpleEdges.length,upper.edges.length+(lower.familyLinks?0:lower.edges.length));
 assert.equal(both.familyLinks.length,lower.familyLinks?.length||0);
 assert.equal(both.edges.length,upper.edges.length+lower.edges.length);
 for(const edge of both.simpleEdges){
  assert(edge.some(n=>n.y!==reference.y));
  assert(edge.every(n=>n.y<=reference.y)||edge.every(n=>n.y>=reference.y));
 }
 for(const n of both.nodes){
  if(n===reference||n.rootPartner)assert.equal(n.y,reference.y);
  else assert.notEqual(n.y,reference.y);
 }
 for(const n of upper.nodes.filter(n=>!n.partner&&n.depth>0))assert(both.nodes.some(b=>b.p.id===n.p.id&&b.y<reference.y));
 for(const n of lower.nodes.filter(n=>!n.partner&&n.depth>0))assert(both.nodes.some(b=>b.p.id===n.p.id&&b.y>reference.y));
 geometry(both);
 if(!partners)assert(!both.nodes.some(n=>n.partner));
 return {both,reference};
}
run('people=demoData.persons');
for(const id of run('people.map(p=>p.id)'))for(const partners of [true,false])verify(id,partners);
const demo=verify('c1',true);
assert(demo.both.unionOffset.y>0);
assert(demo.both.nodes.some(n=>n.p.id==='a1'&&n.y<demo.reference.y));
assert(demo.both.nodes.some(n=>n.p.id==='d1'&&n.y>demo.reference.y));
// Real-format family units: multiple partners belong to different branches;
// a person from a union's unrelated family must not enter the descent.
ctx.fixture=`0 HEAD
1 CHAR UTF-8
0 @P@ INDI
1 NAME Referência /Exemplo/
0 @G1@ INDI
1 NAME Pai /Exemplo/
0 @G2@ INDI
1 NAME Mãe /Exemplo/
0 @GG@ INDI
1 NAME Avô /Exemplo/
0 @S1@ INDI
1 NAME Parceira A /Exemplo/
0 @S2@ INDI
1 NAME Parceira B /Exemplo/
0 @C1@ INDI
1 NAME Filha A /Exemplo/
0 @C2@ INDI
1 NAME Filho B /Exemplo/
0 @C3@ INDI
1 NAME Filha sem outro genitor /Exemplo/
0 @U@ INDI
1 NAME Outro filho /Exemplo/
0 @F0@ FAM
1 HUSB @GG@
1 CHIL @G1@
0 @F1@ FAM
1 HUSB @G1@
1 WIFE @G2@
1 CHIL @P@
0 @F2@ FAM
1 HUSB @P@
1 WIFE @S1@
1 CHIL @C1@
0 @F3@ FAM
1 HUSB @P@
1 WIFE @S2@
1 CHIL @C2@
0 @F4@ FAM
1 HUSB @P@
1 CHIL @C3@
0 @F5@ FAM
1 WIFE @S1@
1 CHIL @U@
0 TRLR`;
run('people=Gedcom.parse(fixture).persons;state.treeId=people.find(p=>p.name==="Referência Exemplo").id;state.treeMode="both";state.treeSpouses=true');
const id=run('state.treeId'),{both,reference}=verify(id,true);
assert.equal(both.familyLinks.length,3);
assert.equal(both.familyLinks.filter(f=>f.parents.includes(reference)).length,3);
assert(!both.nodes.some(n=>n.p.name==='Outro filho Exemplo'));
for(const f of both.familyLinks)for(const c of f.children)for(const p of f.parents)assert(c.p.parents.includes(p.p.id));
for(const f of both.familyLinks)assert(f.parents.every(p=>p.y===reference.y)&&f.children.every(c=>c.y>reference.y));
const html=run('treeView()');
assert.match(html,/data-mode="both"[^>]*aria-pressed="true">Ambos/);
assert.match(html,/Ampulheta · Referência/);
assert.equal((html.match(/id="tree-focus"/g)||[]).length,1);
assert.match(html,new RegExp('transform="translate\\('+both.unionOffset.x+' '+both.unionOffset.y+'\\)"'));
assert.match(html,/tree-family-junction/);
assert.match(html,/Ascendentes acima · Descendentes abaixo/);
verify(id,false);
// Layout budget: do not render two full trees when one is very large.
ctx.wide=[{id:'p',name:'P',parents:['a'],spouses:[]},{id:'a',name:'A',parents:[],spouses:[]},...Array.from({length:1600},(_,i)=>({id:'c'+i,name:'C'+i,parents:['p'],spouses:[]}))];
run('people=wide');
const capped=layout('p','both',false);
assert(capped.truncated);
assert(capped.nodes.length<=1500);
assert(capped.nodes.some(n=>n.p.id==='a'));
geometry(capped);
console.log('Ampulheta: alinhamento, cartão central único, cônjuges, ascendência, descendência, uniões GEDCOM, isolamento de ramos, limites e geometria: OK.');
