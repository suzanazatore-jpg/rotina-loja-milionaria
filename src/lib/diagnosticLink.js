// Link público do diagnóstico da loja, enviado na mensagem de WhatsApp da compra
// e usado na página de obrigado. O e-mail identifica a compra.
export const DIAGNOSTICO_PUBLICO_URL = 'https://rotina.suzanazatorre.com.br/diagnostico/loja'

export function diagnosticLink(email) {
  const url = new URL(DIAGNOSTICO_PUBLICO_URL)
  const normalized = String(email || '').trim().toLowerCase()
  if (normalized) url.searchParams.set('email', normalized)
  return url.toString()
}
