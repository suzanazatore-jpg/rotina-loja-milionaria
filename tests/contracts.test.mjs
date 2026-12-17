import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const stub = { contractPdf: `export async function buildContractPdf({ body }) { return Buffer.from('%PDF-stub\\n' + body) }` }
const url = name => {
  if (stub[name]) return `data:text/javascript;base64,${Buffer.from(stub[name]).toString('base64')}`
  let source = readFileSync(new URL(`../src/lib/${name}.js`, import.meta.url), 'utf8')
  source = source.replace(/from '(\.\/([^']+)\.js)'/g, (_a, _p, dep) => `from ${JSON.stringify(url(dep))}`)
  return `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`
}
const T = await import(url('contractTemplates'))
const S = await import(url('contractsServer'))
const P = await import(url('contractPlanLinks'))
const A = await import(url('contractAutentique'))
const env = { CONTRACTS_ENABLED: 'true', CONTRACT_TOKEN_SECRET: 'x'.repeat(40), CONTRACTS_APP_URL: 'https://app.test' }
Object.assign(process.env, env)

// Banco simulado mínimo com filtros eq/neq/in/lte/lt e retorno de linhas.
function memoryDb(tables) {
  const rows = name => (tables[name] ||= [])
  const from = name => {
    const filters = []; let op = 'select', payload = null, single = false, maybe = false, wantRows = false
    const match = r => filters.every(([k, f, v]) => f === 'eq' ? r[k] === v : f === 'neq' ? r[k] !== v : f === 'in' ? v.includes(r[k]) : f === 'lte' ? r[k] !== null && r[k] <= v : f === 'lt' ? r[k] < v : f === 'is' ? r[k] === v : true)
    const q = {
      select() { if (op !== 'select') wantRows = true; return q }, insert(v) { op = 'insert'; payload = v; return q }, update(v) { op = 'update'; payload = v; return q }, upsert(v) { op = 'insert'; payload = v; return q },
      eq(k, v) { filters.push([k, 'eq', v]); return q }, neq(k, v) { filters.push([k, 'neq', v]); return q }, in(k, v) { filters.push([k, 'in', v]); return q }, lte(k, v) { filters.push([k, 'lte', v]); return q }, lt(k, v) { filters.push([k, 'lt', v]); return q }, is(k, v) { filters.push([k, 'is', v]); return q },
      order() { return q }, limit() { return q }, single() { single = true; return q }, maybeSingle() { maybe = true; return q },
      then(resolve) {
        let data = null, error = null
        if (op === 'insert') {
          const list = Array.isArray(payload) ? payload : [payload]
          const uniqueKey = { contracts: 'order_id', webhook_events: 'pagarme_event_id' }[name]
          if (uniqueKey && list.some(r => rows(name).some(x => x[uniqueKey] === r[uniqueKey]))) error = { code: '23505' }
          else { const created = list.map(r => ({ status: 'pending', reminders_sent: 0, otp_attempts: 0, otp_sent_count: 0, created_at: new Date().toISOString(), ...r })); rows(name).push(...created); data = single ? created[0] : created }
        } else if (op === 'update') {
          const hit = rows(name).filter(match); hit.forEach(r => Object.assign(r, payload)); data = wantRows ? hit.map(r => ({ id: r.id })) : null
        } else {
          const hit = rows(name).filter(match); data = single || maybe ? (hit[0] ?? null) : hit
          if (single && !hit.length) error = { message: 'not found' }
        }
        resolve({ data, error })
      },
    }
    return q
  }
  return { from, tables, storage: { from: () => ({ upload: async () => ({ error: null }), download: async () => ({ data: new Blob(['pdf']), error: null }) }) } }
}
const okFetch = calls => async (u, o) => { calls.push({ u, body: JSON.parse(o.body) }); return { ok: true, status: 200 } }

