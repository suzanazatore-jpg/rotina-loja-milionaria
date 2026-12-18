import { randomUUID } from 'node:crypto'
import { contractPhone } from './contractWhatsapp.js'
import { ContractError, logContractEvent, preparePaidPlanDraft } from './contractsServer.js'
import { evsContractOfferId } from './contractPlanLinks.js'
import { autentiqueDocumentTitle, autentiqueReady, isAutentiqueContract, readAutentiqueDocuments, renameAutentiqueDocument, stopAutentiqueSigning } from './contractAutentique.js'

const EVENT = 'checkout.evs.contract_card'
const RPC_URL = 'https://swrxcjgowjakfsypolfv.supabase.co/rest/v1/rpc/'
const AWAITING_SIGNATURE = 1
const SIGNED = 2
const CHECK_INTERVAL_MS = 25 * 60_000
// Ofertas de três meses verificadas na Central de Vendas. Os códigos de produto
// são EVS 1708106221 e CVM 1800000011; só estas ofertas têm esta vigência.
const mentorshipPeriodOffers = new Set([evsContractOfferId, 'd8c1c4f7-9ecd-416a-a4ca-87beb3750fda', 'be882b83-7991-45e4-bca2-bf5955b59016'])

export function getPapoBridgeConfig(env) {
  if (env.VERCEL_ENV !== 'production') return null
  try {
    const config = JSON.parse(env.EVS_CONTRACT_KANBAN_CONFIG || 'null')
    return /^sb_publishable_[A-Za-z0-9_-]+$/.test(config?.apiKey || '') && /^[0-9a-f]{64}$/.test(config?.token || '') ? config : null
  } catch { return null }
}

function getConfig(env) {
  return env.PAGARME_BASE_URL === 'https://api.pagar.me/core/v5' ? getPapoBridgeConfig(env) : null
}

function checked({ data, error }) {
  if (error) throw new Error('evs_card_receipt_unavailable')
  return data
}

function isoContractDate(value) {
  if (typeof value !== 'string' || !/^[0-9]{2}\/[0-9]{2}\/[0-9]{4}$/.test(value)) return null
  const [day, month, year] = value.split('/')
  const date = year + '-' + month + '-' + day
  const parsed = new Date(date + 'T00:00:00Z')
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : null
}

export async function syncEvsContractCard(db, orderId, { env = process.env, fetcher = fetch, now = Date.now() } = {}) {
  const config = getConfig(env)
  if (!config) return 'disabled'
  const order = checked(await db.from('orders').select('*').eq('id', orderId).eq('status', 'paid').is('parent_order_id', null).maybeSingle())
  if (!order?.paid_at || order.event_id?.startsWith('cycle:')) return 'skipped'

  const key = `evs-contract-card:${order.id}`
  const prior = checked(await db.from('webhook_events').select('processed_at,payload').eq('pagarme_event_id', key).maybeSingle())
  if (prior?.processed_at) return 'already_synced'
  if (Date.parse(prior?.payload?.retry_at) > now) return 'retry_later'

  // O Kanban devolve o mesmo cartão quando um pedido é processado novamente.
  // Essa retentativa trata só do cartão. O envio do contrato tem a sua própria aprovação.
  checked(await db.from('webhook_events').upsert({
    pagarme_event_id: key, type: EVENT, payload: { order_id: order.id }, error: 'ready',
  }, { onConflict: 'pagarme_event_id', ignoreDuplicates: true }))

  let contract
  try {
    const draft = await preparePaidPlanDraft(db, order)
    contract = draft?.contract
    const phone = contractPhone(contract?.fields?.telefone)
    const alreadySent = ['pending', 'signed'].includes(contract?.status) && contract.fields?._autentique_delivery?.state === 'accepted'
    if (!phone || (order.offer_id !== evsContractOfferId && !isAutentiqueContract(contract)) || (contract.status !== 'draft' && !alreadySent)) throw new Error('draft_not_ready')
    const startsOn = isoContractDate(contract.fields.data_inicio)
    const endsOn = isoContractDate(contract.fields.data_fim)
    const useMentorshipPeriod = mentorshipPeriodOffers.has(order.offer_id) && startsOn && endsOn && startsOn <= endsOn
    const period = {
      p_plan_name: String(contract.fields.programa || '').trim().slice(0, 160) || 'Contrato da Central de Vendas',
      p_starts_on: useMentorshipPeriod ? startsOn : null,
      p_ends_on: useMentorshipPeriod ? endsOn : null,
    }
    const response = await fetcher(RPC_URL + 'receive_evs_contract_draft', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(7000),
      headers: { 'Content-Type': 'application/json', apikey: config.apiKey, 'x-evs-contract-key': config.token },
      body: JSON.stringify({
        p_order_id: order.id, p_contract_id: contract.id, p_phone: phone,
        p_name: String(contract.fields.nome || '').slice(0, 200), p_total_cents: order.total_cents,
        ...period,
      }),
    })
    if (!response.ok) throw new Error('papo_reto_sync_failed')
    const data = await response.json()
    if (typeof data?.card_id !== 'string' || !/^[0-9a-f-]{36}$/i.test(data.card_id)) throw new Error('papo_reto_invalid_receipt')
    checked(await db.from('webhook_events').update({
      payload: { order_id: order.id, contract_id: contract.id, card_id: data.card_id },
      processed_at: new Date(now).toISOString(), error: null,
    }).eq('pagarme_event_id', key).is('processed_at', null))
    return 'synced'
  } catch {
    const attempts = (Number(prior?.payload?.attempts) || 0) + 1
    const retry_at = new Date(now + 60_000 * Math.min(240, 2 ** Math.min(attempts, 8))).toISOString()
    checked(await db.from('webhook_events').update({
      payload: { order_id: order.id, contract_id: contract?.id, attempts, retry_at }, error: 'retry',
    }).eq('pagarme_event_id', key).is('processed_at', null))
    return 'retry'
  }
}

