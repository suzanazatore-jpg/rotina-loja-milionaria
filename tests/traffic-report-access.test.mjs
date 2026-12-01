import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// Load the actual server queries with only external auth and database dependencies replaced.
let source = await readFile(new URL('../src/lib/trafficReportServer.js', import.meta.url), 'utf8')
source = source.replace("import { createClient } from '@supabase/supabase-js'", 'const createClient=()=>{throw Error("unused")}')
  .replace("import { loadTrafficAccess } from './trafficAccess'", 'const loadTrafficAccess=async(db,id)=>db.eligible.includes(id)')
for (const file of ['trafficReportModel.js', 'trafficPeriodEntities.js']) {
  source = source.replace("'./" + file + "'", JSON.stringify(new URL('../src/lib/' + file, import.meta.url).href))
}
const { reportData, reportPeriodData, allRows } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))
const alice = { id: 'alice' }
const range = { clientId: 'a', from: '2026-10-20', to: '2026-10-20', compare: true }
function snapshot(account, date, ad, spend = 10) {
  return {
    meta_account_id: account, period_start: date, period_end: date, collected_at: date + 'T15:00:00Z',
    payload: { ads: [{ id: ad, spend }], daily: [{ metric_date: date, spend }], totals: { spend } },
  }
}

function fixture() {
  const tables = {
    traffic_client_users: [{ client_id:'a', user_id:'alice' }, { client_id:'b', user_id:'bob' }, { client_id:'c', user_id:'alice' }],
    traffic_clients: [
      { id:'a', name:'A', meta_account_id:'1', active:true },
      { id:'b', name:'B', meta_account_id:'2', active:true },
      { id:'c', name:'C', meta_account_id:'3', active:false },
    ],
    traffic_daily_metrics: [
      { client_id:'a', metric_date:'2026-10-20', spend:10 },
      { client_id:'b', metric_date:'2026-10-20', spend:999 },
    ],
    traffic_reports: [
      { id:'r1', client_id:'a', published_at:'2026-10-20', period_end:'2026-10-19' },
      { id:'draft', client_id:'a', published_at:null },
      { id:'future', client_id:'a', published_at:'2099-01-01' },
      { id:'r2', client_id:'b', published_at:'2026-10-20' },
    ],
    traffic_metric_snapshots: [
      snapshot('1', '2026-10-20', 'ad-a'), snapshot('1', '2026-10-19', 'ad-prior', 5),
      snapshot('1', '2026-10-15', 'ad-old', 15), snapshot('1', '2026-10-27', 'ad-new', 20),
      snapshot('2', '2026-10-20', 'ad-b', 999),
    ],
    profiles: [],
  }
  const queries = [], pages = []
  return { eligible:['alice','bob'], queries, pages, from(table) {
    queries.push(table)
    let rows = [...tables[table]], columns = '*'
    function data() {
      return columns === '*' ? rows : rows.map(row => Object.fromEntries(columns.split(',').map(key => [key,row[key]])))
    }
    const query = {
      select(fields) { columns = fields; return query },
      eq(key,value) { rows = rows.filter(row => row[key] === value); return query },
      in(key,values) { rows = rows.filter(row => values.includes(row[key])); return query },
      not(key,op,value) { rows = rows.filter(row => row[key] !== value); return query },
      gte(key,value) { rows = rows.filter(row => row[key] >= value); return query },
      lte(key,value) { rows = rows.filter(row => row[key] <= value); return query },
      order(key, {ascending = true} = {}) {
        rows.sort((a,b) => String(a[key]).localeCompare(String(b[key])) * (ascending ? 1 : -1))
        return query
      },
      limit(count) { rows = rows.slice(0,count); return query },
      async maybeSingle() { return { data:data()[0] || null, error:null } },
      async range(from,to) { pages.push({table,from,to}); return { data:data().slice(from,to+1), error:null } },
    }
    return query
  }}
}

test('report list loads only published reports from linked active accounts without loading creative payloads', async () => {
  const db = fixture()
  const data = await reportData(db, alice)
  assert.deepEqual(data.accounts.map(account => account.id), ['a'])
  assert.deepEqual(data.reports.map(report => report.id), ['r1'])
  assert.deepEqual(data.clients, [])
  assert.deepEqual(db.queries, ['traffic_client_users','traffic_clients','traffic_reports'])
})

test('period data is restricted to the selected account and dates and uses small snapshot pages', async () => {
  const db = fixture()
  const data = await reportPeriodData(db, alice, range)
  assert.deepEqual(data.metrics.map(row => row.spend).sort((a,b) => a-b), [5,10])
  assert.deepEqual(data.current.entities.ads.map(ad => ad.id), ['ad-a'])
  assert.deepEqual(data.previous.entities.ads.map(ad => ad.id), ['ad-prior'])
  assert.equal(data.latest.period_end, '2026-10-27')
  assert.equal(data.latest.payload, undefined)
  assert.deepEqual(db.pages.filter(page => page.table === 'traffic_metric_snapshots'), [
    {table:'traffic_metric_snapshots',from:0,to:9},
  ])
})

test('requesting a period without comparison excludes its previous days', async () => {
  const data = await reportPeriodData(fixture(), alice, {...range,compare:false})
  assert.equal(data.previous, null)
  assert.deepEqual(data.metrics.map(row => row.metric_date), ['2026-10-20'])
})

test('another client or an inactive account cannot be read by changing the account ID', async () => {
  for (const clientId of ['b','c']) {
    const db = fixture()
    assert.equal(await reportPeriodData(db, alice, {...range,clientId}), null)
    assert.ok(!db.queries.includes('traffic_metric_snapshots'))
    assert.ok(!db.queries.includes('traffic_daily_metrics'))
  }
})

test('expired access stops before all data queries even when an account remains linked', async () => {
  const db = fixture()
  db.eligible = []
  assert.equal(await reportData(db, alice), null)
  assert.equal(await reportPeriodData(db, alice, range), null)
  assert.equal(db.queries.length, 0)
})

test('unlinked eligible customer gets no data', async () => {
  const db = fixture()
  db.eligible.push('new')
  const data = await reportData(db, {id:'new'})
  assert.equal(data.pending,true)
  assert.deepEqual(data.reports,[])
  assert.equal(await reportPeriodData(db, {id:'new'}, range), null)
})

test('pagination retrieves beyond the default PostgREST page size', async () => {
  const all = Array.from({length:1205},(_,i)=>i)
  let pages = 0
  const result = await allRows(() => ({range:async(a,b) => {pages++;return {data:all.slice(a,b+1)}}}))
  assert.equal(result.length,1205)
  assert.equal(pages,3)
})
