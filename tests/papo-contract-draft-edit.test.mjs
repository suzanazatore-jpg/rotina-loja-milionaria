import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { autentiqueApprovalBlocker, isAutentiqueContract } from '../src/lib/contractAutentique.js'

const contractId = 'fc1a9c50-6ff1-4ffe-afdc-003bcf0bc485'
const cardId = '6bdc67e8-a235-5229-82a6-1c5a7137f052'
const hash = value => createHash('sha256').update(value).digest('hex')
const source = readFileSync(new URL('../src/app/api/integracoes/papo-reto/contrato-evs/route.js', import.meta.url), 'utf8')
  .replace(/^import .*$/gm, '')
  .replace(/^export .*$/gm, '')
const route = new Function('deps', `
  const { createHash, createClient, checkoutAdminClient, approveContractDraft,
    ContractError, logContractEvent, autentiqueApprovalBlocker, isAutentiqueContract, process } = deps
  ${source}
  return review
`)

function fixture({ authorized = true } = {}) {
  const body = 'Texto do contrato preenchido. '.repeat(10).trim()
  const contract = { id: contractId, order_id: 'order', offer_id: 'offer', customer_id: 'customer',
    status: 'draft', body, original_sha256: hash(body), fields: { _signature_provider: 'autentique' } }
  const order = { id: 'order', offer_id: 'offer', customer_id: 'customer', status: 'paid', paid_at: '2026-12-14T23:19:07Z' }
  const logs = []
  const calls = []
  const review = route({
    createHash,
    checkoutAdminClient: () => ({
      from: table => {
        assert.ok(['orders', 'contracts'].includes(table), `Tabela inesperada: ${table}`)
        const rows = table === 'orders' ? [order] : [contract]
        const filters = []
        let updates
        const matches = () => rows.filter(row => filters.every(([field, value]) => row[field] === value))
        const query = {
          select: () => query,
          eq: (field, value) => { filters.push([field, value]); return query },
          maybeSingle: async () => ({ data: matches()[0] ?? null }),
          update: value => { updates = value; return query },
          then: resolve => {
            const matched = matches()
            for (const row of matched) Object.assign(row, updates)
            resolve({ data: matched })
          },
        }
        return query
      },
    }),
    createClient: () => ({
      auth: { getUser: async () => ({ data: { user: { id: 'suzana', email_confirmed_at: 'yes' } } }) },
      rpc: async () => ({ data: authorized ? order.id : null }),
    }),
    approveContractDraft: async (_db, _contract, reviewedHash) => { calls.push(reviewedHash); return {} },
    ContractError: class extends Error {},
    logContractEvent: async (_db, _id, type, data) => { logs.push({ type, ...data.detail }) },
    autentiqueApprovalBlocker: () => autentiqueApprovalBlocker({
      AUTENTIQUE_API_TOKEN: 'test-only-token',
      AUTENTIQUE_SELLER_PHONE: '5584999999999',
    }),
    isAutentiqueContract,
    process: { env: { VERCEL_ENV: 'production', EVS_CONTRACT_KANBAN_CONFIG: JSON.stringify({ apiKey: 'sb_publishable_test' }) } },
  })
  const save = (next, reviewedHash) => review(new Request('https://example.test', { method: 'POST',
    headers: { Authorization: 'Bearer test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ card_id: cardId, contract_id: contractId, reviewed_hash: reviewedHash, action: 'save_draft', body: next }) }))
  return { save, contract, body, calls, logs }
}

test('salvar a revisão troca o hash e mantém o contrato pendente de aprovação', async () => {
  const { save, contract, body, calls, logs } = fixture()
  const next = body + ' Condição do pagamento conferida.'
  const response = await save(next, hash(body))
  const result = await response.json()
  assert.equal(response.status, 200, result.error)
  assert.equal(result.can_edit, true)
  assert.equal(result.can_approve, true)
  assert.equal(result.blocker, null)
  assert.equal(result.reviewed_hash, hash(next))
  assert.equal(contract.body, next)
  assert.equal(contract.status, 'draft')
  assert.equal(calls.length, 0)
  assert.equal(logs[0].type, 'draft_edited')
  assert.equal((await save(body, hash(body))).status, 409)
})

test('conta sem autorização e contrato enviado não podem editar o rascunho', async () => {
  const denied = fixture({ authorized: false })
  assert.equal((await denied.save(denied.body + ' Revisão.', hash(denied.body))).status, 403)
  const sent = fixture()
  sent.contract.status = 'pending'
  assert.equal((await sent.save(sent.body + ' Revisão.', hash(sent.body))).status, 409)
  assert.equal(sent.logs.length, 0)
})
