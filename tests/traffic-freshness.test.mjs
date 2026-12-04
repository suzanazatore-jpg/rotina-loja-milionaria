import assert from 'node:assert/strict'
import { test } from 'node:test'
import { trafficDataFreshness } from '../src/lib/trafficReportModel.js'

const from = '2026-11-30'
const to = '2026-12-03'
const daily = [
  { metric_date: '2026-11-29', data_status: 'ok', pulled_at: '2026-12-03T19:00:00Z' },
  { metric_date: '2026-12-01', data_status: 'ok', pulled_at: '2026-12-01T19:00:00Z' },
  { metric_date: '2026-12-02', data_status: 'ok', pulled_at: '2026-12-02T19:00:00Z' },
  { metric_date: '2026-12-03', data_status: 'no_data', pulled_at: '2026-12-03T19:00:00Z' },
]

test('the report date reflects successful data for the chosen period rather than an unrelated recent collection', () => {
  assert.deepEqual(trafficDataFreshness(daily, from, to, {
    period_start: '2026-12-04', period_end: '2026-12-04', collected_at: '2026-12-04T19:00:00Z', payload: { totals: {} },
  }), { updatedAt: '2026-12-02T19:00:00.000Z', latestDay: '2026-12-02' })
})

test('an exact verified snapshot can set the report date, and a period without data has no update date', () => {
  const snapshot = {
    period_start: from, period_end: to, collected_at: '2026-12-03T21:00:00Z', payload: { totals: { spend: 12 } },
  }
  assert.equal(trafficDataFreshness(daily, from, to, snapshot).updatedAt, '2026-12-03T21:00:00.000Z')
  assert.deepEqual(trafficDataFreshness([], from, to, snapshot), { updatedAt: null, latestDay: null })
})
