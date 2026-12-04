import { createClient } from '@supabase/supabase-js'
import { loadTrafficAccess } from './trafficAccess'
import { normalizeEntity, campaignConversionTotals, previousRange, selectTrafficSnapshot } from './trafficReportModel.js'
import { trafficPeriodEntities } from './trafficPeriodEntities.js'
export const TRAFFIC_ADMIN = 'suporte@suzanazatorre.com.br'
export const trafficDb = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
export async function trafficUser(request,db) {
  const token = request.headers.get('authorization')?.replace(/^Bearer /,'')
  if(!token)return null
  const {data,error}=await db.auth.getUser(token)
  return error ? null : data.user
}
export async function allRows(query, pageSize = 500) {
  const rows=[]
  for(let offset=0;;offset+=pageSize){
    const {data,error}=await query().range(offset,offset+pageSize-1)
    if(error)throw error
    rows.push(...data)
    if(data.length<pageSize)return rows
  }
}
export async function reportData(db,user) {
  const admin = user.email === TRAFFIC_ADMIN
  if (!admin && !await loadTrafficAccess(db,user.id)) return null

  const links = await allRows(() => {
    const query = db.from('traffic_client_users').select('client_id,user_id')
    return (admin ? query : query.eq('user_id',user.id)).order('client_id').order('user_id')
  })
  const ids = [...new Set(links.map(link => link.client_id))]
  if (!admin && !ids.length) return { pending:true, accounts:[], reports:[], clients:[] }

  const accounts = await allRows(() => {
    const query = db.from('traffic_clients').select('id,name,meta_account_id,mcp_status,business_id').eq('active',true)
    return (admin ? query : query.in('id',ids)).order('id')
  })
  const activeIds = accounts.map(account => account.id)
  if (!activeIds.length) return { pending:true, accounts:[], reports:[], clients:[] }

  const reports = await allRows(() => db.from('traffic_reports')
    .select('id,client_id,period_type,period_start,period_end,summary,recommendations,published_at')
    .in('client_id',activeIds).not('published_at','is',null).lte('published_at',new Date().toISOString())
    .order('period_end',{ascending:false}).order('id'))

  const clients = []
  if (admin) {
    const users = [...new Set(links.filter(link => activeIds.includes(link.client_id)).map(link => link.user_id))]
    if (users.length) {
      const profiles = await allRows(() => db.from('profiles').select('id,name,status').in('id',users).order('id'))
      for (const profile of profiles) {
        if (await loadTrafficAccess(db,profile.id)) {
          clients.push({...profile,account_ids:links.filter(link => link.user_id === profile.id && activeIds.includes(link.client_id)).map(link => link.client_id)})
        }
      }
    }
  }
  return { pending:false, accounts, reports, clients, showDiagnostics: admin }
}

export async function reportPeriodData(db, user, { clientId, from, to, compare }) {
  if (user.email !== TRAFFIC_ADMIN) {
    if (!await loadTrafficAccess(db, user.id)) return null
    const link = await db.from('traffic_client_users').select('client_id')
      .eq('user_id', user.id).eq('client_id', clientId).maybeSingle()
    if (link.error) throw link.error
    if (!link.data) return null
  }
  const account = await db.from('traffic_clients').select('id,meta_account_id')
    .eq('id', clientId).eq('active', true).maybeSingle()
  if (account.error) throw account.error
  if (!account.data) return null

  const accountId = account.data.meta_account_id
  const previous = compare ? previousRange(from, to) : null
  const start = previous?.from || from
  const [metrics, snapshots, latest] = await Promise.all([
    allRows(() => db.from('traffic_daily_metrics').select('*').eq('client_id', clientId)
      .gte('metric_date', start).lte('metric_date', to).order('metric_date')),
    // Creative payloads are large. Keep the database pages small and send only the selected period to the browser.
    allRows(() => db.from('traffic_metric_snapshots').select('meta_account_id,period_start,period_end,collected_at,payload')
      .eq('meta_account_id', accountId).gte('period_end', start).lte('period_start', to)
      .order('period_start').order('period_end'), 10),
    db.from('traffic_metric_snapshots').select('period_start,period_end,collected_at').eq('meta_account_id', accountId)
      .order('period_end', { ascending: false }).order('period_start').order('collected_at', { ascending: false })
      .limit(1).maybeSingle(),
  ])
  if (latest.error) throw latest.error

  function period(periodStart, periodEnd) {
    const snapshot = selectTrafficSnapshot(snapshots, accountId, periodStart, periodEnd)
    return {
      snapshot: snapshot ? {
        period_start: snapshot.period_start, period_end: snapshot.period_end, collected_at: snapshot.collected_at,
        payload: { totals: snapshot.payload?.totals },
      } : latest.data,
      entities: trafficPeriodEntities(snapshots, accountId, periodStart, periodEnd),
    }
  }

  return {
    metrics: mergeTrafficMetrics(metrics, snapshots, clientId, start, to),
    current: period(from, to),
    previous: previous ? period(previous.from, previous.to) : null,
    latest: latest.data,
  }
}

function mergeTrafficMetrics(metrics, snapshots, clientId, start, end) {
  const combined=new Map(metrics.map(r=>[r.client_id+':'+r.metric_date,r]))
  for(const snapshot of snapshots){
    for(const raw of snapshot.payload?.daily||[]){
      const date=raw.metric_date||raw.date_start
      if(!date||raw.date_stop&&raw.date_stop!==date||date<snapshot.period_start||date>snapshot.period_end||date<start||date>end)continue
      const key=clientId+':'+date,existing=combined.get(key)
      const newer=existing?.pulled_at&&new Date(existing.pulled_at)>new Date(snapshot.collected_at)
      const normalized=normalizeEntity(raw),values={}
      const campaigns=snapshot.payload?.daily_campaigns?.filter(c=>(c.metric_date||c.date_start)===date) || (snapshot.period_start===date&&snapshot.period_end===date?snapshot.payload?.campaigns:[])
      const conversions=campaignConversionTotals(campaigns || [])
      for(const key of ['spend','impressions','clicks','revenue','reach','frequency'])if(normalized[key]!=null)values[key]=normalized[key]
      for(const key of ['leads','messages','purchases'])values[key]=normalized[key]??conversions[key]
      if(newer){
        const missing={}
        for(const key of ['leads','messages','purchases'])if(existing[key]==null&&values[key]!=null)missing[key]=values[key]
        combined.set(key,{...existing,...missing})
        continue
      }
      combined.set(key,{...existing,...values,client_id:clientId,metric_date:date,data_status:'ok',pulled_at:snapshot.collected_at})
    }
  }
  return [...combined.values()]
}
