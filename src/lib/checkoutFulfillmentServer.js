import { applyOrderAccess } from './checkoutAccessServer.js'
import { randomInt } from 'node:crypto'
import { PaymentError } from './pagarme.js'
import { isReservationProduct } from './checkoutProductPolicy.js'
import { enviarEmailBoasVindas } from './enviarEmailBoasVindas.js'
import { enviarEmailRenovacao } from './enviarEmailRenovacao.js'
import { notifyAccessPabbly } from './checkoutAccessPabblyServer.js'
import { canPreparePlanDraft } from './contractPlanLinks.js'

async function checked(query) {
  const { data, error } = await query
  if (error) throw new PaymentError('Falha ao liberar o plano do app.', 500)
  return data
}

// Expiração ancorada no pagamento, nunca no horário de uma retentativa.
export function accessExpiration(paidAt, periodDays) {
  if (!Number.isInteger(periodDays) || periodDays <= 0) throw new PaymentError('Plano sem prazo de acesso válido.', 409)
  const date = new Date(paidAt)
  if (Number.isNaN(date.getTime())) throw new PaymentError('Data de pagamento inválida.', 409)
  date.setUTCDate(date.getUTCDate() + periodDays)
  return date.toISOString()
}

export async function loadPurchasedPlans(db, order) {
  if (order.event_id?.startsWith('cycle:')) {
    const origin = await checked(db.from('orders').select('*').eq('id', order.parent_order_id).single())
    if (!origin.event_id?.startsWith('checkout:') || origin.customer_id !== order.customer_id || origin.offer_id !== order.offer_id) throw new PaymentError('Ciclo sem compra de origem válida.', 409)
    return loadPurchasedPlans(db, { ...origin, paid_at: order.paid_at })
  }
  const items = await checked(db.from('order_items').select('product_id,offer_id,kind').eq('order_id', order.id))
  let planIds
  if (order.event_id?.startsWith('checkout:')) {
    const request = await checked(db.from('webhook_events').select('payload').eq('pagarme_event_id', `request:${order.event_id.slice(9)}`).maybeSingle())
    const snapshot = request?.payload?.items
    if (snapshot) {
      if (!Array.isArray(snapshot) || !snapshot.length || snapshot.length !== items.length || items.some(purchased => !snapshot.some(item => purchased.product_id === item.product_id && purchased.offer_id === item.offer_id && purchased.kind === item.kind))) throw new PaymentError('Os planos não correspondem aos itens comprados.', 409)
      const accessItems = snapshot.filter(item => !isReservationProduct(item.product_id))
      if (accessItems.some(item => !item.plan_id)) throw new PaymentError('Os planos não correspondem aos itens comprados.', 409)
      planIds = [...new Set(accessItems.map(item => item.plan_id))]
    }
  }
  if (!planIds) {
    let productIds = [...new Set((items || []).map(item => item.product_id))]
    // Compatibilidade com ciclos e pedidos anteriores, sem itens adicionais.
    if (!productIds.length) {
      const offer = await checked(db.from('offers').select('product_id').eq('id', order.offer_id).single())
      productIds = [offer.product_id]
    }
    productIds = productIds.filter(id => !isReservationProduct(id))
    if (!productIds.length) return []
    const products = await checked(db.from('products').select('id,plan_id').in('id', productIds))
    if (products.length !== productIds.length || products.some(product => !product.plan_id)) throw new PaymentError('Um produto comprado está sem plano.', 409)
    planIds = [...new Set(products.map(product => product.plan_id))]
  }
  if (!planIds.length) return []
  const plans = await checked(db.from('plans').select('id,period_days').in('id', planIds))
  if (!plans.length || plans.length !== planIds.length) throw new PaymentError('Plano comprado não encontrado.', 409)
  return plans.map(plan => ({ ...plan, expires_at: accessExpiration(order.paid_at, plan.period_days) }))
}

