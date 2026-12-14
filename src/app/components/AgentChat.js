'use client'

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import VirtualAssistant from '@/app/painel/VirtualAssistant'

// Os agentes da loja são a mesma Assistente com focos diferentes (o servidor
// recebe o `mode`). Aqui ficam os textos de cada um.
export const AGENTES = {
  vendas: {
    label: 'Agente de vendas',
    welcome: 'Oi! Sou o Agente de vendas, com o método da Suzana das mentorias e do Mapa da Loja de Sucesso. Me conte a situação da cliente ou peça uma mensagem pronta para o WhatsApp.',
    placeholder: 'Ex.: a cliente sumiu depois de perguntar o preço, o que eu mando?',
    suggestions: ['Como retomo uma conversa que esfriou?', 'O que eu falo quando a cliente acha caro?', 'Escreva uma mensagem de pós-venda'],
  },
  conteudo: {
    label: 'Conteúdo personalizado',
    welcome: 'Oi! Eu transformo o conteúdo do mês da Suzana em posts, legendas e Stories com a voz da sua loja.',
    placeholder: 'Ex.: adapta o post de hoje para a minha loja',
    suggestions: ['Adapta o post de hoje para a minha loja', 'Me dá um roteiro de Stories para esta semana', 'Escreve a legenda da campanha do mês'],
  },
  suporte: {
    label: 'Suporte da plataforma',
    welcome: 'Oi! Tem alguma dúvida sobre como usar o app? Me conta o que você quer fazer e eu te mostro o caminho.',
    placeholder: 'Ex.: como eu lanço as vendas do dia?',
    suggestions: ['Como lanço as vendas do dia?', 'Onde vejo as aulas ao vivo?', 'Como instalo o app no celular?'],
  },
  geral: {
    label: 'Assistente da Rotina',
    welcome: 'Oi! Me conte o que você quer aplicar na sua loja e eu te ajudo com o passo a passo.',
    placeholder: 'Ex.: como eu aplico isso na minha loja?',
    suggestions: ['Como eu aplico isso na minha loja?'],
  },
  analise: {
    label: 'Análise da loja',
    welcome: 'Oi! Posso explicar seus números em português simples e dizer o que fazer a seguir.',
    placeholder: 'Ex.: esse resultado está bom?',
    suggestions: ['Meu resultado está bom?', 'O que eu faço para melhorar?'],
  },
}

// Cores com valores de reserva: o chat também abre fora do visual novo.
export const agenteCores = {
  card: 'var(--mobile-surface, #FFFDF8)',
  card2: 'var(--mobile-tint, #F4EEE2)',
  borda: 'var(--mobile-line, rgba(60,45,20,.16))',
  tx: 'var(--mobile-paper, #1E1A14)',
  tx2: 'var(--mobile-muted, #6D6355)',
  tx3: 'var(--mobile-muted, #8A7F70)',
}
export const agenteOuro = 'var(--mobile-accent, #9A7431)'
export const agenteOuroGrad = '#E7D3A6'

export function AgentChatPanel({ mode = 'vendas', context = '', initialPrompt = '', onNavigate, onOpenSupport }) {
  const agente = AGENTES[mode] || AGENTES.vendas
  return (
    <VirtualAssistant
      editorial
      mode={mode}
      context={context}
      initialPrompt={initialPrompt}
      loadHistory={false}
      welcome={agente.welcome}
      suggestions={initialPrompt ? [] : agente.suggestions}
      placeholder={agente.placeholder}
      cores={agenteCores}
      ouro={agenteOuro}
      ouroGrad={agenteOuroGrad}
      onNavigate={onNavigate}
      onOpenSupport={onOpenSupport || (() => { window.location.href = '/painel?secao=suporte' })}
    />
  )
}

// Verifica uma única vez por página se a aluna tem a Assistente no plano.
let acessoPromise = null
function verificarAcesso() {
  if (!acessoPromise) {
    acessoPromise = (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session) return false
        const response = await fetch('/api/assistente', { headers: { Authorization: `Bearer ${session.access_token}` }, cache: 'no-store' })
        return response.ok
      } catch {
        return false
      }
    })()
  }
  return acessoPromise
}

export function useAgentAccess() {
  const [liberado, setLiberado] = useState(false)
  useEffect(() => {
    let ativo = true
    verificarAcesso().then(ok => { if (ativo) setLiberado(ok) })
    return () => { ativo = false }
  }, [])
  return liberado
}

// Escolhe o agente certo pelo assunto de uma aula.
export function agenteDaAula(texto = '') {
  const t = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  if (/vend|whats|fech|atendiment|vendedor|cliente|campanha|objec|pos.venda|follow/.test(t)) {
    return { mode: 'vendas', label: 'Escrever minhas mensagens com esta aula', prompt: 'Com base nesta aula, escreva as mensagens prontas que eu posso usar hoje com as minhas clientes no WhatsApp, e diga quando usar cada uma.' }
  }
  if (/instagram|stories|story|post|conteudo|reels|cta|atrair|loja viva|legenda|perfil/.test(t)) {
    return { mode: 'conteudo', label: 'Criar posts com esta aula', prompt: 'Com base nesta aula, crie 3 ideias de conteúdo para o Instagram da minha loja, com o texto pronto de cada uma.' }
  }
  return { mode: 'geral', label: 'Aplicar esta aula na minha loja', prompt: 'Com base nesta aula, me diga em 3 passos o que eu faço esta semana na minha loja.' }
}

// Botão dentro do conteúdo (aula, ação da campanha, post do calendário) que
// abre o agente já com o pedido pronto e o contexto da tela.
export function AskAgentButton({ mode = 'vendas', label, prompt, context = '', compact = false, style }) {
  const liberado = useAgentAccess()
  const [aberto, setAberto] = useState(false)

  useEffect(() => {
    if (!aberto) return undefined
    const onKey = event => { if (event.key === 'Escape') setAberto(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [aberto])

  if (!liberado) return null
  const agente = AGENTES[mode] || AGENTES.vendas

  return (
    <>
      <button
        type="button"
        onClick={event => { event.stopPropagation(); setAberto(true) }}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: compact ? '7px 11px' : '10px 14px', borderRadius: 10, border: `1px solid ${agenteOuro}`, background: 'transparent', color: agenteOuro, fontSize: compact ? 12 : 13, fontWeight: 800, cursor: 'pointer', ...style }}
      >
        <span aria-hidden="true">✦</span>{label}
      </button>
      {aberto && (
        <div role="dialog" aria-modal="true" aria-label={agente.label} onClick={() => setAberto(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(10,10,10,.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: 12 }}>
          <div onClick={event => event.stopPropagation()} style={{ width: 'min(640px, 100%)', maxHeight: 'calc(100vh - 24px)', overflowY: 'auto', background: agenteCores.card, borderRadius: 20, boxShadow: '0 18px 60px rgba(0,0,0,.3)', marginBottom: 'max(0px, calc(50vh - 340px))' }}>
            <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px 4px', color: agenteCores.tx }}>
              <strong style={{ fontSize: 16 }}>{agente.label}</strong>
              <button type="button" aria-label="Fechar" onClick={() => setAberto(false)} style={{ width: 36, height: 36, borderRadius: '50%', border: `1px solid ${agenteCores.borda}`, background: 'transparent', color: agenteCores.tx, fontSize: 16, cursor: 'pointer' }}>✕</button>
            </header>
            <AgentChatPanel mode={mode} context={context} initialPrompt={prompt} />
          </div>
        </div>
      )}
    </>
  )
}
