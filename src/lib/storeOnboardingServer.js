// Diagnóstico da loja preenchido fora do app (página de obrigado / WhatsApp),
// guardado pelo e-mail da compra até a conta da aluna existir.

export const PUBLIC_AI_READS_LIMIT = 4

export function normalizeEmail(value) {
  const email = String(value || '').trim().toLowerCase()
  return /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(email) && email.length <= 254 ? email : ''
}

export async function profileIdByEmail(db, email) {
  const { data, error } = await db.from('perfis').select('id').ilike('email', email).limit(1).maybeSingle()
  if (error) throw error
  return data?.id || null
}

export async function hasBrandProfile(db, ownerId) {
  const { data, error } = await db.from('store_brand_profiles').select('owner_id').eq('owner_id', ownerId).maybeSingle()
  if (error) throw error
  return Boolean(data)
}

export async function saveOnboardingForOwner(db, ownerId, { brand, voice, diagnosis }) {
  const now = new Date().toISOString()
  const [brandResult, onboardingResult] = await Promise.all([
    db.from('store_brand_profiles').upsert({ owner_id: ownerId, brand, voice, updated_at: now }, { onConflict: 'owner_id' }),
    db.from('store_onboarding').upsert({ owner_id: ownerId, diagnosis: diagnosis || {}, completed_at: now, updated_at: now }, { onConflict: 'owner_id' }),
  ])
  if (brandResult.error) throw brandResult.error
  if (onboardingResult.error) throw onboardingResult.error
}

// Ao entrar no app, aplica na conta o diagnóstico que a aluna preencheu antes pelo link.
export async function applyPendingOnboarding(db, ownerId, email) {
  const normalized = normalizeEmail(email)
  if (!normalized) return false
  const { data: pending, error } = await db.from('store_onboarding_pending')
    .select('brand,voice,diagnosis,completed_at,applied_at').eq('email', normalized).maybeSingle()
  if (error) throw error
  if (!pending?.completed_at || pending.applied_at || !pending.brand) return false
  if (!(await hasBrandProfile(db, ownerId))) {
    await saveOnboardingForOwner(db, ownerId, { brand: pending.brand, voice: pending.voice, diagnosis: pending.diagnosis })
  }
  await db.from('store_onboarding_pending').update({ applied_at: new Date().toISOString() }).eq('email', normalized)
  return true
}