test('valor por extenso e campos do contrato', () => {
  assert.equal(T.valorPorExtenso(360000), 'três mil e seiscentos reais')
  assert.equal(T.valorPorExtenso(450000), 'quatro mil e quinhentos reais')
  assert.equal(T.valorPorExtenso(120000), 'mil e duzentos reais')
  assert.equal(T.valorPorExtenso(70050), 'setecentos reais e cinquenta centavos')
  assert.equal(T.valorPorExtenso(100000), 'mil reais')
  assert.equal(T.valorPorExtenso(210000), 'dois mil e cem reais')
  const offer = { id: 'o', name: 'EVS — Equipe Vende Sozinha [3M]', billing_interval: null, checkout_config: { contract: { required: true, template: 'cvm', term_months: 3 } } }
  const config = T.contractConfig(offer)
  assert.equal(config.term_months, 3)
  const f = T.buildContractFields({ order: { id: 'abcdef12-0000', total_cents: 507204, interest_cents: 57204, installments: 12, payment_method: 'credit_card', paid_at: '2026-10-27T15:00:00Z' }, customer: { name: 'Maria Silva', document: '12345678901', email: 'm@x.com', phone: '5511999998888', billing_address: { line_1: 'Rua A, 10', city: 'São Paulo', state: 'SP', zip_code: '01001000' } }, offer, config })
  assert.equal(f.valor_total, 'R$ 4.500,00')
  assert.equal(f.parcelas, 'parcelado em 12 (doze) parcelas de R$ 422,67 (quatrocentos e vinte e dois reais e sessenta e sete centavos)')
  assert.equal(f.valor_pago, 'R$ 5.072,04')
  assert.equal(f.mentorias_grupo, '06 (seis)'); assert.equal(f.qualificacao, 'pessoa física, inscrita no CPF nº 123.456.789-01')
  assert.equal(f.data_pagamento, '27 de outubro de 2026'); assert.equal(T.quantidade(1, true), '01 (uma)'); assert.equal(T.quantidade(12, true), '12 (doze)')
  assert.equal(f.prazo, '03 (três) meses'); assert.equal(f.prazo_plataforma, '12 (doze) meses')
  assert.equal(f.data_inicio, '27/10/2026'); assert.equal(f.data_fim, '27/01/2027')
  assert.equal(f.documento, '123.456.789-01')
  assert.match(f.endereco, /CEP 01001-000/)
  const { text, missing } = T.renderContract('{nome} paga {valor_total} {inexistente}', f)
  assert.equal(text, 'Maria Silva paga R$ 4.500,00 {inexistente}'); assert.deepEqual(missing, ['inexistente'])
})

test('oferta sem contrato, recorrente e validação do painel', () => {
  assert.equal(T.contractConfig({ checkout_config: {} }), null)
  assert.equal(T.contractConfig({ checkout_config: { contract: { required: true, template: 'outro', term_months: 3 } } }), null)
  const rec = T.contractConfig({ name: 'Plano Infinity 1K', billing_interval: 'month', checkout_config: { contract: { required: true, template: 'trafego' } } })
  assert.equal(rec.recurring, true); assert.equal(rec.term_months, 1)
  assert.deepEqual(T.normalizeContractConfig({ required: false }), { required: false })
  assert.throws(() => T.normalizeContractConfig({ required: true, template: 'cvm', term_months: 0 }))
  assert.deepEqual(T.normalizeContractConfig({ required: true, template: 'trafego', term_months: '3', program_name: '' }), { required: true, template: 'trafego', term_months: 3, program_name: null, gate_access: true, platform_months: 12 })
})

test('token estável, não forjável', () => {
  const id = '11111111-2222-3333-4444-555555555555'
  const t = S.contractToken(id)
  assert.equal(S.parseContractToken(t), id)
  assert.equal(S.parseContractToken(t.slice(0, -1) + (t.at(-1) === 'A' ? 'B' : 'A')), null)
  assert.equal(S.parseContractToken('lixo'), null)
})

function fixture() {
  return memoryDb({
    offers: [{ id: 'offer', name: 'CVM Implementação — [3M]', billing_interval: null, checkout_config: { contract: { required: true, template: 'cvm', term_months: 3 } } }],
    customers: [{ id: 'cust', name: 'Ana Souza', email: 'ana@x.com', phone: '5511988887777', document: '12345678901', billing_address: null }],
    contract_templates: [{ id: 'tpl', slug: 'cvm', name: 'Mentoria', body: '# Contrato {programa}\nCONTRATANTE: {nome} — {valor_total}', version: 2, active: true }],
    contracts: [], contract_events: [],
  })
}
const order = { id: 'order-1', customer_id: 'cust', offer_id: 'offer', event_id: 'checkout:k', total_cents: 300000, installments: 1, payment_method: 'pix', paid_at: '2026-10-27T15:00:00Z' }

