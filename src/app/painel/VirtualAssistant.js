'use client'

import { useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'

const sugestoes = [
  'O que devo fazer hoje?',
  'Como está minha meta?',
  'Qual ação de vendas faço agora?',
  'Como melhorar minha equipe?',
]

const boasVindas = { role: 'assistant', content: 'Olá! Sou a Assistente da Rotina. Posso analisar sua meta, vendas, rotina e campanha para orientar seu próximo passo. O que você precisa agora?' }

export default function VirtualAssistant({ cores, ouro, ouroGrad, onOpenSupport, onNavigate, editorial = false, mode = 'geral', context = '', initialPrompt = '', loadHistory = true, suggestions = sugestoes, welcome = boasVindas.content, placeholder = 'Ex.: o que eu devo priorizar hoje?' }) {
  const [mensagens, setMensagens] = useState([
    { role: 'assistant', content: welcome },
  ])
  const [copiado, setCopiado] = useState(null)
  const enviouInicial = useRef(false)
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const fimRef = useRef(null)

  useEffect(() => {
    if (!loadHistory) return undefined
    let active = true
    async function carregarHistorico() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return
      try {
        const response = await fetch('/api/assistente', { headers: { Authorization: `Bearer ${session.access_token}` } })
        const data = await response.json()
        if (active && response.ok && data.messages?.length) setMensagens(lista => [lista[0], ...data.messages, ...lista.slice(1)])
      } catch {
        // O histórico é um complemento; a conversa continua disponível sem ele.
      }
    }
    carregarHistorico()
    return () => { active = false }
  }, [loadHistory])

  useEffect(() => {
    fimRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [mensagens, enviando])

  async function enviar(pergunta) {
    const conteudo = (pergunta ?? texto).trim()
    if (!conteudo || enviando) return
    const proximas = [...mensagens, { role: 'user', content: conteudo }]
    setMensagens(proximas)
    setTexto('')
    setEnviando(true)
    setErro('')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const resposta = await fetch('/api/assistente', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
        body: JSON.stringify({ messages: proximas.slice(-8), mode, context }),
      })
      const dados = await resposta.json()
      if (!resposta.ok) throw new Error(dados.error || 'Não foi possível responder agora.')
      setMensagens(lista => [...lista, { role: 'assistant', content: dados.answer, sources: dados.sources || [], actions: dados.actions || [] }])
    } catch (e) {
      setErro(e.message)
    } finally {
      setEnviando(false)
    }
  }

  useEffect(() => {
    if (!initialPrompt || enviouInicial.current) return
    enviouInicial.current = true
    enviar(initialPrompt)
    // Envia o pedido pronto uma única vez, quando a conversa abre por um botão de contexto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt])

  async function copiar(index, conteudo) {
    try {
      await navigator.clipboard.writeText(conteudo)
      setCopiado(index)
      window.setTimeout(() => setCopiado(atual => atual === index ? null : atual), 1800)
    } catch {
      // Sem permissão de área de transferência, o texto continua selecionável.
    }
  }

  return <section className="virtual-assistant" style={{ background: cores.card, border: `1px solid ${cores.borda}`, borderRadius: 20, overflow: 'hidden' }}>
    {!editorial && <header style={{ padding: '20px', borderBottom: `1px solid ${cores.borda}` }}>
      <p style={{ color: ouro, fontSize: 10, fontWeight: 900, letterSpacing: '.14em', margin: '0 0 5px' }}>ATENDIMENTO 24 HORAS</p>
      <h2 style={{ color: cores.tx, fontSize: 22, margin: 0 }}>✦ Assistente Virtual</h2>
      <p style={{ color: cores.tx2, fontSize: 13, margin: '5px 0 0' }}>Orientação personalizada com os dados da sua loja e o método da Suzana.</p>
    </header>}

    <div aria-live="polite" style={{ display: 'grid', gap: 10, minHeight: 220, maxHeight: 'min(430px, 52vh)', overflowY: 'auto', padding: 18 }}>
      {mensagens.map((mensagem, index) => <div key={index} style={{ justifySelf: mensagem.role === 'user' ? 'end' : 'start', maxWidth: '86%' }}>
        <div style={{
          whiteSpace: 'pre-wrap', background: mensagem.role === 'user' ? ouroGrad : cores.card2,
          color: mensagem.role === 'user' ? '#211A0E' : cores.tx,
          border: `1px solid ${mensagem.role === 'user' ? 'transparent' : cores.borda}`,
          borderRadius: 14, padding: '11px 13px', fontSize: 13, lineHeight: 1.55,
        }}>{mensagem.content}</div>
        {mensagem.role === 'assistant' && index > 0 && <button type="button" onClick={() => copiar(index, mensagem.content)} style={{ marginTop: 5, background: 'transparent', color: cores.tx3, border: 0, padding: '2px 3px', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>{copiado === index ? 'Copiado ✓' : 'Copiar texto'}</button>}
        {mensagem.sources?.length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, margin: '6px 3px 0' }}>
          {mensagem.sources.map(source => <span key={source.id} title="Material consultado" style={{ color: cores.tx3, border: `1px solid ${cores.borda}`, borderRadius: 99, padding: '4px 7px', fontSize: 9 }}>📚 {source.title}</span>)}
        </div>}
        {onNavigate && mensagem.actions?.length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 7 }}>
          {mensagem.actions.map(action => <button key={action.section} type="button" onClick={() => onNavigate?.(action.section)} style={{ background: 'transparent', color: ouro, border: `1px solid ${ouro}`, borderRadius: 9, padding: '7px 10px', fontSize: 11, fontWeight: 800, cursor: 'pointer' }}>{action.label} →</button>)}
        </div>}
      </div>)}
      {enviando && <span style={{ color: cores.tx2, fontSize: 12 }}>Preparando sua resposta…</span>}
      <div ref={fimRef} />
    </div>

    <div style={{ padding: '0 18px 12px', display: 'flex', flexWrap: 'wrap', gap: 7 }}>
      {suggestions.map(item => <button key={item} onClick={() => enviar(item)} style={{ background: cores.card2, color: cores.tx2, border: `1px solid ${cores.borda}`, borderRadius: 99, padding: '8px 10px', fontSize: 11, cursor: 'pointer' }}>{item}</button>)}
    </div>

    <form onSubmit={e => { e.preventDefault(); enviar() }} style={{ padding: 18, borderTop: `1px solid ${cores.borda}`, display: 'flex', gap: 8 }}>
      <textarea value={texto} onChange={e => setTexto(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar() } }} rows={2} maxLength={1200} aria-label="Sua mensagem" placeholder={placeholder} style={{ flex: 1, minWidth: 0, resize: 'none', background: cores.card2, color: cores.tx, border: `1px solid ${cores.borda}`, borderRadius: 12, padding: 12, font: 'inherit' }} />
      <button disabled={enviando || !texto.trim()} style={{ alignSelf: 'stretch', background: ouroGrad, color: '#211A0E', border: 0, borderRadius: 12, padding: '0 17px', fontWeight: 900, cursor: 'pointer' }}>Enviar</button>
    </form>
    {erro && <div style={{ padding: '0 18px 18px' }}><p style={{ color: '#C45B5B', fontSize: 12 }}>{erro}</p><button onClick={onOpenSupport} style={{ background: 'transparent', color: ouro, border: `1px solid ${ouro}`, borderRadius: 10, padding: '9px 12px', fontWeight: 800, cursor: 'pointer' }}>Abrir chamado no suporte</button></div>}
  </section>
}
