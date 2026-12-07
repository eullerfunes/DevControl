const {test}=require('node:test');
const assert=require('node:assert/strict');
const {decisionModel,decisionScore,decisionDate}=require('../decisions.js');
const day='2026-12-07';
const state=()=>({
 projects:[{id:'a',name:'BellaFlow',status:'Ativo',url:'https://example.com'},{id:'b',name:'Kaio',status:'Ativo',url:'https://example.org'},{id:'c',name:'Arquivado',status:'Arquivado'}],
 tasks:[{id:'t',project:'a',title:'Atualizar agenda',stage:'Implantado',done:'2026-12-07',proof:'https://example.com/prova'},{id:'u',project:'a',title:'Melhoria vencida',stage:'Planejado',deadline:'2026-12-06',priority:'Alta'},{id:'v',project:'b',title:'Nova ideia',stage:'Solicitado',opportunity:{impact:5,confidence:3,effort:2}}],
 events:[{task:'t',project:'a',kind:'Solicitação',date:'2026-12-02'},{task:'t',project:'a',kind:'Implantação',date:'2026-12-07'},{task:'t',project:'a',kind:'Implantação',date:'2026-11-30',detail:'Em testes → Implantado | Evidência: release anterior'}],
 checks:[{project:'a',status:'Offline',at:'2026-12-06T10:00:00Z'},{project:'a',status:'Online',at:'2026-12-06T12:00:00Z'},{project:'b',status:'Inconclusivo',at:'2026-12-07T10:00:00Z'}],
 clients:[{id:'c1',project:'a',status:'Ativo',monthly:50},{id:'c2',project:'b',status:'Ativo',monthly:100}],
 charges:[{client:'c1',status:'Pago',paidDate:'2026-12-01',due:'2026-11-30',amount:50},{client:'c2',status:'Pendente',due:'2026-12-06',amount:100},{client:'c1',status:'Pendente',due:'',amount:50}]
});
test('comparação de janelas inclui os limites, usa datas registradas e não duplica a implantação',()=>{
 const m=decisionModel(state(),day,7);
 assert.equal(m.current.length,1); assert.equal(m.prior.length,1); assert.equal(m.median,5);
 assert.equal(m.current[0].proof,'https://example.com/prova');
});
test('reabertura mantém o registro histórico, mas conta como aberto hoje',()=>{
 const s=state(); s.tasks[0].stage='Em testes';s.tasks[0].done='';
 const m=decisionModel(s,day,7);
 assert.equal(m.current.length,1); assert.equal(m.open.length,3);
});
test('filtros se propagam para dados vinculados e monitoramento não inventa queda',()=>{
 const m=decisionModel(state(),day,7,'a');
 assert.equal(m.rows.length,1);assert.equal(m.paid.length,1);assert.equal(m.overdueCharges.length,0);assert.equal(m.overdue.length,1);
 assert.equal(m.risks.length,1);assert.equal(m.risks[0].page,'tasks');
 const b=decisionModel(state(),day,7,'b');assert.match(b.risks[0].reason,/não confirma queda/);
 assert.equal(b.overdueCharges.length,1);assert.equal(b.ideas.length,1);
});
test('sem histórico retorna ausência de medição e distingue zero dias',()=>{
 const s=state();s.events=[];
 assert.equal(decisionModel(s,day,7).median,null);
 s.events.push({task:'t',project:'a',kind:'Solicitação',date:day});
 assert.equal(decisionModel(s,day,7).median,0);
});
test('pontuação e dados inválidos',()=>{
 assert.equal(decisionScore({impact:5,confidence:4,effort:3}),6.67);
 assert.equal(decisionScore({impact:5,confidence:6,effort:0}),null);
 assert.ok(Number.isNaN(decisionDate('2026-02-30')));
});