test('Autentique recebe um único teste com um signatário por WhatsApp', async () => {
  const db = fixture()
  const calls = []
  const deps = {
    env: { AUTENTIQUE_API_TOKEN: 'token-de-teste' },
    fetcher: async (endpoint, request) => {
      calls.push({ endpoint, operations: JSON.parse(request.body.get('operations')), pdf: request.body.get('pdf') })
      return { ok: true, json: async () => ({ data: { createDocument: { id: 'autentique-teste-1' } } }) }
    },
  }
  const result = await A.sendAutentiqueSimulation(db, '(11) 98888-7777', deps)
  const replay = await A.sendAutentiqueSimulation(db, '+55 11 98888-7777', deps)
  assert.equal(result.state, 'accepted')
  assert.equal(replay.already_requested, true)
  assert.equal(replay.document_id, result.document_id)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].pdf.type, 'application/pdf')
  assert.equal(calls[0].operations.variables.sandbox, true)
  assert.deepEqual(calls[0].operations.variables.signers, [{ phone: '+5511988887777', action: 'SIGN', delivery_method: 'DELIVERY_METHOD_WHATSAPP' }])
  const next = await A.sendAutentiqueSimulation(db, '(11) 97777-8888', { ...deps, fetcher: async () => { throw new Error('timeout') } })
  assert.equal(next.state, 'unconfirmed')
  assert.equal((await A.sendAutentiqueSimulation(db, '(11) 97777-8888', deps)).already_requested, true)
  assert.equal(calls.length, 1)
})

test('aprovação da Autentique carimba o rodapé no horário de Brasília e envia uma vez', async () => {
  const db = fixture()
  const calls = []
  const offer = db.tables.offers[0]
  offer.checkout_config.contract = { required: true, template: 'cvm', term_months: 3, signature_provider: 'autentique', gate_access: false }
  db.tables.customers[0].billing_address = { line_1: 'Rua Exemplo, 10', city: 'São Paulo', state: 'SP', zip_code: '01001000' }
  db.tables.contract_templates[0].body += '\nPagamento em {data_pagamento}.\n\nCurrais Novos/RN, {cidade_data}.\n\nASSINATURAS'
  const paid = { ...order, status: 'paid', paid_at: '2026-12-15T01:30:00Z' }
  db.tables.orders = [paid]
  const deps = {
    env: { AUTENTIQUE_API_TOKEN: 'token-de-teste', AUTENTIQUE_SELLER_PHONE: '(84) 99000-0001' },
    now: '2026-12-22T01:30:00.000Z',
    fetcher: async (_endpoint, request) => {
      calls.push({
        variables: JSON.parse(request.body.get('operations')).variables,
        document: await request.body.get('pdf').text(),
      })
      return { ok: true, json: async () => ({ data: { createDocument: { id: 'autentique-real-1' } } }) }
    },
  }
  const { contract } = await S.createContractForOrder(db, paid, offer, T.contractConfig(offer), deps)
  assert.equal(calls.length, 0)
  assert.match(contract.body, /Currais Novos\/RN, 14 de dezembro de 2026\./)
  const approvedBody = contract.body.replace('Currais Novos/RN, 14 de dezembro de 2026.', 'Currais Novos/RN, 21 de dezembro de 2026.')
  await assert.rejects(S.approveContractDraft(db, contract, contract.original_sha256, {
    ...deps, env: { ...deps.env, AUTENTIQUE_SELLER_PHONE: '' },
  }), /Configure o WhatsApp da representante/)
  await assert.rejects(S.approveContractDraft(db, contract, contract.original_sha256, {
    ...deps, env: { ...deps.env, AUTENTIQUE_SELLER_PHONE: '(11) 98888-7777' },
  }), /precisam ser diferentes/)
  assert.equal(contract.status, 'draft')
  assert.equal(calls.length, 0)
  const [first, second] = await Promise.allSettled([
    S.approveContractDraft(db, { ...contract }, contract.original_sha256, deps),
    S.approveContractDraft(db, { ...contract }, contract.original_sha256, deps),
  ])
  assert.equal([first, second].filter(r => r.status === 'fulfilled').length, 1)
  assert.equal(contract.status, 'pending')
  assert.equal(contract.fields._autentique_delivery.document_id, 'autentique-real-1')
  assert.equal(contract.next_reminder_at, null)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].variables.sandbox, false)
  assert.equal(calls[0].variables.document.name, 'Contrato Ana Souza — CVM Implementação — [3M]')
  assert.deepEqual(calls[0].variables.signers, [
    { name: 'Ana Souza', phone: '+5511988887777', action: 'SIGN', delivery_method: 'DELIVERY_METHOD_WHATSAPP' },
    { name: 'Suzana Andrade de Oliveira', phone: '+5584990000001', action: 'SIGN', delivery_method: 'DELIVERY_METHOD_WHATSAPP' },
  ])
  assert.equal(calls[0].document, '%PDF-stub\n' + approvedBody)
  assert.equal(contract.body, approvedBody)
  assert.equal(contract.original_sha256, createHash('sha256').update(approvedBody).digest('hex'))
  assert.equal(contract.fields.cidade_data, '21 de dezembro de 2026')
  assert.equal(contract.fields.data_pagamento, '14 de dezembro de 2026')
  assert.equal(contract.fields._approved_at, deps.now)
  await assert.rejects(S.viewContract(db, S.contractToken(contract.id, env)), /Contrato não encontrado/)
})

