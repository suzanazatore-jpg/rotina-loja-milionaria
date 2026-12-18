'use client'
import {useEffect,useState} from 'react'
import Link from 'next/link'
import {supabase} from '@/lib/supabase'
import CentralIcon from '@/app/admin/central-vendas/CentralIcon'
import {money} from '../../../CentralUI'
import {SALE_TYPES} from '@/lib/manualSales'
import styles from '../manual.module.css'

const endpoint='/api/admin/checkout/vendas/manual'
const states={draft:'Aguardando confirmação',reviewed:'Confirmada na Central',routed:'Roteada',cancelled:'Cancelada'}
const syncLabels={delivered:'Registrada no Papo Reto',pending:'Aguardando sincronização',processing:'Sincronizando',retry:'Nova tentativa agendada',failed:'Falha na sincronização'}
const paymentDay=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value.split('-').reverse().join('/'):'—'
const saleType=value=>SALE_TYPES.find(([key])=>key===value)?.[1]||'—'
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
async function request(query='',body,signal){
  const {data:{session}}=await supabase.auth.getSession()
  const response=await fetch(endpoint+query,{headers:{Authorization:'Bearer '+(session?.access_token||''),'Content-Type':'application/json'},cache:'no-store',signal,...(body?{method:'POST',body:JSON.stringify(body)}:{})})
  const result=await response.json()
  if(!response.ok)throw Error(result.error||'Não foi possível consultar os registros.')
  return result
}
export default function ManualSalesHistory(){
  const [name,setName]=useState(''),[applied,setApplied]=useState(''),[page,setPage]=useState(1),[refresh,setRefresh]=useState(0)
  const [data,setData]=useState({sales:[],count:0,limit:25}),[loading,setLoading]=useState(true),[error,setError]=useState('')
  const [editing,setEditing]=useState(null),[saleDay,setSaleDay]=useState(''),[payDay,setPayDay]=useState(''),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[editError,setEditError]=useState(''),[notice,setNotice]=useState('')
  const [audit,setAudit]=useState(null),[auditLoading,setAuditLoading]=useState(false),[auditError,setAuditError]=useState('')
  useEffect(()=>{
    const controller=new AbortController()
    async function fetchSales(){
      setLoading(true);setError('')
      try{
        const params=new URLSearchParams({history:'1',name:applied,page:String(page)})
        const result=await request('?'+params,undefined,controller.signal)
        if(!controller.signal.aborted)setData(result)
      }catch(e){if(!controller.signal.aborted){setData({sales:[],count:0,limit:25});setError(e.message)}}
      finally{if(!controller.signal.aborted)setLoading(false)}
    }
    fetchSales()
    return()=>controller.abort()
  },[applied,page,refresh])
  function search(e){e.preventDefault();setApplied(name.trim());setPage(1)}
  function edit(s){setEditing({...s,correction_id:crypto.randomUUID()});setSaleDay(s.sale_date);setPayDay(s.payment_date);setReason('');setEditError('');setNotice('');setAudit(null)}
  async function save(e){
    e.preventDefault()
    if(!editing||busy)return
    setBusy(true);setEditError('')
    try{
      await request('',{action:'correct_dates',id:editing.id,correction_id:editing.correction_id,expected_revision:editing.date_revision,sale_date:saleDay,payment_date:payDay,reason})
      setEditing(null);setNotice('Correção salva. Confira a situação de sincronização com o Papo Reto na lista.');setRefresh(v=>v+1)
    }catch(e){setEditError(e.message)}
    finally{setBusy(false)}
  }
  async function showAudit(s){
    setAudit({name:s.customer_name,rows:[]});setAuditLoading(true);setAuditError('')
    try{const result=await request('?corrections='+encodeURIComponent(s.id));setAudit({name:s.customer_name,rows:result.corrections})}
    catch(e){setAuditError(e.message)}finally{setAuditLoading(false)}
  }
  async function retry(s){
    if(busy)return
    setBusy(true);setNotice('');setError('')
    try{await request('',{action:'retry_date_correction',id:s.id});setNotice('Nova tentativa de sincronização solicitada.');setRefresh(v=>v+1)}
    catch(e){setError(e.message)}finally{setBusy(false)}
  }
  return <main className="central-home"><header className="cv-heading"><div><Link className="cv-link" href="/admin/checkout/vendas"><CentralIcon name="arrowLeft" size={15}/> Vendas</Link><h1>Vendas manuais</h1></div><div className="cv-actions"><Link className="central-primary" href="/admin/checkout/vendas/manual"><CentralIcon name="plus" size={15}/> Registrar venda manual</Link><button type="button" className="central-action" onClick={()=>setRefresh(v=>v+1)} disabled={loading||busy}><CentralIcon name="refresh" size={15}/> Atualizar</button></div></header>
    <p className={styles.notice}>Registros de Pix recebidos fora do checkout. A correção de datas atualiza o registro de conferência no Papo Reto, sem criar vendas, cobrar ou enviar mensagens. Não altera planilhas ou baixas financeiras antigas. Pedidos vinculados ao Pagar.me exigem revisão separada.</p>
    {notice&&<p role="status">{notice}</p>}
    {editing&&<form onSubmit={save} className={styles.form}><section className="central-chart-panel"><h2>Editar venda — {editing.customer_name}</h2><p>{editing.product_name} · {money(editing.external_amount_cents)}</p><p>Datas atuais: venda {paymentDay(editing.sale_date)} · Pix {paymentDay(editing.payment_date)}</p><div className={styles.grid}><label>Data da venda<input type="date" required value={saleDay} max={payDay||today()} onChange={e=>setSaleDay(e.target.value)}/></label><label>Data do recebimento (Pix)<input type="date" required value={payDay} min={saleDay||undefined} max={today()} onChange={e=>setPayDay(e.target.value)}/></label></div><label>Motivo da correção<textarea required minLength={5} maxLength={500} rows={2} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Ex.: data informada incorretamente no registro"/></label><p className={styles.hint}>O valor, a classificação, o comprovante e a identificação da venda não serão alterados.</p>{editError&&<p role="alert" className="central-error">{editError}</p>}<div className={styles.actions}><button type="button" className="central-action" disabled={busy} onClick={()=>setEditing(null)}>Cancelar</button><button type="submit" className="central-primary" disabled={busy||(saleDay===editing.sale_date&&payDay===editing.payment_date)||reason.trim().length<5}>{busy?'Salvando…':'Salvar correção'}</button></div></section></form>}
    {audit&&<section className="central-chart-panel"><div className={styles.actions}><h2>Histórico de ajustes — {audit.name}</h2><button type="button" className="central-action" disabled={auditLoading} onClick={()=>setAudit(null)}>Fechar</button></div>{auditLoading?<p role="status">Consultando ajustes…</p>:auditError?<p role="alert">{auditError}</p>:audit.rows.length===0?<p>Sem ajustes de datas.</p>:<ul>{audit.rows.map(c=><li key={c.id}><strong>Revisão {c.revision}</strong> · Venda: {paymentDay(c.previous_sale_date)} → {paymentDay(c.sale_date)} · Pix: {paymentDay(c.previous_payment_date)} → {paymentDay(c.payment_date)}<p>{c.reason} · Registrado em {new Date(c.created_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}</p></li>)}</ul>}</section>}
    <form onSubmit={search} className={styles.form}><label htmlFor="manual-history-search">Buscar por cliente</label><div className={styles.search}><input id="manual-history-search" type="search" value={name} maxLength={80} onChange={e=>setName(e.target.value)} placeholder="Nome da cliente"/><button type="submit" className={styles.searchButton}><CentralIcon name="search" size={17}/> Buscar</button><button type="button" className="central-action" onClick={()=>{setName('');setApplied('');setPage(1)}}>Limpar</button></div></form>
    <div className="cv-toolbar"><span className="cv-chip">{loading?'Consultando…':data.count+' registro(s)'}</span></div>
    {error&&<p className="central-error" role="alert">{error}</p>}
    {loading?<p role="status">Carregando vendas manuais…</p>:!error&&<><div className="cv-table-wrap"><table className="cv-table"><thead><tr><th>Data da venda</th><th>Data do Pix</th><th>Cliente</th><th>Produto e oferta</th><th>Classificação</th><th>Pix recebido</th><th>Valor comercial</th><th>Situação</th><th>Ações</th></tr></thead><tbody>
      {data.sales.map(s=><tr key={s.id}><td>{paymentDay(s.sale_date)}</td><td>{paymentDay(s.payment_date)}</td><td>{s.customer_name}</td><td><strong>{s.product_name}</strong><div>{s.offer_name}</div></td><td>{saleType(s.sale_type)}</td><td>{money(s.external_amount_cents)}</td><td>{money(s.external_amount_cents+s.checkout_subtotal_cents)}</td><td>{states[s.state]||s.state}<div className={styles.hint}>{syncLabels[s.sync_status]||(['reviewed','routed'].includes(s.state)?'Entrega não confirmada':'')}</div></td><td>
      {s.can_edit_dates&&<button type="button" className="central-action" disabled={busy||!!editing} onClick={()=>edit(s)}>Editar venda</button>}
      {s.date_revision>0&&<button type="button" className="central-action" disabled={auditLoading||busy} onClick={()=>showAudit(s)}>Histórico de ajustes</button>}
      {s.last_date_correction_id&&s.sync_status==='failed'&&<button type="button" className="central-action" disabled={busy||!!editing} onClick={()=>retry(s)}>Tentar sincronizar</button>}
      <details><summary className="cv-link">Ver detalhes</summary><dl className={styles.historyDetails}><dt>Conta</dt><dd>{s.external_account||'—'}</dd><dt>Referência bancária</dt><dd>{s.external_reference||'—'}</dd><dt>Observações</dt><dd>{s.notes||'—'}</dd><dt>Pedido vinculado</dt><dd>{s.checkout_order_id?<Link className="cv-link" href={'/admin/checkout/vendas/'+s.checkout_order_id}>Consultar pedido</Link>:'Nenhum'}</dd><dt>Registro</dt><dd>{s.id}</dd></dl>{s.state==='draft'?<Link className="cv-link" href="/admin/checkout/vendas/manual">Abrir registros pendentes</Link>:s.checkout_order_id?<p className={styles.hint}>Pedido vinculado: requer revisão.</p>:!s.can_edit_dates?<p className={styles.hint}>A edição fica disponível após a sincronização.</p>:null}</details></td></tr>)}
      {data.sales.length===0&&<tr><td colSpan={9}>Nenhuma venda manual encontrada.</td></tr>}
    </tbody></table></div><div className="cv-more"><button type="button" className="central-action" disabled={page===1} onClick={()=>setPage(p=>p-1)}>Anterior</button><span>Página {page}</span><button type="button" className="central-action" disabled={page*data.limit>=data.count} onClick={()=>setPage(p=>p+1)}>Próxima</button></div></>}
  </main>
}
