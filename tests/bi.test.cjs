const {test}=require('node:test');
const assert=require('node:assert/strict');
const {biModel,biDate,biCents}=require('../bi.js');
const today='2026-12-08';
const sample=()=>({
 projects:[{id:'a',name:'BellaFlow',status:'Ativo',url:'https://example.com'},{id:'b',name:'Outro',status:'Ativo',url:'https://example.org'},{id:'c',name:'Antigo',status:'Arquivado',url:'https://example.net'}],
 clients:[{id:'1',project:'a',name:'Ativa',status:'Ativo',monthly:'50.03'},{id:'2',project:'a',status:'Ativo',monthly:'0'},{id:'3',project:'b',status:'Em negociação',monthly:130},{id:'4',project:'c',status:'Ativo',monthly:900}],
 charges:[
  {client:'1',due:'2026-12-03',paidDate:'2026-12-06',status:'Pago',amount:'50.03'},
  {client:'1',due:'2026-12-01',paidDate:'2026-11-29',status:'Pago',amount:30},
  {client:'1',due:'2026-12-03',status:'Pendente',amount:100},
  {client:'1',due:'2026-12-07',status:'Pago',amount:51},
  {client:'3',due:'2027-01-06',status:'Pendente',amount:150},
  {client:'3',due:'2027-01-07',status:'Pendente',amount:200},
  {client:'4',due:'2026-12-07',status:'Pendente',amount:500},
  {client:'missing',due:'2026-12-07',status:'Pendente',amount:300}
 ],
 tasks:[{id:'ta',project:'a',stage:'Implantado',done:'2026-12-08'},{id:'tb',project:'a',stage:'Em testes',deadline:'2026-12-06'},{id:'tc',project:'b',stage:'Solicitado',deadline:'2026-12-08',opportunity:{impact:4,confidence:5,effort:2}}],
 events:[{task:'ta',project:'a',kind:'Solicitação',date:'2026-12-05'},{task:'tb',project:'a',kind:'Solicitação',date:'2026-12-03'},{task:'tc',project:'b',kind:'Solicitação',date:'2026-12-08'}],
 checks:[{project:'a',status:'Offline',at:'2026-12-06T12:00:00Z'},{project:'a',status:'Online',at:'2026-12-07T18:00:00Z',latency:90},{project:'b',status:'Offline',at:'2026-11-24T12:00:00Z'}]
});
test('contratos ativos, pipeline, recebimento, aberto e vencidos não se misturam',()=>{
 const m=biModel(sample(),today,7);
 assert.equal(m.monthly,5003);assert.equal(m.negotiatedMonthly,13000);
 assert.equal(m.activeNoFee.length,1);assert.equal(m.receipts.length,1);
 assert.equal(m.late.length,1);assert.equal(m.upcoming.length,1);
 assert.equal(m.prevCash,3000);assert.equal(m.due.length,3);
 assert.equal(m.dueSettled.length,1);assert.equal(m.dueOnTime.length,0);
 assert.ok(m.gaps.find(x=>x.to==='finance'&&x.n===1));
});
test('o filtro do projeto atravessa clientes, cobranças, tarefas, oportunidades e infraestrutura',()=>{
 const m=biModel(sample(),today,7,'a');
 assert.equal(m.projects.length,1);assert.equal(m.clients.length,2);assert.equal(m.negotiating.length,0);
 assert.equal(m.upcoming.length,0);assert.equal(m.delayed.length,1);assert.equal(m.ideas.length,0);
 assert.equal(m.wip.length,1);assert.equal(m.decision.median,3);
 assert.equal(m.perProject[0].cash,5003);
});
test('checagem antiga e checagem supersedida não viram alerta atual',()=>{
 const m=biModel(sample(),today,30);
 assert.equal(m.publicProjects.length,2);assert.equal(m.fresh.length,1);
 assert.equal(m.incidents.length,0);assert.equal(m.incidentChecks.length,2);
 assert.equal(m.latest.get('a').status,'Online');
});
test('janelas são contínuas e charts somam os mesmos valores dos indicadores',()=>{
 for(const n of [7,30,90]){
  const m=biModel(sample(),today,n);
  assert.equal(m.buckets[0].start,m.start);assert.equal(m.buckets.at(-1).end,m.end);
  assert.equal(m.buckets.reduce((s,v)=>s+v.paid,0),m.receipts.reduce((s,v)=>s+biCents(v.amount),0));
  assert.equal(m.buckets.reduce((s,v)=>s+v.delivered,0),m.decision.current.length);
 }
 assert.ok(Number.isNaN(biDate('2026-11-31')));
});