test('compra paga do link de EVS gera um rascunho privado mesmo com o envio desligado', async () => {
  const db = fixture()
  const calls = []
  const deps = { env: { CONTRACTS_ENABLED: 'false' }, fetcher: okFetch(calls) }
  const offer = db.tables.offers[0]
  Object.assign(offer, {
    id: 'fe99aef0-78f8-401b-9b37-955c6010581d',
    payment_path: 'evs-equipe-vende-sozinha-3m',
    name: 'EVS — Equipe Vende Sozinha [3M]',
  })
  const purchase = { ...order, offer_id: offer.id, status: 'paid', total_cents: 277000 }
  db.tables.contract_templates[0].slug = 'evs'
  offer.checkout_config.contract = { required: false }
  assert.equal(await S.preparePaidPlanDraft(db, purchase, deps), null)
  offer.checkout_config.contract = { required: true, ...P.contractPlanForOffer(offer).defaults }
  assert.equal(await S.preparePaidPlanDraft(db, { ...purchase, status: 'refunded' }, deps), null)
  assert.equal(await S.preparePaidPlanDraft(db, { ...purchase, parent_order_id: 'origem' }, deps), null)
  assert.equal(await S.preparePaidPlanDraft(db, { ...purchase, offer_id: 'outra-oferta' }, deps), null)
  offer.payment_path = 'outro-link'
  assert.equal(await S.preparePaidPlanDraft(db, purchase, deps), null)
  offer.payment_path = 'evs-equipe-vende-sozinha-3m'
  const result = await S.preparePaidPlanDraft(db, purchase, deps)
  assert.equal(result.created, true)
  assert.equal(result.contract.status, 'draft')
  assert.equal(result.contract.fulfillment_status, 'not_gated')
  assert.equal(result.contract.next_reminder_at, null)
  assert.match(result.contract.body, /EVS[\s\S]+R\$ 2\.770,00/)
  assert.equal((await S.preparePaidPlanDraft(db, purchase, deps)).created, false)
  assert.equal(db.tables.contracts.length, 1)
  assert.equal(calls.length, 0)
})

