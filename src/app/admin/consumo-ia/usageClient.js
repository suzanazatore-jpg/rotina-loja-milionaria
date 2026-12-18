import { supabase } from '@/lib/supabase'

export async function readAssistantUsage(params, signal) {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw new Error('Entre com a conta administrativa para acompanhar o consumo.')
  const response = await fetch('/api/admin/consumo-ia?' + new URLSearchParams(params), {
    headers: { Authorization: 'Bearer ' + session.access_token },
    cache: 'no-store',
    signal,
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Não foi possível carregar o consumo.')
  return data
}
