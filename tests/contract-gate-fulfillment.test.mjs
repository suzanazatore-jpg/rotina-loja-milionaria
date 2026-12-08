import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source=readFileSync(new URL('../src/lib/checkoutFulfillmentServer.js',import.meta.url),'utf8')
  .replace("const { preparePaidPlanDraft } = await import('./contractsServer.js')", "const preparePaidPlanDraft = (db,order) => db.prepareDraft(order)")
  .replace("const { contractGate } = await import('./contractsServer.js')", "const contractGate = async()=>{throw new Error('queue temporarily unavailable')}")
  .replace(/from '(\.\/[^']+\.js)'/g,(_all,path)=>`from ${JSON.stringify(new URL(`../src/lib/${path.slice(2)}`,import.meta.url).href)}`)
const {fulfillPaidOrder}=await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)
test('falha de criação/fila solicita conciliação novamente sem registrar acesso concluído', async()=>{
  const saved={CONTRACTS_ENABLED:process.env.CONTRACTS_ENABLED,CHECKOUT_FULFILLMENT_ENABLED:process.env.CHECKOUT_FULFILLMENT_ENABLED}
  Object.assign(process.env,{CONTRACTS_ENABLED:'true',CHECKOUT_FULFILLMENT_ENABLED:'true'})
  let calls=0
  const db={from(table){assert.equal(table,'orders');calls++;const query={select(){return query},eq(){return query},single:async()=>({data:{id:'order',status:'paid',paid_at:'2026-11-01T12:00:00Z'},error:null})};return query}}
  try{
    await assert.rejects(fulfillPaidOrder(db,'order'),error=>error.status===503&&/conciliação/.test(error.message))
    assert.equal(calls,1)
  }finally{for(const[key,value]of Object.entries(saved)){if(value===undefined)delete process.env[key];else process.env[key]=value}}
})

test('a confirmação de compra prepara a revisão mesmo com a liberação de acesso desligada', async () => {
  const previous = process.env.CHECKOUT_FULFILLMENT_ENABLED
  process.env.CHECKOUT_FULFILLMENT_ENABLED = 'false'
  const order = { id: 'order', offer_id: 'fe99aef0-78f8-401b-9b37-955c6010581d', status: 'paid', paid_at: '2026-12-08T12:00:00Z' }
  const prepared = []
  const query = { select: () => query, eq: () => query, single: async () => ({ data: order }) }
  const db = { from: () => query, prepareDraft: async paidOrder => prepared.push(paidOrder) }
  try {
    assert.deepEqual(await fulfillPaidOrder(db, order.id), { fulfillment: 'disabled' })
    assert.deepEqual(prepared, [order])
  } finally {
    if (previous === undefined) delete process.env.CHECKOUT_FULFILLMENT_ENABLED
    else process.env.CHECKOUT_FULFILLMENT_ENABLED = previous
  }
})