test('planilha vincula a oferta pelo link e ID sem confundir EVS, CVM ou reservas', () => {
  const evs = { id: 'fe99aef0-78f8-401b-9b37-955c6010581d', payment_path: 'evs-equipe-vende-sozinha-3m' }
  const cvm = { id: 'ef20224d-6105-4664-a64a-dd3e56bee6ac', payment_path: 'cvm-implementacao-12m' }
  assert.equal(P.contractPlanForOffer(evs).defaults.template, 'evs')
  assert.equal(P.contractPlanForOffer(evs).defaults.term_months, 3)
  assert.equal(P.contractPlanForOffer(cvm).defaults, null)
  assert.equal(P.contractPlanForOffer({ ...evs, id: cvm.id }), null)
  assert.equal(P.contractPlanForOffer({ ...evs, payment_path: 'reserva-mentoria-two-thousand-one' }), null)
  assert.equal(P.contractPlanForOffer(), null)
})

test('oferta vinculada à Autentique gera rascunho sem enviar pelos canais internos', async () => {
  const db = fixture()
  const raw = T.normalizeContractConfig({ required: true, template: 'cvm', term_months: 3, signature_provider: 'autentique' })
  assert.equal(raw.approval_required, true)
  db.tables.offers[0].checkout_config.contract = { ...raw, approval_required: false }
  const deps = { env: { ...env, BREVO_API_KEY: 'fake' }, fetcher: () => assert.fail('envio antes de conectar a Autentique') }
  await S.contractGate(db, order, deps)
  const [draft] = db.tables.contracts
  assert.equal(draft.status, 'draft')
  assert.equal(draft.fields._signature_provider, 'autentique')
  await assert.rejects(S.approveContractDraft(db, draft, draft.original_sha256, deps), /Conecte a Autentique/)
  assert.equal(draft.status, 'draft')
})