export async function reconcileEvsContractCards(db, deps = {}) {
  if (!getConfig(deps.env || process.env)) return { synced: 0, retry: 0 }
  const due = checked(await db.rpc('checkout_orders_for_contract_card', { p_limit: 5 }))
  const results = await Promise.allSettled((due || []).map(({ order_id }) => syncEvsContractCard(db, order_id, deps)))
  return {
    synced: results.filter(r => r.status === 'fulfilled' && r.value === 'synced').length,
    retry: results.filter(r => r.status === 'rejected' || r.value === 'retry').length,
  }
}

export async function advanceEvsContractCard(db, contract, deps = {}) {
  const { env = process.env, fetcher = fetch } = deps
  const config = getConfig(env)
  const receipt = contract.fields?._autentique_delivery
  if (!config || !isAutentiqueContract(contract) ||
      receipt?.state !== 'accepted' || !receipt.document_id || !['pending', 'signed'].includes(contract.status)) return false
  const stage = contract.status === 'signed' ? SIGNED : AWAITING_SIGNATURE
  if (contract.autentique_kanban_stage >= stage) return true

  const response = await fetcher(RPC_URL + 'advance_evs_contract_card', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5_000),
    headers: { 'Content-Type': 'application/json', apikey: config.apiKey, 'x-evs-contract-key': config.token },
    body: JSON.stringify({ p_contract_id: contract.id, p_stage: stage }),
  })
  if (!response.ok) throw new Error('evs_card_stage_unavailable')
  const result = await response.json()
  if (!['advanced', 'already_applied', 'superseded'].includes(result?.state)) return false
  checked(await db.from('contracts').update({ autentique_kanban_stage: stage })
    .eq('id', contract.id).lt('autentique_kanban_stage', stage))
  return true
}

export function canReopenEvsContract(contract) {
  const receipt = contract.fields?._autentique_delivery
  return isAutentiqueContract(contract) && contract.status === 'pending' && !contract.signed_at &&
    contract.autentique_kanban_stage === AWAITING_SIGNATURE && Boolean(receipt?.document_id) &&
    ['accepted', 'canceling'].includes(receipt?.state)
}

