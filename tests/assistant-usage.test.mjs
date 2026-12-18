import test from 'node:test'
import assert from 'node:assert/strict'
import { ASSISTANT_MODEL, assistantUsage, usageAlertNanos, usageMonthInBrazil } from '../src/lib/assistantUsage.js'

test('a estimativa usa os tokens faturados e desconta a entrada em cache', () => {
  const usage = { input_tokens: 2_000, input_tokens_details: { cached_tokens: 500 }, output_tokens: 300 }
  assert.deepEqual(assistantUsage({ kind: 'response', model: ASSISTANT_MODEL, usage, serviceTier: 'default' }), {
    input_tokens: 2_000,
    cached_input_tokens: 500,
    output_tokens: 300,
    cost_nanos_usd: 305_000,
  })
  assert.equal(assistantUsage({ kind: 'response', model: 'gpt-6-luna-2026-10-01', usage }).cost_nanos_usd, 305_000)
  assert.equal(assistantUsage({ kind: 'response', model: ASSISTANT_MODEL, usage: { input_tokens: 272_001, output_tokens: 300 } }).cost_nanos_usd, 54_625_200)
})

test('a busca de contexto entra na conta da mesma loja e dados ausentes ficam sem preço', () => {
  assert.equal(assistantUsage({ kind: 'embedding', model: 'text-embedding-3-small', usage: { prompt_tokens: 100 } }).cost_nanos_usd, 2_000)
  assert.equal(assistantUsage({ kind: 'response', model: ASSISTANT_MODEL }).cost_nanos_usd, null)
  assert.equal(assistantUsage({ kind: 'response', model: ASSISTANT_MODEL, usage: { input_tokens: 2, output_tokens: 2 }, serviceTier: 'priority' }).cost_nanos_usd, null)
  assert.equal(assistantUsage({ kind: 'embedding', model: 'sem-tabela', usage: { total_tokens: 100 } }).cost_nanos_usd, null)
})

test('o alerta é calculado em dólares e respeita o mês de Brasília', () => {
  assert.equal(usageAlertNanos('2.50'), 2_500_000_000)
  assert.equal(usageAlertNanos(''), 1_000_000_000)
  assert.equal(usageAlertNanos('0'), 1_000_000_000)
  assert.equal(usageMonthInBrazil(new Date('2027-01-01T02:59:59Z')), '2026-12')
  assert.equal(usageMonthInBrazil(new Date('2027-01-01T03:00:00Z')), '2027-01')
})
