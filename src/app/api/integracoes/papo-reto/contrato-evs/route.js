import { createHash } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { checkoutAdminClient } from '@/lib/checkoutAdminServer'
import { approveContractDraft, ContractError, logContractEvent } from '@/lib/contractsServer'
import { autentiqueApprovalBlocker, isAutentiqueContract } from '@/lib/contractAutentique'
import { canReopenEvsContract, reopenEvsContract } from '@/lib/evsContractKanban'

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

  const writing = request.method === 'POST'
  let input
  if (writing) {
    const raw = await request.text()
    if (Buffer.byteLength(raw) > 256_000) return json({ error: 'O contrato está muito longo.' }, 413)
    try { input = JSON.parse(raw) } catch { return json({ error: 'Solicitação inválida.' }, 400) }
  } else {
    input = Object.fromEntries(new URL(request.url).searchParams)
  }
  const { card_id, contract_id, reviewed_hash } = input || {}
  const action = writing ? input?.action || 'approve' : 'read'
  if (typeof card_id !== 'string' || !uuid.test(card_id) || typeof contract_id !== 'string' || !uuid.test(contract_id) ||
      (writing && (!['save_draft', 'approve', 'cancel_send'].includes(action) || typeof reviewed_hash !== 'string' || !digest.test(reviewed_hash)))) {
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
    if (!orderId) return json({ error: 'Entre no Papo Reto com a conta da Suzana para abrir este contrato.' }, 403)

    const db = checkoutAdminClient()
    const { data: contract, error: contractError } = await db.from('contracts')
      .select('id,order_id,offer_id,customer_id,status,body,original_sha256,fields,signed_at,autentique_kanban_stage')
      .eq('id', contract_id).eq('order_id', orderId).maybeSingle()
    if (contractError) throw contractError
    if (!contract || !isAutentiqueContract(contract)) return json({ error: 'Contrato indisponível para revisão.' }, 404)

    const { data: order, error: orderError } = await db.from('orders')
      .select('status,paid_at').eq('id', orderId).eq('offer_id', contract.offer_id)
      .eq('customer_id', contract.customer_id).maybeSingle()
    if (orderError) throw orderError
    const paid = order?.status === 'paid' && Boolean(order.paid_at)

    const canEdit = paid && contract.status === 'draft'
    const blocker = !paid ? 'A compra precisa estar aprovada.' : autentiqueApprovalBlocker()
    if (action === 'cancel_send') {
      const result = await reopenEvsContract(db, contract, reviewed_hash, {
        approvalDetail: { origin: 'papo_reto_kanban', actor_id: user.id, card_id },
      })
      return json({
        body: contract.body, reviewed_hash: reviewed_hash, status: 'draft', delivery: null,
        can_cancel: false, can_edit: paid, can_approve: paid && !blocker, blocker, in_review: result.inReview,
      })
    }
    if (action === 'save_draft') {
      if (!canEdit || contract.original_sha256 !== reviewed_hash) {
        return json({ error: 'O rascunho mudou. Abra a revisão atual antes de salvar.' }, 409)
      }
      const body = typeof input.body === 'string' ? input.body.trim() : ''
      if (body.length < 200 || body.length > 200_000) {
        return json({ error: 'Confira o texto do contrato antes de salvar.' }, 400)
      }
      const hash = createHash('sha256').update(body).digest('hex')
      if (hash !== reviewed_hash) {
        const { data: changed, error: saveError } = await db.from('contracts')
          .update({ body, original_sha256: hash, updated_at: new Date().toISOString() })
          .eq('id', contract.id).eq('status', 'draft').eq('original_sha256', reviewed_hash).select('id')
        if (saveError) throw saveError
        if (!changed?.length) return json({ error: 'O rascunho mudou. Abra a revisão atual antes de salvar.' }, 409)
        await logContractEvent(db, contract.id, 'draft_edited', {
          detail: { origin: 'papo_reto_kanban', actor_id: user.id, card_id },
        })
      }
      return json({ body, reviewed_hash: hash, status: 'draft', delivery: null, can_edit: true,
        can_approve: !blocker, blocker })
    }

    if (action === 'approve') {
      if (!paid) return json({ error: 'A compra precisa estar aprovada para enviar o contrato.' }, 409)
      const result = await approveContractDraft(db, contract, reviewed_hash, {
        approvalDetail: { origin: 'papo_reto_kanban', actor_id: user.id, card_id },
      })
      return json({
        status: 'pending',
        delivery: result.delivery_needs_review ? 'unconfirmed' : 'accepted',
        body: result.body,
        reviewed_hash: result.reviewed_hash,
      })
    }

    const delivery = contract.fields?._autentique_delivery?.state || null
    return json({
      body: contract.body,
      reviewed_hash: contract.original_sha256,
      status: contract.status,
      delivery,
      can_cancel: canReopenEvsContract(contract),
      can_edit: canEdit,
      can_approve: contract.status === 'draft' && !blocker,
      blocker: contract.status === 'draft' ? blocker : null,
    })
  } catch (error) {
    if (error instanceof ContractError) return json({ error: error.message }, error.status)
    return json({ error: 'O status do contrato está indisponível. Consulte novamente.' }, 503)
  }
}

export { review as GET, review as POST }
