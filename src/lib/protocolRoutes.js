export const DESAFIO_ESTOQUE_SLUG = 'protocolo-desencalhando-estoque-7-dias'
export const DESAFIO_BONUS_ANCHOR = 'pro-bonus'
export const DESAFIO_BONUS_PATH = `/protocolo/${DESAFIO_ESTOQUE_SLUG}#${DESAFIO_BONUS_ANCHOR}`

// Guarda apenas o visual da transição. A API valida o acesso ao Desafio.
let aberturaPeloPainelAte = 0

export function prepararVisualDoDesafio() {
  aberturaPeloPainelAte = Date.now() + 10000
}

export function abriuDesafioPeloPainel() {
  return Date.now() < aberturaPeloPainelAte
}
