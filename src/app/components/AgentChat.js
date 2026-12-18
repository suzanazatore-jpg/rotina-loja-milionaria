'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { STORE_AGENT_WORK } from '@/lib/storeAgentWork'
import VirtualAssistant from '@/app/painel/VirtualAssistant'
import styles from './AgentChat.module.css'

// Os agentes da loja são a mesma Assistente com focos diferentes (o servidor
// recebe o `mode`). Aqui ficam os textos de cada um.
export const AGENTES = {
  vendas: {
    label: 'Agente de vendas',
    welcome: 'Vai fazer uma campanha ou tem cliente esperando resposta? Me conta o que aconteceu na loja que a gente prepara o próximo passo.',
    placeholder: 'Ex.: a cliente sumiu depois de perguntar o preço, o que eu mando?',
    suggestions: ['Como retomo uma conversa que esfriou?', 'O que eu falo quando a cliente acha caro?', 'Escreva uma mensagem de pós-venda'],
  },
  conteudo: {
    label: 'Conteúdo personalizado',
    welcome: 'O que você quer mostrar da sua loja hoje? A gente prepara o post, a legenda ou os Stories com o seu jeito de falar com as clientes.',
    placeholder: 'Ex.: adapta o post de hoje para a minha loja',
    suggestions: ['Adapta o post de hoje para a minha loja', 'Me dá um roteiro de Stories para esta semana', 'Escreve a legenda da campanha do mês'],
  },
  suporte: {
    label: 'Ajuda com o aplicativo',
    welcome: 'Me diz o que você quer fazer na Rotina. Eu te mostro onde tocar.',
    placeholder: 'Ex.: como eu lanço as vendas do dia?',
    suggestions: ['Como lanço as vendas do dia?', 'Onde vejo as aulas ao vivo?', 'Onde encontro meus cursos?', 'Como instalo o app no celular?'],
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

export function AgentChatPanel({ mode = 'vendas', context = '', initialPrompt = '', initialText = '', onNavigate, onOpenSupport }) {
  const agente = AGENTES[mode] || AGENTES.vendas
  return (
    <VirtualAssistant
      editorial
      mode={mode}
      context={context}
      initialPrompt={initialPrompt}
      initialText={initialText}
      loadHistory={false}
      welcome={agente.welcome}
      suggestions={initialPrompt ? [] : agente.suggestions}
      brief={initialPrompt ? undefined : STORE_AGENT_WORK[mode]?.brief}
      placeholder={agente.placeholder}
      cores={agenteCores}
      ouro={agenteOuro}
      ouroGrad={agenteOuroGrad}
      onNavigate={onNavigate}
      onOpenSupport={onOpenSupport || (() => { window.location.href = '/painel?secao=suporte' })}
    />
  )
}

const accessChecks = new Map()

async function verificarAcesso() {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return false
    if (!accessChecks.has(session.user.id)) {
      const check = fetch('/api/assistente', { headers: { Authorization: `Bearer ${session.access_token}` }, cache: 'no-store' })
        .then(response => response.ok).catch(() => false)
      accessChecks.set(session.user.id, check)
    }
    return accessChecks.get(session.user.id)
  } catch {
    return false
  }
}

export function useAgentAccess(prechecked) {
  const [liberado, setLiberado] = useState(false)
  useEffect(() => {
    if (typeof prechecked === 'boolean') return
    let ativo = true
    verificarAcesso().then(ok => { if (ativo) setLiberado(ok) })
    return () => { ativo = false }
  }, [prechecked])
  return typeof prechecked === 'boolean' ? prechecked : liberado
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
export function AskAgentButton({ mode = 'vendas', label, prompt, context = '', compact = false, style, enabled, primary = false, onNavigate, onOpenSupport }) {
  const liberado = useAgentAccess(enabled)
  const [aberto, setAberto] = useState(false)
  const dialogRef = useRef(null)
  const titleId = useId()

  useEffect(() => {
    if (!aberto) return
    const dialog = dialogRef.current
    dialog.showModal()
    return () => dialog.close()
  }, [aberto])

  if (!liberado) return null
  const agente = AGENTES[mode] || AGENTES.vendas
  return <>
    <button type="button" onClick={event => { event.stopPropagation(); setAberto(true) }}
      className={primary ? 'rotina-today-cta' : styles.trigger} data-compact={compact} style={style}>
      {label}
    </button>
    {aberto && <dialog ref={dialogRef} className={styles.dialog} aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); setAberto(false) }}
      onClick={event => { if (event.target === event.currentTarget) setAberto(false) }}>
      <div className={styles.panel}>
        <header><h2 id={titleId}>{agente.label}</h2><button type="button" aria-label="Fechar" onClick={() => setAberto(false)}>×</button></header>
        <AgentChatPanel mode={mode} context={context} initialPrompt={prompt}
          onNavigate={onNavigate ? (section, draft) => { setAberto(false); onNavigate(section, draft) } : undefined}
          onOpenSupport={onOpenSupport ? () => { setAberto(false); onOpenSupport() } : undefined} />
      </div>
    </dialog>}
  </>
}
