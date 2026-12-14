'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { BRAND_LOGIN_PATH } from '@/lib/brandOnboarding'
import { BRAND_FIELDS, BRAND_TONES, analyzeBrandVoice, hasBrandBasics, normalizeBrand } from '@/lib/storeBrandVoice'
import { supabase } from '@/lib/supabase'
import styles from './minha-marca.module.css'

const essentials = [
  ['name', 'Nome da loja', 'Ex.: Vila Moda'],
  ['segment', 'O que sua loja vende?', 'Ex.: Moda casual e acessórios'],
  ['audience', 'Quem compra de você?', 'Ex.: Mulheres que buscam looks práticos para o trabalho'],
  ['differentiator', 'O que faz a cliente escolher sua loja?', 'Ex.: Atendimento pelo WhatsApp com sugestões de combinação'],
]

const references = [
  ['instagram', 'Instagram da loja', '@sualoja'],
  ['bio', 'Bio do Instagram', 'Cole a bio atual da loja'],
  ['examples', 'Exemplos de como sua loja escreve', 'Cole duas legendas ou mensagens da loja, sem dados de clientes'],
  ['vocabulary', 'Expressões que sua loja usa', 'Ex.: Oi, meninas!'],
  ['avoid', 'Palavras e expressões que você prefere evitar', 'Ex.: Imperdível, corre!'],
]

async function brandRequest(session, options = {}) {
  return fetch('/api/minha-marca', {
    ...options,
    headers: { Authorization: `Bearer ${session.access_token}`, ...options.headers },
  })
}

export default function MinhaMarca() {
  const router = useRouter()
  const [brand, setBrand] = useState(() => normalizeBrand())
  const [voice, setVoice] = useState(null)
  const [loading, setLoading] = useState(true)
  const [unavailable, setUnavailable] = useState(false)
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session) { if (active) router.replace(BRAND_LOGIN_PATH); return }
        const response = await brandRequest(session)
        if (!active) return
        if (response.status === 401) { router.replace(BRAND_LOGIN_PATH); return }
        const data = await response.json()
        if (!response.ok) {
          setUnavailable(true)
          setError(data.error)
        } else if (data.profile) {
          setBrand(normalizeBrand(data.profile.brand))
          setVoice(data.profile.voice)
        }
      } catch {
        if (active) {
          setUnavailable(true)
          setError('Não foi possível carregar sua ficha. Recarregue a página para tentar de novo.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false }
  }, [router])

  function edit(key, value) {
    setBrand(current => ({ ...current, [key]: value }))
    setStatus('')
    setError('')
    setVoice(null)
  }

  function analyze(event) {
    event.preventDefault()
    const normalized = normalizeBrand(brand)
    if (!hasBrandBasics(normalized)) {
      setError('Preencha o nome da loja, o que vende e quem compra de você.')
      return
    }
    if (!normalized.bio && !normalized.examples) {
      setError('Cole a bio ou um exemplo de texto para sugerirmos a voz da sua marca.')
      return
    }
    setVoice(analyzeBrandVoice(normalized))
    setError('')
    setStatus('')
  }

  async function save() {
    if (!voice) return
    setSaving(true)
    setError('')
    setStatus('')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.replace(BRAND_LOGIN_PATH); return }
      const response = await brandRequest(session, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brand, tone: voice.tone }),
      })
      if (response.status === 401) { router.replace(BRAND_LOGIN_PATH); return }
      const data = await response.json()
      if (!response.ok) throw new Error(data.error)
      setBrand(data.profile.brand)
      setVoice(data.profile.voice)
      setStatus('Voz da marca salva.')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível salvar a ficha.')
    } finally {
      setSaving(false)
    }
  }

  function field([key, label, placeholder], index, required = false) {
    const Input = BRAND_FIELDS[key] >= 300 ? 'textarea' : 'input'
    return <label key={key} className={Input === 'textarea' || key === 'differentiator' ? styles.wide : undefined}>
      {label}
      <Input name={key} value={brand[key]} placeholder={placeholder} maxLength={BRAND_FIELDS[key]}
        required={required && index < 3} rows={Input === 'textarea' ? (key === 'examples' ? 4 : 2) : undefined}
        onChange={event => edit(key, event.target.value)} />
    </label>
  }

  return <main className={styles.page}>
    <div className={styles.shell}>
      <Link className={styles.back} href="/painel">← Voltar para o painel</Link>
      <header className={styles.header}>
        <h1>Minha Marca</h1>
        <p>Conte como é sua loja e veja uma sugestão de voz com base no que você já escreve.</p>
      </header>
      {loading && <p role="status">Carregando sua ficha…</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {!loading && !unavailable && <form onSubmit={analyze}>
        <fieldset disabled={saving}>
          <legend>Sua loja</legend>
          <div className={styles.fields}>{essentials.map((item, index) => field(item, index, true))}</div>
        </fieldset>
        <fieldset disabled={saving}>
          <legend>Como sua loja fala</legend>
          <div className={styles.fields}>{references.map((item, index) => field(item, index))}</div>
        </fieldset>
        <button className={styles.primary} type="submit" disabled={saving}>Analisar voz da marca</button>
        {voice && <section className={styles.voice} aria-label="Prévia da voz da marca">
          <label>Tom de voz
            <select value={voice.tone} disabled={saving} onChange={event => {
              setVoice(analyzeBrandVoice(normalizeBrand(brand), event.target.value))
              setStatus('')
            }}>
              {Object.entries(BRAND_TONES).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <p>{voice.emojiStyle}</p>
          {voice.vocabulary && <p><strong>Expressões da loja</strong> · {voice.vocabulary}</p>}
          {voice.avoid && <p><strong>Expressões a evitar</strong> · {voice.avoid}</p>}
          <blockquote>{voice.example}</blockquote>
          <button className={styles.primary} type="button" disabled={saving} onClick={save}>
            {saving ? 'Salvando…' : 'Salvar voz da marca'}
          </button>
          {status && <p role="status">{status}</p>}
        </section>}
      </form>}
    </div>
  </main>
}
