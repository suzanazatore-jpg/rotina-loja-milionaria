import { timingSafeEqual } from 'node:crypto'

export const runtime = 'nodejs'

const hexKey = /^[a-f0-9]{64}$/
const alertId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const emailPattern = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/

function configuration() {
  try {
    return JSON.parse(process.env.PAPO_RETO_ALERT_EMAIL_CONFIG || '{}')
  } catch {
    return {}
  }
}

export async function POST(request) {
  const { secret, recipient } = configuration()
  const supplied = request.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
  if (!hexKey.test(secret || '') || !supplied
      || !timingSafeEqual(Buffer.from(supplied), Buffer.from(secret))) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }

  const apiKey = process.env.BREVO_API_KEY
  if (!apiKey || !emailPattern.test(recipient || '')) {
    return Response.json({ error: 'email_not_configured' }, { status: 503 })
  }

  let payload
  try {
    const raw = await request.text()
    if (Buffer.byteLength(raw) > 4096) return Response.json({ error: 'too_large' }, { status: 413 })
    payload = JSON.parse(raw)
  } catch {
    return Response.json({ error: 'invalid_request' }, { status: 400 })
  }
  const { id, subject, body } = payload || {}
  if (typeof id !== 'string' || !alertId.test(id)
      || typeof subject !== 'string' || !subject.startsWith('Papo Reto · ') || subject.length > 220 || /[\r\n]/.test(subject)
      || typeof body !== 'string' || !body.trim() || body.length > 2500) {
    return Response.json({ error: 'invalid_alert' }, { status: 400 })
  }

  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8_000),
      body: JSON.stringify({
        sender: { name: 'Papo Reto', email: process.env.BREVO_SENDER_EMAIL || 'suporte@suzanazatorre.com.br' },
        messageVersions: [{ to: [{ email: recipient }] }],
        subject,
        textContent: body,
        headers: { idempotencyKey: id },
      }),
    })
    if (response.ok) return Response.json({ accepted: true })
    const result = await response.json().catch(() => null)
    if (result?.code === 'duplicate_parameter' && /idempotenc/i.test(result.message || '')) {
      return Response.json({ accepted: true })
    }
    return Response.json({ error: 'email_provider', provider_status: response.status }, { status: 502 })
  } catch {
    return Response.json({ error: 'email_provider_unavailable' }, { status: 502 })
  }
}
