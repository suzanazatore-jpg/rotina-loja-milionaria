export const BRAND_FIELDS = {
  name: 100,
  segment: 120,
  audience: 240,
  differentiator: 300,
  instagram: 100,
  bio: 500,
  examples: 3600,
  vocabulary: 240,
  avoid: 240,
}

export const BRAND_TONES = {
  acolhedor: { label: 'Acolhedor e próximo', opening: 'Se você está procurando uma opção que combine com o seu dia, vem ver o que separei.' },
  direto: { label: 'Direto e prático', opening: 'Quer ver as opções da loja? Eu te mostro os detalhes para você escolher.' },
  elegante: { label: 'Elegante e cuidadoso', opening: 'Conheça nossa seleção e encontre a opção que combina com o seu estilo.' },
}

export function normalizeBrand(input = {}) {
  return Object.fromEntries(Object.entries(BRAND_FIELDS).map(([key, limit]) => [
    key, typeof input?.[key] === 'string' ? input[key].trim().slice(0, limit) : '',
  ]))
}

export function hasBrandBasics(brand) {
  return Boolean(brand.name && brand.segment && brand.audience)
}

const toneClues = {
  acolhedor: /\b(oi|meninas|amiga|vem|voces|bora|carinho|juntas|pertinho|gente|te ajudo)\b/g,
  direto: /\b(confira|escolha|pede|peca|garanta|compre|disponivel|acesse|prazo|entrega|estoque|aproveite)\b/g,
  elegante: /\b(curadoria|selecao|sofisticad[oa]s?|atemporais?|atemporal|elegancia|exclusiv[oa]s?|essencia|delicad[oa]s?|acabamento)\b/g,
}

const callsToAction = [
  { pattern: /\b(whats(?:app)?|zap|wpp)\b/, text: 'Me chama no WhatsApp para ver as opções.' },
  { pattern: /\b(direct|dm|mensagem privada)\b/, text: 'Me chama no Direct para ver as opções.' },
  { pattern: /\b(link da bio|link na bio|no site)\b/, text: 'Acesse o link da bio para ver as opções.' },
]

function normalized(text) {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

export function analyzeBrandVoice(brand, selectedTone) {
  const reference = normalized([brand.bio, brand.examples].filter(Boolean).join('\n'))
  const scores = Object.entries(toneClues)
    .map(([tone, clues]) => ({ tone, hits: new Set(reference.match(clues) || []).size }))
    .sort((a, b) => b.hits - a.hits)
  const suggestedTone = scores[0].hits > scores[1].hits ? scores[0].tone : 'direto'
  const tone = Object.hasOwn(BRAND_TONES, selectedTone) ? selectedTone : suggestedTone
  const cta = callsToAction.find(({ pattern }) => pattern.test(reference))?.text || 'Me manda uma mensagem para ver as opções.'
  const exampleText = [brand.bio, brand.examples].filter(Boolean).join(' ')
  const greeting = exampleText.match(/\b(?:oi|olá|bom dia|boa tarde|boa noite)[, ]+(?:meninas|amigas|mulheres|lindas|clientes)\b/iu)?.[0]
  const emojiCount = (brand.examples.match(/\p{Extended_Pictographic}/gu) || []).length

  return {
    tone,
    suggestedTone,
    toneLabel: BRAND_TONES[tone].label,
    emojiStyle: emojiCount ? 'Pode usar emojis, como nos exemplos da loja.' : 'Prefira textos sem emojis.',
    cta,
    vocabulary: brand.vocabulary || greeting || '',
    avoid: brand.avoid,
    example: [greeting && tone === 'acolhedor' ? `${greeting}!` : '', BRAND_TONES[tone].opening, cta].filter(Boolean).join(' '),
    basedOn: [brand.bio && 'bio', brand.examples && 'exemplos'].filter(Boolean),
  }
}
