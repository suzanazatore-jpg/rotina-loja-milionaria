import { readLiveTraffic, TrafficLiveError } from './trafficLiveMeta.js'
import { normalizeEntity, numeric } from './trafficReportModel.js'

const dayMs = 86400000
const timeZone = 'America/Sao_Paulo'

function checked(result) {
  if (result.error) throw result.error
  return result.data
}

function isConfirmed(row) {
  return row?.data_status === 'ok' && numeric(row.spend) != null && numeric(row.impressions) != null
}

export async function runTrafficDailyRecovery(db, allRows, {
  now = new Date(), reader = readLiveTraffic, env = process.env,
} = {}) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone }).format(now)
  const midnight = Date.parse(`${today}T00:00:00Z`)
  const dates = Array.from({ length: 7 }, (_, index) =>
    new Date(midnight - (7 - index) * dayMs).toISOString().slice(0, 10))
  const start = dates[0], end = dates.at(-1)
  const [accounts, existing] = await Promise.all([
    allRows(() => db.from('traffic_clients').select('id,meta_account_id').eq('active', true).order('id')),
    allRows(() => db.from('traffic_daily_metrics').select('client_id,metric_date,data_status,spend,impressions,pulled_at')
      .gte('metric_date', start).lte('metric_date', end).order('client_id').order('metric_date')),
  ])
  const byClient = new Map()
  for (const row of existing) {
    if (!byClient.has(row.client_id)) byClient.set(row.client_id, new Map())
    byClient.get(row.client_id).set(row.metric_date, row)
  }
  const targets = []
  for (const account of accounts) {
    const byDate = byClient.get(account.id) || new Map()
    const missing = dates.filter(date => !isConfirmed(byDate.get(date)))
    if (missing.length) targets.push({ account, byDate, missing })
  }

  const run = checked(await db.from('traffic_collection_runs').insert({
    source: 'meta_api_daily_recovery', status: 'running', accounts_expected: targets.length,
    accounts_saved: 0, details: { from: start, to: end },
  }).select('id').single())
  const results = []
  const deadline = Date.now() + 225000
  for (let index = 0; index < targets.length; index += 3) {
    if (Date.now() >= deadline || results.some(result => result.rateLimited)) break
    const batch = await Promise.all(targets.slice(index, index + 3).map(target =>
      recoverAccount(db, target, end, reader, env, deadline)))
    results.push(...batch)
  }
  const saved = results.filter(result => result.status === 'saved').length
  const status = saved === targets.length ? 'success' : results.some(result => result.days > 0) ? 'partial' : 'failed'
  const details = { from: start, to: end, accounts: results, deferred: targets.length - results.length }
  checked(await db.from('traffic_collection_runs').update({ status, accounts_saved: saved,
    finished_at: new Date().toISOString(), details }).eq('id', run.id))
  return { status, accounts_expected: targets.length, accounts_saved: saved, ...details }
}

function confirmedRows(snapshot, accountId, from, to) {
  const { daily, totals } = snapshot.payload
  const rows = daily.map(row => ({ ...normalizeEntity(row), metric_date: row.metric_date }))
  const total = normalizeEntity(totals)
  const count = (Date.parse(to) - Date.parse(from)) / dayMs + 1
  if (snapshot.meta_account_id !== accountId || snapshot.period_start !== from || snapshot.period_end !== to
    || rows.length !== count || new Set(rows.map(row => row.metric_date)).size !== count
    || rows.some(row => !/^\d{4}-\d{2}-\d{2}$/.test(row.metric_date) || row.metric_date < from || row.metric_date > to)
    || totals?.amount_spent?.unit !== 'BRL') {
    throw new TrafficLiveError('A Meta devolveu uma conta, moeda ou período diferente do solicitado.')
  }

  let complete = true
  for (const [metric, tolerance] of [['spend', .05], ['impressions', 0]]) {
    const known = rows.map(row => row[metric]).filter(value => value != null)
    const sum = known.reduce((accumulator, value) => accumulator + value, 0)
    const hasTotal = total[metric] != null
    const hasAllDays = known.length === count
    if (hasTotal && (sum - total[metric] > tolerance || (hasAllDays && total[metric] - sum > tolerance))) {
      throw new TrafficLiveError('A Meta devolveu dados que não conferem para o período solicitado.')
    }
    complete &&= hasTotal && hasAllDays
  }
  return complete ? rows : null
}

