export const BRAND_PATH = '/minha-marca'
export const DIAGNOSTICO_PATH = '/diagnostico'
export const BRAND_LOGIN_PATH = '/login?next=%2Fminha-marca'
const DEFAULT_LOGIN_URL = 'https://rotina.suzanazatorre.com.br/login'

export function hasBrandAccess(keys = []) {
  return keys.includes('calendar') || keys.includes('campaigns')
}

export function loginDestination(next) {
  if (next === BRAND_PATH || next === DIAGNOSTICO_PATH) return next
  return /^\/protocolo\/[a-z0-9-]+(?:\?(?:preview=1(?:&aula=[0-9a-f-]+)?|aula=[0-9a-f-]+))?$/.test(next || '') ? next : '/painel'
}

export function accessLoginUrl({ email, brandOnboarding = false, base = DEFAULT_LOGIN_URL } = {}) {
  const url = new URL(base)
  if (brandOnboarding) url.searchParams.set('next', BRAND_PATH)
  if (email) url.hash = new URLSearchParams({ email: email.trim().toLowerCase() }).toString()
  return url.toString()
}
