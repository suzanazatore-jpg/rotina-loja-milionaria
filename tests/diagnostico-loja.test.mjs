import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { loginDestination } from '../src/lib/brandOnboarding.js'

const root = new URL('../', import.meta.url)

test('login can return to the store diagnosis only by its exact path', () => {
  assert.equal(loginDestination('/diagnostico'), '/diagnostico')
  assert.equal(loginDestination('/diagnostico?x=//evil.test'), '/painel')
})

test('diagnosis reads the profile by @ and falls back to prints', () => {
  const reader = readFileSync(new URL('src/lib/storeProfileReaderServer.js', root), 'utf8')
  const route = readFileSync(new URL('src/app/api/diagnostico/route.js', root), 'utf8')
  assert.match(reader, /apify~instagram-profile-scraper/)
  assert.match(reader, /if \(profile\.private\) return \{ ok: false, reason: 'privado' \}/)
  assert.match(reader, /\.slice\(0, MAX_IMAGES\)/)
  assert.match(route, /if \(!leitura\.ok\) return json\(\{ fallback: true/)
  assert.match(route, /action === 'pular'/)
})

test('panel opens the diagnosis on first access unless skipped or done', () => {
  const painel = readFileSync(new URL('src/app/painel/page.js', root), 'utf8')
  assert.match(painel, /diagnostico\.status === 'pendente'\) \{ router\.replace\('\/diagnostico'\)/)
})

test('public diagnosis never overwrites a filled profile and limits AI reads', () => {
  const route = readFileSync(new URL('src/app/api/diagnostico/publico/route.js', root), 'utf8')
  const server = readFileSync(new URL('src/lib/storeOnboardingServer.js', root), 'utf8')
  assert.match(route, /if \(situacao\.done\) return json\(/)
  assert.match(route, /reservarLeitura/)
  assert.match(server, /PUBLIC_AI_READS_LIMIT = 4/)
  assert.match(server, /if \(!\(await hasBrandProfile\(db, ownerId\)\)\)/)
})

test('purchase WhatsApp payloads carry the diagnosis link', () => {
  for (const file of ['src/lib/checkoutAccessPabblyServer.js', 'src/app/api/webhook-guru/route.js']) {
    assert.match(readFileSync(new URL(file, root), 'utf8'), /link_diagnostico:/)
  }
})
