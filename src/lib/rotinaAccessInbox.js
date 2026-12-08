import { getPapoBridgeConfig } from './evsContractKanban.js'

const endpoint = 'https://swrxcjgowjakfsypolfv.supabase.co/rest/v1/rpc/sync_rotina_access_for_inbox'

export async function syncRotinaAccessForInbox(db, { env = process.env, fetcher = fetch } = {}) {
  const config = getPapoBridgeConfig(env)
  if (!config) return { state: 'disabled' }

  const { data: snapshot, error } = await db.rpc('papo_rotina_access_snapshot', { p_key: config.token })
  if (error || !Array.isArray(snapshot?.access) || !snapshot.observed_at) throw new Error('rotina_access_snapshot_unavailable')
  const response = await fetcher(endpoint, {
    method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8_000),
    headers: { 'Content-Type': 'application/json', apikey: config.apiKey, 'x-evs-contract-key': config.token },
    body: JSON.stringify({ p_snapshot: snapshot }),
  })
  if (!response.ok) throw new Error('papo_rotina_access_sync_failed')
  const result = await response.json()
  if (result?.state === 'stale') return { state: 'stale' }
  if (result?.state !== 'synced' || !Number.isInteger(result.linked) || !Number.isInteger(result.unlinked)) {
    throw new Error('papo_rotina_access_sync_failed')
  }
  return { state: result.state, linked: result.linked, unlinked: result.unlinked }
}
