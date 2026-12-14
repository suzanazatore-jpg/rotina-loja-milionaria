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