export async function reopenEvsContract(db, contract, reviewedHash, deps = {}) {
  const { env = process.env, fetcher = fetch, now = Date.now(), approvalDetail } = deps
  const config = getPapoBridgeConfig(env)
  if (!config || !autentiqueReady(env)) throw new ContractError('A conexão com a Autentique ou com o Papo Reto está indisponível.', 503)
  if (!canReopenEvsContract(contract) || reviewedHash !== contract.original_sha256) {
    throw new ContractError('Atualize a revisão. Só é possível cancelar um envio que aguarda assinatura.', 409)
  }

  const receipt = contract.fields._autentique_delivery
  const contractUpdate = (update, expectedState) => db.from('contracts').update(update)
    .eq('id', contract.id).eq('status', 'pending').is('signed_at', null)
    .eq('original_sha256', reviewedHash).eq('autentique_kanban_stage', AWAITING_SIGNATURE)
    .eq('fields->_autentique_delivery->>document_id', receipt.document_id)
    .eq('fields->_autentique_delivery->>state', expectedState)
  const updatedAt = new Date(now).toISOString()
  const cancellation = receipt.state === 'canceling' ? receipt : {
    ...receipt, state: 'canceling', reopen_id: randomUUID(), deadline_at: new Date(now - 1000).toISOString(),
  }
  if (receipt.state === 'accepted') {
    const changed = checked(await contractUpdate({
      fields: { ...contract.fields, _autentique_delivery: cancellation }, updated_at: updatedAt,
    }, 'accepted').select('id'))
    if (!changed?.length) throw new ContractError('O contrato mudou. Atualize a revisão antes de continuar.', 409)
  }

  let cancellationResult
  try {
    cancellationResult = await stopAutentiqueSigning(receipt.document_id, cancellation.deadline_at, { env, fetcher })
  } catch {
    throw new ContractError('A Autentique ainda não confirmou o encerramento do link. Tente cancelar de novo.', 503)
  }
  if (cancellationResult === 'signed') {
    checked(await contractUpdate({
      fields: { ...contract.fields, _autentique_delivery: { state: 'accepted', document_id: receipt.document_id } },
      autentique_check_after: null, updated_at: updatedAt,
    }, 'canceling'))
    throw new ContractError('A Autentique registrou uma assinatura neste documento. Confira o histórico antes de emitir outra via.', 409)
  }

  const response = await fetcher(RPC_URL + 'reopen_evs_contract_card', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
    headers: { 'Content-Type': 'application/json', apikey: config.apiKey, 'x-evs-contract-key': config.token },
    body: JSON.stringify({ p_contract_id: contract.id, p_reopen_id: cancellation.reopen_id }),
  })
  const move = await response.json()
  if (!response.ok || !['reopened', 'already_applied'].includes(move?.state)) {
    throw new ContractError('O link antigo foi encerrado. Atualize a revisão e tente concluir o retorno do cartão.', 503)
  }

  const fields = { ...contract.fields }
  delete fields._autentique_delivery
  delete fields._approved_at
  const changed = checked(await contractUpdate({
    fields, status: 'draft', autentique_kanban_stage: 0, autentique_check_after: null,
    next_reminder_at: null, updated_at: updatedAt,
  }, 'canceling').select('id'))
  if (!changed?.length) throw new ContractError('O contrato mudou. Atualize a revisão para ver o estado atual.', 409)
  await logContractEvent(db, contract.id, 'send_canceled', {
    channel: 'whatsapp',
    detail: { ...approvalDetail, provider: 'autentique', document_id: receipt.document_id, reason: cancellationResult },
  })
  return { inReview: move.in_review === true }
}

// Conferência por amostragem das baixas manuais. Nunca altera a venda,
// nem solicita movimento de cartão ou envio de WhatsApp.
export async function auditManualSignature(db, deps) {
  const event = checked(await db.from('contract_events').select('contract_id,detail')
    .eq('type','signed').eq('detail->>source','manual_verified_autentique_history')
    .order('created_at', { ascending: false }).limit(1).maybeSingle())
  if (!event?.detail?.document_id) return
  const id = event.detail.document_id
  const prior = checked(await db.from('contract_events').select('id')
    .eq('contract_id',event.contract_id).eq('type','signature_sync_audit')
    .eq('detail->>document_id',id).limit(1).maybeSingle())
  if (prior) return
  const contract = checked(await db.from('contracts').select('signed_at')
    .eq('id',event.contract_id).eq('status','signed')
    .eq('fields->_autentique_delivery->>document_id',id).maybeSingle())
  if (!contract) return
  const doc = (await readAutentiqueDocuments([id], deps)).get(id)
  if (!doc) return
  const matches = !!doc.signedAt && Math.floor(Date.parse(doc.signedAt)/60000) === Math.floor(Date.parse(contract.signed_at)/60000)
  await logContractEvent(db, event.contract_id, 'signature_sync_audit', { detail: {
    provider: 'autentique', document_id: id, matches, total: doc.total, confirmed: doc.confirmed,
    actions: doc.actions, final_file: doc.finalFile,
  } })
}

