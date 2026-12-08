import { createClient } from '@supabase/supabase-js'
import { checkoutAdminClient } from '@/lib/checkoutAdminServer'
import { approveContractDraft, ContractError } from '@/lib/contractsServer'
import { autentiqueReady, isAutentiqueContract } from '@/lib/contractAutentique'
import { evsContractOfferId } from '@/lib/contractPlanLinks'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const digest = /^[0-9a-f]{64}$/
const papoUrl = 'https://swrxcjgowjakfsypolfv.supabase.co'
const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

async function review(request) {
  const authorization = request.headers.get('Authorization')
  const token = /^Bearer ([\w.-]+)$/i.exec(authorization || '')?.[1]
  if (!token) return json({ error: 'Entre no Papo Reto para continuar.' }, 401)

  const approving = request.method === 'POST'
  const input = approving ? await request.json().catch(() => null) : Object.fromEntries(new URL(request.url).searchParams)
  const { card_id, contract_id, reviewed_hash } = input || {}
  if (typeof card_id !== 'string' || !uuid.test(card_id) || typeof contract_id !== 'string' || !uuid.test(contract_id) ||
      (approving && (typeof reviewed_hash !== 'string' || !digest.test(reviewed_hash)))) {
    return json({ error: 'Abra o contrato no card para revisar.' }, 400)
  }

  try {
    const config = JSON.parse(process.env.EVS_CONTRACT_KANBAN_CONFIG || 'null')
    if (process.env.VERCEL_ENV !== 'production' || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(config?.apiKey || '')) {
      return json({ error: 'A revisão pelo Kanban está indisponível.' }, 503)
    }

    const papo = createClient(papoUrl, config.apiKey, {
      global: { headers: { Authorization: 'Bearer ' + token } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    const { data: { user }, error: authError } = await papo.auth.getUser(token)
    if (authError && authError.status >= 500) throw authError
    if (authError || !user?.email_confirmed_at) return json({ error: 'Entre no Papo Reto com a conta autorizada.' }, 401)

    const { data: orderId, error: receiptError } = await papo.rpc('evs_contract_order_for_approver', {
      p_card_id: card_id, p_contract_id: contract_id,
    })
    if (receiptError) throw receiptError
    if (!orderId) return json({ error: 'A revisão deste contrato está disponível na conta da Suzana.' }, 403)

    const db = checkoutAdminClient()
    const { data: contract, error: contractError } = await db.from('contracts')
      .select('id,order_id,offer_id,customer_id,status,body,original_sha256,fields')
      .eq('id', contract_id).eq('order_id', orderId).eq('offer_id', evsContractOfferId).maybeSingle()
    if (contractError) throw contractError
    if (!contract || !isAutentiqueContract(contract)) return json({ error: 'Contrato indisponível para revisão.' }, 404)

    const { data: order, error: orderError } = await db.from('orders')
      .select('status,paid_at').eq('id', orderId).eq('offer_id', evsContractOfferId).maybeSingle()
    if (orderError) throw orderError
    const paid = order?.status === 'paid' && Boolean(order.paid_at)

    if (approving) {
      if (!paid) return json({ error: 'A compra precisa estar aprovada para enviar o contrato.' }, 409)
      const result = await approveContractDraft(db, contract, reviewed_hash, {
        approvalDetail: { origin: 'papo_reto_kanban', actor_id: user.id, card_id },
      })
      return json({ status: 'pending', delivery: result.delivery_needs_review ? 'unconfirmed' : 'accepted' })
    }

    const delivery = contract.fields?._autentique_delivery?.state || null
    const blocker = !paid ? 'A compra precisa estar aprovada.' :
      !autentiqueReady() ? 'A Autentique está indisponível para envio.' : null
    return json({
      body: contract.body,
      reviewed_hash: contract.original_sha256,
      status: contract.status,
      delivery,
      can_approve: contract.status === 'draft' && !blocker,
      blocker: contract.status === 'draft' ? blocker : null,
    })
  } catch (error) {
    if (error instanceof ContractError) return json({ error: error.message }, error.status)
    return json({ error: 'O status do contrato está indisponível. Consulte novamente.' }, 503)
  }
}

export { review as GET, review as POST }