export async function fulfillPaidOrder(db, orderId) {
  const fulfillmentEnabled = process.env.CHECKOUT_FULFILLMENT_ENABLED === 'true'
  const order = await checked(db.from('orders').select('*').eq('id', orderId).single())
  if (order.status !== 'paid' || !order.paid_at) return { fulfillment: fulfillmentEnabled ? 'waiting_payment' : 'disabled' }
  if ((order.event_id?.startsWith('checkout:') || canPreparePlanDraft(order.offer_id)) && !order.parent_order_id) {
    try {
      const { preparePaidPlanDraft } = await import('./contractsServer.js')
      const prepared = await preparePaidPlanDraft(db, order)
      if (prepared?.contract?.status === 'draft' && process.env.VERCEL_ENV === 'production' && process.env.EVS_CONTRACT_KANBAN_CONFIG) {
        const { after } = await import('next/server')
        after(async () => {
          try {
            const { syncEvsContractCard } = await import('./evsContractKanban.js')
            await syncEvsContractCard(db, order.id)
          } catch { console.error('evs_contract_card_pending', order.id) }
        })
      }
    } catch { console.error('contract_plan_draft_pending', order.id) }
  }
  if (!fulfillmentEnabled) return { fulfillment: 'disabled' }
  // Ofertas com contrato: o acesso só é liberado depois da assinatura (o próprio fluxo de assinatura chama esta função).
  if (process.env.CONTRACTS_ENABLED === 'true') {
    const { contractGate } = await import('./contractsServer.js')
    let gate
    try { gate = await contractGate(db, order) } catch { throw new PaymentError('Contrato pendente de processamento. Repita a conciliação sem criar outra cobrança.', 503) }
    if (gate.blocked) return { fulfillment: 'awaiting_contract', contract_id: gate.contract_id }
  }
  const marker = `access:${order.id}`
  const created = await db.from('webhook_events').insert({ pagarme_event_id: marker, type: 'checkout.access', payload: { order_id: order.id }, error: 'ready' })
  if (created.error && created.error.code !== '23505') throw new PaymentError('Falha ao registrar liberação.', 500)
  const event = await checked(db.from('webhook_events').select('*').eq('pagarme_event_id', marker).single())
  if (event.processed_at) return { fulfillment: 'completed' }
  if (event.error === 'processing') throw new PaymentError('Liberação em andamento. Verifique o evento antes de repetir.', 503)
  const claimed = await checked(db.from('webhook_events').update({ error: 'processing' }).eq('id', event.id).eq('error', event.error).select('id'))
  if (!claimed?.length) throw new PaymentError('Liberação em andamento.', 503)
  try {
    const customer = await checked(db.from('customers').select('*').eq('id', order.customer_id).single())
    const plans = await loadPurchasedPlans(db, order)
    const nativeTraffic = process.env.TRAFFIC_SUBSCRIPTION_RENEWAL_ENABLED === 'true' &&
      process.env.VERCEL_ENV === 'production' && process.env.PAGARME_BASE_URL === 'https://api.pagar.me/core/v5' &&
      await checked(db.rpc('checkout_is_traffic_subscription_order',{p_order:order.id})) === true
    const trafficRenewal = nativeTraffic && Boolean(order.parent_order_id)
    if (nativeTraffic) {
      if (process.env.CHECKOUT_ACCESS_LEDGER_ENABLED !== 'true') throw new PaymentError('Assinatura exige ledger de acesso.',503)
      const expires = await checked(db.rpc('checkout_traffic_access_expiry',{p_order:order.id}))
      if (!expires || plans.length !== 1) throw new PaymentError('Fatura ou plano de assinatura não verificados.',409)
      plans[0].expires_at = expires
    }
    if (!plans.length) {
      await checked(db.from('webhook_events').update({
        processed_at: new Date().toISOString(), error: null,
        payload: { order_id: order.id, plan_ids: [] },
      }).eq('id', event.id))
      return { fulfillment: 'completed' }
    }
    const expiration = plans.map(plan => plan.expires_at).sort().at(-1)
    let profile = await checked(db.from('perfis').select('id,acesso_expira_em').eq('email', customer.email).maybeSingle())
    let password
    if (trafficRenewal && (!profile || profile.id !== customer.profile_id)) throw new PaymentError('Renovação requer a conta original do cliente.',409)
    if (!profile) {
      // A senha inicial tem seis dígitos, sem zero à esquerda, para manter o mesmo valor em todos os canais.
      password = String(randomInt(100_000, 1_000_000))
      const { data, error } = await db.auth.admin.createUser({ email: customer.email, password, email_confirm: true })
      if (error) throw new PaymentError('Não foi possível criar o acesso. Verifique se a conta já existe.', 409)
      profile = { id: data.user.id }
      if (process.env.CHECKOUT_ACCESS_LEDGER_ENABLED === 'true') await checked(db.from('webhook_events').update({ payload: { order_id: order.id, profile_id: profile.id, new_profile: true } }).eq('id', event.id))
      await checked(db.from('perfis').upsert({ id: profile.id, email: customer.email, nome: customer.name, whatsapp: customer.phone, tipo_acesso: 'rotina', acesso_expira_em: process.env.CHECKOUT_ACCESS_LEDGER_ENABLED === 'true' ? null : expiration, status_assinatura: 'ativo' }))
    } else if (process.env.CHECKOUT_ACCESS_LEDGER_ENABLED !== 'true') {
      const keep = profile.acesso_expira_em && new Date(profile.acesso_expira_em) > new Date(expiration)
      await checked(db.from('perfis').update({ acesso_expira_em: keep ? profile.acesso_expira_em : expiration, status_assinatura: 'ativo' }).eq('id', profile.id))
    }
    await checked(db.from('profiles').upsert({ id: profile.id, name: customer.name, email: customer.email, phone: customer.phone, role: 'student', status: 'active', updated_at: new Date().toISOString() }, { onConflict: 'id', ignoreDuplicates: true }))
    if (process.env.CHECKOUT_ACCESS_LEDGER_ENABLED === 'true') {
      const access = await applyOrderAccess(db, order.id, profile.id, plans.map(plan => plan.id), Boolean(password) || event.payload?.new_profile === true)
      if (access.status !== 'completed') throw new PaymentError('Acesso requer revisão: houve alteração externa ou origem não identificada.', 409)
    } else {
    const courseExpirations = new Map()
    for (const plan of plans) {
      await checked(db.from('profile_plans').upsert({ profile_id: profile.id, plan_id: plan.id }, { onConflict: 'profile_id,plan_id', ignoreDuplicates: true }))
      const links = await checked(db.from('plan_courses').select('course_id').eq('plan_id', plan.id))
      for (const { course_id } of links || []) {
        const current = courseExpirations.get(course_id)
        if (!current || plan.expires_at > current) courseExpirations.set(course_id, plan.expires_at)
      }
    }
    for (const [course_id, expiration] of courseExpirations) {
      const existing = await checked(db.from('enrollments').select('id,expires_at').eq('profile_id', profile.id).eq('course_id', course_id))
      if (existing.length) {
        const forever = existing.some(row => row.expires_at === null)
        const expires_at = forever ? null : new Date(Math.max(new Date(expiration).getTime(), ...existing.map(row => new Date(row.expires_at).getTime()))).toISOString()
        await checked(db.from('enrollments').update({ status: 'active', expires_at, updated_at: new Date().toISOString() }).in('id', existing.map(row => row.id)))
      } else {
        await checked(db.from('enrollments').insert({ profile_id: profile.id, course_id, status: 'active', source: 'pagarme', purchased_at: order.paid_at, expires_at: expiration }))
      }
    }
    }
    await checked(db.from('customers').update({ profile_id: profile.id }).eq('id', customer.id))
    // Falha de email fica registrada para reenvio no painel; não repete a liberação.
    let emailStatus = trafficRenewal ? 'suppressed' : 'sent'
    try {
      if (trafficRenewal) { /* Renewal notification is handled only by the official API after approval. */ }
      else if (password) await enviarEmailBoasVindas({ nome: customer.name, email: customer.email, senha: password })
      else await enviarEmailRenovacao({ nome: customer.name, email: customer.email, valor: (order.total_cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }), proximaCobranca: new Date(expiration).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) })
    } catch { emailStatus = 'failed' }
    await checked(db.from('webhook_events').update({ processed_at: new Date().toISOString(), error: emailStatus === 'failed' ? 'Email não enviado; reenviar pelo painel de alunas.' : null, payload: { order_id: order.id, profile_id: profile.id, plan_ids: plans.map(plan => plan.id), email_status: emailStatus } }).eq('id', event.id))
    // Aciona o Pabbly somente depois de concluir a liberação, sem aguardar a rede no checkout.
    // Nunca executa envios reais em build, testes ou ambientes preview.
    if (!trafficRenewal && process.env.VERCEL_ENV === 'production') {
      try {
        const {after} = await import('next/server')
        after(async () => {
          try {
            const offering = await db.from('offers').select('name').eq('id',order.offer_id).maybeSingle()
            await notifyAccessPabbly(db,{order,customer,password,productName:offering.data?.name})
          } catch { /* A falha do Pabbly não altera o pagamento ou a liberação. */ }
        })
      } catch { /* O pagamento permanece aprovado mesmo se o agendamento falhar. */ }
    }
    return { fulfillment: 'completed', email_status: emailStatus }
  } catch (error) {
    await db.from('webhook_events').update({ error: 'retry' }).eq('id', event.id)
    throw error
  }
}