async function recoverAccount(db, { account, byDate, missing }, end, reader, env, deadline) {
  const from = missing[0], to = missing.at(-1)
  const readPeriod = (start, finish) => reader({ accountId: account.meta_account_id, from: start, to: finish,
    details: false, token: env.META_ADS_ACCESS_TOKEN, version: env.TRAFFIC_META_GRAPH_VERSION || 'v25.0' })
  try {
    const { snapshot } = await readPeriod(from, to)
    const rows = confirmedRows(snapshot, account.meta_account_id, from, to)
    const verifiedReads = rows ? [{ snapshot, rows }] : []
    let rateLimited = false
    if (!rows && from !== to) {
      // Verify dates individually when an incomplete interval cannot confirm its totals.
      for (const date of missing) {
        if (Date.now() >= deadline) break
        try {
          const { snapshot: day } = await readPeriod(date, date)
          const dayRows = confirmedRows(day, account.meta_account_id, date, date)
          if (dayRows) verifiedReads.push({ snapshot: day, rows: dayRows })
        } catch (error) {
          if (!(error instanceof TrafficLiveError)) throw error
          if (error.status === 429) { rateLimited = true; break }
        }
      }
    }

    const active = checked(await db.from('traffic_clients').select('meta_account_id')
      .eq('id', account.id).eq('active', true).maybeSingle())
    if (active?.meta_account_id !== account.meta_account_id) {
      throw new TrafficLiveError('O cadastro da conta mudou durante a coleta.')
    }
    const snapshots = []
    const confirmed = verifiedReads.flatMap(read => read.rows.filter(row => missing.includes(row.metric_date))
      .map(row => ({ row, snapshot: read.snapshot })))
    for (const { row, snapshot } of confirmed) {
      const previous = byDate.get(row.metric_date)
      const update = { spend: row.spend, impressions: row.impressions, clicks: row.clicks,
        ctr: row.ctr, cpc: row.cpc, leads: row.leads, messages: row.messages, purchases: row.purchases,
        frequency: row.frequency, data_status: 'ok', pulled_at: snapshot.collected_at }
      const table = db.from('traffic_daily_metrics')
      let write
      if (previous) {
        // Fill a gap only if the row still matches the version read before the Meta request.
        for (const key of ['clicks', 'ctr', 'cpc', 'leads', 'messages', 'purchases', 'frequency']) {
          if (update[key] == null) delete update[key]
        }
        const query = table.update(update).eq('client_id', account.id).eq('metric_date', row.metric_date)
          .eq('data_status', previous.data_status)
        write = previous.pulled_at == null ? query.is('pulled_at', null)
          : query.eq('pulled_at', previous.pulled_at).lt('pulled_at', snapshot.collected_at)
      } else {
        write = table.upsert({ ...update, client_id: account.id, metric_date: row.metric_date }, {
          onConflict: 'client_id,metric_date', ignoreDuplicates: true,
        })
      }
      const [written] = checked(await write.select('clicks,leads,messages,purchases,frequency'))
      if (written) {
        // Store only days this job filled, leaving other dates and detailed snapshots alone.
        const day = { ...snapshot.payload.daily.find(item => item.metric_date === row.metric_date), ...written, link_click: written.clicks }
        snapshots.push({ ...snapshot, period_start: row.metric_date, period_end: row.metric_date,
          payload: { totals: day, daily: [day], campaigns: [], adsets: [], ads: [], details_complete: false } })
      }
    }
    if (snapshots.length) checked(await db.from('traffic_metric_snapshots').upsert(snapshots, {
      onConflict: 'meta_account_id,period_start,period_end', ignoreDuplicates: true,
    }))
    const verified = checked(await db.from('traffic_daily_metrics').select('metric_date,data_status,spend,impressions')
      .eq('client_id', account.id).gte('metric_date', from).lte('metric_date', end))
    const confirmedDates = new Set(verified.filter(isConfirmed).map(row => row.metric_date))
    const days = missing.filter(date => confirmedDates.has(date)).length
    const result = { meta_account_id: account.meta_account_id, status: days === missing.length ? 'saved' : 'partial', from, to, days }
    if (rateLimited) result.rateLimited = true
    if (days < missing.length) result.reason = 'A Meta não confirmou investimento e impressões de todos os dias.'
    return result
  } catch (error) {
    return { meta_account_id: account.meta_account_id, status: 'failed', from, to,
      reason: error instanceof TrafficLiveError ? error.message : 'Não foi possível confirmar a gravação.',
      rateLimited: error instanceof TrafficLiveError && error.status === 429 }
  }
}
