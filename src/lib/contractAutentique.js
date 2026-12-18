import { createHash } from 'node:crypto'
import { buildContractPdf } from './contractPdf.js'
import { contractPhone } from './contractWhatsapp.js'

const AUTENTIQUE_ENDPOINT = 'https://api.autentique.com.br/v2/graphql'
export const AUTENTIQUE_SIMULATION_BODY = '# TESTE — CONTRATO FICTÍCIO EVS\n\nDocumento de demonstração para verificar a entrega do link da Autentique.\n\nCliente de Exemplo\nEVS — Equipe Vende Sozinha\nPrazo de exemplo: 3 meses\nValor de exemplo: R$ 3.000,00\n\nNenhum pagamento ou compromisso é assumido neste teste.'
const CREATE_DOCUMENT = `mutation EnviarContrato($document: DocumentInput!, $signers: [SignerInput!]!, $file: Upload!, $sandbox: Boolean!) {
  createDocument(document: $document, signers: $signers, file: $file, sandbox: $sandbox) {
    id
  }
}`

export function autentiqueReady(env = process.env) {
  return Boolean(env.AUTENTIQUE_API_TOKEN?.trim())
}

export function autentiqueSellerPhone(env = process.env) {
  const phone = contractPhone(env.AUTENTIQUE_SELLER_PHONE)
  return /^55[1-9]\d9\d{8}$/.test(phone || '') ? phone : null
}

export function autentiqueApprovalBlocker(env = process.env) {
  if (!autentiqueReady(env)) return 'Conecte a Autentique para aprovar e enviar este contrato.'
  if (!autentiqueSellerPhone(env)) return 'Configure o WhatsApp da representante da empresa para receber o link de assinatura.'
  return null
}

export function isAutentiqueContract(contract) {
  return contract.fields?._signature_provider === 'autentique'
}

export function autentiqueDocumentTitle(contract, buyerName, { includeReference = false } = {}) {
  const program = contract.fields.programa || 'de prestação de serviços'
  const reference = contract.fields.pedido || contract.id.slice(0, 8)
  if (!buyerName) return `Contrato ${program} — ${reference}`.slice(0, 175)
  const buyer = buyerName.replace(/\s+/g, ' ').trim()
  const suffix = includeReference ? ` — ${String(reference).slice(0, 40)}` : ''
  const title = Array.from(`Contrato ${buyer} — ${program}`).slice(0, 175 - suffix.length).join('').trimEnd()
  return title + suffix
}

export async function readAutentiqueDocuments(documentIds, { env = process.env, fetcher = fetch } = {}) {
  const ids = Array.from(new Set(documentIds.filter(id => typeof id === 'string' && /^[a-zA-Z0-9_-]{6,120}$/.test(id))))
  if (!ids.length || !autentiqueReady(env)) return new Map()
  const query = 'query ConferirAssinaturas { ' + ids.map((id, i) =>
    'doc' + i + ': document(id: ' + JSON.stringify(id) + ') { id name sandbox files { signed } signatures { action { name } signed { created_at } rejected { created_at } } }',
  ).join(' ') + ' }'
  const response = await fetcher(AUTENTIQUE_ENDPOINT, {
    method: 'POST', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12_000),
    headers: { Authorization: 'Bearer ' + env.AUTENTIQUE_API_TOKEN.trim(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  })
  if (!response.ok) throw new Error('autentique_status_unavailable')
  const payload = await response.json()
  if (!payload.data) throw new Error('autentique_status_unavailable')
  const documents = new Map()
  ids.forEach((id, i) => {
    const doc = payload.data['doc' + i]
    if (doc?.id !== id || doc.sandbox !== false || !Array.isArray(doc.signatures) || !doc.signatures.length) return
    // Uma resposta GraphQL parcial não comprova a conclusão deste documento.
    if (payload.errors?.some(error => !error?.path?.length || error.path[0] === 'doc' + i)) return
    const rows = doc.signatures
    if (rows.some(s => !s || s.rejected)) return
    const dated = rows.filter(s => s.signed != null)
    const dates = dated.map(s => typeof s.signed.created_at === 'string' ? Date.parse(s.signed.created_at) : NaN)
    if (dates.some(date => !Number.isFinite(date))) return
    // O checkout envia duas ações SIGN. Uma linha extra sem ação só é
    // dispensável com o arquivo final e as duas assinaturas confirmadas.
    const finalFile = typeof doc.files?.signed === 'string' && Boolean(doc.files.signed.trim())
    const complete = dates.length >= 2 && (dates.length === rows.length ||
      (finalFile && dated.filter(s => s.action?.name === 'SIGN').length >= 2 &&
        rows.every(s => s.signed != null || s.action === null)))
    const inconsistent = rows.length < 2 || (!complete && dates.length >= 2)
    documents.set(id, { name: doc.name, signedAt: complete ? new Date(Math.max(...dates)).toISOString() : null,
      inconsistent, total: rows.length, confirmed: dates.length, finalFile,
      actions: rows.map(s => ({ action: String(s.action?.name ?? '').replace(/[^a-z_]/gi, '').slice(0, 24), signed: !!s.signed })) })
  })
  return documents
}

export async function renameAutentiqueDocument(id, name, { env = process.env, fetcher = fetch } = {}) {
  const query = 'mutation IdentificarContrato($id: UUID!, $document: UpdateDocumentInput!) { updateDocument(id: $id, document: $document) { id name } }'
  const response = await fetcher(AUTENTIQUE_ENDPOINT, {
    method: 'POST', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12000),
    headers: { Authorization: 'Bearer ' + env.AUTENTIQUE_API_TOKEN.trim(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { id, document: { name } } }),
  })
  const payload = await response.json()
  return response.ok && !payload.errors?.length && payload.data?.updateDocument?.id === id &&
    payload.data.updateDocument.name === name
}

