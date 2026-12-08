import { contractPhone } from './contractWhatsapp.js'
import { preparePaidPlanDraft } from './contractsServer.js'
import { evsContractOfferId } from './contractPlanLinks.js'

const EVENT = 'checkout.evs.contract_card'
const ENDPOINT = 'https://swrxcjgowjakfsypolfv.supabase.co/rest/v1/rpc/receive_evs_contract_draft'

function getConfig(env) {
  if (env.VERCEL_ENV !== 'production' || env.PAGARME_BASE_URL !== 'https://api.pagar.me/core/v5') return null
  try {
    const config = JSON.parse(env.EVS_CONTRACT_KANBAN_CONFIG || 'null')
    return /^sb_publishable_[A-Za-z0-9_-]+$/.test(config?.apiKey || '') && /^[0-9a-f]{64}$/.test(config?.token || '') ? config : null
  } catch { return null }
}

function checked({ data, error }) {
  if (error) throw new Error('evs_card_receipt_unavailable')
  return data
}

export async function syncEvsContractCard(db, orderId, { env = process.env, fetcher = fetch, now = Date.now() } = {}) {
  const config = getConfig(env)
  if (!config) return 'disabled'
  const order = checked(await db.from('orders').select('*').eq('id', orderId).eq('offer_id', evsContractOfferId).eq('status', 'paid').is('parent_order_id', null).maybeSingle())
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
    if (!contract || contract.status !== 'draft' || !phone) throw new Error('draft_not_ready')
    const response = await fetcher(ENDPOINT, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(7000),
      headers: { 'Content-Type': 'application/json', apikey: config.apiKey, 'x-evs-contract-key': config.token },
      body: JSON.stringify({
        p_order_id: order.id, p_contract_id: contract.id, p_phone: phone,
        p_name: String(contract.fields.nome || '').slice(0, 200), p_total_cents: order.total_cents,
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
  const due = checked(await db.rpc('checkout_evs_orders_for_contract_card', { p_offer_id: evsContractOfferId, p_limit: 5 }))
  const results = await Promise.allSettled((due || []).map(({ order_id }) => syncEvsContractCard(db, order_id, deps)))
  return {
    synced: results.filter(r => r.status === 'fulfilled' && r.value === 'synced').length,
    retry: results.filter(r => r.status === 'rejected' || r.value === 'retry').length,
  }
}
