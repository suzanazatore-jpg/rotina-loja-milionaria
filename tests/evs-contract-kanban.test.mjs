import assert from 'node:assert/strict'
import test from 'node:test'
import { syncEvsContractCard } from '../src/lib/evsContractKanban.js'
import { evsContractOfferId } from '../src/lib/contractPlanLinks.js'

const id = 'c1c1c1c1-c1c1-41c1-81c1-c1c1c1c1c1c1'
const contractId = 'c2c2c2c2-c2c2-42c2-82c2-c2c2c2c2c2c2'
const cardId = 'c3c3c3c3-c3c3-43c3-83c3-c3c3c3c3c3c3'
const env = {
  VERCEL_ENV: 'production',
  PAGARME_BASE_URL: 'https://api.pagar.me/core/v5',
  EVS_CONTRACT_KANBAN_CONFIG: JSON.stringify({ apiKey: 'sb_publishable_test', token: 'a'.repeat(64) }),
}

function fixtures({ status = 'paid' } = {}) {
  const data = {
    orders: [{ id, offer_id: evsContractOfferId, status, paid_at: '2026-12-08T20:00:00Z', parent_order_id: null, total_cents: 345000 }],
    offers: [{ id: evsContractOfferId, payment_path: 'evs-equipe-vende-sozinha-3m', checkout_config: { contract: {
      required: true, approval_required: true, gate_access: false, template: 'evs', term_months: 3, signature_provider: 'autentique',
    } } }],
    contracts: [{ id: contractId, order_id: id, status: 'draft', body: 'Conteúdo privado do contrato', fields: { nome: 'Cliente fictício', telefone: '5599988887766', documento: '00000000000' } }],
    webhook_events: [],
  }
  return { data, db: { from(table) {
    let filters = []
    let write = null
    const query = {
      select: () => query,
      eq: (field, value) => { filters.push(row => row[field] === value); return query },
      is: (field, value) => { filters.push(row => (row[field] ?? null) === value); return query },
      maybeSingle: async () => ({ data: data[table].find(row => filters.every(fn => fn(row))) ?? null }),
      upsert: async row => {
        if (!data[table].some(r => r.pagarme_event_id === row.pagarme_event_id)) data[table].push({ ...row })
        return { data: null }
      },
      update: value => { write = value; return query },
      then: resolve => {
        for (const row of data[table].filter(r => filters.every(fn => fn(r)))) if (write) Object.assign(row, write)
        resolve({ data: null })
      },
    }
    return query
  } } }
}

test('compra real EVS registra um único cartão e envia apenas os dados de identificação', async () => {
  const { db, data } = fixtures()
  const calls = []
  const fetcher = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) })
    return { ok: true, json: async () => ({ card_id: cardId }) }
  }
  assert.equal(await syncEvsContractCard(db, id, { env, fetcher }), 'synced')
  assert.equal(await syncEvsContractCard(db, id, { env, fetcher }), 'already_synced')
  assert.equal(data.contracts[0].status, 'draft')
  assert.equal(data.webhook_events[0].payload.card_id, cardId)
  assert.deepEqual(calls, [{ url: 'https://swrxcjgowjakfsypolfv.supabase.co/rest/v1/rpc/receive_evs_contract_draft', body: {
    p_order_id: id, p_contract_id: contractId, p_phone: '5599988887766', p_name: 'Cliente fictício', p_total_cents: 345000,
  } }])
})

test('checkout de teste e compra ainda pendente não processam cartões', async () => {
  const { db, data } = fixtures({ status: 'pending' })
  const fetcher = () => assert.fail('não pode chamar o Kanban')
  assert.equal(await syncEvsContractCard(db, id, { env: { ...env, VERCEL_ENV: 'preview' }, fetcher }), 'disabled')
  assert.equal(await syncEvsContractCard(db, id, { env, fetcher }), 'skipped')
  assert.equal(data.webhook_events.length, 0)
})

test('uma falha no Kanban agenda nova tentativa sem aprovar o contrato', async () => {
  const { db, data } = fixtures()
  const fetcher = async () => ({ ok: false })
  assert.equal(await syncEvsContractCard(db, id, { env, fetcher, now: 1000 }), 'retry')
  assert.equal(await syncEvsContractCard(db, id, { env, fetcher, now: 2000 }), 'retry_later')
  assert.equal(data.contracts[0].status, 'draft')
  assert.equal(data.webhook_events[0].processed_at, undefined)
})