export async function reconcileEvsAutentique(db, deps = {}) {
  const { env = process.env, now = Date.now() } = deps
  if (!getConfig(env) || !autentiqueReady(env)) return { checked: 0, signed: 0, retry: 0 }
  const checkedAt = new Date(now).toISOString()
  const nextCheck = new Date(now + CHECK_INTERVAL_MS).toISOString()
  const dueFilter = 'autentique_check_after.is.null,autentique_check_after.lte.' + checkedAt
  const contracts = checked(await db.from('contracts').select('id,offer_id,status,fields,autentique_kanban_stage')
    .eq('fields->>_signature_provider', 'autentique').in('status', ['pending', 'signed'])
    .eq('fields->_autentique_delivery->>state', 'accepted')
    .lt('autentique_kanban_stage', SIGNED).or(dueFilter)
    .order('autentique_check_after', { ascending: true, nullsFirst: true }).order('id').limit(40)) || []
  const claimed = await Promise.all(contracts.map(async contract => {
    const rows = checked(await db.from('contracts').update({ autentique_check_after: nextCheck })
      .eq('id', contract.id).or(dueFilter).select('id'))
    return rows?.length ? contract : null
  }))
  const due = claimed.filter(Boolean)
  let documents = new Map()
  let signatureCheckFailed = false
  const pendingIds = due.filter(contract => contract.status === 'pending').map(contract => contract.fields._autentique_delivery.document_id)
  try {
    documents = await readAutentiqueDocuments(pendingIds, deps)
  } catch {
    signatureCheckFailed = true
  }

  const results = await Promise.allSettled(due.map(async contract => {
    const documentId = contract.fields._autentique_delivery.document_id
    const document = documents.get(documentId)
    if (contract.status === 'pending' && (!document || document.inconsistent)) {
      const reason = signatureCheckFailed ? 'api_unavailable' : !document ? 'invalid_response' : 'inconsistent_signatures'
      console.warn('autentique_sync_retry', reason)
      await logContractEvent(db, contract.id, 'signature_sync_retry', { detail: {
        provider: 'autentique', reason, total: document?.total, confirmed: document?.confirmed, actions: document?.actions, final_file: document?.finalFile,
      } })
      return 'retry'
    }
    const signedAt = document?.signedAt
    if (contract.status === 'pending' && signedAt) {
      const changed = checked(await db.from('contracts').update({
        status: 'signed', signed_at: signedAt, updated_at: checkedAt, next_reminder_at: null,
      }).eq('id', contract.id).eq('status', 'pending').eq('fields->_autentique_delivery->>state', 'accepted')
        .eq('fields->_autentique_delivery->>document_id', documentId).select('id'))
      if (!changed?.length) return 'retry'
      await logContractEvent(db, contract.id, 'signed', { detail: { provider: 'autentique', document_id: documentId } })
      contract = { ...contract, status: 'signed' }
    }
    const synced = await advanceEvsContractCard(db, contract, deps)
    if (!synced) return 'retry'
    const buyerName = contract.fields?.nome?.trim()
    if (contract.status === 'pending' && buyerName && document && [
      autentiqueDocumentTitle(contract),
      autentiqueDocumentTitle(contract, buyerName, { includeReference: true }),
    ].includes(document.name)) {
      const title = autentiqueDocumentTitle(contract, buyerName)
      if (!await renameAutentiqueDocument(documentId, title, deps)) return 'retry'
      await logContractEvent(db, contract.id, 'title_updated', { detail: { provider: 'autentique', document_id: documentId } })
    }
    return contract.status === 'signed' ? 'signed' : 'pending'
  }))
  // Uma fila sempre ocupada não pode impedir a conferência das baixas manuais.
  try { await auditManualSignature(db, deps) } catch { console.warn('autentique_audit_unavailable') }
  if (results.some(r => r.status === 'rejected')) console.warn('autentique_sync_processing_error')
  return {
    checked: due.length,
    signed: results.filter(r => r.status === 'fulfilled' && r.value === 'signed').length,
    retry: results.filter(r => r.status === 'rejected' || r.value === 'retry').length,
  }
}
