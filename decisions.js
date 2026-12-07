'use strict';
// This module reads the already-authorized DevControl workspace. No telemetry or external requests.
const decisionDay = 86400000;
const decisionDate = value => {
  const s=String(value || '').slice(0,10);
  const t=/^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(s+'T00:00:00Z') : NaN;
  return Number.isFinite(t) && new Date(t).toISOString().slice(0,10)===s ? t : NaN;
};
const decisionMedian = values => {
  const a=values.filter(Number.isFinite).sort((x,y)=>x-y), i=Math.floor(a.length/2);
  return a.length ? (a[i]+a[Math.floor((a.length-1)/2)])/2 : null;
};
const decisionPriority={Urgente:3,Alta:2,Normal:1,Baixa:0};
function decisionModel(state, day, period, project='') {
  const end=decisionDate(day), start=end-(period-1)*decisionDay, before=start-period*decisionDay;
  const portfolio=state.projects.filter(p=>p.status!=='Arquivado');
  const scope=portfolio.filter(p=>!project||p.id===project);
  const ids=new Set(scope.map(p=>p.id));
  const scopeTasks=state.tasks.filter(t=>ids.has(t.project));
  const open=scopeTasks.filter(t=>t.stage!=='Implantado').sort((a,b)=>{
    const urgency=t=>(decisionDate(t.deadline)<end ? 10:0)+(decisionPriority[t.priority]||0);
    return urgency(b)-urgency(a)||(decisionDate(a.deadline)||Infinity)-(decisionDate(b.deadline)||Infinity);
  });
  const eventsByTask=new Map();
  for(const e of state.events) if (e.task && e.kind==='Solicitação' && Number.isFinite(decisionDate(e.date))) {
    const t=decisionDate(e.date);
    eventsByTask.set(e.task,Math.min(eventsByTask.get(e.task)??Infinity,t));
  }
  // Keep historic deliveries even after a card is reopened, but count a card once per window.
  const completions=new Map();
  const record=(task,project,date,proof, title)=>{
    const at=decisionDate(date);
    if (!ids.has(project)||!Number.isFinite(at)||at<before||at>end) return;
    const key=JSON.stringify([task,at]);
    const old=completions.get(key);
    completions.set(key,{task,project,date,at,proof:proof||old?.proof||'',title:title||old?.title||''});
  };
  const byTask=new Map(scopeTasks.map(t=>[t.id,t]));
  for(const e of state.events) if(e.kind==='Implantação'&&byTask.has(e.task)) {
    record(e.task,e.project,e.date,String(e.detail||'').split(' | Evidência: ')[1],e.title);
  }
  for(const t of scopeTasks) if(t.stage==='Implantado') record(t.id,t.project,t.done,t.proof,t.title);
  const factWindow=(a,b)=>{
    const unique=new Map();
    for(const r of [...completions.values()].filter(r=>r.at>=a&&r.at<=b).sort((x,y)=>y.at-x.at)){
      if(!unique.has(r.task)) unique.set(r.task,r);
    }
    return [...unique.values()];
  };
  const current=factWindow(start,end), prior=factWindow(before,start-decisionDay);
  const cycles=current.map(r=>{
    const d=eventsByTask.get(r.task);
    return Number.isFinite(d)&&d<=r.at ? (r.at-d)/decisionDay : NaN;
  }).filter(Number.isFinite);
  const latest=new Map();
  for(const c of state.checks) {
    const at=Date.parse(c.at);
    if(ids.has(c.project)&&Number.isFinite(at)&&(!latest.has(c.project)||at>Date.parse(latest.get(c.project).at))) latest.set(c.project,c);
  }
  const risks=[];
  const rows=scope.map(p=>{
    const tasks=open.filter(t=>t.project===p.id), overdue=tasks.filter(t=>decisionDate(t.deadline)<end);
    const live=latest.get(p.id);
    const grouped=/^geral\b/i.test(p.name||'')&&!p.url;
    if(!grouped && p.url) {
      if(live && ['Offline','Erro HTTP','Degradado'].includes(live.status)) risks.push({project:p.id,title:'Rever a disponibilidade pública',reason:live.status+' no último teste ('+String(live.at).slice(0,10).split('-').reverse().join('/')+').',page:'monitor',rank:3});
      else if(!live || live.status==='Inconclusivo' || (end-decisionDate(live.at))/decisionDay>7) risks.push({project:p.id,title:'Verificar o link público',reason:!live?'Sem verificação registrada.':live.status==='Inconclusivo'?'O último teste foi inconclusivo; isso não confirma queda.':'Sem checagem recente: o último teste tem mais de 7 dias.',page:'monitor',rank:1});
    }
    if(overdue.length) risks.push({project:p.id,title:'Replanejar '+overdue.length+' '+(overdue.length===1?'prazo vencido':'prazos vencidos'),reason:overdue[0].title,page:'tasks',rank:2});
    return {p, tasks, overdue, live, grouped, delivered:current.filter(r=>r.project===p.id).length, prior:prior.filter(r=>r.project===p.id).length, clients:state.clients.filter(c=>c.project===p.id&&c.status==='Ativo')};
  }).sort((a,b)=>b.overdue.length-a.overdue.length||b.delivered-a.delivered||b.tasks.length-a.tasks.length);
  const clientMap=new Map(state.clients.filter(c=>ids.has(c.project)).map(c=>[c.id,c]));
  const overdueCharges=state.charges.filter(c=>clientMap.has(c.client)&&c.status!=='Pago'&&decisionDate(c.due)<end);
  const paid=state.charges.filter(c=>clientMap.has(c.client)&&c.status==='Pago'&&decisionDate(c.paidDate)>=start&&decisionDate(c.paidDate)<=end);
  const ideas=scopeTasks.filter(t=>t.opportunity&&t.stage!=='Implantado');
  return {portfolio,rows,current,prior,cycles, median:decisionMedian(cycles),open, overdue:open.filter(t=>decisionDate(t.deadline)<end),risks:risks.sort((a,b)=>b.rank-a.rank),overdueCharges,paid,ideas, start,before,end};
}
const decisionPresets=[
  {id:'bella-pacotes',group:'bellaflow',type:'Melhoria',title:'Validar pacotes recorrentes no BellaFlow',why:'A Milena já pediu pacotes de sessões. Confirme primeiro o que já foi entregue e quais passos ainda dão trabalho.',next:'Revisar o cartão existente e acompanhar uma cliente marcando um pacote completo.',metric:'Tempo para montar um pacote e quantidade de ajustes manuais.'},
  {id:'barber-equipe',group:'appbarber',type:'Melhoria',title:'Validar a agenda da equipe no Kaio Cortes',why:'O Kaio relatou dificuldade para ver nomes de clientes na agenda da equipe; a correção precisa ser validada pelo usuário certo.',next:'Confirmar se a melhoria já existe no Kanban e testar com o perfil usado pelo Kaio.',metric:'Agendamentos identificados corretamente no roteiro de teste.'},
  {id:'lp-oferta',group:'batoni',type:'Lançamento',title:'Validar uma oferta de landing pages para serviços técnicos',why:'Você já tem projetos de elétrica, engenharia e climatização que podem virar uma oferta com escopo repetível. Isso ainda não comprova demanda.',next:'Comparar o escopo entregue e validar o interesse em 3 conversas antes de construir outra página.',metric:'Conversas qualificadas e pedidos de orçamento.'},
  {id:'acougue-piloto',group:'açougue',type:'Lançamento',title:'Testar um piloto de painel de preços para outro açougue',why:'O Painel de Preços das Gurias já dá um ponto de partida. Falta verificar se outra operação tem o mesmo problema e pagaria pela solução.',next:'Validar a dor e o preço com dois potenciais interessados antes de ampliar o produto.',metric:'Interesse confirmado, tempo de instalação e disposição a pagar.'}
];
const decisionScore = o => {
  if(!o || ![o.impact,o.confidence,o.effort].every(v=>[1,2,3,4,5].includes(Number(v)))) return null;
  return Math.round(100*Number(o.impact)*Number(o.confidence)/Number(o.effort))/100;
};
let decisionPeriod=30;
function decisionDateLabel(t){return fmt(new Date(t).toISOString().slice(0,10))}
function decisionMoney(a){return money(a.reduce((v,c)=>v+num(c.amount),0))}
function decisionGo(page,id=''){go(page);if(id&&['tasks','monitor','history'].includes(page)){projectFilter=id;render()}}
function decisionPreset(id){return decisionPresets.find(p=>p.id===id)}
function decisionOpenIdea(preset='',id=''){
  const old=by('tasks',id), seed=decisionPreset(preset);
  const o=old?.opportunity||seed||{};
  const fallback=S.projects.find(p=>p.id===projectFilter)||S.projects.find(p=>p.status!=='Arquivado'&&seed&&p.name.toLowerCase().includes(seed.group))||S.projects.find(p=>p.status!=='Arquivado'&&/^geral\b/i.test(p.name));
  const projects=S.projects.filter(p=>p.status!=='Arquivado'), d=document.getElementById('dlg');
  if(!projects.length){notify('Cadastre um sistema primeiro.');return}
  const select=(name,choices,current,placeholder)=>'<select name="'+name+'" required>'+ (placeholder?'<option value="">Selecione</option>':'')+choices.map(([v,l])=>'<option value="'+esc(v)+'" '+(String(current)===String(v)?'selected':'')+'>'+esc(l)+'</option>').join('')+'</select>';
  const area=(k,name,v)=>'<label class="dc-wide">'+name+'<textarea name="'+k+'" required maxlength="1600">'+esc(v)+'</textarea></label>';
  const scale=opts([1,2,3,4,5]);
  d.innerHTML='<header><h2>'+(old?'Editar oportunidade':'Registrar oportunidade')+'</h2></header><form id="decision-form"><div class="formgrid"><label class="dc-wide">Título<input name="title" required maxlength="120" value="'+esc(old?.title||o.title)+'"></label><label>Sistema existente'+select('project',opts(projects.map(p=>[p.id,p.name])),old?.project||fallback?.id,true)+'</label><label>Tipo'+select('type',opts(['Melhoria','Lançamento']),o.type||'Melhoria')+'</label>'+area('why','Sinal observado / hipótese',o.why)+area('next','Próximo passo para validar',o.next)+area('metric','Como medir o resultado',o.metric)+'<label>Impacto (1 baixo, 5 alto)'+select('impact',scale,o.impact,true)+'</label><label>Confiança (1 hipótese, 5 comprovado)'+select('confidence',scale,o.confidence,true)+'</label><label>Esforço (1 baixo, 5 alto)'+select('effort',scale,o.effort,true)+'</label></div><p class="dc-note">A ordem usa impacto × confiança ÷ esforço. A pontuação orienta a revisão; não estima vendas.</p><div class="row"><button type="button" onclick="document.getElementById(\'dlg\').close()">Cancelar</button><button class="primary" type="submit">'+(old?'Salvar':'Registrar no Kanban')+'</button></div></form>';
  d.showModal();
  document.getElementById('decision-form').onsubmit=e=>{
    e.preventDefault();
    if(!vaultKey)return;
    let {title,project,type,why,next,metric,impact,confidence,effort}=Object.fromEntries(new FormData(e.target));
    [title,why,next,metric]=[title,why,next,metric].map(v=>v.trim());
    const opportunity={type,why,next,metric,impact:+impact,confidence:+confidence,effort:+effort,source:seed?.id||o.source||''};
    if(!title||!why||!next||!metric||decisionScore(opportunity)===null){notify('Preencha todos os campos.');return}
    if(old&&old.project!==project){notify('Mantenha o sistema original para preservar o histórico.');return}
    if(S.tasks.some(t=>t.id!==old?.id&&t.project===project&&(String(t.title||'').trim().toLowerCase()===title.toLowerCase()||(opportunity.source&&t.opportunity?.source===opportunity.source)))){notify('Já existe um cartão para esta oportunidade.');return}
    const detail='Tipo: '+type+'\nSinal: '+why+'\nPróximo passo: '+next+'\nComo medir: '+metric;
    const item={...old,id:old?.id||uid(),project,title,detail,opportunity,stage:old?.stage||'Solicitado',priority:old?.priority||'Normal'};
    if(old) S.tasks=S.tasks.map(t=>t.id===id?item:t);
    else{S.tasks.push(item);addEvent(project,title,'Oportunidade registrada no Kanban','Solicitação',item.id)}
    d.close();commit();
  };
}
function decisionDelta(n,previous){return n===previous?'Sem variação vs. período anterior':(n>previous?'+':'')+(n-previous)+' vs. período anterior'}
function decisions(){
  const m=decisionModel(S,today(),decisionPeriod,projectFilter);
  const open=t=>btn('Ver no Kanban',"decisionGo('tasks','"+t.project+"')");
  const watch=(caption,html)=>'<section class="section card dc-panel"><h2>'+caption+'</h2>'+html+'</section>';
  const list=(items,show,message)=>items.length?items.map(show).join(''):empty(message);
  const row=(title,copy,action,tag='')=>'<div class="dc-row"><div>'+(tag?'<small class="dc-tag">'+esc(tag)+'</small>':'')+'<strong>'+esc(title)+'</strong><p>'+esc(copy)+'</p></div>'+(action||'')+'</div>';
  const paid=decisionMoney(m.paid);
  const opts=m.portfolio.map(p=>'<option value="'+esc(p.id)+'" '+(p.id===projectFilter?'selected':'')+'>'+esc(p.name)+'</option>').join('');
  const insight=m.risks[0];
  const presets=decisionPresets.filter(o=>m.rows.some(r=>r.p.name.toLowerCase().includes(o.group))&&!S.tasks.some(t=>t.opportunity?.source===o.id));
  const ideas=[...m.ideas].sort((a,b)=>(decisionScore(b.opportunity)??-1)-(decisionScore(a.opportunity)??-1));
  const periodText=decisionDateLabel(m.start)+' a '+decisionDateLabel(m.end)+' · anterior: '+decisionDateLabel(m.before)+' a '+decisionDateLabel(m.start-decisionDay);
  return '<section class="hero dc-hero"><span class="tag">SMART SISTEM / INTELIGÊNCIA DE PORTFÓLIO</span><h2>Central de Decisões</h2><p>O que avançou, o que pede ação e qual oportunidade merece ser testada.</p><div class="row">'+btn('＋ Nova oportunidade',"decisionOpenIdea()",'primary')+btn('Abrir Kanban',"go('tasks')")+'</div></section>'+
    '<div class="dc-filters"><label>Janela de análise<select onchange="decisionPeriod=Number(this.value);render()">'+[7,30,90].map(n=>'<option '+(decisionPeriod===n?'selected ':'')+'value="'+n+'">'+n+' dias</option>').join('')+'</select></label><label>Sistema<select onchange="projectFilter=this.value;render()"><option value="">Todos os sistemas</option>'+opts+'</select></label><small>'+periodText+'</small></div>'+
    '<div class="grid dc-metrics">'+metric('Cartões implantados',m.current.length,decisionDelta(m.current.length,m.prior.length))+metric('Prazo mediano de entrega',m.median===null?'Sem dados':m.median.toLocaleString('pt-BR')+' dias',m.cycles.length+' cartões com solicitação e implantação datadas')+metric('Prazos vencidos',m.overdue.length,m.open.length+' cartões abertos hoje')+metric('Recebido no período',paid,decisionMoney(m.overdueCharges)+' em cobranças vencidas hoje')+'</div>'+
    watch('Onde agir agora',(insight?list(m.risks.slice(0,6),r=>row(r.title,pname(r.project)+' · '+r.reason,btn(r.page==='monitor'?'Abrir monitoramento':'Abrir Kanban',"decisionGo('"+r.page+"','"+r.project+"')"),r.rank===3?'Disponibilidade':r.rank===2?'Entrega':'Checagem'),''):empty('Sem alertas por prazo ou monitoramento registrados neste recorte.'))+
    (m.overdueCharges.length?row('Revisar cobranças vencidas',m.overdueCharges.length+' lançamentos sem baixa. Confira antes de cobrar.',btn('Abrir financeiro',"go('finance')"),'Financeiro'):'')+
    (!m.risks.length&&m.open.length?row('Próxima tarefa','Prioridade '+m.open[0].priority+' · '+m.open[0].title,open(m.open[0]),'Kanban'):'')+
    '<p class="dc-note">Prazos, cobranças vencidas e monitoramento refletem a situação atual, não a janela selecionada.</p>')+
    watch('Evolução por projeto',list(m.rows.filter(r=>!r.grouped||r.tasks.length||r.delivered||r.prior),r=>{
      const status=r.live?r.live.status+' · '+fmt(r.live.at)+(m.end-decisionDate(r.live.at)>7*decisionDay?' (teste antigo)':''):r.p.url?'Sem checagem registrada':'Sem URL pública cadastrada';
      const finance=r.clients.length?r.clients.length+' clientes ativos · '+money(r.clients.reduce((a,c)=>a+num(c.monthly),0))+' recorrentes cadastrados':'Sem clientes ativos vinculados';
      return row(r.p.name,r.delivered+' implantados (antes: '+r.prior+') · '+r.tasks.length+' abertos · '+r.overdue.length+' vencidos. '+(r.grouped?'Agrupador operacional.':status+' · '+finance),btn('Ver Kanban',"decisionGo('tasks','"+r.p.id+"')"),r.grouped?'Operação':r.p.status);
    },'Sem projetos neste recorte.'))+
    watch('Oportunidades para validar', '<p class="dc-note">Hipóteses não são lançamentos aprovados. Ordene as registradas por impacto × confiança ÷ esforço.</p>'+list(ideas,t=>row(t.title,pname(t.project)+' · '+t.opportunity.next+' Mede: '+t.opportunity.metric,btn('Editar hipótese',"decisionOpenIdea('','"+t.id+"')")+' '+open(t),t.opportunity.type+' · '+(decisionScore(t.opportunity)??'sem nota')),'Nenhuma oportunidade priorizada ainda.')+
    list(presets,o=>row(o.title,o.why+' '+o.next,btn('Avaliar hipótese',"decisionOpenIdea('"+o.id+"')"),o.type+' · sugestão inicial'),'') )+
    watch('Entregas registradas',list(m.current.slice(0,8),r=>row(r.title,pname(r.project)+' · '+fmt(r.date),link(r.proof,'Ver evidência')||(r.proof?'<small>'+esc(r.proof)+'</small>':btn('Ver evolução',"decisionGo('history','"+r.project+"')")),'Implantado no DevControl'),'Nenhuma implantação datada nesse período.')+
      '<p class="dc-note">O painel usa Kanban, Evolução, Financeiro e Monitoramento. Cartões implantados não equivalem a deploys da Vercel. Testes de URL não medem uso, conversão, sincronização ou uptime contínuo.</p>');
}
if(typeof module==='object'&&module.exports) module.exports={decisionModel,decisionScore,decisionDate};
