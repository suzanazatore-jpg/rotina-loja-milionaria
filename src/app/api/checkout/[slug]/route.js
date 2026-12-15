import { notifyPaidOrder, processCommercePush } from '@/lib/commerceNotificationsServer'
import { after } from 'next/server'
import { processOutboundWebhooks } from '@/lib/checkoutOutboundServer'
import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { autorizarAdmin, checkoutAdminClient } from '@/lib/checkoutAdminServer'
import { loadCheckoutOffer, checkoutTestConfiguration } from '@/lib/checkoutPublicServer'
import { signCheckoutSession, readCheckoutSession, safeCheckoutRedirect } from '@/lib/checkoutSession'
import { fulfillPaidOrder } from '@/lib/checkoutFulfillmentServer'
import { createPayment } from '@/lib/checkoutPaymentsServer'
import { checkoutFunnelEvent, recordCheckoutFunnel } from '@/lib/checkoutFunnelServer'
import { deliverPaidConversion, purchasePageContext, purchaseTracking, purchaseRequestContext } from '@/lib/checkoutConversionsServer'
import { purchaseAnalytics } from '@/lib/checkoutAnalytics'
import { PaymentError } from '@/lib/pagarme'
import { validateCheckoutForm, checkoutExpired } from '@/lib/checkoutSettings'
import { signingUrl } from '@/lib/contractsServer'
import { contractCheckoutStatus } from '@/lib/contractCheckoutStatus'

