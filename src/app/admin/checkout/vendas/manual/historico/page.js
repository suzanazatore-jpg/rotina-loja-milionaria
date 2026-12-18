'use client'
import {useEffect,useState} from 'react'
import Link from 'next/link'
import {supabase} from '@/lib/supabase'
import CentralIcon from '@/app/admin/central-vendas/CentralIcon'
import {money} from '../../../CentralUI'
import {SALE_TYPES} from '@/lib/manualSales'
import styles from '../manual.module.css'

const states={draft:'Aguardando confirmação',reviewed:'Confirmada na Central',routed:'Roteada',cancelled:'Cancelada'}
const paymentDay=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value.split('-').reverse().join('/'):'—'
const saleType=value=>SALE_TYPES.find(([key])=>key===value)?.[1]||'—'
export default function ManualSalesHistory(){
  const [name,setName]=useState(''),[applied,setApplied]=useState(''),[page,setPage]=useState(1),[refresh,setRefresh]=useState(0)
  const [data,setData]=useState({sales:[],count:0,limit:25}),[loading,setLoading]=useState(true),[error,setError]=useState('')
  useEffect(()=>{
    const controller=new AbortController()
    async function fetchSales(){
      setLoading(true);setError('')
      try{
        const {data:{session}}=await supabase.auth.getSession()
        const params=new URLSearchParams({history:'1',name:applied,page:String(page)})
        const response=await fetch('/api/admin/checkout/vendas/manual?'+params,{headers:{Authorization:'Bearer '+(session?.access_token||'')},cache:'no-store',signal:controller.signal})
        const result=await response.json()
        if(!response.ok)throw Error(result.error||'Não foi possível consultar as vendas.')
        if(!controller.signal.aborted)setData(result)
      }catch(e){if(!controller.signal.aborted){setData({sales:[],count:0,limit:25});setError(e.message)}}
      finally{if(!controller.signal.aborted)setLoading(false)}
    }
    fetchSales()
    return()=>controller.abort()
  },[applied,page,refresh])
  function search(e){e.preventDefault();setApplied(name.trim());setPage(1)}
  return <main className="central-home"><header className="cv-heading"><div><Link className="cv-link" href="/admin/checkout/vendas"><CentralIcon name="arrowLeft" size={15}/> Vendas</Link><h1>Vendas manuais</h1></div><div className="cv-actions"><Link className="central-primary" href="/admin/checkout/vendas/manual"><CentralIcon name="plus" size={15}/> Registrar venda manual</Link><button type="button" className="central-action" onClick={()=>setRefresh(v=>v+1)} disabled={loading}><CentralIcon name="refresh" size={15}/> Atualizar</button></div></header>
    <p className={styles.notice}>Registros de Pix recebidos fora do checkout. A confirmação na Central não comprova a entrega ao Papo Reto nem o lançamento no financeiro. Valores vinculados a pedidos do checkout não devem ser somados novamente.</p>
    <form onSubmit={search} className={styles.form}><label htmlFor="manual-history-search">Buscar por cliente</label><div className={styles.search}><input id="manual-history-search" type="search" value={name} maxLength={80} onChange={e=>setName(e.target.value)} placeholder="Nome da cliente"/><button type="submit" className={styles.searchButton}><CentralIcon name="search" size={17}/> Buscar</button><button type="button" className="central-action" onClick={()=>{setName('');setApplied('');setPage(1)}}>Limpar</button></div></form>
    <div className="cv-toolbar"><span className="cv-chip">{loading?'Consultando…':data.count+' registro(s)'}</span></div>
    {error&&<p className="central-error" role="alert">{error}</p>}
    {loading?<p role="status">Carregando vendas manuais…</p>:!error&&<><div className="cv-table-wrap"><table className="cv-table"><thead><tr><th>Data do Pix</th><th>Cliente</th><th>Produto e oferta</th><th>Classificação</th><th>Pix recebido</th><th>Valor comercial</th><th>Situação</th><th>Detalhes</th></tr></thead><tbody>
      {data.sales.map(s=><tr key={s.id}><td>{paymentDay(s.payment_date)}</td><td>{s.customer_name}</td><td><strong>{s.product_name}</strong><div>{s.offer_name}</div></td><td>{saleType(s.sale_type)}</td><td>{money(s.external_amount_cents)}</td><td>{money(s.external_amount_cents+s.checkout_subtotal_cents)}</td><td>{states[s.state]||s.state}</td><td><details><summary className="cv-link">Ver detalhes</summary><dl className={styles.historyDetails}><dt>Conta</dt><dd>{s.external_account||'—'}</dd><dt>Referência bancária</dt><dd>{s.external_reference||'—'}</dd><dt>Observações</dt><dd>{s.notes||'—'}</dd><dt>Pedido vinculado</dt><dd>{s.checkout_order_id?<Link className="cv-link" href={'/admin/checkout/vendas/'+s.checkout_order_id}>Consultar pedido</Link>:'Nenhum'}</dd><dt>Registro</dt><dd>{s.id}</dd></dl>{s.state==='draft'?<Link className="cv-link" href="/admin/checkout/vendas/manual">Abrir registros pendentes</Link>:<p className={styles.hint}>Registro confirmado: somente consulta.</p>}</details></td></tr>)}
      {data.sales.length===0&&<tr><td colSpan={8}>Nenhuma venda manual encontrada.</td></tr>}
    </tbody></table></div><div className="cv-more"><button type="button" className="central-action" disabled={page===1} onClick={()=>setPage(p=>p-1)}>Anterior</button><span>Página {page}</span><button type="button" className="central-action" disabled={page*data.limit>=data.count} onClick={()=>setPage(p=>p+1)}>Próxima</button></div></>}
  </main>
}
