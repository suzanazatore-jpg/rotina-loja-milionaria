'use client'
import {useState,useEffect} from 'react'
import Link from 'next/link'
import {supabase} from '@/lib/supabase'
import CentralIcon from '@/app/admin/central-vendas/CentralIcon'
import {money,date} from '../../CentralUI'
import {matchesProduct,parseReais,SALE_TYPES,commercialTag} from '@/lib/manualSales'
import styles from './manual.module.css'

const endpoint='/api/admin/checkout/vendas/manual'
async function api(query='',body){
  const {data:{session}}=await supabase.auth.getSession()
  const response=await fetch(endpoint+query,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+(session?.access_token||''),'Content-Type':'application/json'},cache:'no-store',...(body?{body:JSON.stringify(body)}:{})})
  const data=await response.json()
  if(!response.ok)throw Error(data.error||'Não foi possível concluir.')
  return data
}
const origins=['Isca_Paga','Isca_gratis_ebook_evs','Isca_gratis_ebook','Isca_gratis_ebook_estoque','Isca_gratis_aplic_direta','Isca_gratuita_aula_gratis','Social_Seller']
export default function ManualSalePage(){
  const [products,setProducts]=useState([]),[query,setQuery]=useState(''),[productId,setProductId]=useState(''),[offerId,setOfferId]=useState('')
  const [customerSearch,setCustomerSearch]=useState(''),[customers,setCustomers]=useState([]),[customer,setCustomer]=useState(null),[orders,setOrders]=useState([]),[orderId,setOrderId]=useState('')
  const [name,setName]=useState(''),[email,setEmail]=useState(''),[phone,setPhone]=useState('')
  const [type,setType]=useState('new'),[originalTag,setOriginalTag]=useState(''),[tag,setTag]=useState(''),[productTag,setProductTag]=useState('')
  const [account,setAccount]=useState('Nubank'),[amount,setAmount]=useState(''),[day,setDay]=useState(()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())),[reference,setReference]=useState(''),[notes,setNotes]=useState('')
  const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(null),[requestId,setRequestId]=useState('')
  useEffect(()=>{let active=true;api().then(data=>{if(active)setProducts(data.products)}).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[])
  useEffect(()=>{let active=true;if(customerSearch.trim().length<2||customer)return;const timeout=setTimeout(()=>api('?customer='+encodeURIComponent(customerSearch)).then(data=>{if(active)setCustomers(data.customers)}).catch(e=>{if(active)setError(e.message)}),250);return()=>{active=false;clearTimeout(timeout)}},[customerSearch,customer])
  useEffect(()=>{let active=true;if(!customer)return;api('?customer_id='+customer.id).then(data=>{if(active)setOrders(data.orders)}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[customer])
  const product=products.find(p=>p.id===productId), offer=product?.offers.find(o=>o.id===offerId), order=orders.find(o=>o.id===orderId)
  const filtered=products.filter(p=>matchesProduct(p,query))
  const commercial=commercialTag(type,tag)
  function chooseProduct(p){setProductId(p.id);setOfferId('');setOrderId('');setProductTag(p.botconversa_tag||'')}
  function chooseOffer(id){setOfferId(id);setOrderId('');const selected=product?.offers.find(o=>o.id===id);if(selected)setAmount((selected.price_cents/100).toFixed(2).replace('.',','))}
  function chooseCustomer(c){setCustomer(c);setName(c.name||'');setEmail(c.email||'');setPhone(c.phone||'');setCustomers([]);setOrderId('');setOrders([])}
  function clearCustomer(){setCustomer(null);setCustomerSearch('');setCustomers([]);setName('');setEmail('');setPhone('');setOrderId('');setOrders([])}
  async function save(event){event.preventDefault();if(saving||saved)return;setSaving(true);setError('');const id=requestId||crypto.randomUUID();setRequestId(id)
    try{const data=await api('',{request_id:id,product_id:productId,offer_id:offerId,customer_id:customer?.id||null,name,email,phone,sale_type:type,original_tag:originalTag,commercial_tag:commercial,product_tag:productTag,external_amount:amount,account,payment_date:day,external_reference:reference,checkout_order_id:orderId||null,notes});setSaved(data)}
    catch(e){setError(e.message)}finally{setSaving(false)}}
  const external=parseReais(amount)||0
  return <main className="central-home"><header className="cv-heading"><div><Link className="cv-link" href="/admin/checkout/vendas"><CentralIcon name="arrowLeft" size={15}/> Vendas</Link><h1>Registro manual de venda</h1></div></header>
  <p className={styles.notice}>Preparação para conciliação. O registro fica em revisão, sem emitir cobrança, liberar acesso, atualizar indicadores ou disparar mensagens.</p>
  {error&&<p className="central-error" role="alert">{error}</p>}
  {saved?<section className="central-chart-panel"><h2>Rascunho registrado</h2><p>Aguardando conciliação e integração. Referência: {saved.id}</p><Link className="central-action" href="/admin/checkout/vendas">Voltar às vendas</Link></section>:<form onSubmit={save} className={styles.form}>
    <section className="central-chart-panel"><h2>Cliente</h2><label>Buscar cliente existente <div className={styles.search}><CentralIcon name="search"/><input value={customerSearch} disabled={!!customer} onChange={e=>{setCustomerSearch(e.target.value);setCustomers([])}} placeholder="Nome da cliente"/></div></label>
    {customer?<div className={styles.chosen}><strong>{customer.name}</strong><button type="button" className="central-action" onClick={clearCustomer}>Trocar</button></div>:customers.map(c=><button key={c.id} type="button" className={styles.result} onClick={()=>chooseCustomer(c)}><strong>{c.name}</strong><small>{c.email}</small></button>)}
    {!customer&&<div className={styles.grid}><label>Nome<input required value={name} onChange={e=>setName(e.target.value)}/></label><label>E-mail<input required type="email" value={email} onChange={e=>setEmail(e.target.value)}/></label><label>WhatsApp<input required value={phone} onChange={e=>setPhone(e.target.value)}/></label></div>}</section>
    <section className="central-chart-panel"><h2>Produto e oferta</h2><label>Buscar por nome ou código<div className={styles.search}><CentralIcon name="search"/><input placeholder="Nome, código do produto ou oferta" value={query} onChange={e=>setQuery(e.target.value)}/></div></label>
    <div className={styles.results}>{loading?<p>Carregando catálogo…</p>:filtered.length===0?<p>Nenhum produto encontrado.</p>:filtered.map(p=><button type="button" key={p.id} className={styles.result} aria-pressed={productId===p.id} onClick={()=>chooseProduct(p)}><strong>{p.name}</strong><small>Código: {p.code??'Não cadastrado'} {p.active===false?'· Inativo':''}</small></button>)}</div>
    {product&&<><p>Selecionado: <strong>{product.name}</strong> · {product.code??'Sem código'}</p><label>Oferta<select required value={offerId} onChange={e=>chooseOffer(e.target.value)}><option value="">Escolher oferta</option>{product.offers.map(o=><option key={o.id} value={o.id}>{o.name} · {money(o.price_cents)} {o.active===false?'(inativa)':''}</option>)}</select></label>{offer&&<small>Código da oferta: {offer.guru_offer_id||offer.id}</small>}</>}</section>
    <section className="central-chart-panel"><h2>Classificação e etiquetas</h2><div className={styles.grid}><label>Tipo de venda<select value={type} onChange={e=>setType(e.target.value)}>{SALE_TYPES.map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></label>
    <label>Tag Original<input list="manual-origin" value={originalTag} onChange={e=>setOriginalTag(e.target.value)} placeholder="Preservar a origem confirmada"/><datalist id="manual-origin">{origins.map(o=><option key={o} value={o}/>)}</datalist></label>
    <label>Tag comercial<input value={commercial||''} disabled={type!=='new'} onChange={e=>setTag(e.target.value)} placeholder="Etiqueta comercial"/></label>
    <label>Etiqueta do produto<input value={productTag} onChange={e=>setProductTag(e.target.value)} placeholder="Etiqueta cadastrada no produto"/></label></div>
    <p className={styles.hint}>O Funil_Interno é atribuído automaticamente a renovações, upsells e recorrências. A origem continua independente.</p></section>
    <section className="central-chart-panel"><h2>Pix recebido fora do checkout</h2><div className={styles.grid}><label>Valor do Pix (R$)<input required inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/></label><label>Data de recebimento<input type="date" required value={day} onChange={e=>setDay(e.target.value)}/></label><label>Conta de recebimento<input value={account} required onChange={e=>setAccount(e.target.value)}/></label><label>Referência bancária (se disponível)<input value={reference} onChange={e=>setReference(e.target.value)}/></label></div>
    {customer&&offer&&<label>Vincular pedido aprovado (opcional)<select value={orderId} onChange={e=>setOrderId(e.target.value)}><option value="">Somente pagamento externo</option>{orders.filter(o=>o.offer_id===offerId).map(o=><option key={o.id} value={o.id}>{date(o.paid_at)} · {money(o.subtotal_cents)} · {o.pagarme_charge_id||o.id}</option>)}</select></label>}
    <div className={styles.summary}><span>Valor comercial previsto</span><strong>{money(external+(order?.subtotal_cents||0))}</strong><span>Juros/diferença do checkout</span><span>{money((order?.total_cents||0)-(order?.subtotal_cents||0))}</span></div>
    <label>Observações<textarea rows={3} value={notes} onChange={e=>setNotes(e.target.value)}/></label></section>
    <div className={styles.actions}><button className="central-primary" type="submit" disabled={saving||!offerId||!external}>{saving?'Salvando…':'Salvar para conciliação'}</button></div>
  </form>}</main>
}
