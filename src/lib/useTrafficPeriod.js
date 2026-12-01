'use client'

import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

export default function useTrafficPeriod({ clientId, from, to, compare, valid }) {
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState(null)
  const refresh = useCallback(() => setRevision(value => value + 1), [])
  const key = clientId && valid ? new URLSearchParams({ client_id: clientId, from, to, compare }).toString() : ''

  useEffect(() => {
    if (!key) return
    const controller = new AbortController()
    async function load() {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session) throw Error('Entre novamente na sua conta para carregar os dados salvos.')
        const response = await fetch('/api/trafego?' + key, {
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: 'no-store',
          signal: controller.signal,
        })
        const body = await response.json()
        if (!response.ok) throw Error(body.error || 'Não foi possível carregar os dados salvos.')
        if (!controller.signal.aborted) setResult({ key, revision, data: body })
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult(previous => ({ key, revision, data: previous?.key === key ? previous.data : null, error: error.message }))
        }
      }
    }
    load()
    return () => controller.abort()
  }, [key, revision])

  const selection = key && result?.key === key ? result : null
  return { data: selection?.data, error: selection?.error, loading: Boolean(key && selection?.revision !== revision), refresh }
}