test('oferta com revisão gera um rascunho privado e só envia após aprovação de compra paga', async () => {
  const db = fixture(), calls = []
  db.tables.offers[0].checkout_config.contract.approval_required = true
  db.tables.contract_templates[0].body += '\nPagamento, {data_pagamento}.'
  db.tables.customers[0].billing_address = { line_1: 'Rua A, 1', city: 'São Paulo', state: 'SP' }
  db.tables.orders = [{ ...order, status: 'paid' }]
  const deps = { env: { ...env, BREVO_API_KEY: 'fake' }, fetcher: okFetch(calls), now: '2026-12-07T15:00:00Z' }
  const gate = await S.contractGate(db, order, deps)
  const contract = db.tables.contracts[0]
  const refreshed = await S.contractGate(db, order, deps)
  assert.equal(gate.blocked, true)
  assert.equal(gate.contract_id, refreshed.contract_id)
  assert.equal(db.tables.contracts.length, 1)
  assert.equal(contract.status, 'draft')
  assert.equal(contract.next_reminder_at, null)
  await assert.rejects(S.viewContract(db, S.contractToken(contract.id)), /não encontrado/)
  assert.equal(await S.validationView(db, contract.id), null)
  await assert.rejects(S.approveContractDraft(db, contract, 'outro', deps), /rascunho atual/)
  db.tables.orders[0].status = 'refunded'
  await assert.rejects(S.approveContractDraft(db, contract, contract.original_sha256, deps), /pedido precisa estar aprovado/)
  await S.processContractReminders(db, deps)
  assert.deepEqual(calls, [])
  db.tables.orders[0].status = 'paid'

  const reviewed = { ...contract }
  const approvals = await Promise.allSettled([
    S.approveContractDraft(db, reviewed, reviewed.original_sha256, deps),
    S.approveContractDraft(db, reviewed, reviewed.original_sha256, deps),
  ])
  assert.equal(approvals.filter(result => result.status === 'fulfilled').length, 1)
  assert.equal(contract.status, 'pending')
  assert.match(contract.body, /Pagamento, 27 de outubro de 2026\.\n\nCurrais Novos\/RN, 07 de dezembro de 2026\.$/)
  assert.equal(contract.fields.data_pagamento, '27 de outubro de 2026')
  assert.equal(contract.fields.cidade_data, '07 de dezembro de 2026')
  assert.equal(contract.next_reminder_at, '2026-12-08T15:00:00.000Z')
  assert.equal(calls.length, 1)
  assert.match(calls[0].body.textContent, /\/assinar\//)
})

test('pedido pago gera um único contrato, envia link e bloqueia o acesso', async () => {
  const db = fixture(), calls = []
  const deps = { env: { ...env, BREVO_API_KEY: 'k', CONTRACT_WHATSAPP_WEBHOOK_URL: 'https://wa.test/hook' }, fetcher: okFetch(calls) }
  const gate = await S.contractGate(db, order, deps)
  assert.equal(gate.blocked, true)
  const again = await S.contractGate(db, order, deps)
  assert.equal(again.contract_id, gate.contract_id)
  assert.equal(db.tables.contracts.length, 1)
  const c = db.tables.contracts[0]
  assert.equal(c.body, '# Contrato CVM Implementação — [3M]\nCONTRATANTE: Ana Souza — R$ 3.000,00')
  assert.equal(c.template_version, 2)
  assert.equal(calls.length, 2) // e-mail + WhatsApp, só na primeira vez
  assert.ok(calls.some(x => x.body.evento === 'contrato_enviado' && x.body.link.startsWith('https://app.test/assinar/')))
  db.tables.orders = [{ ...order, status: 'paid' }]
  const renewal = await S.contractGate(db, { ...order, id: 'r', event_id: 'cycle:x', parent_order_id: 'order-1' }, deps)
  assert.equal(renewal.blocked, true)
  assert.equal(renewal.contract_id, gate.contract_id)
  assert.deepEqual(await S.contractGate(db, order, { ...deps, env: { ...deps.env, CONTRACTS_ENABLED: 'false' } }), { required: false })
})

test('assinatura exige CPF da compra, código válido e desenho; libera a trava', async () => {
  const db = fixture(), calls = []
  const deps = { env: { ...env, BREVO_API_KEY: 'k', CONTRACT_WHATSAPP_WEBHOOK_URL: 'https://wa.test/hook' }, fetcher: okFetch(calls) }
  const { contract_id } = await S.contractGate(db, order, deps)
  const token = S.contractToken(contract_id)
  await S.requestContractCode(db, token, 'whatsapp', { ip: '1.1.1.1' }, deps)
  const code = calls.at(-1).body.code
  assert.match(code, /^\d{6}$/)
  await assert.rejects(S.requestContractCode(db, token, 'email', {}, deps), /Aguarde/)
  const png = 'data:image/png;base64,' + 'A'.repeat(400)
  await assert.rejects(S.signContract(db, token, { accepted: true, document: '999.999.999-99', code, signature: png }, {}, deps), /não confere/)
  await assert.rejects(S.signContract(db, token, { accepted: true, document: '123.456.789-01', code: '000000' === code ? '111111' : '000000', signature: png }, {}, deps), /incorreto/)
  await assert.rejects(S.signContract(db, token, { accepted: false, document: '12345678901', code, signature: png }, {}, deps), /aceitar/)
  const ok = await S.signContract(db, token, { accepted: true, document: '123.456.789-01', code, signature: png }, { ip: '2.2.2.2', userAgent: 'UA' }, deps)
  assert.equal(ok.already, false); assert.equal(ok.order_id, 'order-1')
  const c = db.tables.contracts[0]
  assert.equal(c.status, 'signed'); assert.equal(c.signed_ip, '2.2.2.2'); assert.equal(c.otp_hash, null)
  assert.equal((await S.signContract(db, token, {}, {}, deps)).already, true)
  const gate = await S.contractGate(db, order, deps)
  assert.equal(gate.blocked, false); assert.equal(gate.signed, true)
  assert.ok(db.tables.contract_events.some(e => e.type === 'signed'))
})

test('editar a oferta não remove a exigência de um contrato emitido', async () => {
  const db = fixture()
  const gate = await S.contractGate(db, order, { env })
  db.tables.offers[0].checkout_config.contract.required = false
  assert.equal((await S.contractGate(db, order, { env })).blocked, true)
  db.tables.contracts[0].status = 'signed'
  assert.equal((await S.contractGate(db, order, { env })).blocked, false)
  assert.equal(db.tables.contracts[0].id, gate.contract_id)
})

test('snapshot da compra prevalece mesmo se a oferta mudar antes de emitir o contrato', async () => {
  const db = fixture()
  const policy = { version: 1, offer_id: order.offer_id, name: 'Nome original', billing_interval: null, contract: { required: true, template: 'cvm', term_months: 3 } }
  db.tables.webhook_events = [{ pagarme_event_id: 'request:k', payload: { contract_policy: policy } }]
  db.tables.offers[0].checkout_config.contract.required = false
  assert.equal((await S.contractGate(db, order, { env })).blocked, true)
  assert.equal(db.tables.contracts[0].fields.programa, 'Nome original')
  const without = fixture()
  without.tables.webhook_events = [{ pagarme_event_id: 'request:k', payload: { contract_policy: { ...policy, contract: { required: false } } } }]
  assert.deepEqual(await S.contractGate(without, order, { env }), { required: false })
})

test('renovação reutiliza contrato assinado e rejeita vínculo inválido ou compra reembolsada', async () => {
  const db = fixture()
  const gate = await S.contractGate(db, order, { env })
  db.tables.orders = [{ ...order, status: 'paid' }]
  const renewal = { ...order, id: 'cycle', event_id: 'cycle:x', parent_order_id: order.id }
  db.tables.contracts[0].status = 'signed'
  assert.equal((await S.contractGate(db, renewal, { env })).blocked, false)
  assert.equal(db.tables.contracts.length, 1)
  assert.equal(db.tables.contracts[0].id, gate.contract_id)
  await assert.rejects(S.contractGate(db, { ...renewal, customer_id: 'other' }, { env }), /requer revisão/)
  db.tables.orders[0].status = 'refunded'
  await assert.rejects(S.contractGate(db, renewal, { env }), /requer revisão/)
})

test('modelo incompleto ou configuração obrigatória inválida não emite nem envia', async () => {
  for (const field of ['inexistente', 'Nome', 'constructor']) {
    const db = fixture()
    db.tables.contract_templates[0].body += ` {${field}}`
    await assert.rejects(S.contractGate(db, order, { env, fetcher: () => assert.fail('sem envio') }), /campos não preenchidos/)
    assert.equal(db.tables.contracts.length, 0)
  }
  const db = fixture()
  db.tables.offers[0].checkout_config.contract.template = 'invalid'
  await assert.rejects(S.contractGate(db, order, { env }), /configuração válida/)
})

test('lembretes: no máximo três, só para pendentes vencidos', async () => {
  const db = fixture(), calls = []
  const deps = { env: { ...env, BREVO_API_KEY: 'k' }, fetcher: okFetch(calls) }
  await S.contractGate(db, order, deps)
  const c = db.tables.contracts[0]
  c.created_at = '2026-10-01T00:00:00Z'; c.next_reminder_at = '2026-10-02T00:00:00Z'
  calls.length = 0
  for (let i = 0; i < 5; i++) await S.processContractReminders(db, { ...deps, now: Date.parse('2026-10-10T00:00:00Z') })
  assert.equal(c.reminders_sent, 3); assert.equal(c.next_reminder_at, null)
  assert.equal(calls.length, 3)
})

test('PDF real preserves Portuguese text, spans pages and includes signature audit',async()=>{
 const {buildContractPdf}=await import('../src/lib/contractPdf.js')
 const {PDFDocument}=await import('pdf-lib')
 const body=readFileSync(new URL('../docs/contratos-modelos/evs.md',import.meta.url),'utf8')
 const pdf=await buildContractPdf({body,title:'Contrato EVS — Treinamento',originalSha256:'a'.repeat(64),validationUrl:'https://app.test/contrato/validar/11111111-2222-3333-4444-555555555555',signature:{name:'Cliente Teste',document:'***.***.***-**',signedAtText:'27/10/2026 20:00',channel:'email'},events:[{when:'27/10/2026',label:'Contrato assinado'}]})
 assert.equal(pdf.subarray(0,5).toString(),'%PDF-')
 const document=await PDFDocument.load(pdf)
 assert.ok(document.getPageCount()>=3)
 assert.equal(document.getTitle(),'Contrato EVS — Treinamento')
})