export const runtime = 'nodejs'
const secret = () => process.env.CHECKOUT_SESSION_SECRET
const response = (body, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

async function checkout(request, context) {
  const { slug } = await context.params
  const db = checkoutAdminClient()
  const loaded = await loadCheckoutOffer(slug, db)
  if (!loaded) throw new PaymentError('Oferta indisponível.', 404)
  const store = await cookies()
  const name = `sz_checkout_${loaded.offer.id}`
  const session = readCheckoutSession(store.get(name)?.value, loaded.offer.id, secret())
  return { db, loaded, store, name, session, slug }
}
async function readStatus(db, loaded, session) {
  const { data: order, error } = await db.from('orders').select('id,event_id,paid_at,status,total_cents,payment_method,installments,pix_qr_code,pix_expires_at').eq('event_id', `checkout:${session.key}`).eq('offer_id', loaded.offer.id).maybeSingle()
  if (error) throw new PaymentError('Não foi possível consultar o pagamento.', 503)
  if (!order) return { status: 'not_started' }
  let purchase = null
  let progress = { contract_required: false, contract: null, blocked: false }
  if (order.status === 'paid') {
    const { data, error } = await db.from('webhook_events').select('payload').eq('pagarme_event_id', `request:${session.key}`).maybeSingle()
    if (error) throw new PaymentError('Não foi possível consultar os dados da compra.', 503)
    purchase = purchaseAnalytics(order, data?.payload?.items)
    const stored = await db.from('contracts').select('id,status,fields,fulfillment_status,signed_pdf_path').eq('order_id', order.id).maybeSingle()
    if (stored.error) throw new PaymentError('Não foi possível consultar a próxima etapa da compra.', 503)
    const nativeLink = stored.data && stored.data.fields?._signature_provider !== 'autentique' && ['pending', 'viewed', 'signed'].includes(stored.data.status)
    progress = contractCheckoutStatus(stored.data, data?.payload?.contract_policy?.contract || loaded.config.contract, nativeLink ? signingUrl(stored.data.id) : null)
  }
  return { purchase, status: order.status, contract_required: progress.contract_required, contract: progress.contract, total_cents: order.total_cents, payment_method: order.payment_method, installments: order.installments, pix_code: order.pix_qr_code, pix_expires_at: order.pix_expires_at, redirect_url: progress.blocked ? null : safeCheckoutRedirect(loaded.config, order.status, order.payment_method) }
}
export async function GET(request, context) {
  try {
    const { db, loaded, session } = await checkout(request, context)
    if (!session) throw new PaymentError('Sessão de compra inválida ou expirada.', 401)
    return response(await readStatus(db, loaded, session))
  } catch (error) { return response({ error: error instanceof PaymentError ? error.message : 'Não foi possível consultar o checkout.' }, error.status || 500) }
}
export async function POST(request, context) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) throw new PaymentError('Origem inválida.', 403)
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new PaymentError('Formato inválido.', 415)
    const text = await request.text()
    if (Buffer.byteLength(text) > 16384) throw new PaymentError('Dados excedem o limite.', 413)
    const input = JSON.parse(text)
    const { db, loaded, store, name, session, slug } = await checkout(request, context)
    if (checkoutExpired(loaded.config)) throw new PaymentError('O prazo desta oferta foi encerrado.', 410)
    const paymentEnvironment = checkoutTestConfiguration()
    if (!paymentEnvironment.ready) throw new PaymentError('Checkout indisponível. Verifique a configuração do Pagar.me.', 503)
    // Apenas pagamentos de teste exigem autorização administrativa; produção aceita clientes públicos.
    if (paymentEnvironment.mode === 'test' && !(await autorizarAdmin(request, db))) throw new PaymentError('Este checkout está em teste administrativo.', 401)
    if (input.action === 'start') {
      if (!session) store.set(name, signCheckoutSession(loaded.offer.id, secret()), { httpOnly: true, secure: new URL(request.url).protocol === 'https:', sameSite: 'strict', path: `/api/checkout/${slug}`, maxAge: 1800 })
      return response({ ready: true })
    }
    if (input.action !== 'pay' || !session) throw new PaymentError('Inicie uma sessão válida antes do pagamento.', 401)
    // Não permita alterar oferta nem aceitar dados abertos do cartão no endpoint público.
    const allowed = new Set(['action','customer','payment_method','installments','card_token','bumps','marketing_consent','marketing_preference','meta_attribution','email_confirmation','terms_accepted','privacy_accepted'])
    if (Object.keys(input).some(key => !allowed.has(key))) throw new PaymentError('Dados de pagamento inválidos.')
    try { validateCheckoutForm(loaded.config,input) } catch(error) { throw new PaymentError(error.message,400) }
    if (loaded.config.require_terms || loaded.config.require_privacy) {
      const {error} = await db.from('webhook_events').upsert({pagarme_event_id:`checkout-form:${session.key}`,type:'checkout.form.accepted',payload:{offer_id:loaded.offer.id,terms_url:loaded.config.terms_url,privacy_url:loaded.config.privacy_url,terms_accepted:input.terms_accepted===true,privacy_accepted:input.privacy_accepted===true},processed_at:new Date().toISOString()},{onConflict:'pagarme_event_id',ignoreDuplicates:true})
      if(error) throw new PaymentError('Não foi possível registrar o aceite. Tente novamente.',503)
    }
    const preference = input.marketing_preference === 'denied' ||
      (input.marketing_preference === undefined && input.marketing_consent === false)
      ? 'denied' : input.marketing_consent === true ? 'granted' : 'unknown'
    const tracking = purchaseTracking({
      ...purchasePageContext(request, slug),
      pixelId: loaded.config.meta_pixel_id,
      gatewayBase: process.env.PAGARME_BASE_URL,
      preference,
      identifiers: purchaseRequestContext(request, input.meta_attribution),
    })
    const funnelToken = request.headers.get('x-checkout-funnel')
    if (funnelToken) {
      const attemptedAt = new Date().toISOString()
      after(async () => {
        try {
          const visit = checkoutFunnelEvent({
            token: funnelToken,
            consent: request.headers.get('x-checkout-funnel-consent') === '1',
            visitor: request.headers.get('x-checkout-visitor'),
            started: true,
          })
          if (visit?.p_offer === loaded.offer.id) await recordCheckoutFunnel(db, visit, session.key, attemptedAt)
        } catch {
          console.error('checkout_funnel_attribution_failed')
        }
      })
    }
    const payment = await createPayment(
      db,
      { offer_id: loaded.offer.id, customer: input.customer, payment_method: input.payment_method, installments: input.installments, card_token: input.card_token, bumps: input.bumps },
      session.key,
      tracking,
      { requireAddress: loaded.config.layout !== 'guru' && loaded.config.form_profile !== 'compact' },
    )
    if (payment?.status === 'paid') {
      after(async () => {
        try { await processOutboundWebhooks(db, { financeOrderId: payment.order_id }) }
        catch { console.error('checkout_finance_delivery_pending') }
      })
      after(async () => { try { await processCommercePush(db) } catch { console.error('commerce_push_pending') } })
      // Approval reports independently of access, contracts and communications.
      // An access failure must never turn an approved charge into a payment error.
      await Promise.allSettled([
        Promise.resolve().then(() => fulfillPaidOrder(db, payment.order_id)),
        Promise.resolve().then(() => deliverPaidConversion(db, payment.order_id)),
        Promise.resolve().then(() => notifyPaidOrder(db, payment.order_id)),
      ])
    }
    return response(await readStatus(db, loaded, session))
  } catch (error) { return response({ error: error instanceof PaymentError ? error.message : 'Não foi possível processar o checkout.' }, error.status || 500) }
}

