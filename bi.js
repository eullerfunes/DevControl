'use strict';
// DevControl BI: reads the signed-in workspace only; no synthetic production metrics.
const biDay=86400000;
const biDecision=typeof module==='object'&&module.exports?require('./decisions.js'):{decisionModel,decisionScore};
function biDate(value){
  const v=String(value||'').slice(0,10), n=/^\d{4}-\d{2}-\d{2}$/.test(v)?Date.parse(v+'T00:00:00Z'):NaN;
  return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===v?n:NaN;
}
const biCents=n=>{const v=Number(n);return Number.isFinite(v)&&v>0?Math.round(v*100):0};
const biSum=(rows,key)=>rows.reduce((a,r)=>a+biCents(r[key]),0);
const biIn=(value,lo,hi)=>{const d=biDate(value);return d>=lo&&d<=hi};
const biGroup=(rows,key)=>{const m=new Map();for(const r of rows){const k=key(r);if(!m.has(k))m.set(k,[]);m.get(k).push(r)}return m};
function biMedian(a){const x=[...a].sort((p,q)=>p-q);return x.length?(x[Math.floor(x.length/2)]+x[Math.floor((x.length-1)/2)])/2:null}
function biModel(state, today, days=30, project=''){
  const end=biDate(today), start=end-(days-1)*biDay, prior=start-days*biDay;
  const allProjects=state.projects.filter(p=>p.status!=='Arquivado'), projects=allProjects.filter(p=>!project||p.id===project);
  const ids=new Set(projects.map(p=>p.id));
  const scoped=k=>state[k].filter(r=>ids.has(r.project));
  const clients=scoped('clients'), tasks=scoped('tasks'), events=scoped('events'), checks=scoped('checks');
  const byClient=new Map(clients.map(c=>[c.id,c]));
  const charges=state.charges.filter(c=>byClient.has(c.client)), paid=charges.filter(c=>c.status==='Pago'), unpaid=charges.filter(c=>c.status!=='Pago');
  const prevCash=biSum(paid.filter(c=>biIn(c.paidDate,prior,start-biDay)),'amount');
  const receipts=paid.filter(c=>biIn(c.paidDate,start,end)), due=charges.filter(c=>biIn(c.due,start,end));
  const dueSettled=due.filter(c=>c.status==='Pago'&&biDate(c.paidDate)<=end), dueOnTime=dueSettled.filter(c=>biDate(c.paidDate)<=biDate(c.due));
  const late=unpaid.filter(c=>biDate(c.due)<end).sort((a,b)=>biDate(a.due)-biDate(b.due));
  const upcoming=unpaid.filter(c=>biIn(c.due,end,end+29*biDay)).sort((a,b)=>biDate(a.due)-biDate(b.due));
  const active=clients.filter(c=>c.status==='Ativo'), commercial=clients.filter(c=>['Em negociação','Em implantação'].includes(c.status)), negotiating=commercial.filter(c=>c.status==='Em negociação');
  const monthly=biSum(active,'monthly');
  const negotiatedMonthly=biSum(negotiating,'monthly');
  const running=tasks.filter(t=>t.stage!=='Implantado');
  const wip=running.filter(t=>['Em desenvolvimento','Em testes'].includes(t.stage));
  const delayed=running.filter(t=>biDate(t.deadline)<end);
  const nextDeadline=running.filter(t=>biIn(t.deadline,end,end+6*biDay)).sort((a,b)=>biDate(a.deadline)-biDate(b.deadline));
  const decision=biDecision.decisionModel(state,today,days,project);
  const openedDates=new Map();
  for (const e of events) if(e.kind==='Solicitação'&&e.task&&Number.isFinite(biDate(e.date))) openedDates.set(e.task,Math.min(openedDates.get(e.task)??Infinity,biDate(e.date)));
  const ages=running.flatMap(t=>{const date=openedDates.get(t.id);return Number.isFinite(date)&&date<=end?[(end-date)/biDay]:[]});
  const checked=checks.filter(c=>Number.isFinite(Date.parse(c.at))).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  const latest=new Map();
  for(const c of checked) if(!latest.has(c.project)) latest.set(c.project,c);
  const publicProjects=projects.filter(p=>{try{const u=new URL(p.url);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password}catch{return false}});
  const fresh=publicProjects.filter(p=>biIn(latest.get(p.id)?.at,end-7*biDay,end));
  const incidents=fresh.filter(p=>['Offline','Erro HTTP','Degradado'].includes(latest.get(p.id)?.status));
  const checkedIn=checked.filter(c=>biIn(c.at,start,end));
  const incidentChecks=checkedIn.filter(c=>['Offline','Erro HTTP','Degradado'].includes(c.status));
  const groups=biGroup(clients,c=>c.project), taskGroups=biGroup(running,t=>t.project), doneGroups=biGroup(decision.current,t=>t.project), cashGroups=biGroup(receipts,c=>byClient.get(c.client).project);
  const perProject=projects.map(p=>({p, clients:(groups.get(p.id)||[]).filter(c=>c.status==='Ativo').length, mrr:biSum((groups.get(p.id)||[]).filter(c=>c.status==='Ativo'),'monthly'), cash:biSum(cashGroups.get(p.id)||[],'amount'), backlog:(taskGroups.get(p.id)||[]).length, delivered:(doneGroups.get(p.id)||[]).length, check:latest.get(p.id)})).sort((a,b)=>b.mrr-a.mrr||b.cash-a.cash||b.backlog-a.backlog);
  const ranked=active.filter(c=>biCents(c.monthly)>0).sort((a,b)=>biCents(b.monthly)-biCents(a.monthly));
  const dated=events.filter(e=>biIn(e.date,start,end)).sort((a,b)=>biDate(b.date)-biDate(a.date));
  const opened=dated.filter(e=>e.kind==='Solicitação'&&e.task);
  const newTasks=new Set(opened.map(e=>e.task)).size;
  const ideas=running.filter(t=>t.opportunity).sort((a,b)=>(biDecision.decisionScore(b.opportunity)??-1)-(biDecision.decisionScore(a.opportunity)??-1));
  const segments=days===7?7:days===90?9:6, span=days/segments;
  const buckets=Array.from({length:segments},(_,i)=>{
    const a=start+i*span*biDay,b=a+(span-1)*biDay;
    return {start:a,end:b,paid:biSum(receipts.filter(c=>biIn(c.paidDate,a,b)),'amount'),due:biSum(due.filter(c=>biIn(c.due,a,b)),'amount'),delivered:decision.current.filter(t=>t.at>=a&&t.at<=b).length,opened:new Set(opened.filter(e=>biIn(e.date,a,b)).map(e=>e.task)).size};
  });
  const activeNoFee=active.filter(c=>biCents(c.monthly)===0);
  const missedURL=projects.filter(p=>!publicProjects.includes(p)&&!(/^geral\b/i.test(p.name)&&!p.url));
  const gaps=[
    {name:'Tarefas sem prazo',n:running.filter(t=>!Number.isFinite(biDate(t.deadline))).length,to:'tasks',text:'Defina prazo quando houver compromisso de entrega.'},
    {name:'Pagas sem data de baixa',n:paid.filter(c=>!Number.isFinite(biDate(c.paidDate))).length,to:'finance',text:'Essas baixas não entram na curva de caixa.'},
    {name:'Projetos sem URL pública',n:missedURL.length,to:'projects',text:'Inclua somente links públicos válidos.'},
    {name:'URLs sem teste recente',n:publicProjects.length-fresh.length,to:'monitor',text:'Sem teste em até 7 dias: o estado atual é desconhecido.'},
    {name:'Contratos ativos sem mensalidade',n:activeNoFee.length,to:'clients',text:'A lista inclui isenções e projetos avulsos. Não presume erro ou cobrança.'}
  ];
  return {start,end,prior,projects,allProjects,clients,active,commercial,negotiating,negotiatedMonthly,monthly,ranked,activeNoFee,charges,receipts,due,dueSettled,dueOnTime,late,upcoming,prevCash,running,delayed,wip,nextDeadline,ages,decision,latest,publicProjects,fresh,incidents,checkedIn,incidentChecks,perProject,dated,buckets,newTasks,ideas,gaps};
}
const biSections=[['overview','Visão geral'],['systems','Sistemas'],['customers','Clientes'],['delivery','Kanban'],['cash','Financeiro'],['evolution','Evolução'],['health','Monitoramento'],['growth','Oportunidades'],['quality','Qualidade']];
let biTab='overview',biPeriod=30,biProject='';
const biMoney=c=>money(c/100);
const biCount=(n,one,many)=>n+' '+(n===1?one:many);
const biPct=(a,b)=>b?Math.round(a/b*100)+'%':'—';
const biLabel=n=>fmt(new Date(n).toISOString().slice(0,10)).slice(0,5);
const biTotal=r=>biSum(r,'amount');
const biAction=(label,page)=>btn(label,"biGo('"+page+"')",'bi-button');
function biGo(page){const id=biProject;go(page);if(id&&['clients','finance','tasks','history','monitor'].includes(page)){projectFilter=id;render()}}
function biSwitch(id){if(!biSections.some(x=>x[0]===id))return;const left=document.querySelector('.bi-tabs')?.scrollLeft||0;biTab=id;render();const nav=document.querySelector('.bi-tabs'), tab=document.getElementById('bi-tab-'+id);if(nav&&tab){nav.scrollLeft=left;tab.focus({preventScroll:true});const v=nav.getBoundingClientRect(),r=tab.getBoundingClientRect();if(r.right>v.right)nav.scrollLeft+=r.right-v.right;if(r.left<v.left)nav.scrollLeft-=v.left-r.left}}
function biKey(e){const i=biSections.findIndex(x=>x[0]===biTab), n=biSections.length;const next={ArrowLeft:(i+n-1)%n,ArrowRight:(i+1)%n,Home:0,End:n-1}[e.key];if(next!==undefined){e.preventDefault();biSwitch(biSections[next][0])}}
const biCard=(heading,note,content,cls='')=>'<section class="card bi-card '+cls+'"><header><h2>'+esc(heading)+'</h2>'+(note?'<p>'+esc(note)+'</p>':'')+'</header>'+content+'</section>';
const biMetrics=(...items)=>'<div class="bi-metrics">'+items.map(([label,val,note])=>'<article class="bi-kpi"><small>'+esc(label)+'</small><strong>'+esc(val)+'</strong><span>'+esc(note)+'</span></article>').join('')+'</div>';
const biRow=(label,desc,value='')=>'<div class="bi-list-row"><div><strong>'+esc(label)+'</strong><small>'+esc(desc)+'</small></div><span>'+esc(value)+'</span></div>';
const biList=(a,fn,msg='Nenhum registro neste recorte.')=>a.length?a.map(fn).join(''):empty(msg);
const biSplit=(a,b)=>'<div class="bi-split">'+a+b+'</div>';
const biSafeTable=(headers,items)=>table(headers,items.map(r=>r.map(esc)));
const biStatCount=(label,rows,key='status')=>[label,rows.filter(r=>r[key]===label).length];
function biRank(rows,format=String){
  if(!rows.some(r=>r[1]>0))return empty('Nenhum valor registrado neste recorte.');
  const max=Math.max(...rows.map(r=>r[1]),1);
  return '<div class="bi-rank">'+rows.map(([k,v])=>'<div><div><span>'+esc(k)+'</span><strong>'+esc(format(v))+'</strong></div><div class="bi-meter" aria-hidden="true"><i style="width:'+Math.max(0,v/max*100)+'%"></i></div></div>').join('')+'</div>';
}
function biChart(data, series, format){
  if(!series.some(s=>data.some(r=>r[s.key]>0)))return empty('Sem valores na janela selecionada.');
  const max=Math.max(...series.flatMap(s=>data.map(r=>r[s.key])),1);
  const step=570/data.length, W=700,H=210, left=108, floor=174;
  const axes=[0,.25,.5,.75,1].map(f=>'<line x1="'+left+'" x2="680" y1="'+(floor-145*f)+'" y2="'+(floor-145*f)+'" class="bi-grid-line"/><text x="100" y="'+(floor-145*f+4)+'" text-anchor="end">'+esc(format(Math.round(max*f)))+'</text>').join('');
  const bw=Math.min(20,(step-14)/series.length);
  const bars=data.map((b,i)=>{
    const x=left+step*(i+.5);
    return series.map((s,j)=>{const v=b[s.key], h=v/max*145;return '<rect class="bi-series-'+j+'" x="'+(x+(j-series.length/2)*bw+1)+'" y="'+(floor-h)+'" width="'+(bw-2)+'" height="'+h+'" rx="3"><title>'+esc(s.label+' · '+biLabel(b.start)+' a '+biLabel(b.end)+': '+format(v))+'</title></rect>'}).join('')+'<text text-anchor="middle" x="'+x+'" y="198">'+biLabel(b.start)+'</text>';
  }).join('');
  return '<div class="bi-legend">'+series.map((s,i)=>'<span><i class="bi-series-'+i+'"></i>'+esc(s.label)+'</span>').join('')+'</div><div class="bi-chart"><svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Gráfico por período. Os valores exatos estão na tabela abaixo.">'+axes+bars+'</svg></div><details class="bi-data"><summary>Ver valores do gráfico</summary>'+biSafeTable(['Janela',...series.map(s=>s.label)],data.map(b=>[biLabel(b.start)+'–'+biLabel(b.end),...series.map(s=>format(b[s.key]))]))+'</details>';
}
const biCashChart=m=>biCard('Fluxo financeiro','Recebido pela data da baixa; vencimentos pela data da cobrança. São bases diferentes.',biChart(m.buckets,[{key:'due',label:'Vencimentos registrados'},{key:'paid',label:'Recebido'}],biMoney),'bi-main-card');
const biDeliveryChart=m=>biCard('Demanda e entrega','Cartões distintos. Implantado no DevControl não significa quantidade de deploys.',biChart(m.buckets,[{key:'opened',label:'Solicitados'},{key:'delivered',label:'Implantados'}],String));
function biOpportunities(m,full=false){
  const cards=[];
  if(m.late.length)cards.push(['Recuperar recebíveis',biMoney(biTotal(m.late)),biCount(m.late.length,'cobrança vencida','cobranças vencidas')+' sem baixa. Confira os recebimentos antes de contatar alguém.','finance','Conferir cobranças']);
  if(m.upcoming.length)cards.push(['Organizar os próximos vencimentos',biMoney(biTotal(m.upcoming)),biCount(m.upcoming.length,'cobrança não paga','cobranças não pagas')+' nos próximos 30 dias. É caixa previsto em aberto, não receita realizada.','finance','Ver financeiro']);
  if(m.negotiating.length)cards.push(['Avançar propostas em negociação',biMoney(m.negotiatedMonthly)+'/mês',biCount(m.negotiating.length,'cliente','clientes')+' em negociação. Soma dos valores cadastrados, sem probabilidade aplicada.','clients','Ver clientes']);
  const lead=m.ranked[0];
  if(lead&&m.monthly&&biCents(lead.monthly)/m.monthly>=.35)cards.push(['Reduzir a dependência de um contrato',biPct(biCents(lead.monthly),m.monthly),lead.name+' é o maior contrato recorrente da seleção. Procure replicar o caso de uso em outro cliente.','clients','Ver carteira']);
  if(m.activeNoFee.length)cards.push(['Avaliar suporte pós-entrega','Hipótese',biCount(m.activeNoFee.length,'cliente ativo','clientes ativos')+' sem mensalidade cadastrada. Separe isenções e avulsos; ofereça suporte só onde houver aderência.','clients','Revisar carteira']);
  if(m.ideas.length)cards.push(['Priorizar um teste comercial','Hipótese',m.ideas[0].title+' · '+m.ideas[0].opportunity.next,'decisions','Ver hipótese']);
  if(!biProject&&m.projects.some(p=>/engenharia|elétrica|t[eé]cnic/i.test(p.name)))cards.push(['Empacotar landing pages técnicas','Hipótese','Use as entregas de elétrica e engenharia como prova e valide a oferta em três conversas antes de investir.','decisions','Avaliar oportunidade']);
  if(!biProject&&m.projects.some(p=>/açougue/i.test(p.name)))cards.push(['Replicar painel de preços','Hipótese','Teste interesse e disposição a pagar em um segundo comércio antes de adicionar funções.','decisions','Avaliar oportunidade']);
  return biCard('Radar de receita','Valores em aberto, propostas e hipóteses são categorias separadas. Não some como se fossem receita certa.',biList(cards.slice(0,full?cards.length:3),([title,val,desc,page,label])=>'<article class="bi-opp"><div class="bi-opp-head"><strong>'+esc(title)+'</strong><span>'+esc(val)+'</span></div><p>'+esc(desc)+'</p>'+biAction(label,page)+'</article>','Sem sinais comerciais nos dados selecionados.'));
}
function biPanel(m){
  const cash=biTotal(m.receipts), late=biTotal(m.late), upcoming=biTotal(m.upcoming);
  const topProjects=m.perProject.slice(0,7), delta=cash-m.prevCash;
  if(biTab==='overview') return biMetrics(['Recebido no período',biMoney(cash),m.prevCash?'Vs. período anterior: '+(delta>=0?'+':'−')+biMoney(Math.abs(delta)):'Sem recebimento na janela anterior'],['Recorrência contratada',biMoney(m.monthly)+'/mês',biCount(m.active.length,'cliente ativo','clientes ativos')+'; não é dinheiro recebido'],['Cobranças vencidas',biMoney(late),biCount(m.late.length,'registro sem baixa','registros sem baixa')],['Implantações registradas',m.decision.current.length,m.decision.prior.length+' na janela anterior'])+biSplit(biCashChart(m),biOpportunities(m))+biSplit(biDeliveryChart(m),biCard('Próximas decisões','Compromissos e sinais operacionais, sem pontuação inventada.',biList(m.incidents,p=>biRow(p.name,'Última verificação com problema',m.latest.get(p.id).status),'')+biList(m.nextDeadline.slice(0,4),t=>biRow(t.title,pname(t.project),fmt(t.deadline)),'Sem cartões com prazo nos próximos sete dias.')+biAction('Abrir Kanban','tasks')));
  if(biTab==='systems')return biMetrics(['Projetos no recorte',m.projects.filter(p=>!(/^geral\b/i.test(p.name)&&!p.url)).length,'Arquivados e agrupador geral excluídos'],['Com endereço público',m.publicProjects.length,'Inclui projetos em implantação'],['Com receita recorrente',m.perProject.filter(p=>p.mrr>0).length,'Somente contratos ativos'],['Implantações',m.decision.current.length,'Registradas no período'])+biSplit(biCard('Recorrência por projeto','Distribuição da base mensal ativa em reais.',biRank(topProjects.map(r=>[r.p.name,r.mrr]),biMoney)),biCard('Trabalho em aberto','Principais projetos por quantidade de cartões.',biRank([...m.perProject].sort((a,b)=>b.backlog-a.backlog).slice(0,7).map(r=>[r.p.name,r.backlog]))))+biCard('Comparativo do portfólio','Relação entre entrega, carteira, caixa e disponibilidade.',biSafeTable(['Projeto','Clientes ativos','Recorrência/mês','Recebido','Abertos','Implantados','Último teste'],m.perProject.map(r=>[r.p.name,r.clients,biMoney(r.mrr),biMoney(r.cash),r.backlog,r.delivered,r.check?r.check.status+' · '+fmt(r.check.at):'Sem teste']))+biAction('Abrir Meus sistemas','projects'));
  if(biTab==='customers'){
    const top3=biSum(m.ranked.slice(0,3),'monthly');
    return biMetrics(['Clientes ativos',m.active.length,'Situação atual no cadastro'],['Receita média por pagante',m.ranked.length?biMoney(Math.round(m.monthly/m.ranked.length)):'—',m.ranked.length+' com mensalidade ativa maior que zero'],['Peso dos três maiores',biPct(top3,m.monthly),'Sobre a recorrência da seleção'],['Em negociação',m.negotiating.length,biMoney(m.negotiatedMonthly)+'/mês em valores cadastrados'])+biSplit(biCard('Carteira por situação','Fotografia do cadastro; não equivale a taxa de retenção.',biRank(['Ativo','Em negociação','Em implantação','Suspenso','Cancelado'].map(s=>biStatCount(s,m.clients)))),biCard('Maiores contratos recorrentes','Clientes ativos, sem duplicar cobranças.',biRank(m.ranked.slice(0,7).map(c=>[c.name,biCents(c.monthly)]),biMoney)))+biCard('Contas para desenvolver','Negociação ou implantação não entra no recorrente ativo.',biList(m.commercial,c=>biRow(c.name,c.status+' · '+pname(c.project),biMoney(biCents(c.monthly))+'/mês'))+biAction('Abrir Clientes','clients'));
  }
  if(biTab==='delivery'){
    const age=biMedian(m.ages);
    return biMetrics(['Abertos',m.running.length,'Todas as etapas ainda não implantadas'],['Em execução',m.wip.length,'Desenvolvimento + testes'],['Prazo vencido',m.delayed.length,'Não considera cartões sem prazo'],['Idade mediana',age===null?'Sem dados':age+' dias',m.ages.length+' cartões abertos com solicitação datada'])+biSplit(biDeliveryChart(m),biCard('Fila por etapa','Volume atual; útil para evitar abrir trabalho demais.',biRank(stages.filter(x=>x!=='Implantado').map(s=>biStatCount(s,m.running,'stage')))))+biCard('Prazos que pedem ação','Vencidos primeiro e, depois, os próximos sete dias.',biList([...m.delayed,...m.nextDeadline].slice(0,12),t=>biRow(t.title,pname(t.project)+' · '+t.stage,fmt(t.deadline)))+biAction('Abrir Kanban','tasks'));
  }
  if(biTab==='cash')return biMetrics(['Recebido',biMoney(cash),'Baixas no período selecionado'],['Previsto nos próximos 30 dias',biMoney(upcoming),'Cobranças em aberto; pode mudar'],['Vencido sem baixa',biMoney(late),'Saldo em aberto antes de hoje'],['Contratos recorrentes',biMoney(m.monthly)+'/mês','Valor cadastrado, sem custos ou margem'])+biSplit(biCashChart(m),biCard('Caixa recebido por tipo','Entradas agrupadas por natureza, não faturamento.',biRank(['Mensalidade','Implantação','Extra'].map(k=>[k,biTotal(m.receipts.filter(r=>r.type===k))]),biMoney)+biRow('Realização dos vencimentos da janela','Valor com baixa datada até hoje ÷ valor com vencimento na janela.',biPct(biTotal(m.dueSettled),biTotal(m.due)))+biRow('Pontualidade das baixas','Por quantidade, entre os vencimentos da janela já baixados com data.',biPct(m.dueOnTime.length,m.dueSettled.length))))+biSplit(biCard('Idade dos vencidos','Dias corridos desde o vencimento; valores sem baixa.',biRank([[1,7],[8,30],[31,60],[61,Infinity]].map(([a,b])=>[b===Infinity?'61+ dias':a+'–'+b+' dias',biTotal(m.late.filter(r=>{const x=(m.end-biDate(r.due))/biDay;return x>=a&&x<=b}))]),biMoney)),biCard('Cobranças próximas','Valores em aberto para conferir nos próximos 30 dias.',biList(m.upcoming.slice(0,8),r=>biRow(cname(r.client),r.type+' · '+fmt(r.due),biMoney(biCents(r.amount))))+biAction('Abrir Financeiro','finance')));
  if(biTab==='evolution')return biMetrics(['Implantados',m.decision.current.length,m.decision.prior.length+' na janela anterior'],['Solicitados',m.newTasks,'Solicitações distintas registradas'],['Prazo mediano',m.decision.median===null?'Sem dados':m.decision.median+' dias',m.decision.cycles.length+' com as duas datas'],['Registros de evolução',m.dated.length,'Inclui movimentações e anotações'])+biSplit(biDeliveryChart(m),biCard('Evolução por tipo','Descreve o histórico, não a adoção do sistema.',biRank([...biGroup(m.dated,r=>r.kind||'Não classificado')].map(([k,v])=>[k,v.length]))))+biCard('Implantações e evidências','Somente cartões com histórico de implantação na janela.',biList(m.decision.current,r=>biRow(r.title,pname(r.project)+' · '+fmt(r.date),r.proof?'Com evidência':'Sem evidência'))+biAction('Abrir Evolução','history'));
  if(biTab==='health')return biMetrics(['Cobertura recente',biPct(m.fresh.length,m.publicProjects.length),m.fresh.length+' de '+m.publicProjects.length+' URLs testadas em até 7 dias'],['Problemas no teste mais recente',m.incidents.length,'Offline, erro HTTP ou degradado: somente teste recente'],['Checagens no período',m.checkedIn.length,m.incidentChecks.length+' registraram problema'],['Latência mediana',(()=>{const ms=biMedian(m.checkedIn.filter(r=>r.status==='Online'&&Number(r.latency)>0).map(r=>Number(r.latency)));return ms===null?'Sem dados':Math.round(ms)+' ms'})(),'Amostras online com latência informada'])+biSplit(biCard('Resultado das verificações','Amostras registradas. Isso não mede disponibilidade contínua.',biRank(['Online','Offline','Degradado','Erro HTTP','Inconclusivo'].map(s=>biStatCount(s,m.checkedIn)))),biCard('Cobertura por sistema','Inconclusivo não significa fora do ar.',biList(m.publicProjects,p=>biRow(p.name,m.latest.has(p.id)?fmt(m.latest.get(p.id).at)+(m.fresh.includes(p)?' · recente':' · teste antigo'):'Sem checagem',m.latest.get(p.id)?.status||'—'))+biAction('Abrir Monitoramento','monitor')));
  if(biTab==='growth')return biMetrics(['Recorrência atual',biMoney(m.monthly)+'/mês','Somente clientes ativos'],['Pipeline em negociação',biMoney(m.negotiatedMonthly)+'/mês','Não contratado; sem probabilidade'],['Recebíveis vencidos',biMoney(late),'Possível recuperação, não venda nova'],['Hipóteses no Kanban',m.ideas.length,'Ainda não implantadas'])+biSplit(biOpportunities(m,true),biCard('Experimentos priorizados','Ordem: impacto × confiança ÷ esforço. Sem preço presumido.',biList(m.ideas,t=>biRow(t.title,t.opportunity.next,biDecision.decisionScore(t.opportunity)??'—'))+biAction('Registrar ou avaliar hipótese','decisions')));
  return biMetrics(['Pontos de revisão',m.gaps.filter(x=>x.n>0).length,'Categorias com lacunas, não soma de problemas'],['Baixas datadas',m.charges.filter(r=>r.status==='Pago'&&Number.isFinite(biDate(r.paidDate))).length,'Base que alimenta o fluxo de caixa'],['Cobertura de URL',biPct(m.fresh.length,m.publicProjects.length),'Testes recentes não medem uptime'],['Modo de dados','Registros reais','Nenhum dado demonstrativo entra no painel'])+biCard('Qualidade dos dados e configurações','Corrija na origem; as análises refletem o que estiver registrado.',m.gaps.map(g=>'<div class="bi-quality">'+biRow(g.name,g.text,g.n)+biAction('Revisar',g.to)+'</div>').join('')+biAction('Abrir Configurações','settings'));
}
function biHome(){
  if(biProject&&!S.projects.some(p=>p.id===biProject&&p.status!=='Arquivado'))biProject='';
  const m=biModel(S,today(),biPeriod,biProject);
  const label=biSections.find(x=>x[0]===biTab)[1];
  return '<div class="bi"><header class="bi-mast"><div><div class="bi-kicker"><i></i> DEVCONTROL <span> / </span> INTELIGÊNCIA OPERACIONAL</div><h2>Central de BI<span>.</span></h2><p>Desempenho da operação, evolução das entregas e caminhos para gerar receita.</p></div><div class="bi-edition"><small>JANELA DE ANÁLISE</small><strong>'+biLabel(m.start)+' a '+biLabel(m.end)+'</strong><span>Comparação com a janela anterior</span></div></header><div class="bi-controls"><div><strong>Explorar a operação</strong><small>Selecione um módulo ou filtre um projeto.</small></div><div class="bi-fields"><label>Período<select aria-label="Período do BI" onchange="biPeriod=Number(this.value);render();document.querySelector(\'[aria-label=&quot;Período do BI&quot;]\').focus()">'+[7,30,90].map(n=>'<option value="'+n+'"'+(n===biPeriod?' selected':'')+'>'+n+' dias</option>').join('')+'</select></label><label>Projeto<select aria-label="Projeto do BI" onchange="biProject=this.value;render();document.querySelector(\'[aria-label=&quot;Projeto do BI&quot;]\').focus()"><option value="">Todos os projetos</option>'+m.allProjects.map(p=>'<option value="'+esc(p.id)+'"'+(p.id===biProject?' selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select></label></div></div><nav class="bi-tabs" aria-label="Análises do BI" role="tablist" onkeydown="biKey(event)">'+biSections.map(([id,title])=>'<button type="button" id="bi-tab-'+id+'" role="tab" aria-controls="bi-view" aria-selected="'+(id===biTab)+'" tabindex="'+(id===biTab?0:-1)+'" onclick="biSwitch(\''+id+'\')">'+esc(title)+'</button>').join('')+'</nav><div class="bi-mobile-hint">Deslize para ver mais módulos →</div><section class="bi-view" id="bi-view" role="tabpanel" aria-labelledby="bi-tab-'+biTab+'"><div class="bi-section-label">'+esc(label)+'</div>'+biPanel(m)+'</section><p class="bi-foot">Fontes: Meus sistemas, Clientes, Kanban, Financeiro, Evolução e Monitoramento do DevControl. Adoção, conversão, margem e uptime contínuo não são inferidos sem dados próprios.</p></div>';
}
if(typeof module==='object'&&module.exports)module.exports={biModel,biDate,biMedian,biCents};
