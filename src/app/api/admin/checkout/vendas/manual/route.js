import {createHash,randomUUID} from 'node:crypto'
import {checkoutAdminClient, ADMIN_EMAIL} from '@/lib/checkoutAdminServer'
import {after} from 'next/server'
import {sendWebhook,processOutboundWebhooks} from '@/lib/checkoutOutboundServer'
import {allRows} from '@/lib/centralRecords'
import {validId,validateManualSale,validateManualDateCorrection} from '@/lib/manualSales'
export const dynamic = 'force-dynamic'
const routerUrl='https://swrxcjgowjakfsypolfv.supabase.co/functions/v1/commercial-router'
const draftFields='id,state,customer_name,product_name,product_code,offer_name,sale_type,external_amount_cents,checkout_subtotal_cents,external_reference,payment_date,external_account'
const production=()=>process.env.VERCEL_ENV==='production'&&process.env.PAGARME_BASE_URL==='https://api.pagar.me/core/v5'&&process.env.CHECKOUT_OUTBOUND_WEBHOOKS_ENABLED==='true'
const json = (value,status=200) => Response.json(value,{status,headers:{'Cache-Control':'no-store'}})
async function admin(request) {
  const db = checkoutAdminClient()
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return null
  const {data:{user},error} = await db.auth.getUser(token)
  return !error && user?.email?.toLowerCase() === ADMIN_EMAIL ? {db,user} : null
}
async function checked(result) {
  const {data,error}=await result
  if (error) throw error
  return data
}
export async function GET(request) {
  try {
    const auth=await admin(request)
    if (!auth) return json({error:'Acesso restrito.'},403)
    const {db}=auth
    const query=new URL(request.url).searchParams
    if(query.get('crm_tags')==='1'){
      if(!production())return json({error:'Catálogo do CRM disponível somente na produção.'},503)
      const hook=await checked(db.from('outbound_webhooks').select('id,url,secret').eq('url',routerUrl).eq('active',true).eq('payload_format','native').is('product_ids',null).maybeSingle())
      if(!hook)return json({error:'Catálogo do CRM indisponível.'},503)
      const id=randomUUID(),response=await sendWebhook(routerUrl,{id,event:'commercial.tags.list',environment:'live',created_at:new Date().toISOString()},hook.secret,id,undefined,{responseLimit:32768})
      if(response.status!==200||response.truncated)return json({error:'Catálogo do CRM indisponível.'},503)
      const catalog=JSON.parse(response.body)
      return json({tags:catalog.tags||[],internal:catalog.internal||null})
    }
    if(query.get('history')==='1'){
      const rawPage=Number(query.get('page')||1)
      const page=Number.isSafeInteger(rawPage)&&rawPage>0&&rawPage<=10000?rawPage:1
      const limit=25
      const term=(query.get('name')||'').trim().replace(/[^\p{L}\p{N} .'’-]/gu,'').slice(0,80)
      let records=db.from('checkout_manual_sale_drafts').select(draftFields+',created_at,checkout_order_id,notes,sale_date,date_revision,last_date_correction_id',{count:'exact'}).eq('created_by',auth.user.id)
      if(term)records=records.ilike('customer_name','%'+term+'%')
      const {data,error,count}=await records.order('payment_date',{ascending:false}).order('created_at',{ascending:false}).order('id').range((page-1)*limit,page*limit-1)
      if(error)throw error
      const rows=data||[]
      const ids=rows.filter(s=>s.state==='reviewed'||s.state==='routed').map(s=>s.last_date_correction_id||s.id)
      const deliveries=ids.length?await checked(db.from('webhook_deliveries').select('id,status,event_type').in('id',ids)):[]
      const byId=new Map(deliveries.map(d=>[d.id,d]))
      const sales=rows.map(s=>{
        const delivery=byId.get(s.last_date_correction_id||s.id)
        const matches=delivery?.event_type===(s.last_date_correction_id?'sale.manual_dates_corrected':'sale.manual_confirmed')
        const sync_status=matches?delivery.status:null
        return {...s,sale_date:s.sale_date||s.payment_date,sync_status,
          can_edit_dates:['reviewed','routed'].includes(s.state)&&!s.checkout_order_id&&sync_status==='delivered'}
      })
      return json({sales,count:count||0,limit,page})
    }
    const correctionsId=query.get('corrections')
    if(correctionsId!==null){
      if(!validId(correctionsId))return json({error:'Registro inválido.'},400)
      const owner=await checked(db.from('checkout_manual_sale_drafts').select('id').eq('id',correctionsId).eq('created_by',auth.user.id).maybeSingle())
      if(!owner)return json({error:'Registro não encontrado.'},404)
      const corrections=await checked(db.from('checkout_manual_date_corrections').select('id,revision,previous_sale_date,previous_payment_date,sale_date,payment_date,reason,created_at').eq('draft_id',owner.id).eq('admin_id',auth.user.id).order('revision',{ascending:false}).limit(100))
      return json({corrections})
    }
    if(query.get('pending')==='1'){
      const drafts=await checked(db.from('checkout_manual_sale_drafts').select(draftFields).eq('created_by',auth.user.id).eq('state','draft').order('created_at',{ascending:false}).limit(100))
      return json({drafts})
    }
    const draftId=query.get('draft_id')
    if(draftId){
      if(!validId(draftId))return json({error:'Registro inválido.'},400)
      const draft=await checked(db.from('checkout_manual_sale_drafts').select(draftFields).eq('created_by',auth.user.id).eq('id',draftId).maybeSingle())
      return draft?json({draft}):json({error:'Registro não encontrado.'},404)
    }
    const customerId=query.get('customer_id')
    const search=query.get('customer')
    if (customerId) {
      if (!validId(customerId)) return json({error:'Cliente inválido.'},400)
      const orders=await checked(db.from('orders').select('id,offer_id,pagarme_charge_id,paid_at,subtotal_cents,total_cents,interest_cents').eq('customer_id',customerId).eq('status','paid').order('paid_at',{ascending:false}).limit(50))
      return json({orders})
    }
    if (search !== null) {
      const term=search.trim().replace(/[^\p{L}\p{N}@ .+_-]/gu,'').slice(0,80)
      if (term.length<2) return json({customers:[]})
      const rows=await checked(db.from('customers').select('id,name,email,phone').ilike('name','%'+term.replace(/_/g,'\\_')+'%').order('name').limit(30))
      return json({customers:rows})
    }
    const [products,offers]=await Promise.all([
      allRows(()=>db.from('products').select('id,name,code,slug,marketplace_id,active').order('name').order('id'),10000),
      allRows(()=>db.from('offers').select('id,name,slug,product_id,price_cents,guru_offer_id,active').order('name').order('id'),10000)
    ])
    const byProduct=new Map()
    for(const offer of offers){const list=byProduct.get(offer.product_id)||[];list.push(offer);byProduct.set(offer.product_id,list)}
    return json({products:products.map(p=>({...p,offers:byProduct.get(p.id)||[]}))})
  }catch(error){console.error('manual sales read',error?.code||'error');return json({error:'Não foi possível consultar os registros.'},503)}
}
export async function POST(request) {
  try {
    const auth=await admin(request)
    if(!auth)return json({error:'Acesso restrito.'},403)
    const {db,user}=auth
    let body,row
    try{body=await request.json()}catch{return json({error:'Registro inválido.'},400)}
    if(body?.action==='correct_dates'||body?.action==='retry_date_correction'){
      if(!production())return json({error:'Correções comerciais desabilitadas neste ambiente.'},503)
      let params,rpc
      if(body.action==='correct_dates'){
        try{params=validateManualDateCorrection(body)}catch(error){return json({error:error.message},400)}
        rpc='checkout_correct_manual_sale_dates'
      }else{
        if(!validId(body.id))return json({error:'Registro inválido.'},400)
        params={p_draft:body.id};rpc='checkout_retry_manual_date_correction'
      }
      const result=await db.rpc(rpc,{...params,p_admin:user.id})
      if(result.error){
        const errors={no_changes:'Nenhuma data foi alterada.',revision_conflict:'O registro foi atualizado. Atualize o histórico antes de tentar novamente.',correction_pending:'A correção anterior ainda não foi sincronizada.',original_not_delivered:'A venda original ainda não foi confirmada no Papo Reto.',standalone_confirmed_required:'A edição é exclusiva de Pix avulso confirmado.',correction_not_failed:'A correção não está em situação de reenvio.'}
        return json({error:errors[result.error.message]||'Não foi possível corrigir. Atualize e confira a situação do registro.'},409)
      }
      after(async()=>{try{await processOutboundWebhooks(db,{deliveryIds:[result.data.delivery_id]})}catch{console.error('manual date correction: fila pendente')}})
      return json(result.data)
    }
    if(body?.action==='confirm'){
      if(!production())return json({error:'Envio comercial desabilitado neste ambiente.'},503)
      if(!validId(body.id)||body.confirm_receipt!==true)return json({error:'Confirme o comprovante do Pix.'},400)
      const result=await db.rpc('checkout_confirm_manual_sale',{p_draft:body.id,p_admin:user.id})
      if(result.error)return json({error:'Não foi possível confirmar. Verifique a referência bancária, o pedido pago e o roteador.'},409)
      after(async()=>{try{await processOutboundWebhooks(db,{deliveryIds:[result.data.delivery_id]})}catch{console.error('manual sale: fila pendente')}})
      return json(result.data)
    }
    try{row=validateManualSale(body)}catch(error){return json({error:error.message},400)}
    const fingerprint=createHash('sha256').update(JSON.stringify(row)).digest('hex')
    const existing=await checked(db.from('checkout_manual_sale_drafts').select(draftFields+',request_fingerprint').eq('created_by',user.id).eq('request_id',row.request_id).maybeSingle())
    if(existing)return existing.request_fingerprint===fingerprint?json({...Object.fromEntries(Object.entries(existing).filter(([k])=>k!=='request_fingerprint')),duplicate:true}):json({error:'A tentativa anterior já salvou dados diferentes. Confira o registro antes de repetir.'},409)
    const [product,offer,customer]=await Promise.all([
      checked(db.from('products').select('id,name,code').eq('id',row.product_id).maybeSingle()),
      checked(db.from('offers').select('id,name,product_id').eq('id',row.offer_id).maybeSingle()),
      row.customer_id?checked(db.from('customers').select('id,name,email,phone').eq('id',row.customer_id).maybeSingle()):null
    ])
    if(!product||!offer||offer.product_id!==product.id)return json({error:'Produto e oferta não correspondem.'},400)
    if(row.customer_id&&!customer)return json({error:'Cliente não encontrada.'},400)
    if(customer)Object.assign(row,{customer_name:customer.name,customer_email:customer.email,customer_phone:customer.phone})
    let subtotal=0,total=0
    if(row.checkout_order_id){
      const order=await checked(db.from('orders').select('id,customer_id,offer_id,status,subtotal_cents,total_cents,interest_cents').eq('id',row.checkout_order_id).maybeSingle())
      if(!order||order.status!=='paid'||order.customer_id!==row.customer_id||order.offer_id!==offer.id)return json({error:'O pedido precisa estar aprovado e pertencer à mesma cliente e oferta.'},400)
      subtotal=order.total_cents-order.interest_cents;total=order.total_cents
    }
    const insert={...row,request_fingerprint:fingerprint,created_by:user.id,product_name:product.name,product_code:product.code==null?null:String(product.code),offer_name:offer.name,
      checkout_subtotal_cents:subtotal,checkout_total_cents:total}
    const result=await db.from('checkout_manual_sale_drafts').insert(insert).select(draftFields).single()
    if(result.error?.code==='23505') {
      const retry=await checked(db.from('checkout_manual_sale_drafts').select(draftFields+',request_fingerprint').eq('created_by',user.id).eq('request_id',row.request_id).maybeSingle())
      return retry?.request_fingerprint===fingerprint?json({...Object.fromEntries(Object.entries(retry).filter(([k])=>k!=='request_fingerprint')),duplicate:true}):json({error:'Este Pix ou pedido já está vinculado a um registro manual.'},409)
    }
    if(result.error)throw result.error
    return json(result.data,201)
  }catch(error){console.error('manual sales write',error?.code||'error');return json({error:'Não foi possível salvar o rascunho. Nenhuma venda foi disparada.'},503)}
}
