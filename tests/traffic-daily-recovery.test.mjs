import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runTrafficDailyRecovery } from '../src/lib/trafficDailyRecovery.js'

const now = new Date('2026-12-04T02:30:00Z')
const loadedAt = '2026-12-04T02:45:00Z'
const existingAt = '2026-12-03T09:10:00Z'
const account = { id: 'account', meta_account_id: '123', active: true }
const daily = (metric_date, spend = 10, impressions = 100, pulled_at = existingAt) =>
  ({ client_id: account.id, metric_date, spend, impressions, pulled_at, data_status: 'ok' })

function memory(rows) {
  const data = { traffic_clients: [account], traffic_daily_metrics: rows, traffic_metric_snapshots: [], traffic_collection_runs: [] }
  return { data, from(table) {
    const filters = []
    let action, value, single
    const query = {
      select() { return query }, order() { return query },
      single() { single = true; return query }, maybeSingle() { single = true; return query },
      eq(key, expected) { filters.push(row => row[key] === expected); return query },
      is(key, expected) { return query.eq(key, expected) },
      gte(key, lower) { filters.push(row => row[key] >= lower); return query },
      lte(key, upper) { filters.push(row => row[key] <= upper); return query },
      lt(key, upper) { filters.push(row => row[key] < upper); return query },
      insert(row) { action = 'insert'; value = row; return query },
      update(row) { action = 'update'; value = row; return query },
      upsert(row, options) {
        assert.equal(options.ignoreDuplicates, true)
        action = 'insert'; value = row; return query
      },
      then(resolve) {
        assert.ok(Object.hasOwn(data, table), `Unexpected table: ${table}`)
        const matches = data[table].filter(row => filters.every(filter => filter(row)))
        const inserts = action === 'insert' ? (Array.isArray(value) ? value : [value]).map(row => ({ id: 'new', ...row })) : []
        data[table].push(...inserts)
        if (action === 'update') for (const row of matches) Object.assign(row, value)
        const result = action === 'insert' ? inserts : matches.map(row => ({ ...row }))
        return resolve({ data: single ? result[0] ?? null : result, error: null })
      },
    }
    return query
  } }
}

const allRows = async build => (await build()).data
function accountResult(args, totals = 100) {
  return { snapshot: {
    meta_account_id: args.accountId, period_start: args.from, period_end: args.to, collected_at: loadedAt,
    payload: { totals: { impressions: totals, amount_spent: { value: 10, unit: 'BRL' } }, daily: [daily(args.from)] },
  } }
}

function recentRows(gap = null) {
  return ['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02']
    .map(date => daily(date, 10, date === gap ? null : 100))
}

test('fills the gap using the official read-only connection and the local completed dates', async () => {
  const db = memory(recentRows('2026-12-02'))
  const result = await runTrafficDailyRecovery(db, allRows, { now, reader: async args => {
    assert.deepEqual([args.accountId, args.from, args.to, args.details], ['123', '2026-12-02', '2026-12-02', false])
    return accountResult(args)
  } })
  assert.equal(result.status, 'success')
  assert.equal(result.accounts_saved, 1)
  assert.equal(db.data.traffic_daily_metrics.at(-1).impressions, 100)
  assert.equal(db.data.traffic_daily_metrics.at(-1).pulled_at, loadedAt)
  assert.equal(db.data.traffic_metric_snapshots.length, 1)
  assert.equal(db.data.traffic_collection_runs[0].status, 'success')
})

test('does not collect when all days are present or overwrite a concurrent full collection', async () => {
  const complete = memory(recentRows())
  const skip = await runTrafficDailyRecovery(complete, allRows, { now, reader: () => assert.fail('No gap') })
  assert.equal(skip.accounts_expected, 0)

  const db = memory(recentRows('2026-12-02'))
  const result = await runTrafficDailyRecovery(db, allRows, { now, reader: async args => {
    Object.assign(db.data.traffic_daily_metrics.at(-1), { spend: 12, impressions: 120, pulled_at: loadedAt })
    return accountResult(args)
  } })
  assert.equal(result.accounts_saved, 1)
  assert.equal(db.data.traffic_daily_metrics.at(-1).impressions, 120)
  assert.equal(db.data.traffic_metric_snapshots.length, 0)
})

test('records the failure and preserves stored metrics if the Meta total does not reconcile', async () => {
  const db = memory(recentRows('2026-12-02'))
  const result = await runTrafficDailyRecovery(db, allRows, { now, reader: async args => accountResult(args, 99) })
  assert.equal(result.status, 'failed')
  assert.equal(db.data.traffic_daily_metrics.at(-1).impressions, null)
  assert.equal(db.data.traffic_metric_snapshots.length, 0)
  assert.equal(db.data.traffic_collection_runs[0].status, 'failed')
})

test('confirms dates individually and saves only the day verified in a partial Meta period', async () => {
  const existing = recentRows('2026-12-02')
  existing.at(-2).impressions = null
  const db = memory(existing)
  const requested = []
  const result = await runTrafficDailyRecovery(db, allRows, { now, reader: async args => {
    requested.push([args.from, args.to])
    const response = accountResult(args)
    if (args.from !== args.to) {
      response.snapshot.payload.daily = [daily('2026-12-01', 10, 100), daily('2026-12-02', 0, null)]
    } else if (args.from === '2026-12-02') {
      response.snapshot.payload.daily = [daily(args.from, 0, null)]
      response.snapshot.payload.totals = { impressions: null, amount_spent: { value: 0, unit: 'BRL' } }
    }
    return response
  } })
  assert.deepEqual(requested, [['2026-12-01', '2026-12-02'], ['2026-12-01', '2026-12-01'], ['2026-12-02', '2026-12-02']])
  assert.equal(result.status, 'partial')
  assert.equal(result.accounts[0].days, 1)
  assert.equal(db.data.traffic_daily_metrics.at(-2).impressions, 100)
  assert.equal(db.data.traffic_daily_metrics.at(-1).impressions, null)
  assert.equal(db.data.traffic_metric_snapshots[0].period_start, '2026-12-01')
  assert.equal(db.data.traffic_metric_snapshots.length, 1)
})
