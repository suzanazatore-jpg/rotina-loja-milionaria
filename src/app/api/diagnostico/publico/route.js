import { checkoutAdminClient } from '@/lib/checkoutAdminServer'
import { analyzeBrandVoice, hasBrandBasics, normalizeBrand } from '@/lib/storeBrandVoice'
import { calcularRaioX, respostasValidas } from '@/lib/raioX'
import { buildBrandFromProfile, normalizeInstagram, readInstagramProfile, validImages } from '@/lib/storeProfileReaderServer'
import { PUBLIC_AI_READS_LIMIT, hasBrandProfile, normalizeEmail, profileIdByEmail, saveOnboardingForOwner } from '@/lib/storeOnboardingServer'

// Diagnóstico da loja sem login: página de obrigado e link do WhatsApp da compra.
// Identifica a aluna pelo e-mail da compra; nunca devolve dados já salvos.
export const maxDuration = 90

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

async function jaPreenchido(db, email) {
  const ownerId = await profileIdByEmail(db, email)
  if (ownerId && await hasBrandProfile(db, ownerId)) return { done: true, ownerId }
  const { data } = await db.from('store_onboarding_pending').select('completed_at').eq('email', email).maybeSingle()
  return { done: Boolean(data?.completed_at), ownerId }
}

// Limita as leituras com IA por e-mail (cada leitura tem custo).
async function reservarLeitura(db, email) {
  const { data, error } = await db.from('store_onboarding_pending').select('ai_reads').eq('email', email).maybeSingle()
  if (error) throw error
  const usadas = Number(data?.ai_reads || 0)
  if (usadas >= PUBLIC_AI_READS_LIMIT) return false
  const now = new Date().toISOString()
  const result = data
    ? await db.from('store_onboarding_pending').update({ ai_reads: usadas + 1, updated_at: now }).eq('email', email).eq('ai_reads', usadas)
    : await db.from('store_onboarding_pending').insert({ email, ai_reads: 1 })
  if (result.error && result.error.code !== '23505') throw result.error
  return !result.error
}

export async function GET(request) {
  const email = normalizeEmail(new URL(request.url).searchParams.get('email'))
  if (!email) return json({ status: 'sem-email' })
  try {
    const db = checkoutAdminClient()
    const { done } = await jaPreenchido(db, email)
    return json({ status: done ? 'concluido' : 'pendente' })
  } catch {
    return json({ status: 'pendente' })
  }
}

export async function POST(request) {
  const raw = await request.text()
  if (raw.length > 6_500_000) return json({ error: 'As imagens estão muito grandes. Envie até 3 prints.' }, 413)
  let body
  try { body = JSON.parse(raw) } catch { return json({ error: 'Confira as informações enviadas.' }, 400) }
  const email = normalizeEmail(body.email)
  if (!email) return json({ error: 'Digite o e-mail que você usou na compra.' }, 400)

  try {
    const db = checkoutAdminClient()
    const situacao = await jaPreenchido(db, email)
    if (situacao.done) return json({ error: 'O perfil da sua loja já foi enviado. Você pode ajustar quando quiser em Minha marca, dentro do app.', jaPreenchido: true }, 409)

    if (body.action === 'ler-instagram' || body.action === 'ler-prints') {
      if (!(await reservarLeitura(db, email))) {
        return json({ error: 'Você já usou as leituras automáticas. Preencha os campos à mão e salve.', limite: true }, 429)
      }
      if (body.action === 'ler-instagram') {
        const handle = normalizeInstagram(body.instagram)
        if (!handle) return json({ error: 'Digite o @ da loja, por exemplo @sualoja.' }, 400)
        const leitura = await readInstagramProfile(handle)
        if (!leitura.ok) return json({ fallback: true, reason: leitura.reason, handle })
        const resultado = await buildBrandFromProfile({ profile: leitura.profile, handle })
        await db.from('store_onboarding_pending').update({ instagram: { handle, lido_em: new Date().toISOString(), seguidores: leitura.profile.followers } }).eq('email', email)
        return json({ ...resultado, voice: analyzeBrandVoice(resultado.brand, resultado.tone) })
      }
      const images = validImages(body.images)
      if (!images.length) return json({ error: 'Envie de 1 a 3 prints do perfil da loja.' }, 400)
      const resultado = await buildBrandFromProfile({ images, handle: normalizeInstagram(body.instagram) })
      return json({ ...resultado, voice: analyzeBrandVoice(resultado.brand, resultado.tone) })
    }

    if (body.action === 'salvar') {
      const brand = normalizeBrand(body.brand)
      if (!hasBrandBasics(brand)) return json({ error: 'Confira o nome da loja, o que vende e quem compra de você.' }, 400)
      const now = new Date().toISOString()
      const respostas = body.diagnosis && typeof body.diagnosis === 'object' ? body.diagnosis : {}
      const diagnosis = respostasValidas(respostas) ? { respostas, resultado: calcularRaioX(respostas), respondido_em: now, origem: 'link' } : {}
      const voice = analyzeBrandVoice(brand, body.tone)
      if (situacao.ownerId) await saveOnboardingForOwner(db, situacao.ownerId, { brand, voice, diagnosis })
      const pending = await db.from('store_onboarding_pending').upsert({
        email, brand, voice, diagnosis, completed_at: now, applied_at: situacao.ownerId ? now : null, updated_at: now,
      }, { onConflict: 'email' })
      if (pending.error) throw pending.error
      return json({ ok: true, resultado: diagnosis.resultado || null })
    }

    return json({ error: 'Ação inválida.' }, 400)
  } catch (error) {
    console.error('diagnostico_publico_erro', error?.message)
    return json({ error: 'Não foi possível continuar agora. Tente novamente.' }, 503)
  }
}
