'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import ProtocolPdf from './ProtocolPdf'

async function fetchBonusWithToken(courseId, id, token) {
  const params = new URLSearchParams({ course_id: courseId })
  if (id) params.set('id', id)
  const response = await fetch(`/api/bonus?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    const sessionExpired = response.status === 401
    const error = new Error(sessionExpired
      ? 'Sua sessão expirou. Entre novamente para acessar os bônus.'
      : result.error || 'Não foi possível carregar os bônus.')
    error.needsLogin = sessionExpired
    throw error
  }
  return result
}

async function requestBonus(courseId, id) {
  const { data: { session }, error: sessionError } = await supabase.auth.getSession()
  if (sessionError || !session?.access_token) {
    const error = new Error('Sua sessão expirou. Entre novamente para acessar os bônus.')
    error.needsLogin = true
    throw error
  }

  try {
    return await fetchBonusWithToken(courseId, id, session.access_token)
  } catch (error) {
    if (!error.needsLogin) throw error

    // Uma sessão local pode estar desatualizada. Renova uma vez,
    // sem contornar a autenticação exigida pelo servidor.
    const { data, error: refreshError } = await supabase.auth.refreshSession()
    if (refreshError || !data?.session?.access_token) throw error
    return fetchBonusWithToken(courseId, id, data.session.access_token)
  }
}

export default function ProtocolBonus({ courseId }) {
  const router = useRouter()
  const [materials, setMaterials] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [needsLogin, setNeedsLogin] = useState(false)
  const [opened, setOpened] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let active = true
    requestBonus(courseId).then(result => { if (active) setMaterials(result.materials) }).catch(e => { if (active) { setError(e.message); setNeedsLogin(Boolean(e.needsLogin)) } }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [courseId])
  async function open(item) {
    setBusy(true); setError(''); setNeedsLogin(false); setOpened(null)
    try { const result = await requestBonus(courseId, item.id); setOpened({ ...item, url: result.url }) }
    catch (e) { setError(e.message); setNeedsLogin(Boolean(e.needsLogin)) }
    finally { setBusy(false) }
  }
  return <div>
    {loading && <p role="status">Carregando bônus…</p>}
    {error && <p role="alert">{error}</p>}
    {needsLogin && <button type="button" className="pro-quiet" onClick={() => { void supabase.auth.signOut().finally(() => router.replace('/login')) }}>Entrar novamente</button>}
    {!loading && !error && !materials.length && <p>Os bônus aparecerão aqui quando forem disponibilizados para o seu acesso.</p>}
    {materials.length > 0 && <ul className="pro-bonus-list">{materials.map(item => <li key={item.id}>
      <button type="button" className="pro-material" disabled={busy} onClick={() => open(item)}>
        <strong>{item.title}</strong><span>Ler PDF no app</span>
      </button>
    </li>)}</ul>}
    {busy && <p role="status">Abrindo PDF…</p>}
    {opened && <div className="pro-bonus-reader"><h3>{opened.title}</h3><button type="button" className="pro-quiet" onClick={() => setOpened(null)}>Recolher PDF</button><ProtocolPdf key={opened.url} url={opened.url} /></div>}
  </div>
}
