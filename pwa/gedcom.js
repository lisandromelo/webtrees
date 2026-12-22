'use strict';
// Read-only GEDCOM projection. Only the trusted live connector may supply opaque photo tokens.
const Gedcom = (() => {
  const LIMIT = 20 * 1024 * 1024;
  const unique = list => [...new Set(list)];
  const plain = text => String(text || '').replace(/\//g,'').replace(/\s+/g,' ').trim().slice(0,220);
  const knownYear = text => { const matches = String(text || '').match(/\b\d{4}\b/g); return matches?.length === 1 ? Number(matches[0]) : null; };
  const privateRecord = record => record.lines.some(l=>l.level===1 && l.tag==='RESN' && /privacy|confidential/i.test(l.value));
  const privateFact = (lines,i) => { for(let j=i+1;j<lines.length&&lines[j].level>lines[i].level;j++) if(lines[j].tag==='RESN'&&/privacy|confidential/i.test(lines[j].value)) return true; return false; };
  function decode(buffer) {
    if(buffer.byteLength>LIMIT) throw Error('O arquivo excede 20 MB. Exporte apenas a árvore necessária.');
    const b=new Uint8Array(buffer);
    if(b[0]===0xff&&b[1]===0xfe)return new TextDecoder('utf-16le').decode(b);
    if(b[0]===0xfe&&b[1]===0xff)return new TextDecoder('utf-16be').decode(b);
    const header=new TextDecoder('windows-1252').decode(b.slice(0,4096));
    if(/\n1 CHAR ANSEL\b/.test(header))throw Error('Exporte novamente selecionando codificação UTF-8.');
    if(/\n1 CHAR ANSI\b/.test(header))return new TextDecoder('windows-1252').decode(b);
    try{return new TextDecoder('utf-8',{fatal:true}).decode(b)}catch{throw Error('Codificação não reconhecida. Exporte novamente como UTF-8.')}
  }
  function parse(text, allowPhotoTokens=false) {
    const records=[], rootRefs=[]; let current=null, header=false, trailer=false, recordTag='';
    for(const line of text.replace(/^\uFEFF/,'').split(/\r\n|\n|\r/)) {
      const m=line.match(/^(\d+) (?:@([^@\s]+)@ )?([A-Za-z0-9_]+)(?: (.*))?$/);
      if(!m)continue;
      const l={level:Number(m[1]),xref:m[2]||null,tag:m[3].toUpperCase(),value:m[4]||''};
      if(l.level===0){
        recordTag=l.tag;
        if(l.tag==='HEAD')header=true;
        if(l.tag==='TRLR')trailer=true;
        current=(l.xref&&['INDI','FAM'].includes(l.tag))?{xref:l.xref,type:l.tag,lines:[]}:null;
        if(current)records.push(current);
      }else if(current)current.lines.push(l);else if(recordTag==='HEAD'&&l.level===1&&l.tag==='_MELO_ROOT'){const root=l.value.match(/^@([^@]+)@$/)?.[1];if(root)rootRefs.push(root);}
    }
    if(!header||!trailer)throw Error('GEDCOM inválido ou incompleto: faltam HEAD/TRLR.');
    const map=new Map(), persons=[], seen=new Set();let excluded=0;
    for(const r of records.filter(r=>r.type==='INDI')){
      if(seen.has(r.xref))throw Error('O arquivo contém identificadores de pessoa duplicados.');
      seen.add(r.xref);
      if(privateRecord(r)){excluded++;continue}
      const nameLine=r.lines.findIndex((l,i)=>l.level===1&&l.tag==='NAME'&&!privateFact(r.lines,i));
      const name=nameLine>=0?plain(r.lines[nameLine].value):'';
      if(!name||/^(private|privad[oa]|privacy|confidential|desconhecid[oa]|unknown|restrit[oa])$/i.test(name)){excluded++;continue}
      const eventYear=tag=>{
        let index=r.lines.findIndex((l,i)=>l.level===1&&l.tag===tag&&!privateFact(r.lines,i));
        if(index<0)return null;
        for(let i=index+1;i<r.lines.length&&r.lines[i].level>1;i++)if(r.lines[i].level===2&&r.lines[i].tag==='DATE'&&!privateFact(r.lines,i))return knownYear(r.lines[i].value);
        return null;
      };
      const death=eventYear('DEAT');
      const deceased=r.lines.some((l,i)=>l.level===1&&l.tag==='DEAT'&&!privateFact(r.lines,i)&&(l.value==='Y'||r.lines[i+1]?.level>1));
      // Minimize disclosure: years of people not explicitly marked deceased are not projected.
      const p={id:'g'+(persons.length+1),name,gender:r.lines.find(l=>l.level===1&&l.tag==='SEX')?.value==='F'?'F':r.lines.find(l=>l.level===1&&l.tag==='SEX')?.value==='M'?'M':'U',birth:deceased?eventYear('BIRT'):null,death:deceased?death:null,deceased,parents:[],spouses:[],familyUnits:[],gen:1};
      if(allowPhotoTokens){
        p.photoTokens=[];p.photoGroups={};
        for(let i=0;i<r.lines.length&&p.photoTokens.length<100;i++){
          const l=r.lines[i];
          if(l.level!==1||l.tag!=='_MELO_PHOTO'||privateFact(r.lines,i)||!/^[a-f0-9]{64}$/.test(l.value)||p.photoTokens.includes(l.value))continue;
          p.photoTokens.push(l.value);
          // Additional opaque metadata is accepted only from the trusted live
          // connector. Older connectors still return the original photo token.
          for(let j=i+1;j<r.lines.length&&r.lines[j].level>1;j++){
            const g=r.lines[j];
            if(g.level===2&&g.tag==='_MELO_GROUP'&&/^[a-f0-9]{64}$/.test(g.value)&&!privateFact(r.lines,j)){
              p.photoGroups[l.value]=g.value;break;
            }
          }
        }
      }
      map.set(r.xref,p);persons.push(p);
    }
    if(!persons.length)throw Error('Nenhuma pessoa visível encontrada. Confira as opções de privacidade da exportação.');
    if(persons.length>20000)throw Error('O arquivo contém mais de 20.000 pessoas. Exporte um ramo menor para este teste.');
    let families=0;
    for(const r of records.filter(r=>r.type==='FAM'&&!privateRecord(r))){
      const links=tag=>r.lines.filter((l,i)=>l.level===1&&l.tag===tag&&!privateFact(r.lines,i)).map(l=>map.get(l.value.match(/^@([^@]+)@$/)?.[1])).filter(Boolean);
      const parents=unique([...links('HUSB'),...links('WIFE')]);const kids=unique(links('CHIL'));
      if(parents.length||kids.length)families++;
      for(const p of parents){
        const partners=parents.filter(other=>other!==p).map(other=>other.id);
        p.spouses.push(...partners);
        // Preserve the original visible family record. Flattened parent lists
        // cannot describe separate unions, particularly when a person appears
        // in more than one family.
        const familyChildren=kids.filter(k=>k!==p).map(k=>k.id);
        if(partners.length||familyChildren.length)p.familyUnits.push({partners,children:familyChildren});
      }
      for(const k of kids)for(const p of parents)if(k!==p)k.parents.push(p.id);
    }
    for(const p of persons){p.parents=unique(p.parents);p.spouses=unique(p.spouses)}
    return {persons,families,excluded,roots:rootRefs.map(x=>map.get(x)?.id).filter(Boolean)};
  }
  function index(people) {
    const byId=new Map(people.map(p=>[p.id,p])),children=new Map();
    for(const p of people)for(const id of p.parents){if(!children.has(id))children.set(id,[]);children.get(id).push(p.id)}
    return {byId,children};
  }
  function descendants(root,people) {
    const {children}=index(people),depth=new Map([[root,1]]),q=[root];for(let i=0;i<q.length;i++)for(const id of children.get(q[i])||[])if(!depth.has(id)){depth.set(id,depth.get(q[i])+1);q.push(id)}
    return depth;
  }
  function scope(data,root,mode) {
    const {byId,children}=index(data.persons);
    if(!byId.has(root))throw Error('Selecione um familiar de referência.');
    const direct=descendants(root,data.persons),levels=new Map(direct),queue=[...direct.keys()];
    for(const id of direct.keys())for(const s of byId.get(id).spouses)if(!levels.has(s)){levels.set(s,direct.get(id));queue.push(s)}
    if(mode==='all'){
      // Extend relative generation levels across visible parent, child and spouse links.
      // Do not fabricate a level for a disconnected family.
      for(let i=0;i<queue.length;i++){
        const id=queue[i],p=byId.get(id),g=levels.get(id);
        for(const [next,value] of [...p.parents.map(x=>[x,g-1]),...(children.get(id)||[]).map(x=>[x,g+1]),...p.spouses.map(x=>[x,g])])if(!levels.has(next)){levels.set(next,value);queue.push(next)}
      }
      const min=Math.min(...levels.values());if(min<1)for(const [id,g] of levels)levels.set(id,g-min+1);
    }
    const wanted=mode==='all'?new Set(byId.keys()):new Set(levels.keys());
    const people=data.persons.filter(p=>wanted.has(p.id)).map(p=>({...p,gen:levels.get(p.id)??null,parents:p.parents.filter(x=>wanted.has(x)),spouses:p.spouses.filter(x=>wanted.has(x)),familyUnits:p.familyUnits?.map(f=>({partners:f.partners.filter(x=>wanted.has(x)),children:f.children.filter(x=>wanted.has(x))})).filter(f=>f.partners.length||f.children.length)}));
    return {people,root,mode,excluded:data.excluded};
  }
  function coupleScope(data){
    if(data.roots?.length!==2||data.roots[0]===data.roots[1])throw Error('A conexão não retornou as duas referências configuradas.');
    const {byId,children}=index(data.persons);
    if(!data.roots.every(id=>byId.has(id)))throw Error('Referências não encontradas.');
    const levels=new Map(data.roots.map(id=>[id,1])),q=[...data.roots];
    for(let i=0;i<q.length;i++){
      const id=q[i],p=byId.get(id),g=levels.get(id);
      for(const [next,value] of [...p.parents.map(x=>[x,g-1]),...(children.get(id)||[]).map(x=>[x,g+1]),...p.spouses.map(x=>[x,g])])if(!levels.has(next)){levels.set(next,value);q.push(next)}
    }
    return {people:data.persons.map(p=>({...p,gen:levels.has(p.id)?(levels.get(p.id)<=0?levels.get(p.id)-1:levels.get(p.id)):null})),root:data.roots[0],roots:data.roots,mode:'couple'};
  }
  return {decode,parse,scope,coupleScope,descendants,index,LIMIT};
})();
