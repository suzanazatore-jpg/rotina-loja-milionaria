// Read-only Pagar.me v5 verification. No POST, charge, renewal, access mutation,
// or message is performed by this module. Do not derive payment from subscription.active.
export const TRAFFIC_CODE = '1715729806'
const id = (value, prefix) => typeof value === 'string' && new RegExp('^'+prefix+'_[a-zA-Z0-9]{1,90}$').test(value)
const uuid = s => typeof s==='string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s)
const cents = n => Number.isSafeInteger(n) && n > 0
const instant = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(s) && Number.isFinite(Date.parse(s))
const reject = reason => ({state:'review_required',reason,collectionAllowed:false,accessAllowed:false})
const normalizeEmail = v => typeof v === 'string' ? v.trim().toLowerCase() : ''
export function verifiedTrafficInvoice({local,charge,invoice,subscription,now=Date.now()}) {
  if (!local || String(local.productCode)!==TRAFFIC_CODE || !uuid(local.originOrderId) ||
      !uuid(local.customerId) || !uuid(local.offerId) || local.singleProduct!==true || !cents(local.expectedCents) ||
      !id(local.subscriptionId,'sub') || !id(local.chargeId,'ch') || !normalizeEmail(local.email))
    return reject('local_identity_required')
  if (!charge || !invoice || !subscription || charge.id!==local.chargeId || !id(charge.invoice?.id,'in') ||
      invoice.id!==charge.invoice.id || subscription.id!==local.subscriptionId ||
      (charge.invoice.subscription_id || charge.invoice.subscription?.id)!==subscription.id ||
      invoice.subscription?.id!==subscription.id || subscription.code!==local.originOrderId)
    return reject('invoice_identity_mismatch')
  if (!id(subscription.customer?.id,'cus') || charge.customer?.id !== subscription.customer.id ||
      invoice.customer?.id !== subscription.customer.id ||
      [charge.customer?.email,invoice.customer?.email,subscription.customer?.email].some(email=>normalizeEmail(email)!==normalizeEmail(local.email)))
    return reject('customer_mismatch')
  if (subscription.payment_method!=='credit_card' || charge.payment_method!=='credit_card' ||
      invoice.payment_method!=='credit_card' || subscription.currency!=='BRL' ||
      invoice.amount!==local.expectedCents || charge.amount!==local.expectedCents)
    return reject('payment_amount_or_method_mismatch')
  if (charge.status!=='paid' || invoice.status!=='paid') return reject('payment_not_confirmed')
  if (charge.paid_amount!=null && charge.paid_amount!==local.expectedCents) return reject('partial_payment')
  if (charge.refunded_amount!=null && charge.refunded_amount!==0) return reject('reversal_review')
  const start=invoice.period?.start_at, end=invoice.period?.end_at
  const paid=charge.paid_at
  if (!instant(start)||!instant(end)||!instant(paid)||!instant(invoice.billing_at) ||
      !Number.isFinite(now) || Date.parse(start)>=Date.parse(end)||Date.parse(paid)>now ||
      Date.parse(end)-Date.parse(start)>32*86400000)
    return reject('invoice_period_required')
  // Do not borrow current_cycle.end_at: a late paid event may belong to an older invoice.
  // The stored billing interval of the offer / real start/end is never altered.
  return {state:'paid', collectionAllowed:false, accessAllowed:subscription.status==='active'&&Date.parse(start)<=now&&Date.parse(end)>now,
    proof:{product_code:TRAFFIC_CODE,origin_order_id:local.originOrderId,offer_id:local.offerId,
      subscription_id:subscription.id,invoice_id:invoice.id,charge_id:charge.id,amount_cents:invoice.amount,
      period_start:new Date(start).toISOString(),period_end:new Date(end).toISOString(),
      billing_at:new Date(invoice.billing_at).toISOString(),paid_at:new Date(paid).toISOString(),
      subscription_status:subscription.status,verified_at:new Date(now).toISOString()}}
}
export async function inspectTrafficInvoice({local,gateway,now=Date.now()}){
  if (!local||String(local.productCode)!==TRAFFIC_CODE) return reject('wrong_product')
  if (!id(local.chargeId,'ch')||!id(local.subscriptionId,'sub')||typeof gateway!=='function') return reject('local_identity_required')
  try {
    const charge=await gateway('/charges/'+local.chargeId,{method:'GET'})
    const subscription=await gateway('/subscriptions/'+local.subscriptionId,{method:'GET'})
    if (!id(charge?.invoice?.id,'in')) return reject('invoice_identity_mismatch')
    const invoice=await gateway('/invoices/'+charge.invoice.id,{method:'GET'})
    return verifiedTrafficInvoice({local,charge,invoice,subscription,now})
  } catch {return reject('gateway_unavailable')}
}
// Server-side lookup with a bounded scope; no caller-provided customer or amount.
export async function inspectRegisteredTrafficCharge(db,chargeId,subscriptionId,{gateway,now=Date.now()}={}){
  if(!id(chargeId,'ch')||!id(subscriptionId,'sub'))return reject('local_identity_required')
  async function one(q){const {data,error}=await q;if(error||!data)throw Error('lookup');return data}
  try {
    const sub=await one(db.from('subscriptions').select('id,customer_id,offer_id,origin_order_id,pagarme_subscription_id').eq('pagarme_subscription_id',subscriptionId).single())
    const order=await one(db.from('orders').select('id,customer_id,offer_id,total_cents,event_id,payment_method').eq('id',sub.origin_order_id).single())
    const offer=await one(db.from('offers').select('id,product_id').eq('id',sub.offer_id).single())
    const product=await one(db.from('products').select('id,code,type').eq('id',offer.product_id).single())
    if(String(product.code)!==TRAFFIC_CODE)return reject('wrong_product')
    const items=await one(db.from('order_items').select('product_id,offer_id,kind').eq('order_id',order.id))
    const customer=await one(db.from('customers').select('id,email').eq('id',sub.customer_id).single())
    if(order.customer_id!==sub.customer_id||order.offer_id!==sub.offer_id||order.payment_method!=='credit_card'||!order.event_id?.startsWith('checkout:')||
      product.type!=='subscription'||items.length!==1||items[0].product_id!==product.id||items[0].offer_id!==offer.id)return reject('local_identity_required')
    return inspectTrafficInvoice({local:{productCode:product.code,singleProduct:true,originOrderId:order.id,
      customerId:customer.id,offerId:offer.id,email:customer.email,expectedCents:order.total_cents,
      subscriptionId,chargeId},gateway,now})
  } catch{return reject('local_lookup_unavailable')}
}

