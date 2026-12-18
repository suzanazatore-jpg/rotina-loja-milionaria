export const SALE_TYPES = [
  ['new','Nova venda'], ['renewal','Renovação'], ['upsell','Upsell'], ['recurring','Recorrência'],
]
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const clean = (value, max = 160) => typeof value === 'string' ? value.trim().slice(0, max) : ''
export const validId = value => typeof value === 'string' && uuid.test(value)
export function searchable(value) {
  return String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim()
}
export function matchesProduct(product, query) {
  const terms = searchable(query).split(/\s+/).filter(Boolean)
  const productFields = [product.name, product.code, product.slug, product.marketplace_id]
  const matches = fields => terms.every(term => fields.some(value => searchable(value).includes(term)))
  return matches(productFields) || (product.offers || []).some(o =>
    matches([...productFields, o.name, o.id, o.slug, o.guru_offer_id]))
}
export function parseReais(value) {
  if (typeof value !== 'string' || !/^\d{1,8}([,.]\d{1,2})?$/.test(value.trim())) return null
  const [whole, fraction = ''] = value.trim().split(/[,.]/)
  const parsed = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 1000000000 ? parsed : null
}
export function validateManualSale(body) {
  if (!body || typeof body !== 'object') throw new Error('Registro inválido.')
  if (!validId(body.request_id) || !validId(body.product_id) || !validId(body.offer_id)) throw new Error('Selecione o produto e a oferta.')
  if (!SALE_TYPES.some(([key]) => key === body.sale_type)) throw new Error('Selecione o tipo de venda.')
  const amount = parseReais(body.external_amount)
  if (amount === null) throw new Error('Informe um valor recebido válido.')
  const day = clean(body.payment_date, 10)
  const date = new Date(day + 'T12:00:00Z')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(+date) || date.toISOString().slice(0,10) !== day) throw new Error('Informe a data do Pix.')
  const today = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
  if (day > today) throw new Error('Não é possível registrar recebimento futuro.')
  const customerId = body.customer_id || null
  if (customerId && !validId(customerId)) throw new Error('Cliente inválido.')
  const name = clean(body.name)
  const email = clean(body.email, 254).toLowerCase()
  const phone = clean(body.phone, 32).replace(/\D/g,'')
  if (!customerId && (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^[0-9]{10,15}$/.test(phone))) throw new Error('Informe nome, e-mail e WhatsApp ou escolha uma cliente do cadastro.')
  const account = clean(body.account, 80)
  if (!account) throw new Error('Informe a conta que recebeu.')
  const reference = clean(body.external_reference, 160)
  if (!reference) throw new Error('Informe a referência bancária do comprovante.')
  const orderId = body.checkout_order_id || null
  if (orderId && (!customerId || !validId(orderId))) throw new Error('Selecione a cliente e um pedido aprovado para vincular.')
  return {request_id: body.request_id, product_id: body.product_id, offer_id: body.offer_id, sale_type: body.sale_type,
    customer_id: customerId, customer_name:name, customer_email:email, customer_phone:phone,
    payment_date:day, external_amount_cents:amount, external_account:account, external_reference:reference,
    checkout_order_id:orderId, origin_hint:clean(body.origin_hint,128)||null, crm_tag_hint:clean(body.crm_tag_hint,128)||null, notes:clean(body.notes,2000)||null}
}

export function validateManualDateCorrection(body,now=new Date()) {
  if(!body||!validId(body.id)||!validId(body.correction_id)||!Number.isSafeInteger(body.expected_revision)||body.expected_revision<0||body.expected_revision>=2147483647)throw Error('Registro ou revisão inválida.')
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now)
  const validDay=day=>typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day&&day<=today
  if(!validDay(body.sale_date)||!validDay(body.payment_date))throw Error('Informe datas válidas, sem datas futuras.')
  if(body.sale_date>body.payment_date)throw Error('A data da venda não pode ser posterior ao recebimento.')
  const reason=typeof body.reason==='string'?body.reason.trim():''
  if(reason.length<5||reason.length>500)throw Error('Informe o motivo da correção (5 a 500 caracteres).')
  return {p_draft:body.id,p_correction:body.correction_id,p_expected_revision:body.expected_revision,p_sale_date:body.sale_date,p_payment_date:body.payment_date,p_reason:reason}
}
