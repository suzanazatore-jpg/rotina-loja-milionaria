import { contractPhone } from './contractWhatsapp.js'
import { logContractEvent, preparePaidPlanDraft } from './contractsServer.js'
import { evsContractOfferId } from './contractPlanLinks.js'
import { autentiqueReady, isAutentiqueContract, readAutentiqueSignatures } from './contractAutentique.js'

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
  let signed = new Map()
  let signatureCheckFailed = false
  const pendingIds = due.filter(contract => contract.status === 'pending').map(contract => contract.fields._autentique_delivery.document_id)
  try {
    signed = await readAutentiqueSignatures(pendingIds, deps)
  } catch {
    signatureCheckFailed = true
  }

  const results = await Promise.allSettled(due.map(async contract => {
    const documentId = contract.fields._autentique_delivery.document_id
    const signedAt = signed.get(documentId)
    if (contract.status === 'pending' && signedAt) {
      const changed = checked(await db.from('contracts').update({
        status: 'signed', signed_at: signedAt, updated_at: checkedAt, next_reminder_at: null,
      }).eq('id', contract.id).eq('status', 'pending').eq('fields->_autentique_delivery->>document_id', documentId).select('id'))
      if (!changed?.length) return 'retry'
      await logContractEvent(db, contract.id, 'signed', { detail: { provider: 'autentique', document_id: documentId } })
      contract = { ...contract, status: 'signed' }
    }
    const synced = await advanceEvsContractCard(db, contract, deps)
    if (!synced || (signatureCheckFailed && contract.status === 'pending')) return 'retry'
    return contract.status === 'signed' ? 'signed' : 'pending'
  }))
  return {
    checked: due.length,
    signed: results.filter(r => r.status === 'fulfilled' && r.value === 'signed').length,
    retry: results.filter(r => r.status === 'rejected' || r.value === 'retry').length,
  }
}
