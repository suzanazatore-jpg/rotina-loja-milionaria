import { NextResponse } from 'next/server'
import { autorizarAdmin, checkoutAdminClient } from '@/lib/checkoutAdminServer'
import { approveContractDraft, ContractError, sendContractInvite, finalizeSignedContract, logContractEvent, signingUrl, contractsEnabled } from '@/lib/contractsServer'
import { buildContractFields, contractConfig, CONTRACT_FIELDS, CONTRACT_TEMPLATES, renderContract } from '@/lib/contractTemplates'
import { contractPlanForOffer } from '@/lib/contractPlanLinks'
import { fulfillPaidOrder } from '@/lib/checkoutFulfillmentServer'
import { contractWhatsappConfiguration } from '@/lib/contractWhatsapp'
import { contractQueueEnabled } from '@/lib/contractTaskQueue'
import { scheduleContractCompletion } from '@/lib/contractCompletionServer'
import { AUTENTIQUE_SIMULATION_BODY, autentiqueReady, isAutentiqueContract, sendAutentiqueSimulation } from '@/lib/contractAutentique'
import { contractPhone } from '@/lib/contractWhatsapp'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60
const json = (body, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export async function GET(request) {
  const db = checkoutAdminClient()
  if (!await autorizarAdmin(request, db)) return json({ error: 'Acesso restrito.' }, 403)
  const url = new URL(request.url)
  try {
    if (url.searchParams.get('simulacao') === 'evs') {
      const [offerResult, templateResult] = await Promise.all([
        db.from('offers').select('id,name,price_cents,billing_interval,payment_path').eq('payment_path', 'evs-equipe-vende-sozinha-3m').maybeSingle(),
        db.from('contract_templates').select('body').eq('slug', 'evs').eq('active', true).maybeSingle(),
      ])
      if (offerResult.error || templateResult.error) throw offerResult.error || templateResult.error
      const offer = offerResult.data
      const plan = contractPlanForOffer(offer)
      const config = plan?.defaults && contractConfig({ ...offer, checkout_config: { contract: { ...plan.defaults, required: true } } })
      if (!config || !templateResult.data) return json({ error: 'Modelo de simulação indisponível.' }, 404)
      const fields = buildContractFields({
        order: { id: 'simulacao-evs', paid_at: new Date().toISOString(), total_cents: offer.price_cents, installments: 1, payment_method: 'pix' },
        customer: { name: 'Cliente de Exemplo', email: 'cliente@example.test', document: '00000000000', phone: '00000000000', billing_address: { line_1: 'Rua de Exemplo, 100', city: 'Cidade de Exemplo', state: 'RN' } },
        offer,
        config,
      })
      const { text, missing } = renderContract(templateResult.data.body, fields)
      if (missing.length) return json({ error: 'O modelo EVS contém campos que precisam de revisão.' }, 409)
      return json({ body: text, delivery_body: AUTENTIQUE_SIMULATION_BODY })
    }
    const review = url.searchParams.get('rascunho')
    if (review) {
      const { data, error } = await db.from('contracts').select('id,body,original_sha256,fields').eq('id', review).eq('status', 'draft').maybeSingle()
      if (error) throw error
      if (!data) return json({ error: 'Rascunho indisponível para revisão.' }, 404)
      const deliveryBlocker = isAutentiqueContract(data)
        ? autentiqueReady() ? null : 'Conecte a Autentique para liberar o envio por WhatsApp.'
        : !contractsEnabled() ? 'O envio de contratos está desativado.' : null
      return json({ id: data.id, body: data.body, original_sha256: data.original_sha256, delivery_blocker: deliveryBlocker })
    }
    const pdf = url.searchParams.get('pdf')
    if (pdf) {
      const { data: c } = await db.from('contracts').select('signed_pdf_path').eq('id', pdf).maybeSingle()
      if (!c?.signed_pdf_path) return json({ error: 'PDF ainda não gerado.' }, 404)
      const signed = await db.storage.from('contracts').createSignedUrl(c.signed_pdf_path, 120, { download: 'contrato-assinado.pdf' })
      if (signed.error) throw signed.error
      return json({ url: signed.data.signedUrl })
    }
    const eventsFor = url.searchParams.get('eventos')
    if (eventsFor) {
      const { data, error } = await db.from('contract_events').select('type,channel,ip,detail,created_at').eq('contract_id', eventsFor).order('created_at')
      if (error) throw error
      return json({ eventos: data })
    }
    const status = url.searchParams.get('status')
    let query = db.from('contracts').select('id,order_id,customer_id,offer_id,status,fields,created_at,signed_at,reminders_sent,fulfillment_status,signed_pdf_path').order('created_at', { ascending: false }).limit(200)
    if (status && ['draft', 'pending', 'viewed', 'signed', 'canceled'].includes(status)) query = query.eq('status', status)
    const [{ data: contracts, error }, { data: templates, error: tError }] = await Promise.all([query, db.from('contract_templates').select('id,slug,name,body,version,active,updated_at').order('slug')])
    if (error || tError) throw error || tError
    const customerIds = [...new Set((contracts || []).map(c => c.customer_id))]
    const offerIds = [...new Set((contracts || []).map(c => c.offer_id))]
    const [{ data: customers }, { data: offers }] = await Promise.all([
      customerIds.length ? db.from('customers').select('id,name,email,phone').in('id', customerIds) : { data: [] },
      offerIds.length ? db.from('offers').select('id,name').in('id', offerIds) : { data: [] },
    ])
    const cMap = new Map((customers || []).map(c => [c.id, c])), oMap = new Map((offers || []).map(o => [o.id, o]))
    let whatsapp
    try { const config = contractWhatsappConfiguration(); whatsapp = { provider: config.provider, ready: config.ready } } catch { whatsapp = { provider: 'invalid', ready: false } }
    const contractIds = (contracts || []).map(contract => contract.id)
    const tasks = contractIds.length ? await db.from('webhook_events').select('pagarme_event_id,payload,error,processed_at,received_at').eq('type', 'contract.task').in('payload->>contract_id', contractIds).order('received_at', { ascending: false }).limit(1000) : { data: [] }
    if (tasks.error) throw tasks.error
    return json({
      enabled: contractsEnabled(),
      autentique_ready: autentiqueReady(),
      delivery: { queue_enabled: contractQueueEnabled(), whatsapp, email_ready: Boolean(process.env.BREVO_API_KEY) },
      tasks: (tasks.data || []).map(task => ({ id: task.pagarme_event_id, contract_id: task.payload.contract_id, kind: task.payload.kind, channel: task.payload.channel, provider: task.payload.target, state: task.payload.state || task.error, attempts: task.payload.attempts, next_attempt_at: task.processed_at ? null : task.payload.next_attempt_at })),
      fields: CONTRACT_FIELDS,
      templates,
      contracts: (contracts || []).map(c => ({ ...c, customer: cMap.get(c.customer_id) || null, offer: oMap.get(c.offer_id)?.name || null, link: !isAutentiqueContract(c) && ['pending', 'viewed'].includes(c.status) ? signingUrl(c.id) : null, has_pdf: Boolean(c.signed_pdf_path) })),
    })
  } catch (e) {
    return json({ error: e instanceof ContractError ? e.message : 'Não foi possível carregar os contratos.' }, e.status || 500)
  }
}

export async function POST(request) {
  const db = checkoutAdminClient()
  if (!await autorizarAdmin(request, db)) return json({ error: 'Acesso restrito.' }, 403)
  let body
  try { body = await request.json() } catch { return json({ error: 'Requisição inválida.' }, 400) }
  try {
    if (body.action === 'send_autentique_simulation') {
      if (!autentiqueReady()) return json({ error: 'A Autentique ainda não está conectada.' }, 409)
      if (typeof body.phone !== 'string' || body.phone.length > 25 || !contractPhone(body.phone)) return json({ error: 'Informe um WhatsApp com DDD.' }, 400)
      return json(await sendAutentiqueSimulation(db, body.phone))
    }
    if (body.action === 'save_template') {
      if (!CONTRACT_TEMPLATES.includes(body.slug)) return json({ error: 'Modelo inválido.' }, 400)
      const text = String(body.body || '')
      if (text.trim().length < 200) return json({ error: 'O texto do contrato está muito curto.' }, 400)
      if (text.length > 200000) return json({ error: 'O texto do contrato está muito longo.' }, 400)
      const { missing } = renderContract(text, Object.fromEntries(CONTRACT_FIELDS.map(field => [field, 'prévia'])))
      if (missing.length) return json({ error: `Campos desconhecidos no modelo: ${missing.join(', ')}.` }, 400)
      const { data: current, error } = await db.from('contract_templates').select('id,version,body,name').eq('slug', body.slug).single()
      if (error) throw error
      const name = String(body.name || current.name).trim().slice(0, 120) || current.name
      if (current.body === text && current.name === name) return json({ saved: true, version: current.version })
      // Nova versão: contratos já emitidos guardam o texto da versão que receberam.
      const { data: updated, error: upError } = await db.from('contract_templates').update({ body: text, name, version: current.version + 1, updated_at: new Date().toISOString() }).eq('id', current.id).eq('version', current.version).select('id')
      if (upError) throw upError
      if (!updated?.length) return json({ error: 'Este modelo foi atualizado em outra sessão. Recarregue antes de salvar.' }, 409)
      return json({ saved: true, version: current.version + 1 })
    }
    const { data: contract, error } = await db.from('contracts').select('*').eq('id', body.id).maybeSingle()
    if (error) throw error
    if (!contract) return json({ error: 'Contrato não encontrado.' }, 404)
    if (body.action === 'approve_and_send') return json(await approveContractDraft(db, contract, body.reviewed_hash))
    if (body.action === 'retry_completion') {
      if (contract.status !== 'signed') return json({ error: 'O contrato ainda não foi assinado.' }, 409)
      return json(await scheduleContractCompletion(db, contract.id, { occurrence: `manual:${crypto.randomUUID()}` }))
    }
    if (body.action === 'resend') {
      if (!['pending', 'viewed'].includes(contract.status)) return json({ error: 'Só é possível reenviar contratos aguardando assinatura.' }, 409)
      const { data: customer } = await db.from('customers').select('name,email,phone').eq('id', contract.customer_id).single()
      return json({ sent: await sendContractInvite(db, contract, customer, 'reminder') })
    }
    if (body.action === 'regenerate_pdf') return json(await finalizeSignedContract(db, contract.id, { sendCopy: body.send_copy === true, occurrence: `manual:${crypto.randomUUID()}` }))
    if (body.action === 'release_access') {
      if (contract.status !== 'signed') return json({ error: 'O contrato ainda não foi assinado.' }, 409)
      const access = await fulfillPaidOrder(db, contract.order_id)
      await db.from('contracts').update({ fulfillment_status: access.fulfillment }).eq('id', contract.id)
      await logContractEvent(db, contract.id, access.fulfillment === 'completed' ? 'access_released' : 'access_pending', { detail: { fulfillment: access.fulfillment, manual: true } })
      return json(access)
    }
    if (body.action === 'cancel') {
      if (contract.status === 'signed') return json({ error: 'Contrato assinado não pode ser cancelado por aqui.' }, 409)
      if (isAutentiqueContract(contract) && contract.status !== 'draft') return json({ error: 'Consulte o documento na Autentique para cancelar o envio.' }, 409)
      const { data: canceled, error: cancelError } = await db.from('contracts').update({ status: 'canceled', next_reminder_at: null, updated_at: new Date().toISOString() }).eq('id', contract.id).eq('status', contract.status).select('id')
      if (cancelError) throw cancelError
      if (!canceled?.length) return json({ error: 'O contrato foi alterado. Atualize a lista.' }, 409)
      await logContractEvent(db, contract.id, 'canceled', { detail: { manual: true } })
      return json({ canceled: true })
    }
    return json({ error: 'Ação inválida.' }, 400)
  } catch (e) {
    return json({ error: e instanceof ContractError || e?.status ? e.message : 'Não foi possível concluir a ação.' }, e?.status || 500)
  }
}

