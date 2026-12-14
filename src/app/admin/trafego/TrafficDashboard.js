'use client'
import {useEffect,useMemo,useRef,useState} from 'react'
import {numeric, previousRange, rangeTotals, trafficDataFreshness} from '@/lib/trafficReportModel'
import './traffic-dashboard.css'
import TrafficCreatives from './TrafficCreatives'
import TrafficCreativeImage from './TrafficCreativeImage'
import {trafficPeriodEntities} from '@/lib/trafficPeriodEntities'
import useTrafficLive from '@/lib/useTrafficLive'
import useTrafficPeriod from '@/lib/useTrafficPeriod'
import {AskAgentButton} from '@/app/components/AgentChat'
const num=n=>n==null?'—':Number(n).toLocaleString('pt-BR',{maximumFractionDigits:2})
const money=(n,currency='BRL')=>n==null?'—':Number(n).toLocaleString('pt-BR',{style:'currency',currency})
const day=s=>s?.slice(0,10).split('-').reverse().join('/')||'—'
const brTimeZone='America/Sao_Paulo'
const CARDS=[['spend','Valor investido','money'],['cost_per_message','Custo por conversa','money'],['impressions','Impressões totais'],['reach','Alcance total'],['clicks','Cliques no link'],['ctr','CTR do link','percent'],['cpc','CPC do link','money'],['cpm','CPM médio','money'],['frequency','Frequência'],['leads','Cadastros (leads)'],['messages','Conversas iniciadas'],['purchases','Compras'],['revenue','Receita atribuída','money'],['roas','ROAS de compras','ratio']]
const format=(v,type,currency)=>v==null?'—':type==='money'?money(v,currency):type==='percent'?num(v)+'%':type==='ratio'?num(v)+'x':num(v)
function Compare({current,previous,inverse=false,showDiagnostics=false}){
 if(current==null||previous==null)return showDiagnostics ? <span className="tr-muted">Sem comparação disponível</span> : null
 const change=previous===0?null:(current/previous-1)*100
 return <><span className={'tr-change '+(current===previous?'neutral':(current>previous)!==inverse?'positive':'negative')}>{current===previous?'Sem variação':change==null?'Novo resultado':`${change>0?'▲':'▼'} ${num(Math.abs(change))}%`}</span><span className="tr-muted">{num(previous)} no período anterior</span></>
}
function Trend({rows,field,label}){
 const data=rows.filter(r=>numeric(r[field])!=null), max=Math.max(1,...data.map(r=>Number(r[field])))
 if(!data.length)return <p className="td-empty">Sem dados no período selecionado.</p>
 return <svg viewBox="0 0 720 230" role="img" aria-label={label}>{[0,.5,1].map(v=><g key={v}><line x1="45" x2="700" y1={190-v*160} y2={190-v*160} stroke="#e8e8e8"/><text x="0" y={195-v*160} fontSize="11" fill="#777">{num(max*v)}</text></g>)}{rows.map((r,i)=>{const value=numeric(r[field]);if(value==null)return null;const x=50+i/Math.max(1,rows.length-1)*640,y=190-value/max*160;const prev=rows[i-1],pv=numeric(prev?.[field]);return <g key={r.metric_date}>{i>0&&pv!=null&&Date.parse(r.metric_date)-Date.parse(prev.metric_date)===86400000&&<line x1={50+(i-1)/Math.max(1,rows.length-1)*640} y1={190-pv/max*160} x2={x} y2={y} stroke="#b48e3d" strokeWidth="3"/>}<circle cx={x} cy={y} r="4" fill="#b48e3d"><title>{day(r.metric_date)}: {num(value)}</title></circle>{(i===0||i===rows.length-1||i%7===0)&&<text x={x} y="220" textAnchor="middle" fontSize="11" fill="#777">{day(r.metric_date).slice(0,5)}</text>}</g>})}</svg>
}
function EntityTable({rows,title,currency,images=false,onSelect}){
 return <section className="td-panel"><h2>{title}</h2>{!rows.length?<p className="tr-muted">Nenhum registro coletado para este período.</p>:<div className="td-scroll"><table><thead><tr><th>{images?'Anúncio / criativo':'Nome'}</th><th>Resultado</th><th>Custo por resultado</th><th>Investimento</th><th>Alcance</th><th>Impressões</th><th>CTR do link</th><th>CPC do link</th><th>CPM</th><th>Frequência</th>{images&&<><th>Vídeo 25%</th><th>Vídeo 50%</th><th>Vídeo 75%</th><th>Vídeo 100%</th></>}</tr></thead><tbody>{rows.map(r=><tr key={r.id}><td><button type="button" className="tr-entity-name" onClick={()=>onSelect(r)}>{images&&<TrafficCreativeImage ad={r}/>}<span>{r.name}<small>{r.objective||r.status||'Ver detalhes'}</small></span></button></td><td>{num(r.results)}<small>{r.result_label||'Evento não informado'}</small></td><td>{money(r.cost,currency)}<small>{r.cost_label}</small></td><td>{money(r.spend,currency)}</td><td>{num(r.reach)}</td><td>{num(r.impressions)}</td><td>{format(r.ctr,'percent')}</td><td>{money(r.cpc,currency)}</td><td>{money(r.cpm,currency)}</td><td>{num(r.frequency)}</td>{images&&['video_25','video_50','video_75','video_100'].map(k=><td key={k}>{num(r[k])}</td>)}</tr>)}</tbody></table></div>}</section>
}
export default function TrafficDashboard({accounts=[],reports=[],clients=[],initialReport=null,initialAccountId='',onRefresh,showDiagnostics=false,editorial=false}){
 const [accountId,setAccountId]=useState(initialReport?.client_id||initialAccountId),[clientId,setClientId]=useState(''),[from,setFrom]=useState(initialReport?.period_start||''),[to,setTo]=useState(initialReport?.period_end||''),[compare,setCompare]=useState(true),[query,setQuery]=useState(''),[settings,setSettings]=useState(false),[visible,setVisible]=useState(CARDS.map(c=>c[0])),[detail,setDetail]=useState(null),[busy,setBusy]=useState(false)
 const dialogRef=useRef(null)
 const [filtersOpen,setFiltersOpen]=useState(false)
 useEffect(()=>{if(!detail)return;const previous=document.activeElement;function key(event){if(event.key==='Escape')setDetail(null);if(event.key==='Tab'){const nodes=dialogRef.current?.querySelectorAll('button,a[href]');if(!nodes?.length)return;const first=nodes[0],last=nodes[nodes.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}}}document.addEventListener('keydown',key);return()=>{document.removeEventListener('keydown',key);previous?.focus()}},[detail])
 const available=clientId?accounts.filter(a=>clients.find(c=>c.id===clientId)?.account_ids.includes(a.id)):accounts
 const account=available.find(a=>a.id===accountId)||available[0]
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:brTimeZone}).format(new Date())
 const start=from||today.slice(0,7)+'-01', end=to||today
 const previous = previousRange(start, end)
 const valid = /^\d{4}-\d{2}-\d{2}$/.test(start) && /^\d{4}-\d{2}-\d{2}$/.test(end)
  && end <= today && previous?.days <= 93
 const saved = useTrafficPeriod({clientId:account?.id,from:start,to:end,compare,valid})
 const live = useTrafficLive({account,from:start,to:end,compare,valid})
 const snapshot = live.snapshots[0] || saved.data?.current?.snapshot
 const previousSnapshot = live.snapshots[1] || saved.data?.previous?.snapshot
 const accountRows = useMemo(() => {
  const map = new Map((saved.data?.metrics || []).map(row => [row.metric_date, row]))
  for (const snapshot of live.snapshots) {
   for (const row of snapshot.payload.daily) {
    map.set(row.metric_date, {...row, client_id:account?.id, data_status:'ok', pulled_at:snapshot.collected_at})
   }
  }
  return [...map.values()].sort((a,b) => a.metric_date.localeCompare(b.metric_date))
 }, [saved.data, live.snapshots, account?.id])
 const rows = accountRows.filter(row => valid && row.metric_date >= start && row.metric_date <= end && row.data_status === 'ok')
 const archived = saved.data?.current?.entities
 const entities = useMemo(() => {
  if ((!live.snapshots.length || live.snapshots[0].payload.details_complete === false) && archived) return archived
  const selected = trafficPeriodEntities(live.snapshots, account?.meta_account_id, start, end)
  if (!archived?.ads.length) return selected
  const archivedAds = new Map(archived.ads.map(ad => [ad.id, ad]))
  return {...selected, ads:selected.ads.map(ad => {
   const images = [...new Set([...ad.image_urls, ...(archivedAds.get(ad.id)?.image_urls || [])])]
   return {...ad, image_url:images[0] || ad.image_url, image_urls:images}
  })}
 }, [archived, live.snapshots, account?.meta_account_id, start, end])
 const current = valid ? rangeTotals(accountRows, start, end, snapshot, entities) : {}
 const past = valid && compare ? rangeTotals(accountRows, previous.from, previous.to, previousSnapshot, saved.data?.previous?.entities) : {}
 // Custo por conversa: o número que a dona de loja entende (investimento ÷ conversas no WhatsApp).
 for (const totals of [current, past]) {
  if (totals && numeric(totals.spend) != null && Number(totals.messages) > 0) totals.cost_per_message = Number(totals.spend) / Number(totals.messages)
 }
 const {updatedAt,latestDay}=trafficDataFreshness(rows,start,end,snapshot)
 const updatedDate=updatedAt?new Date(updatedAt):null
 const lastUpdate=updatedDate
  ? `Dados atualizados em ${updatedDate.toLocaleDateString('pt-BR',{timeZone:brTimeZone})} às ${updatedDate.toLocaleTimeString('pt-BR',{timeZone:brTimeZone,hour:'2-digit',minute:'2-digit'})}.`
  : latestDay ? `Dados disponíveis até ${day(latestDay)}.` : null
 const periodStatus=lastUpdate
  || (saved.loading || live.status==='loading' ? 'Carregando os dados deste período…' : 'Ainda não há dados disponíveis para este período.')
 const currency=snapshot?.payload?.totals?.amount_spent?.unit||'BRL'
 const exact=valid&&entities.complete
 const entityRows=kind=>valid?(entities[kind]||[]).filter(r=>r.name.toLowerCase().includes(query.toLowerCase())):[]
 const campaigns=entityRows('campaigns'),adsets=entityRows('adsets'),ads=entityRows('ads')
 const published = reports.filter(report => report.client_id === account?.id)
 const accountReports = published.filter(report => report.period_start >= start && report.period_end <= end)
 const selectedReport = accountReports.find(report => report.period_start === start && report.period_end === end)
 function chooseReport(id) {
  const report = published.find(item => item.id === id)
  setFrom(report?.period_start || '')
  setTo(report?.period_end || '')
  setDetail(null)
 }
 function preset(days){setDetail(null);const e=new Date(today+'T12:00:00Z'),s=new Date(e);if(days==='snapshot'){const collected=saved.data?.latest;setFrom(collected?.period_start||'');setTo(collected?.period_end||'');return}if(days==='yesterday'){e.setUTCDate(e.getUTCDate()-1);s.setTime(+e)}else if(days==='month'){s.setUTCDate(1)}else if(days>1){e.setUTCDate(e.getUTCDate()-1);s.setTime(+e);s.setUTCDate(s.getUTCDate()-days+1)};setFrom(s.toISOString().slice(0,10));setTo(e.toISOString().slice(0,10))}
 if(!account)return <section className="traffic-dashboard td-panel">{!editorial && <h1>Meus relatórios</h1>}<p>Nenhuma conta liberada. Os relatórios aparecerão após a aprovação e vinculação pela Suzana.</p></section>
 return <div className="traffic-dashboard tr-report"><header className="td-heading"><div>{!editorial && <p>CENTRAL DE TRÁFEGO · SUZANA ZATORRE</p>}{editorial ? <h2>{account.name}</h2> : <h1>Dashboard de {account.name}</h1>}<span>Meta Ads · Conta {account.meta_account_id}</span></div><div className="tr-toolbar"><span className="td-badge">ACESSO INDIVIDUAL</span><button disabled={busy||live.status==='loading'} onClick={async()=>{setBusy(true);saved.refresh();live.refresh();try{await onRefresh?.()}finally{setBusy(false)}}}>{busy||live.status==='loading'?'Atualizando…':'↻ Atualizar dados'}</button><button onClick={()=>window.print()}>Imprimir relatório</button></div></header>
 {showDiagnostics && <div aria-live="polite" className="td-notice">{live.status==='loading'?'Consultando dados atualizados na Meta…':live.status==='success'?'Conectado à Meta · Atualizado em '+new Date(live.snapshots[0].collected_at).toLocaleString('pt-BR',{timeZone:brTimeZone}):live.status==='error'?live.error+' Exibindo a última coleta disponível.':''}{live.warnings.map(w=><p key={w}>{w}</p>)}{saved.loading&&<p>Carregando os dados salvos deste período…</p>}{saved.error&&<p role="alert">{saved.error}</p>}</div>}
 <button type="button" className="td-filters-toggle" aria-expanded={filtersOpen} onClick={()=>setFiltersOpen(!filtersOpen)}>Período: {day(start)} a {day(end)} · {filtersOpen?'fechar filtros ▴':'mudar ▾'}</button>
 <section className={'td-filters'+(filtersOpen?' is-open':'')}>{!!clients.length&&<label>Cliente aprovado<select value={clientId} onChange={e=>{setClientId(e.target.value);setAccountId('');setFrom('');setTo('')}}><option value="">Todos os aprovados</option>{clients.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}<label>Conta de anúncios<select aria-label="Conta de anúncios" value={account.id} onChange={e=>{setAccountId(e.target.value);setDetail(null)}}>{available.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>{!!published.length&&<label>Relatório publicado<select value={selectedReport?.id||''} onChange={e=>chooseReport(e.target.value)}><option value="">Personalizar período</option>{published.map(report=><option key={report.id} value={report.id}>{day(report.period_start)} a {day(report.period_end)}</option>)}</select></label>}<label>De<input type="date" value={start} onChange={e=>setFrom(e.target.value)}/></label><label>Até<input type="date" value={end} onChange={e=>setTo(e.target.value)}/></label><div className="td-presets">{[[1,'Hoje'],['yesterday','Ontem'],[7,'7 dias'],[15,'15 dias'],[30,'30 dias'],['month','Mês'],['snapshot','Período coletado']].map(([v,l])=><button key={v} disabled={v==='snapshot'&&!saved.data?.latest} onClick={()=>preset(v)}>{l}</button>)}</div><label className="tr-checkbox"><input type="checkbox" checked={compare} onChange={e=>setCompare(e.target.checked)}/>Comparar período anterior</label><button onClick={()=>setSettings(!settings)} aria-expanded={settings}>Selecionar métricas</button></section>
 {settings&&<section className="td-panel tr-metric-picker">{CARDS.map(([key,label])=><label key={key}><input type="checkbox" checked={visible.includes(key)} onChange={e=>setVisible(e.target.checked?[...visible,key]:visible.filter(k=>k!==key))}/>{label}</label>)}</section>}
 {!valid?<p role="alert">Selecione um período de até 93 dias, sem datas futuras.</p>:<>
 <p className="td-notice" aria-live="polite">
  {day(start)} a {day(end)}{compare&&previous&&` · Comparação: ${day(previous.from)} a ${day(previous.to)}`}
  <br/>{periodStatus}
  {(showDiagnostics || current.days>0 && current.days<current.expected) && ` · ${current.days} de ${current.expected} dias com dados.`}
 </p>
 <div className="td-agent-row"><AskAgentButton mode="analise" label="Explicar meu resultado em português simples" prompt="Explique o resultado dos meus anúncios neste período em português simples: está bom ou ruim, quanto custou cada conversa e o que eu faço a seguir." context={[`Conta: ${account.name}`, `Período: ${day(start)} a ${day(end)}`, ...CARDS.filter(([key])=>current[key]!=null).map(([key,label,type])=>`${label}: ${format(current[key],type,currency)}${compare&&past[key]!=null?` (período anterior: ${format(past[key],type,currency)})`:''}`), ...campaigns.slice(0,8).map(c=>`Campanha ${c.name}: ${num(c.results)} ${c.result_label||'resultados'}, ${money(c.cost,currency)} ${c.cost_label||''}, investimento ${money(c.spend,currency)}`)].join('\n')}/></div>
 <section className="td-cards">{CARDS.filter(c=>visible.includes(c[0])&&(showDiagnostics||current[c[0]]!=null)).map(([key,label,type])=><article className="td-card" key={key}><small>{label}</small><strong>{format(current[key],type,currency)}</strong>{compare&&<Compare current={current.days===current.expected?current[key]:null} previous={past.days===past.expected?past[key]:null} inverse={['cpc','cpm','cost_per_message'].includes(key)} showDiagnostics={showDiagnostics}/>}
  {showDiagnostics && <span>{['reach','frequency'].includes(key)&&current[key]==null?'Disponível somente para o período integral coletado':current[key]==null?'Não informado pela fonte':current.metric_notes?.[key]|| (current.days<current.expected?'Período com cobertura parcial':'')}</span>}
 </article>)}</section>
 <section className="td-charts"><article className="td-panel"><h2>Investimento ao longo do tempo</h2><Trend rows={rows} field="spend" label="Investimento por dia"/></article><article className="td-panel"><h2>Cliques no link ao longo do tempo</h2><Trend rows={rows} field="clicks" label="Cliques no link por dia"/></article></section>
 <section className="td-panel"><div className="td-table-heading"><h2>Campanhas e anúncios</h2><input placeholder="Buscar por nome…" aria-label="Buscar campanhas e anúncios" value={query} onChange={e=>setQuery(e.target.value)}/></div><p>Cada campanha mostra os resultados do seu próprio objetivo. A taxa e o custo por clique se referem aos cliques no link.</p>{!exact&&<p className="td-notice">{entities.days?`Detalhes disponíveis para ${entities.days} de ${entities.expected} dias do período.`:'Ainda não há detalhes de anúncios para este período.'}</p>}</section>
 <EntityTable title="Campanhas em destaque" rows={campaigns} currency={currency} onSelect={setDetail}/><TrafficCreatives key={account.id} ads={exact?ads:[]} campaigns={campaigns} currency={currency} onSelect={setDetail} exact={exact}/><EntityTable title="Conjuntos de anúncios" rows={adsets} currency={currency} onSelect={setDetail}/><EntityTable title="Anúncios em destaque" rows={ads} currency={currency} images onSelect={setDetail}/>
 <section className="td-panel"><h2>Análise e próximos passos</h2>{accountReports.length?accountReports.map(r=><article key={r.id}><h3>{day(r.period_start)} a {day(r.period_end)}</h3><p style={{whiteSpace:'pre-wrap'}}>{r.summary}</p><p style={{whiteSpace:'pre-wrap'}}>{r.recommendations}</p></article>):<p>A análise publicada pela equipe aparecerá aqui. Os números acima são os dados disponíveis da sua conta.</p>}</section>
 <details className="td-panel"><summary>Detalhamento diário</summary><div className="td-scroll"><table><thead><tr><th>Data</th><th>Investimento</th><th>Impressões</th><th>Cliques no link</th><th>Leads</th><th>Conversas</th><th>Compras</th></tr></thead><tbody>{rows.map(r=><tr key={r.metric_date}><td>{day(r.metric_date)}</td><td>{money(r.spend,currency)}</td>{['impressions','clicks','leads','messages','purchases'].map(k=><td key={k}>{num(r[k])}</td>)}</tr>)}</tbody></table></div></details></>}
 <footer className="td-foot">{showDiagnostics
  ? 'Dados exclusivos das contas liberadas para este acesso. “—” indica ausência de informação. Consulta automática ao abrir, trocar o período ou retornar à tela, e a cada 5 minutos com a tela visível. Os resultados acompanham a disponibilidade da Meta. Alcance não é somado entre dias.'
  : 'O relatório busca novos dados ao abrir e ao trocar o período. O símbolo “—” indica um dado indisponível.'}</footer>
 {detail&&<div className="tr-modal-backdrop" onClick={()=>setDetail(null)}><section ref={dialogRef} role="dialog" aria-modal="true" aria-label={'Detalhes de '+detail.name} className="tr-modal" onClick={e=>e.stopPropagation()}><button onClick={()=>setDetail(null)} autoFocus>Fechar</button><h2>{detail.name}</h2>{(detail.image_url||detail.image_urls?.length>0)&&<TrafficCreativeImage ad={detail}/>}<p>{detail.result_label}: {num(detail.results)} · {money(detail.cost,currency)} · {detail.cost_label}</p><p>Investimento: {money(detail.spend,currency)} · Impressões: {num(detail.impressions)} · Alcance: {num(detail.reach)}</p><p>CTR do link: {format(detail.ctr,'percent')} · CPC do link: {money(detail.cpc,currency)} · CPM: {money(detail.cpm,currency)}</p><p>Todos os cliques: {num(detail.clicks_all)} · CTR de todos: {format(detail.ctr_all,'percent')} · CPC de todos: {money(detail.cpc_all,currency)}</p>{detail.preview_url&&<a href={detail.preview_url} target="_blank" rel="noopener noreferrer">Abrir prévia do anúncio</a>}</section></div>}
 </div>
}
