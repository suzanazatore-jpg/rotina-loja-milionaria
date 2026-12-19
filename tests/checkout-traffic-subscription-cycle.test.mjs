import test from 'node:test'
import assert from 'node:assert/strict'
import {verifiedTrafficInvoice,inspectTrafficInvoice,inspectRegisteredTrafficCharge} from '../src/lib/checkoutTrafficSubscriptionCycle.mjs'
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
const now=Date.parse('2027-01-12T14:00:00Z')
const customer={id:'cus_TEST',email:'exemplo@example.invalid'}
const local={productCode:'1715729806',singleProduct:true,originOrderId:id(1),customerId:id(2),offerId:id(3),expectedCents:60000,chargeId:'ch_TEST',subscriptionId:'sub_TEST',email:customer.email}
const charge={id:'ch_TEST',customer,amount:60000,status:'paid',payment_method:'credit_card',paid_at:'2027-01-11T12:00:00Z',invoice:{id:'in_TEST',subscription_id:'sub_TEST'}}
const invoice={id:'in_TEST',customer,amount:60000,status:'paid',payment_method:'credit_card',billing_at:'2027-01-11T00:00:00Z',period:{start_at:'2027-01-11T00:00:00Z',end_at:'2027-02-10T00:00:00Z'},subscription:{id:'sub_TEST'}}
const subscription={id:'sub_TEST',customer,code:id(1),payment_method:'credit_card',currency:'BRL',status:'active',current_cycle:{end_at:'2027-03-11T00:00:00Z'}}
const good={local,charge,invoice,subscription,now}
test('paid invoice supplies exact expiration; not the mutable current cycle',()=>{const x=verifiedTrafficInvoice(good);assert.equal(x.state,'paid');assert.equal(x.proof.period_end,'2027-02-10T00:00:00.000Z');assert.equal(x.accessAllowed,true);assert.equal(x.collectionAllowed,false)})
for (const [label,change] of [
 ['unpaid invoice despite active subscription',{invoice:{...invoice,status:'pending'}}],
 ['failed charge despite active subscription',{charge:{...charge,status:'failed'}}],
 ['wrong invoice',{invoice:{...invoice,id:'in_OTHER'}}],
 ['wrong subscription',{invoice:{...invoice,subscription:{id:'sub_OTHER'}}}],
 ['wrong customer',{invoice:{...invoice,customer:{...customer,id:'cus_OTHER'}}}],
 ['wrong product',{local:{...local,productCode:'other'}}],
 ['multiple products',{local:{...local,singleProduct:false}}],
 ['incorrect amount',{invoice:{...invoice,amount:59999}}],
 ['partial charge',{charge:{...charge,paid_amount:30000}}],
 ['refunded charge',{charge:{...charge,status:'refunded'}}],
 ['partial refund',{charge:{...charge,refunded_amount:1}}],
 ['no official period',{invoice:{...invoice,period:null}}],
 ['invalid period',{invoice:{...invoice,period:{start_at:invoice.period.end_at,end_at:invoice.period.start_at}}}],
 ['missing payment date',{charge:{...charge,paid_at:null}}],
 ['future payment',{charge:{...charge,paid_at:'2027-01-13T00:00:00Z'}}],
])test(label,()=>{const x=verifiedTrafficInvoice({...good,...change});assert.equal(x.state,'review_required');assert.equal(x.accessAllowed,false);assert.equal(x.collectionAllowed,false)})
test('old invoice received late cannot extend access',()=>{const x=verifiedTrafficInvoice({...good,now:Date.parse('2027-03-01T00:00:00Z')});assert.equal(x.state,'paid');assert.equal(x.accessAllowed,false)})
test('canceled subscription paid invoice blocks collection but does not reactivate',()=>{const x=verifiedTrafficInvoice({...good,subscription:{...subscription,status:'canceled'}});assert.equal(x.state,'paid');assert.equal(x.accessAllowed,false)})
test('only authenticated reads, never charge/renew',async()=>{let calls=[];const x=await inspectTrafficInvoice({local,now,gateway:async(path,options)=>{calls.push([path,options.method]);return {'/charges/ch_TEST':charge,'/subscriptions/sub_TEST':subscription,'/invoices/in_TEST':invoice}[path]}});assert.equal(x.state,'paid');assert.deepEqual(calls,[['/charges/ch_TEST','GET'],['/subscriptions/sub_TEST','GET'],['/invoices/in_TEST','GET']])})
test('gateway unavailable fails closed',async()=>assert.equal((await inspectTrafficInvoice({local,now,gateway:async()=>{throw Error()}})).state,'review_required'))
test('reads local exact registered order; no name matching',async()=>{const rows={subscriptions:{id:id(4),customer_id:id(2),offer_id:id(3),origin_order_id:id(1),pagarme_subscription_id:'sub_TEST'},orders:{id:id(1),customer_id:id(2),offer_id:id(3),total_cents:60000,event_id:'checkout:mock',payment_method:'credit_card'},offers:{id:id(3),product_id:id(5)},products:{id:id(5),code:1715729806,type:'subscription'},order_items:[{offer_id:id(3),product_id:id(5)}],customers:{id:id(2),email:customer.email}}
 const db={from(table){const q={select:()=>q,eq:()=>q,single:()=>q,then:(yes)=>yes({data:rows[table],error:null})};return q}}
 const x=await inspectRegisteredTrafficCharge(db,'ch_TEST','sub_TEST',{now,gateway:async path=>({'/charges/ch_TEST':charge,'/subscriptions/sub_TEST':subscription,'/invoices/in_TEST':invoice}[path])});assert.equal(x.state,'paid')
})
test('shadow disabled by default, no lookups or writes',async()=>{const {recordTrafficCycleShadow}=await import('../src/lib/checkoutTrafficSubscriptionCycle.mjs');assert.deepEqual(await recordTrafficCycleShadow({from(){throw Error('must not call')}},'ch_TEST','sub_TEST'),{state:'disabled'})})
test('shadow proof stored by invoice once and never renews/accesses',async()=>{
 const {recordTrafficCycleShadow}=await import('../src/lib/checkoutTrafficSubscriptionCycle.mjs')
 const rows={subscriptions:{id:id(4),customer_id:id(2),offer_id:id(3),origin_order_id:id(1),pagarme_subscription_id:'sub_TEST'},orders:{id:id(1),customer_id:id(2),offer_id:id(3),total_cents:60000,event_id:'checkout:mock',payment_method:'credit_card'},offers:{id:id(3),product_id:id(5)},products:{id:id(5),code:1715729806,type:'subscription'},order_items:[{offer_id:id(3),product_id:id(5)}],customers:{id:id(2),email:customer.email}}
 let stored=null,created=0
 const db={from(table){
   if(table==='webhook_events'){
      return {upsert:async row=>{if(!stored){stored=row;created++}return {error:null}},select:()=>({eq:()=>({single:async()=>({data:stored,error:null})})})}
   }
   const q={select:()=>q,eq:()=>q,single:()=>q,then:yes=>yes({data:rows[table],error:null})};return q
 }}
 const gateway=async path=>({'/charges/ch_TEST':charge,'/subscriptions/sub_TEST':subscription,'/invoices/in_TEST':invoice}[path])
 const call=()=>recordTrafficCycleShadow(db,'ch_TEST','sub_TEST',{enabled:true,now,gateway})
 const a=await call(),b=await call();assert.equal(a.state,'paid');assert.equal(a.accessAllowed,false);assert.equal(b.state,'paid');assert.equal(created,1)
 stored.payload.period_end='2027-02-11T00:00:00.000Z';assert.equal((await call()).reason,'invoice_duplicate_conflict')
})
test('renewal adapter cannot run in preview or before explicit activation',async()=>{
 const {recordTrafficCycleRenewal}=await import('../src/lib/checkoutTrafficSubscriptionCycle.mjs');
 const db={rpc(){throw Error('must not call')},from(){throw Error('must not call')}};
 for(const env of [{},{TRAFFIC_SUBSCRIPTION_RENEWAL_ENABLED:'true',VERCEL_ENV:'preview',PAGARME_BASE_URL:'https://api.pagar.me/core/v5'},{TRAFFIC_SUBSCRIPTION_RENEWAL_ENABLED:'true',VERCEL_ENV:'production',PAGARME_BASE_URL:'https://sdx-api.pagar.me/core/v5'}])assert.deepEqual(await recordTrafficCycleRenewal(db,id(1),'ch_TEST','sub_TEST',{env}),{state:'disabled'});
});
test('future invoice never grants early access',()=>{const x=verifiedTrafficInvoice({...good,invoice:{...invoice,period:{start_at:'2027-01-13T00:00:00Z',end_at:'2027-02-12T00:00:00Z'}}});assert.equal(x.state,'paid');assert.equal(x.accessAllowed,false)});
