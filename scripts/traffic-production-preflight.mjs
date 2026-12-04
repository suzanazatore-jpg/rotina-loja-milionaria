import { createClient } from '@supabase/supabase-js'
import { readLiveTraffic, TrafficLiveError } from '../src/lib/trafficLiveMeta.js'
import { normalizeEntity } from '../src/lib/trafficReportModel.js'

const prioritized = ['1087346877424517', '914656698618158']
const from = '2026-11-30'
const to = '2026-12-03'

async function checkAccount(metaAccountId, token) {
  let providerError = null
  async function fetcher(url, options) {
    const response = await fetch(url, options)
    if (!response.ok) {
      const body = await response.clone().json().catch(() => null)
      providerError = { status: response.status, code: Number(body?.error?.code) || null,
        subcode: Number(body?.error?.error_subcode) || null }
    }
    return response
  }
  try {
    const { snapshot } = await readLiveTraffic({ accountId: metaAccountId, from, to, details: false,
      token, version: process.env.TRAFFIC_META_GRAPH_VERSION || 'v25.0', fetcher })
    const total = normalizeEntity(snapshot.payload.totals)
    const daily = snapshot.payload.daily.map(normalizeEntity)
    const days = daily.filter(row => row.spend != null && row.impressions != null).length
    return { account: metaAccountId, status: days === 4 && total.spend != null && total.impressions != null
      ? 'read_confirmed' : 'partial_data', days, delivered: total.impressions > 0 }
  } catch (error) {
    return { account: metaAccountId, status: 'read_failed', providerError,
      reason: error instanceof TrafficLiveError ? error.message : 'Não foi possível concluir a consulta.' }
  }
}

async function checkProduction() {
  const token = process.env.META_ADS_ACCESS_TOKEN
  if (!token) {
    console.log('TRAFFIC_PREFLIGHT_UNAVAILABLE production_connector_not_available_at_build')
    return
  }
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (url, options) => fetch(url, { ...options, signal: AbortSignal.timeout(15000) }) },
  })
  const { data, error } = await db.from('traffic_clients').select('meta_account_id')
    .eq('active', true).order('id')
  if (error || !data) throw Error('Active accounts unavailable')
  const ids = data.map(row => row.meta_account_id).filter(id => /^\d+$/.test(id))
  const ordered = [...new Set([...prioritized.filter(id => ids.includes(id)), ...ids])]
  const results = []
  const deadline = Date.now() + 150000
  for (let index = 0; index < ordered.length && Date.now() < deadline; index += 3) {
    const batch = await Promise.all(ordered.slice(index, index + 3).map(id => checkAccount(id, token)))
    for (const result of batch) console.log('TRAFFIC_PREFLIGHT_RESULT', JSON.stringify(result))
    results.push(...batch)
    if (batch.some(result => result.providerError?.status === 429 || /limitou as consultas/.test(result.reason || ''))) break
  }
  console.log('TRAFFIC_PREFLIGHT_SUMMARY', JSON.stringify({ from, to, expected: ids.length, tested: results.length,
    confirmed: results.filter(result => result.status === 'read_confirmed').length }))
}

if (process.env.VERCEL_ENV === 'production') {
  await checkProduction().catch(() => console.log('TRAFFIC_PREFLIGHT_UNAVAILABLE active_accounts_not_readable_at_build'))
}
