import { checkoutAdminClient } from '@/lib/checkoutAdminServer'
import { appContentKeys } from '@/lib/appContentAccessServer'
import { hasBrandAccess } from '@/lib/brandOnboarding'
import { analyzeBrandVoice, hasBrandBasics, normalizeBrand } from '@/lib/storeBrandVoice'
import { calcularRaioX, respostasValidas } from '@/lib/raioX'
import { buildBrandFromProfile, normalizeInstagram, readInstagramProfile, validImages } from '@/lib/storeProfileReaderServer'
import { applyPendingOnboarding } from '@/lib/storeOnboardingServer'

export const maxDuration = 90

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

async function withAccess(request, handle) {
  const token = (request.headers.get('authorization') || '').match(/^Bearer ([^\s]+)$/i)?.[1]
  if (!token) return json({ error: 'Entre no Rotina para continuar.' }, 401)
  try {
    const db = checkoutAdminClient()
    const { data, error } = await db.auth.getUser(token)
    if (error || !data?.user) return json({ error: 'Entre no Rotina para continuar.' }, 401)
    const keys = await appContentKeys(db, data.user)
    if (!hasBrandAccess(keys)) return json({ status: 'sem-acesso' })
    return await handle(db, data.user.id, data.user.email)
  } catch (error) {
    console.error('diagnostico_erro', error?.message)
    return json({ error: 'Não foi possível continuar agora. Tente novamente.' }, 503)
  }
}

async function onboardingStatus(db, ownerId) {
  const [brand, onboarding] = await Promise.all([
    db.from('store_brand_profiles').select('brand,voice').eq('owner_id', ownerId).maybeSingle(),
    db.from('store_onboarding').select('diagnosis,skipped_at,completed_at').eq('owner_id', ownerId).maybeSingle(),
  ])
  if (brand.error) throw brand.error
  if (onboarding.error) throw onboarding.error
  const status = brand.data && onboarding.data?.completed_at ? 'concluido'
    : onboarding.data?.skipped_at ? 'pulado'
      : 'pendente'
  return { status, profile: brand.data || null, diagnosis: onboarding.data?.diagnosis || {} }
}

export function GET(request) {
  return withAccess(request, async (db, ownerId, email) => {
    // Quem já preencheu pelo link da página de obrigado ou do WhatsApp não vê o diagnóstico de novo.
    await applyPendingOnboarding(db, ownerId, email).catch(error => console.error('diagnostico_pendente_erro', error?.message))
    return json(await onboardingStatus(db, ownerId))
  })
}

export function POST(request) {
  return withAccess(request, async (db, ownerId) => {
    const raw = await request.text()
    if (raw.length > 6_500_000) return json({ error: 'As imagens estão muito grandes. Envie até 3 prints.' }, 413)
    let body
    try { body = JSON.parse(raw) } catch { return json({ error: 'Confira as informações enviadas.' }, 400) }
    const now = new Date().toISOString()

    if (body.action === 'pular') {
      const { error } = await db.from('store_onboarding').upsert({ owner_id: ownerId, skipped_at: now, updated_at: now }, { onConflict: 'owner_id' })
      if (error) throw error
      return json({ ok: true })
    }

    if (body.action === 'ler-instagram') {
      const handle = normalizeInstagram(body.instagram)
      if (!handle) return json({ error: 'Digite o @ da loja, por exemplo @sualoja.' }, 400)
      const leitura = await readInstagramProfile(handle)
      if (!leitura.ok) return json({ fallback: true, reason: leitura.reason, handle })
      const resultado = await buildBrandFromProfile({ profile: leitura.profile, handle })
      await db.from('store_onboarding').upsert({ owner_id: ownerId, instagram: { handle, lido_em: now, seguidores: leitura.profile.followers }, updated_at: now }, { onConflict: 'owner_id' })
      return json({ ...resultado, voice: analyzeBrandVoice(resultado.brand, resultado.tone) })
    }

    if (body.action === 'ler-prints') {
      const images = validImages(body.images)
      if (!images.length) return json({ error: 'Envie de 1 a 3 prints do perfil da loja.' }, 400)
      const handle = normalizeInstagram(body.instagram)
      const resultado = await buildBrandFromProfile({ images, handle })
      return json({ ...resultado, voice: analyzeBrandVoice(resultado.brand, resultado.tone) })
    }

    if (body.action === 'salvar') {
      const brand = normalizeBrand(body.brand)
      if (!hasBrandBasics(brand)) return json({ error: 'Confira o nome da loja, o que vende e quem compra de você.' }, 400)
      const respostas = body.diagnosis && typeof body.diagnosis === 'object' ? body.diagnosis : {}
      const diagnosis = respostasValidas(respostas)
        ? { respostas, resultado: calcularRaioX(respostas), respondido_em: now }
        : {}
      const voice = analyzeBrandVoice(brand, body.tone)
      const [brandResult, onboardingResult] = await Promise.all([
        db.from('store_brand_profiles').upsert({ owner_id: ownerId, brand, voice, updated_at: now }, { onConflict: 'owner_id' }),
        db.from('store_onboarding').upsert({ owner_id: ownerId, diagnosis, completed_at: now, updated_at: now }, { onConflict: 'owner_id' }),
      ])
      if (brandResult.error) throw brandResult.error
      if (onboardingResult.error) throw onboardingResult.error
      return json({ ok: true, voice, resultado: diagnosis.resultado || null })
    }

    return json({ error: 'Ação inválida.' }, 400)
  })
}