// Shadow mode only: persist the authenticated read, never grant access or send.
// A duplicate invoice must not create a duplicate record or silently replace it.
// Conflicting charges, reversals and missing dates require manual reconciliation.
export async function recordTrafficCycleShadow(db,chargeId,subscriptionId,{gateway,now=Date.now(),enabled=false}={}){
  if(enabled!==true)return {state:'disabled'}
  const result=await inspectRegisteredTrafficCharge(db,chargeId,subscriptionId,{gateway,now})
  if(result.state!=='paid')return result
  const {proof}=result
  const marker='traffic-invoice:'+proof.invoice_id
  const {error}=await db.from('webhook_events').upsert({
    pagarme_event_id:marker,type:'traffic.subscription_cycle_shadow',
    payload:proof,processed_at:new Date(now).toISOString()
  },{onConflict:'pagarme_event_id',ignoreDuplicates:true})
  if(error)return reject('shadow_receipt_unavailable')
  const saved=await db.from('webhook_events').select('payload').eq('pagarme_event_id',marker).single()
  if(saved.error||!saved.data?.payload)return reject('shadow_receipt_unavailable')
  const identityKeys=['product_code','origin_order_id','offer_id','subscription_id','invoice_id','charge_id','amount_cents','period_start','period_end','billing_at','paid_at']
  if(identityKeys.some(k=>saved.data.payload[k]!==proof[k]))return reject('invoice_duplicate_conflict')
  // A historical shadow proof is not authority to reactivate after cancellation
  // or refund; future grant/collection decisions must requery the live source.
  return {...result,shadow:true,accessAllowed:false}
}

// Only after native sandbox homologation and explicit server activation.
export async function recordTrafficCycleRenewal(db,orderId,chargeId,subscriptionId,{gateway,now=Date.now(),env=process.env}={}){
 if(env.TRAFFIC_SUBSCRIPTION_RENEWAL_ENABLED!=='true'||env.VERCEL_ENV!=='production'||env.PAGARME_BASE_URL!=='https://api.pagar.me/core/v5')return {state:'disabled'};
 if(!uuid(orderId))return reject('local_identity_required');
 const flag=await db.rpc('checkout_is_traffic_subscription_order',{p_order:orderId});
 if(flag.error)return reject('local_lookup_unavailable');
 if(flag.data!==true)return {state:'not_applicable'};
 const result=await inspectRegisteredTrafficCharge(db,chargeId,subscriptionId,{gateway,now});
 if(result.state!=='paid'||result.proof.subscription_status!=='active')return reject(result.reason||'subscription_not_active');
 const saved=await db.rpc('checkout_record_traffic_gateway_period',{p_order:orderId,p_proof:{...result.proof,environment:'live'}});
 if(saved.error||saved.data?.status!=='accepted')return reject(saved.data?.reason||'cycle_record_unavailable');
 return {...result,duplicate:saved.data.duplicate};
}