export async function stopAutentiqueSigning(id, deadline, { env = process.env, fetcher = fetch } = {}) {
  if (!autentiqueReady(env) || !/^[a-zA-Z0-9_-]{6,120}$/.test(id)) {
    throw new Error('autentique_unavailable')
  }
  const fields = '{ id deadline_at signatures { signed { created_at } } }'
  const deadlineTime = Date.parse(deadline)
  const operations = [
    ['document', 'query ConferirContrato($id: UUID!) { document(id: $id) ' + fields + ' }', { id }],
    ['updateDocument', 'mutation EncerrarAssinatura($id: UUID!, $document: UpdateDocumentInput!) { updateDocument(id: $id, document: $document) ' + fields + ' }', { id, document: { deadline_at: deadline } }],
  ]
  for (const [operation, query, variables] of operations) {
    const response = await fetcher(AUTENTIQUE_ENDPOINT, {
      method: 'POST', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12_000),
      headers: { Authorization: 'Bearer ' + env.AUTENTIQUE_API_TOKEN.trim(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables }),
    })
    const payload = await response.json()
    const doc = payload.data?.[operation]
    const errors = payload.errors
    if ((response.ok || response.status === 404) && !doc && Array.isArray(errors) && errors.length === 1) {
      const error = errors[0]
      const message = String(error?.message || '').toLowerCase()
      const code = String(error?.extensions?.code || '').toLowerCase()
      if (code === 'document_not_found' || ['document_not_found', 'document not found'].includes(message)) return 'missing'
      if (code === 'document_signed' || ['document_signed', 'the document was already signed'].includes(message)) return 'signed'
    }
    if (!response.ok || errors?.length || doc?.id !== id || !Array.isArray(doc.signatures)) {
      throw new Error('autentique_cancellation_unconfirmed')
    }
    if (doc.signatures.some(signature => signature?.signed)) return 'signed'
    if (doc.deadline_at && Date.parse(doc.deadline_at) <= deadlineTime) return 'expired'
  }
  throw new Error('autentique_cancellation_unconfirmed')
}

export async function prepareAutentiqueDocument({ body, title, signers, sandbox = false }, env = process.env) {
  if (!autentiqueReady(env) || !signers.length) throw new Error('autentique_unavailable')
  const recipients = signers.map(({ name, phone }) => {
    const target = contractPhone(phone)
    if (!target) throw new Error('autentique_invalid_signer')
    return { ...(name ? { name } : {}), phone: `+${target}`, action: 'SIGN', delivery_method: 'DELIVERY_METHOD_WHATSAPP' }
  })
  const pdf = await buildContractPdf({ body, title, unsigned: true })
  const form = new FormData()
  form.set('operations', JSON.stringify({
    query: CREATE_DOCUMENT,
    variables: {
      document: { name: title },
      signers: recipients,
      file: null,
      sandbox,
    },
  }))
  form.set('map', JSON.stringify({ pdf: ['variables.file'] }))
  form.set('pdf', new Blob([pdf], { type: 'application/pdf' }), sandbox ? 'contrato-ficticio.pdf' : 'contrato.pdf')
  return form
}

// A criação do documento inicia o envio. Uma resposta incerta não é motivo para repetir o POST.
export async function dispatchAutentiqueDocument(form, { env = process.env, fetcher = fetch } = {}) {
  try {
    const response = await fetcher(AUTENTIQUE_ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.AUTENTIQUE_API_TOKEN.trim()}` },
      body: form,
      signal: AbortSignal.timeout(20000),
    })
    const payload = await response.json()
    const id = payload.data?.createDocument?.id
    if (response.ok && typeof id === 'string' && /^[a-zA-Z0-9_-]{6,120}$/.test(id)) {
      return { state: 'accepted', document_id: id }
    }
    return { state: 'unconfirmed' }
  } catch {
    return { state: 'unconfirmed' }
  }
}

export async function sendAutentiqueSimulation(db, phone, deps = {}) {
  const target = contractPhone(phone)
  const form = await prepareAutentiqueDocument({
    title: 'TESTE — Contrato fictício EVS',
    body: AUTENTIQUE_SIMULATION_BODY,
    signers: [{ phone: target }],
    sandbox: true,
  }, deps.env)
  const key = `autentique-test:${createHash('sha256').update(target).digest('hex')}`
  const entry = { state: 'sending', phone_last4: target.slice(-4) }
  const claim = await db.from('webhook_events').insert({ pagarme_event_id: key, type: 'contract.autentique_test', payload: entry })
  if (claim.error?.code === '23505') {
    const existing = await db.from('webhook_events').select('payload').eq('pagarme_event_id', key).single()
    if (existing.error) throw new Error('autentique_test_unavailable')
    return { ...existing.data.payload, already_requested: true }
  }
  if (claim.error) throw new Error('autentique_test_unavailable')
  const result = await dispatchAutentiqueDocument(form, deps)
  const saved = await db.from('webhook_events').update({
    payload: { ...entry, ...result },
    processed_at: new Date().toISOString(),
  }).eq('pagarme_event_id', key)
  if (saved.error) throw new Error('autentique_test_unavailable')
  return result
}
