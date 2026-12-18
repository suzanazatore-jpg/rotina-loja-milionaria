import assert from 'node:assert/strict'
import test from 'node:test'
import { auditManualSignature, advanceEvsContractCard, reconcileEvsAutentique, reopenEvsContract, syncEvsContractCard } from '../src/lib/evsContractKanban.js'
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
    contracts: [{ id: contractId, order_id: id, status: 'draft', body: 'Conteúdo privado do contrato', fields: {
      nome: 'Cliente fictício', telefone: '5599988887766', documento: '00000000000', programa: 'EVS [3M]',
      data_inicio: '08/12/2026', data_fim: '08/03/2027',
    } }],
    webhook_events: [],
    contract_events: [],
  }
  return { data, db: { from(table) {
    const filters = []
    let write = null
    let wantRows = false
    const fieldValue = (row, field) => field.split(/->>?/g).reduce((object, key) => object?.[key], row)
    const query = {
      select: () => { wantRows = true; return query },
      eq: (field, value) => { filters.push(row => fieldValue(row, field) === value); return query },
      is: (field, value) => { filters.push(row => (row[field] ?? null) === value); return query },
      in: (field, values) => { filters.push(row => values.includes(row[field])); return query },
      lt: (field, value) => { filters.push(row => row[field] < value); return query },
      or: condition => {
        const deadline = condition.split('autentique_check_after.lte.')[1]
        assert.ok(deadline)
        filters.push(row => !row.autentique_check_after || row.autentique_check_after <= deadline)
        return query
      },
      order: () => query,
      limit: () => query,
      insert: async row => { data[table].push(row); return { data: null } },
      maybeSingle: async () => ({ data: data[table].find(row => filters.every(fn => fn(row))) ?? null }),
      upsert: async row => {
        if (!data[table].some(r => r.pagarme_event_id === row.pagarme_event_id)) data[table].push({ ...row })
        return { data: null }
      },
      update: value => { write = value; return query },
      then: resolve => {
        const rows = data[table].filter(r => filters.every(fn => fn(r)))
        if (write) for (const row of rows) Object.assign(row, write)
        resolve({ data: wantRows ? rows.map(row => ({ ...row })) : null })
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
    p_plan_name: 'EVS [3M]', p_starts_on: '2026-12-08', p_ends_on: '2027-03-08',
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

function acceptedContract(data) {
  const contract = data.contracts[0]
  Object.assign(contract, { status: 'pending', offer_id: evsContractOfferId, autentique_kanban_stage: 0 })
  contract.fields._signature_provider = 'autentique'
  contract.fields._autentique_delivery = { state: 'accepted', document_id: 'evs-document-1' }
  return contract
}

test('inclui a compradora no título antigo da Autentique sem recriar o documento nem sobrescrever título manual', async () => {
  const { db, data } = fixtures()
  const contract = acceptedContract(data)
  contract.autentique_kanban_stage = 1
  const updates = []
  let name = 'Contrato EVS [3M] — c2c2c2c2'
  const documentId = 'evs-document-1'
  const fetcher = async (_url, init) => {
    const request = JSON.parse(init.body)
    if (request.query.startsWith('query')) {
      return { ok: true, json: async () => ({ data: { doc0: {
        id: documentId, name, sandbox: false, signatures: [{ signed: null }, { signed: { created_at: '2026-12-17T17:00:00Z' } }],
      } } }) }
    }
    assert.match(request.query, /updateDocument/)
    updates.push(request.variables)
    name = request.variables.document.name
    return { ok: true, json: async () => ({ data: { updateDocument: { id: documentId, name } } }) }
  }
  const deps = { env: { ...env, AUTENTIQUE_API_TOKEN: 'fixture' }, fetcher, now: Date.parse('2026-12-17T18:00:00Z') }
  assert.deepEqual(await reconcileEvsAutentique(db, deps), { checked: 1, signed: 0, retry: 0 })
  const expected = { id: documentId, document: { name: 'Contrato Cliente fictício — EVS [3M]' } }
  assert.deepEqual(updates, [expected])
  assert.equal(contract.status, 'pending')
  assert.equal(data.contract_events[0].type, 'title_updated')
  name = 'Contrato Cliente fictício — EVS [3M] — c2c2c2c2'
  await reconcileEvsAutentique(db, { ...deps, now: deps.now + 30 * 60_000 })
  assert.deepEqual(updates, [expected, expected])
  name = 'Título que a equipe alterou manualmente'
  await reconcileEvsAutentique(db, { ...deps, now: deps.now + 60 * 60_000 })
  assert.equal(updates.length, 2)
})

test('documento removido na Autentique volta ao mesmo rascunho, sem disparar novo envio', async () => {
  const { db, data } = fixtures()
  const contract = acceptedContract(data)
  Object.assign(contract, { autentique_kanban_stage: 1, original_sha256: 'hash' })
  contract.fields._approved_at = '2026-12-17T17:00:00Z'
  const calls = []
  const fetcher = async (url, init) => {
    const request = JSON.parse(init.body)
    calls.push([url, request])
    if (request.query) {
      assert.match(request.query, /^query ConferirContrato/)
      return { ok: true, json: async () => ({
        data: { document: null }, errors: [{ message: 'document_not_found' }],
      }) }
    }
    return { ok: true, json: async () => ({ state: 'reopened', in_review: true }) }
  }
  assert.deepEqual(await reopenEvsContract(db, contract, 'hash', {
    env: { ...env, AUTENTIQUE_API_TOKEN: 'fixture' }, fetcher,
  }), { inReview: true })
  assert.equal(calls.length, 2)
  assert.match(calls[1][0], /\/reopen_evs_contract_card$/)
  assert.equal(calls[1][1].p_contract_id, contractId)
  assert.match(calls[1][1].p_reopen_id, /^[a-f0-9-]{36}$/)
  assert.equal(contract.status, 'draft')
  assert.equal(contract.body, 'Conteúdo privado do contrato')
  assert.equal(contract.original_sha256, 'hash')
  assert.equal(contract.autentique_kanban_stage, 0)
  assert.equal(contract.fields._autentique_delivery, undefined)
  assert.equal(data.contract_events[0].type, 'send_canceled')
  assert.equal(data.contract_events[0].detail.document_id, 'evs-document-1')
})

test('cancelamento invalida link ativo e retoma a mesma operação após erro no Kanban', async () => {
  const { db, data } = fixtures()
  const contract = acceptedContract(data)
  Object.assign(contract, { autentique_kanban_stage: 1, original_sha256: 'hash' })
  const ids = []
  let deadline = null
  let updates = 0
  const fetcher = async (_url, init) => {
    const request = JSON.parse(init.body)
    const id = 'evs-document-1'
    if (request.query?.startsWith('query')) return { ok: true, json: async () => ({
      data: { document: { id, deadline_at: deadline, signatures: [{ signed: null }] } },
    }) }
    if (request.query?.startsWith('mutation')) {
      updates++
      deadline = request.variables.document.deadline_at
      return { ok: true, json: async () => ({
        data: { updateDocument: { id, deadline_at: deadline, signatures: [{ signed: null }] } },
      }) }
    }
    ids.push(request.p_reopen_id)
    if (ids.length === 1) return { ok: false, json: async () => ({}) }
    return { ok: true, json: async () => ({ state: 'reopened', in_review: true }) }
  }
  const deps = { env: { ...env, AUTENTIQUE_API_TOKEN: 'fixture' }, fetcher }
  await assert.rejects(reopenEvsContract(db, contract, 'hash', deps), /retorno do cartão/)
  assert.equal(contract.fields._autentique_delivery.state, 'canceling')
  assert.deepEqual(await reopenEvsContract(db, contract, 'hash', deps), { inReview: true })
  assert.equal(updates, 1)
  assert.equal(ids[0], ids[1])
})

test('documento com alguma assinatura continua aguardando e o Kanban não reabre o cartão', async () => {
  const { db, data } = fixtures()
  const contract = acceptedContract(data)
  Object.assign(contract, { autentique_kanban_stage: 1, original_sha256: 'hash' })
  const fetcher = async (_url, init) => {
    assert.match(JSON.parse(init.body).query, /^query ConferirContrato/)
    return { ok: true, json: async () => ({
      data: { document: { id: 'evs-document-1', signatures: [{ signed: { created_at: '2026-12-17T17:00:00Z' } }, { signed: null }] } },
    }) }
  }
  await assert.rejects(reopenEvsContract(db, contract, 'hash', {
    env: { ...env, AUTENTIQUE_API_TOKEN: 'fixture' }, fetcher,
  }), /registrou uma assinatura/)
  assert.equal(contract.status, 'pending')
  assert.equal(contract.fields._autentique_delivery.state, 'accepted')
  assert.equal(contract.autentique_kanban_stage, 1)
})

test('a confirmação do envio move o card e só a assinatura da Autentique conclui o fluxo', async () => {
  const { db, data } = fixtures()
  const contract = acceptedContract(data)
  const checkedAt = Date.parse('2026-12-08T22:00:00Z')
  const signedAt = '2026-12-08T22:17:10.000Z'
  const stageMoves = []
  let signature = null
  let sandbox = false
  const fetcher = async (url, init) => {
    const body = JSON.parse(init.body)
    if (url.endsWith('/advance_evs_contract_card')) {
      assert.equal(body.p_contract_id, contractId)
      stageMoves.push(body.p_stage)
      return Response.json({ state: 'advanced', card_id: cardId })
    }
    assert.equal(url, 'https://api.autentique.com.br/v2/graphql')
    assert.match(body.query, /^query ConferirAssinaturas/)
    return Response.json({ data: { doc0: {
      id: 'evs-document-1', sandbox, signatures: [{ signed: signature, rejected: null }, { signed: { created_at: new Date(checkedAt).toISOString() } }],
    } } })
  }
  const deps = { env: { ...env, AUTENTIQUE_API_TOKEN: 'fixture' }, fetcher, now: checkedAt }
  assert.equal(await advanceEvsContractCard(db, contract, deps), true)
  assert.deepEqual(stageMoves, [1])
  assert.equal(contract.autentique_kanban_stage, 1)

  assert.deepEqual(await reconcileEvsAutentique(db, deps), { checked: 1, signed: 0, retry: 0 })
  assert.equal(contract.status, 'pending')

  signature = { created_at: signedAt }
  sandbox = true
  await reconcileEvsAutentique(db, { ...deps, now: checkedAt + 30 * 60_000 })
  assert.equal(contract.status, 'pending')
  sandbox = false
  assert.deepEqual(await reconcileEvsAutentique(db, { ...deps, now: checkedAt + 60 * 60_000 }), { checked: 1, signed: 1, retry: 0 })
  assert.equal(contract.signed_at, signedAt)
  assert.equal(contract.autentique_kanban_stage, 2)
  assert.deepEqual(stageMoves, [1, 2])
  assert.deepEqual(await reconcileEvsAutentique(db, { ...deps, now: checkedAt + 90 * 60_000 }), { checked: 0, signed: 0, retry: 0 })
  assert.equal(data.contract_events.filter(event => event.type === 'signed').length, 1)
})

test('um erro ao mover o contrato assinado é recuperado sem outro envio ou consulta à Autentique', async () => {
  const { db, data } = fixtures()
  const contract = acceptedContract(data)
  contract.autentique_kanban_stage = 1
  const now = Date.parse('2026-12-08T22:00:00Z')
  const deps = { env: { ...env, AUTENTIQUE_API_TOKEN: 'fixture' }, now, fetcher: async url =>
    url.endsWith('/advance_evs_contract_card') ? new Response(null, { status: 503 }) : Response.json({ data: { doc0: {
      id: 'evs-document-1', sandbox: false, signatures: [0, 1].map(() => ({ signed: { created_at: new Date(now).toISOString() } })),
    } } }),
  }
  assert.deepEqual(await reconcileEvsAutentique(db, deps), { checked: 1, signed: 0, retry: 1 })
  assert.equal(contract.status, 'signed')
  assert.equal(contract.autentique_kanban_stage, 1)
  const replay = { ...deps, now: now + 30 * 60_000, fetcher: async (url, init) => {
    assert.ok(url.endsWith('/advance_evs_contract_card'))
    assert.equal(JSON.parse(init.body).p_stage, 2)
    return Response.json({ state: 'advanced', card_id: cardId })
  } }
  assert.deepEqual(await reconcileEvsAutentique(db, replay), { checked: 1, signed: 1, retry: 0 })
  assert.equal(contract.autentique_kanban_stage, 2)
  assert.equal(data.contract_events.filter(event => event.type === 'signed').length, 1)
})

test('contrato de tráfego aprovado no checkout entra na revisão sem usar o período do EVS', async () => {
  const { db, data } = fixtures()
  const offerId = 'e1e1e1e1-e1e1-41e1-81e1-e1e1e1e1e1e1'
  data.orders[0].offer_id = offerId
  data.orders[0].event_id = 'checkout:servico-de-trafego'
  data.contracts[0].offer_id = offerId
  data.contracts[0].fields.programa = 'Gestão de Tráfego Pago (3M)'
  data.contracts[0].fields._signature_provider = 'autentique'
  const calls = []
  const fetcher = async (url, init) => {
    calls.push(JSON.parse(init.body))
    return { ok: true, json: async () => ({ card_id: cardId }) }
  }
  assert.equal(await syncEvsContractCard(db, id, { env, fetcher }), 'synced')
  assert.equal(data.contracts[0].status, 'draft')
  assert.equal(calls[0].p_plan_name, 'Gestão de Tráfego Pago (3M)')
  assert.equal(calls[0].p_starts_on, null)
  assert.equal(calls[0].p_ends_on, null)
})

for (const [offerId, program] of [
  ['d8c1c4f7-9ecd-416a-a4ca-87beb3750fda','EVS - Implementação 3 Meses'],
  ['be882b83-7991-45e4-bca2-bf5955b59016','Mentoria CVM – Implementação (3M)'],
]) {
  test('compra '+program+' registra vigência no Papo Reto sem envio automático de contrato', async () => {
    const { db, data } = fixtures()
    Object.assign(data.orders[0], {offer_id: offerId, event_id: 'checkout:mentoria-teste'})
    Object.assign(data.contracts[0], {offer_id: offerId})
    Object.assign(data.contracts[0].fields, {programa: program, _signature_provider: 'autentique'})
    const calls = []
    const fetcher = async (url,init) => { calls.push(JSON.parse(init.body)); return {ok:true,json:async()=>({card_id:cardId})} }
    assert.equal(await syncEvsContractCard(db,id,{env,fetcher}),'synced')
    assert.equal(calls[0].p_plan_name,program)
    assert.equal(calls[0].p_starts_on,'2026-12-08')
    assert.equal(calls[0].p_ends_on,'2027-03-08')
    assert.equal(data.contracts[0].status,'draft')
    assert.equal(await syncEvsContractCard(db,id,{env,fetcher}),'already_synced')
    assert.equal(calls.length,1)
  })
}

const first = { signed: { created_at: '2026-12-17T15:56:00-03:00' }, action: { name: 'SIGN' } }
const last = { signed: { created_at: '2026-12-17T16:55:00-03:00' }, action: { name: 'SIGN' } }
const extra = { signed: null, action: null }
for (const [label, signatures, final, errors, expected] of [
  ['duas assinaturas e linha sem ação com arquivo final', [last, extra, first], true, [], true],
  ['linha sem ação sem arquivo final', [first, last, extra], false, [], false],
  ['assinatura obrigatória pendente', [first, last, { signed: null, action: { name: 'SIGN' } }], true, [], false],
  ['ação desconhecida sem confirmação', [first, last, { signed: null }], true, [], false],
  ['apenas uma assinatura', [first], true, [], false],
  ['rejeição', [first, { ...last, rejected: {} }], true, [], false],
  ['data ilegível', [first, { signed: { created_at: 'inválida' } }], true, [], false],
  ['GraphQL parcial', [first, last], true, [{ path: ['doc0','signatures'] }], false],
]) {
  test('Autentique — ' + label, async () => {
    const { db, data } = fixtures()
    const contract = acceptedContract(data)
    contract.autentique_kanban_stage = 1
    let moves = 0
    const deps = { env: { ...env, AUTENTIQUE_API_TOKEN: 'fixture' }, fetcher: async url => {
      if (url.endsWith('/advance_evs_contract_card')) {
        moves++
        return Response.json({ state: 'advanced' })
      }
      return Response.json({ errors, data: { doc0: { id: 'evs-document-1', sandbox: false,
        files: { signed: final ? 'https://example.test/final.pdf' : null }, signatures } } })
    } }
    const result = await reconcileEvsAutentique(db, deps)
    assert.equal(result.retry, expected ? 0 : 1)
    assert.equal(moves, expected ? 1 : 0)
    assert.equal(contract.status, expected ? 'signed' : 'pending')
    if (expected) assert.equal(contract.signed_at, '2026-12-17T19:55:00.000Z')
    else assert.equal(data.contract_events[0].type, 'signature_sync_retry')
  })
}

test('conferência da baixa manual compara o minuto uma vez sem mover o cartão', async () => {
  const { db, data } = fixtures()
  const contract = acceptedContract(data)
  Object.assign(contract, { status: 'signed', signed_at: '2026-12-17T19:55:00Z', autentique_kanban_stage: 2 })
  data.contract_events.push({ contract_id: contractId, type: 'signed',
    detail: { source: 'manual_verified_autentique_history', document_id: 'evs-document-1' } })
  let queries = 0
  const deps = { env: { ...env, AUTENTIQUE_API_TOKEN: 'fixture' }, fetcher: async url => {
    assert.equal(url,'https://api.autentique.com.br/v2/graphql')
    queries++
    return Response.json({data:{doc0:{id:'evs-document-1',sandbox:false,signatures:[extra,first,last],files:{signed:'https://example.test/doc.pdf'}}}})
  } }
  await auditManualSignature(db,deps)
  await auditManualSignature(db,deps)
  assert.equal(queries,1)
  assert.equal(data.contract_events[1].detail.matches,true)
  assert.equal(contract.autentique_kanban_stage,2)
})
