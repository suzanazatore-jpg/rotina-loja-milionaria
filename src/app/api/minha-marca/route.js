import { checkoutAdminClient } from '@/lib/checkoutAdminServer'
import { appContentKeys } from '@/lib/appContentAccessServer'
import { hasBrandAccess } from '@/lib/brandOnboarding'
import { analyzeBrandVoice, hasBrandBasics, normalizeBrand } from '@/lib/storeBrandVoice'

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

async function withBrandAccess(request, handle) {
  const token = (request.headers.get('authorization') || '').match(/^Bearer ([^\s]+)$/i)?.[1]
  if (!token) return json({ error: 'Entre no Rotina para continuar.' }, 401)
  try {
    const db = checkoutAdminClient()
    const { data, error } = await db.auth.getUser(token)
    if (error || !data?.user) return json({ error: 'Entre no Rotina para continuar.' }, 401)
    const keys = await appContentKeys(db, data.user)
    if (!hasBrandAccess(keys)) return json({ error: 'A Minha Marca está disponível nos planos com Calendário ou Campanhas.' }, 403)
    return await handle(db, data.user.id)
  } catch {
    return json({ error: 'Não foi possível abrir a Minha Marca. Tente novamente.' }, 503)
  }
}

export function GET(request) {
  return withBrandAccess(request, async (db, ownerId) => {
    const { data, error } = await db.from('store_brand_profiles')
      .select('brand,voice').eq('owner_id', ownerId).maybeSingle()
    if (error) throw error
    return json({ profile: data })
  })
}

export function PUT(request) {
  return withBrandAccess(request, async (db, ownerId) => {
    if (!request.headers.get('content-type')?.startsWith('application/json')) {
      return json({ error: 'Formato inválido.' }, 415)
    }
    const raw = await request.text()
    if (raw.length > 16000) return json({ error: 'Encurte os textos e tente novamente.' }, 413)
    let body
    try { body = JSON.parse(raw) } catch { return json({ error: 'Confira as informações enviadas.' }, 400) }
    const brand = normalizeBrand(body?.brand)
    if (!hasBrandBasics(brand)) return json({ error: 'Preencha o nome da loja, o que vende e quem compra de você.' }, 400)
    const voice = analyzeBrandVoice(brand, body?.tone)
    const { error } = await db.from('store_brand_profiles').upsert({
      owner_id: ownerId, brand, voice, updated_at: new Date().toISOString(),
    }, { onConflict: 'owner_id' })
    if (error) throw error
    return json({ profile: { brand, voice } })
  })
}
