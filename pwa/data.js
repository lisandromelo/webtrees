// Conjunto demonstrativo, deliberadamente fictício.
// Substituir este adaptador por uma API autorizada do webtrees.
const demoData = {
 persons: [
 {id:'a1',name:'Antônio Melo',gender:'M',birth:1931,death:2014,gen:1,parents:[],spouse:'a2',bio:'Figura de referência desta árvore fictícia. Gostava de reunir a família nos fins de semana.'},
 {id:'a2',name:'Rosa Melo',gender:'F',birth:1935,death:2020,gen:1,parents:[],spouse:'a1',bio:'Cultivava um jardim e guardava histórias que contava aos netos.'},
 {id:'b1',name:'Carlos Melo',gender:'M',birth:1958,gen:2,parents:['a1','a2'],spouse:'b4',bio:'O primeiro filho de Antônio e Rosa.'},
 {id:'b2',name:'Helena Melo',gender:'F',birth:1961,gen:2,parents:['a1','a2'],spouse:'b5'},
 {id:'b3',name:'Paulo Melo',gender:'M',birth:1966,gen:2,parents:['a1','a2'],spouse:'b6'},
 {id:'b4',name:'Teresa Melo',gender:'F',birth:1960,gen:2,parents:[],spouse:'b1'},
 {id:'b5',name:'Roberto Silva',gender:'M',birth:1959,gen:2,parents:[],spouse:'b2'},
 {id:'b6',name:'Lúcia Melo',gender:'F',birth:1967,gen:2,parents:[],spouse:'b3'},
 {id:'c1',name:'Rafael Melo',gender:'M',birth:1985,gen:3,parents:['b1','b4'],spouse:'c7'},
 {id:'c2',name:'Mariana Melo',gender:'F',birth:1988,gen:3,parents:['b1','b4']},
 {id:'c3',name:'Camila Silva',gender:'F',birth:1987,gen:3,parents:['b2','b5'],spouse:'c8'},
 {id:'c4',name:'Lucas Silva',gender:'M',birth:1992,gen:3,parents:['b2','b5']},
 {id:'c5',name:'André Melo',gender:'M',birth:1995,gen:3,parents:['b3','b6']},
 {id:'c6',name:'Isabela Melo',gender:'F',birth:1999,gen:3,parents:['b3','b6']},
 {id:'c7',name:'Juliana Melo',gender:'F',birth:1987,gen:3,parents:[],spouse:'c1'},
 {id:'c8',name:'Eduardo Rocha',gender:'M',birth:1986,gen:3,parents:[],spouse:'c3'},
 {id:'d1',name:'Miguel Melo',gender:'M',birth:2013,gen:4,parents:['c1','c7']},
 {id:'d2',name:'Sofia Melo',gender:'F',birth:2017,gen:4,parents:['c1','c7']},
 {id:'d3',name:'Clara Rocha',gender:'F',birth:2015,gen:4,parents:['c3','c8']},
 {id:'d4',name:'Pedro Rocha',gender:'M',birth:2019,gen:4,parents:['c3','c8']}
 ],
 memories:[{id:'m1',title:'Uma família, muitas histórias',year:'Década de 1970',kind:'Fotografia ilustrativa',description:'Cena fictícia de um encontro familiar no interior. Este espaço receberá as fotografias e as lembranças reais da família.',image:'assets/family.jpg'}],
 quiz:[
 {q:'Quem é o pai de Carlos, Helena e Paulo?',options:['Roberto Silva','Antônio Melo','Rafael Melo','Paulo Melo'],correct:1,explanation:'Antônio e Rosa são o casal da primeira geração.'},
 {q:'Qual é o parentesco entre Rafael e Mariana?',options:['Primos','Tio e sobrinha','Irmãos','Pai e filha'],correct:2,explanation:'Os dois são filhos de Carlos e Teresa.'},
 {q:'Camila é filha de quem?',options:['Helena e Roberto','Carlos e Teresa','Paulo e Lúcia','Antônio e Rosa'],correct:0,explanation:'Helena e Roberto formam um dos núcleos da segunda geração.'},
 {q:'Miguel pertence a qual geração?',options:['Primeira','Segunda','Terceira','Quarta'],correct:3,explanation:'Miguel é bisneto de Antônio e Rosa.'},
 {q:'Quem são os avós paternos de Sofia?',options:['Paulo e Lúcia','Carlos e Teresa','Helena e Roberto','Antônio e Rosa'],correct:1,explanation:'Sofia é filha de Rafael, que é filho de Carlos e Teresa.'}
 ]
};
const Genealogy = {
 async listPeople(){return demoData.persons;},
 async listMemories(){return demoData.memories;},
 async listQuiz(){return demoData.quiz;}
};
