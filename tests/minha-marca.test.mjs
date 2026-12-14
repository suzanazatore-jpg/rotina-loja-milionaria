import test from 'node:test'
import assert from 'node:assert/strict'
import { accessLoginUrl, hasBrandAccess, loginDestination } from '../src/lib/brandOnboarding.js'
import { analyzeBrandVoice, normalizeBrand } from '../src/lib/storeBrandVoice.js'

test('deep link reaches only the supported app routes', () => {
  const url = new URL(accessLoginUrl({ email: 'ALUNA@example.test', brandOnboarding: true }))
  assert.equal(url.hash, '#email=aluna%40example.test')
  assert.equal(loginDestination(url.searchParams.get('next')), '/minha-marca')
  assert.equal(loginDestination('/protocolo/estoque?aula=a123'), '/protocolo/estoque?aula=a123')
  assert.equal(loginDestination('//example.test'), '/painel')
  assert.equal(loginDestination('/minha-marca?redirect=//example.test'), '/painel')
  assert.equal(hasBrandAccess(['assistant', 'pricing']), false)
  assert.equal(hasBrandAccess(['campaigns']), true)
})

test('analyzes real samples locally and honors the approved tone', () => {
  const brand = normalizeBrand({
    name: ' Vila Moda ', segment: 'Moda casual', audience: 'Mulheres que trabalham fora',
    bio: 'Oi, meninas! Vem ver a loja.',
    examples: 'Oi, amiga! Vem cá, te ajudo a escolher pelo WhatsApp. 💛',
    owner_id: 'not-part-of-brand',
  })
  const voice = analyzeBrandVoice(brand)
  assert.equal(brand.name, 'Vila Moda')
  assert.equal(brand.owner_id, undefined)
  assert.equal(voice.tone, 'acolhedor')
  assert.deepEqual(voice.basedOn, ['bio', 'exemplos'])
  assert.match(voice.example, /WhatsApp/)
  assert.match(voice.emojiStyle, /Pode usar emojis/)
  assert.equal(analyzeBrandVoice(brand, 'elegante').tone, 'elegante')
  assert.equal(analyzeBrandVoice(brand, '__proto__').tone, 'acolhedor')
})

test('derives a different voice from boutique copy', () => {
  const brand = normalizeBrand({
    bio: 'Curadoria de peças atemporais. Toque de elegância.',
    examples: 'Nossa seleção reúne peças com acabamento delicado. Fale conosco no Direct.',
  })
  const voice = analyzeBrandVoice(brand)
  assert.equal(voice.tone, 'elegante')
  assert.match(voice.example, /Direct/)
  assert.match(voice.emojiStyle, /sem emojis/)
})
