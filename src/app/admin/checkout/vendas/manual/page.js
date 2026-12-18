'use client'
import {useState,useEffect,useRef} from 'react'
import Link from 'next/link'
import {supabase} from '@/lib/supabase'
import CentralIcon from '@/app/admin/central-vendas/CentralIcon'
import {money,date} from '../../CentralUI'
import {matchesProduct,parseReais,SALE_TYPES} from '@/lib/manualSales'
import styles from './manual.module.css'

const endpoint='/api/admin/checkout/vendas/manual'
async function api(query='',body){
  const {data:{session}}=await supabase.auth.getSession()
  const response=await fetch(endpoint+query,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+(session?.access_token||''),'Content-Type':'application/json'},cache:'no-store',...(body?{body:JSON.stringify(body)}:{})})
  const data=await response.json()
  if(!response.ok)throw Error(data.error||'Não foi possível concluir.')
  return data
}
export default function ManualSalePage(){
  const [products,setProducts]=useState([]),[query,setQuery]=useState(''),[productId,setProductId]=useState(''),[offerId,setOfferId]=useState('')
  const [customerSearch,setCustomerSearch]=useState(''),[customers,setCustomers]=useState([]),[customer,setCustomer]=useState(null),[orders,setOrders]=useState([]),[orderId,setOrderId]=useState('')
  const [name,setName]=useState(''),[email,setEmail]=useState(''),[phone,setPhone]=useState('')
  const [type,setType]=useState('new'),[originHint,setOriginHint]=useState(''),[tagHint,setTagHint]=useState(''),[tagCatalog,setTagCatalog]=useState(null),[tagError,setTagError]=useState(''),[confirmed,setConfirmed]=useState(false)
  const [account,setAccount]=useState('Nubank'),[amount,setAmount]=useState(''),[day,setDay]=useState(()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())),[reference,setReference]=useState(''),[notes,setNotes]=useState('')
  const [pending,setPending]=useState([]),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(null),[requestId,setRequestId]=useState('')
  useEffect(()=>{let active=true;api('?pending=1').then(data=>{if(active)setPending(data.drafts)}).catch(()=>{});return()=>{active=false}},[])
  useEffect(()=>{let active=true;const id=typeof window!=='undefined'?sessionStorage.getItem('central-manual-draft'):null;if(id)api('?draft_id='+encodeURIComponent(id)).then(data=>{if(active&&data.draft.state==='draft')setSaved(data.draft);else if(active)sessionStorage.removeItem('central-manual-draft')}).catch(()=>{});return()=>{active=false}},[])
  useEffect(()=>{let active=true;api('?crm_tags=1').then(data=>{if(active)setTagCatalog(data)}).catch(e=>{if(active)setTagError(e.message)});return()=>{active=false}},[])
  useEffect(()=>{let active=true;api().then(data=>{if(active)setProducts(data.products)}).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[])
  useEffect(()=>{let active=true;if(customerSearch.trim().length<2||customer)return;const timeout=setTimeout(()=>api('?customer='+encodeURIComponent(customerSearch)).then(data=>{if(active)setCustomers(data.customers)}).catch(e=>{if(active)setError(e.message)}),250);return()=>{active=false;clearTimeout(timeout)}},[customerSearch,customer])
  useEffect(()=>{let active=true;if(!customer)return;api('?customer_id='+customer.id).then(data=>{if(active)setOrders(data.orders)}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[customer])
  const product=products.find(p=>p.id===productId), offer=product?.offers.find(o=>o.id===offerId), order=orders.find(o=>o.id===orderId)
  const filtered=products.filter(p=>matchesProduct(p,query)).sort((a,b)=>Number(b.active!==false)-Number(a.active!==false))
  const productSearchRef=useRef(null),offerSelectRef=useRef(null)
  useEffect(()=>{if(productId)offerSelectRef.current?.focus()},[productId])
  function chooseProduct(p){setProductId(p.id);setOfferId('');setOrderId('');setTagHint('')}
  function changeProduct(){setProductId('');setOfferId('');setQuery('');setOrderId('');setTagHint('');requestAnimationFrame(()=>productSearchRef.current?.focus())}
  function searchProducts(){if(!loading&&query.trim()&&filtered.length===1)chooseProduct(filtered[0]);else productSearchRef.current?.focus()}
  function chooseOffer(id){setOfferId(id);setOrderId('')}
  function chooseCustomer(c){setCustomer(c);setName(c.name||'');setEmail(c.email||'');setPhone(c.phone||'');setCustomers([]);setOrderId('');setOrders([])}
  function clearCustomer(){setCustomer(null);setCustomerSearch('');setCustomers([]);setName('');setEmail('');setPhone('');setOrderId('');setOrders([])}
  async function save(event){event.preventDefault();if(saving||saved)return;setSaving(true);setError('');const id=requestId||crypto.randomUUID();setRequestId(id)
    try{const data=await api('',{request_id:id,product_id:productId,offer_id:offerId,customer_id:customer?.id||null,name,email,phone,sale_type:type,origin_hint:originHint,crm_tag_hint:tagHint,external_amount:amount,account,payment_date:day,external_reference:reference,checkout_order_id:orderId||null,notes});setSaved(data);if(data.state==='draft')sessionStorage.setItem('central-manual-draft',data.id)}
    catch(e){setError(e.message)}finally{setSaving(false)}}
  async function confirm(){if(saving||!saved||!confirmed)return;setSaving(true);setError('')
    try{const data=await api('',{action:'confirm',id:saved.id,confirm_receipt:true});setSaved(data);sessionStorage.removeItem('central-manual-draft')}catch(e){setError(e.message)}finally{setSaving(false)}}
  function resume(draft){setSaved(draft);setConfirmed(false);setError('');sessionStorage.setItem('central-manual-draft',draft.id)}
  function leaveDraft(){
    sessionStorage.removeItem('central-manual-draft');setSaved(null);setConfirmed(false);setRequestId('');setError('');
    setProductId('');setOfferId('');setQuery('');clearCustomer();setAmount('');setReference('');setOriginHint('');setTagHint('');setNotes('');
    api('?pending=1').then(data=>setPending(data.drafts)).catch(e=>setError(e.message));
  }
  const allowedTags=[...(tagCatalog?.tags||[]).filter(t=>String(t.code)===String(product?.code)).map(t=>t.name),...(tagCatalog?.internal&&type!=='new'?[tagCatalog.internal]:[])]
  const external=parseReais(amount)||0
  const checkoutCommercial=order?order.total_cents-order.interest_cents:0
  return <main className="central-home"><header className="cv-heading"><div><Link className="cv-link" href="/admin/checkout/vendas"><CentralIcon name="arrowLeft" size={15}/> Vendas</Link><h1>Registro manual de venda</h1></div><div className="cv-actions"><Link className="central-action" href="/admin/checkout/vendas/manual/historico">Histórico de vendas manuais</Link></div></header>
  <p className={styles.notice}>Registre o Pix que já foi recebido. A confirmação envia uma única venda ao Papo Reto para conferência, sem criar cobrança ou disparar mensagens.</p>
  {error&&<p className="central-error" role="alert">{error}</p>}
  {saved?<section className="central-chart-panel"><h2>{saved.state==='draft'?'Confira o comprovante':'Registro enviado para a fila do Papo Reto'}</h2><p>Referência: {saved.id}</p>{saved.state==='draft'?<><p><strong>{saved.customer_name}</strong> · {saved.product_name} ({saved.product_code}) · {SALE_TYPES.find(([key])=>key===saved.sale_type)?.[1]}</p><p>Pix: {money(saved.external_amount_cents)} · {saved.payment_date} · {saved.external_account}</p><p>Valor comercial: {money(saved.external_amount_cents+saved.checkout_subtotal_cents)}. Comprovante: {saved.external_reference}</p><label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Conferi o Pix recebido e os dados do registro.</label><button className="central-primary" type="button" onClick={confirm} disabled={saving||!confirmed||!saved.external_reference}>{saving?'Enfileirando…':'Confirmar e enviar para conferência'}</button><button type="button" className="central-action" onClick={leaveDraft} disabled={saving}>Deixar pendente e voltar aos registros</button></>:<p>A confirmação entrou na fila de webhooks; não representa confirmação de lançamento na planilha.</p>}<Link className="central-action" href="/admin/checkout/vendas/manual/historico">Ver histórico de vendas manuais</Link><Link className="central-action" href="/admin/checkout/vendas">Voltar às vendas</Link></section>:<form onSubmit={save} className={styles.form}>
    {pending.length>0&&<section className="central-chart-panel"><h2>Registros aguardando confirmação</h2>{pending.map(d=><button type="button" key={d.id} className={styles.result} onClick={()=>resume(d)}><strong>{d.customer_name} · {d.product_name}</strong><small>{d.payment_date} · Pix {money(d.external_amount_cents)}</small></button>)}</section>}
    <section className="central-chart-panel"><h2>Cliente</h2><label>Buscar cliente existente <div className={styles.search}><CentralIcon name="search"/><input value={customerSearch} disabled={!!customer} onChange={e=>{setCustomerSearch(e.target.value);setCustomers([])}} placeholder="Nome da cliente"/></div></label>
    {customer?<div className={styles.chosen}><strong>{customer.name}</strong><button type="button" className="central-action" onClick={clearCustomer}>Trocar</button></div>:customers.map(c=><button key={c.id} type="button" className={styles.result} onClick={()=>chooseCustomer(c)}><strong>{c.name}</strong><small>{c.email}</small></button>)}
    {!customer&&<div className={styles.grid}><label>Nome<input required value={name} onChange={e=>setName(e.target.value)}/></label><label>E-mail<input required type="email" value={email} onChange={e=>setEmail(e.target.value)}/></label><label>WhatsApp<input required value={phone} onChange={e=>setPhone(e.target.value)}/></label></div>}</section>
    <section className="central-chart-panel"><h2>Produto e oferta</h2>
    {product?<><div className={styles.selectedProduct}><div className={styles.selectedInfo}><span className={styles.selectedLabel}>Produto selecionado</span><strong>{product.name}</strong><small>Código: {product.code??'Sem código'} {product.active===false?'· Inativo':''}</small></div><button type="button" className="central-action" onClick={changeProduct}>Trocar produto</button></div>
    <label>Oferta<select ref={offerSelectRef} required value={offerId} onChange={e=>chooseOffer(e.target.value)}><option value="">Escolher oferta</option>{product.offers.map(o=><option key={o.id} value={o.id}>{o.name} · {money(o.price_cents)} {o.active===false?'(inativa)':''}</option>)}</select></label>{offer&&<small>Código da oferta: {offer.guru_offer_id||offer.id}</small>}</>:<>
    <label htmlFor="manual-product-search">Buscar por nome ou código</label><div className={styles.search}><input ref={productSearchRef} id="manual-product-search" type="search" placeholder="Nome, código do produto ou oferta" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();searchProducts()}}}/><button type="button" className={styles.searchButton} onClick={searchProducts}><CentralIcon name="search" size={17}/> Buscar</button></div>
    <div className={styles.results} aria-label="Resultados de produtos">{loading?<p>Carregando catálogo…</p>:filtered.length===0?<p>Nenhum produto encontrado.</p>:filtered.map(p=><button type="button" key={p.id} className={styles.result} onClick={()=>chooseProduct(p)}><strong>{p.name}</strong><small>Código: {p.code??'Não cadastrado'} {p.active===false?'· Inativo':''}</small></button>)}</div></>}</section>
    <section className="central-chart-panel"><h2>Classificação e etiquetas</h2><div className={styles.grid}><label>Tipo de venda<select value={type} onChange={e=>{setType(e.target.value);setTagHint('')}}>{SALE_TYPES.map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></label>
    <label>Origem informada (opcional)<input value={originHint} onChange={e=>setOriginHint(e.target.value)} placeholder="Somente se conhecida"/></label>
    <label>Etiqueta sugerida no Papo Reto (opcional)<select value={tagHint} onChange={e=>setTagHint(e.target.value)} disabled={!tagCatalog}><option value="">Seleção automática no Papo Reto</option>{allowedTags.map(tag=><option key={tag} value={tag}>{tag}</option>)}</select>{tagError&&<small>{tagError}</small>}</label></div>
    <p className={styles.hint}>A origem original, a etiqueta de produto e o Funil_Interno serão validados e geridos pelo Papo Reto. As sugestões não alteram etiquetas de contatos.</p></section>
    <section className="central-chart-panel"><h2>Pix recebido fora do checkout</h2><div className={styles.grid}><label>Valor do Pix (R$)<input required inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/></label><label>Data de recebimento<input type="date" required value={day} onChange={e=>setDay(e.target.value)}/></label><label>Conta de recebimento<input value={account} required onChange={e=>setAccount(e.target.value)}/></label><label>Referência bancária do comprovante (obrigatória para confirmar)<input required value={reference} onChange={e=>setReference(e.target.value)}/></label></div>
    {customer&&offer&&<label>Vincular pedido aprovado (opcional)<select value={orderId} onChange={e=>setOrderId(e.target.value)}><option value="">Somente pagamento externo</option>{orders.filter(o=>o.offer_id===offerId).map(o=><option key={o.id} value={o.id}>{date(o.paid_at)} · {money(o.total_cents-o.interest_cents)} · {o.pagarme_charge_id||o.id}</option>)}</select></label>}
    <div className={styles.summary}><span>Valor comercial previsto</span><strong>{money(external+checkoutCommercial)}</strong><span>Juros/diferença do checkout</span><span>{money(order?.interest_cents||0)}</span></div>
    <label>Observações<textarea rows={3} value={notes} onChange={e=>setNotes(e.target.value)}/></label></section>
    <div className={styles.actions}><button className="central-primary" type="submit" disabled={saving||!offerId||!external||!reference.trim()}>{saving?'Salvando…':'Salvar para conciliação'}</button></div>
  </form>}</main>
}
