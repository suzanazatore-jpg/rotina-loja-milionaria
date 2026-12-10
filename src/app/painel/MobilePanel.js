'use client'

import { useEffect, useRef } from 'react'
import AppIcon from '@/app/components/AppIcon'

const agents = [
  { id: 'agente-vendas', label: 'Agente de vendas', description: 'Atendimento, WhatsApp e fechamento', icon: 'comments' },
  { id: 'agente-conteudo', label: 'Conteúdo personalizado', description: 'Posts, legendas e roteiros para sua loja', icon: 'quickAssistant' },
  { id: 'agente-suporte', label: 'Suporte de conteúdo', description: 'Dúvidas sobre aulas, materiais e campanhas', icon: 'support' },
]

const controls = {
  arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
  chevron: <path d="m9 6 6 6-6 6" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
}

function Control({ name, size = 19 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{controls[name]}</svg>
}

function AgentList({ onSelect }) {
  return (
    <ul className="rotina-mobile-agent-list">
      {agents.map(agent => (
        <li key={agent.id}>
          <button type="button" className="rotina-mobile-agent" onClick={() => onSelect(agent.id)}>
            <span className="rotina-mobile-agent-icon" data-agent={agent.id}><AppIcon name={agent.icon} size={20} /></span>
            <span className="rotina-mobile-copy"><strong>{agent.label}</strong><small>{agent.description}</small></span>
            <Control name="chevron" size={16} />
          </button>
        </li>
      ))}
    </ul>
  )
}

export function MobilePanelHome({ nome, onSelect, rotinaLiberada, trafegoLiberado, metasLiberadas, assistenteLiberado, totalTarefas, tarefasFeitas }) {
  const atalhos = [
    ...(trafegoLiberado ? [{ id: 'trafego', title: 'Tráfego pago', detail: 'Relatório dos anúncios', icon: 'campaigns' }] : []),
    ...(metasLiberadas ? [{ id: 'vendas', title: 'Vendas e metas', detail: 'Números da loja', icon: 'goals' }] : []),
    { id: 'conteudos', title: 'Meus conteúdos', detail: 'Aulas e materiais', icon: 'content' },
  ]

  return (
    <div className="rotina-mobile-home">
      <section className="rotina-mobile-welcome" aria-labelledby="rotina-mobile-title">
        <p>Oi, {nome}.</p>
        <h1 id="rotina-mobile-title">O que você quer<br /><em>fazer hoje?</em></h1>
      </section>

      <section className="rotina-mobile-actions" aria-label="Ações do dia">
        {rotinaLiberada && (
          <button type="button" className="rotina-mobile-routine" onClick={() => onSelect('rotina')}>
            <span className="rotina-mobile-routine-icon"><AppIcon name="routine" size={23} /></span>
            <span className="rotina-mobile-copy">
              <strong>Ver minha rotina</strong>
              <small>{totalTarefas ? `${tarefasFeitas} de ${totalTarefas} tarefas feitas` : 'Acompanhe as tarefas de hoje'}</small>
              {totalTarefas > 0 && <progress value={tarefasFeitas} max={totalTarefas} aria-label="Progresso da rotina" />}
            </span>
            <span className="rotina-mobile-routine-arrow"><Control name="arrow" /></span>
          </button>
        )}
        <ul className="rotina-mobile-action-list">
          {atalhos.map(item => (
            <li key={item.id}>
              <button type="button" className="rotina-mobile-action" onClick={() => onSelect(item.id)}>
                <span className="rotina-mobile-action-icons"><AppIcon name={item.icon} size={20} /><Control name="chevron" size={15} /></span>
                <span className="rotina-mobile-copy"><strong>{item.title}</strong><small>{item.detail}</small></span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {assistenteLiberado && (
        <section className="rotina-mobile-agents" aria-labelledby="rotina-mobile-agents-title">
          <h2 id="rotina-mobile-agents-title">Agentes da loja</h2>
          <AgentList onSelect={onSelect} />
        </section>
      )}
    </div>
  )
}

export function MobilePanelHeader({ nome, tituloSecao, onSelect, children }) {
  return (
    <header className="rotina-mobile-header">
      <div className="rotina-mobile-brand"><span aria-hidden="true">SZ</span><strong>Rotina</strong>{tituloSecao !== 'Hoje' && tituloSecao && <small>{tituloSecao}</small>}</div>
      <div className="rotina-mobile-header-actions">
        {children}
        <button type="button" className="rotina-mobile-avatar" aria-label="Abrir menu do perfil" aria-haspopup="dialog" onClick={() => onSelect('mais')}>{nome.slice(0, 1).toUpperCase()}</button>
      </div>
    </header>
  )
}

export function MobilePanelNavigation({ secao, onSelect, rotinaLiberada, assistenteLiberado }) {
  const items = [
    { id: 'inicio', label: 'Hoje', icon: 'home' },
    ...(rotinaLiberada ? [{ id: 'rotina', label: 'Rotina', icon: 'routine' }] : []),
    ...(assistenteLiberado ? [{ id: 'agentes', label: 'Agentes', icon: 'quickAssistant' }] : []),
    { id: 'mais', label: 'Mais', icon: 'more' },
  ]
  return (
    <nav className="rotina-mobile-nav" aria-label="Menu principal">
      {items.map(item => (
        <button type="button" key={item.id} aria-current={secao === item.id ? 'page' : undefined} onClick={() => onSelect(item.id)}>
          <AppIcon name={item.icon} size={20} /><span>{item.label}</span>
        </button>
      ))}
    </nav>
  )
}

export function MobilePanelDrawer({ view, onClose, onSelect, onSignOut, menu }) {
  const dialogRef = useRef(null)
  const titleRef = useRef(null)
  const agent = agents.find(item => item.id === view)
  const title = agent?.label || (view === 'agentes' ? 'Agentes da loja' : 'Menu')

  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  useEffect(() => {
    titleRef.current?.focus()
  }, [view])

  return (
    <dialog
      ref={dialogRef}
      className="rotina-mobile-drawer"
      aria-labelledby="rotina-mobile-drawer-title"
      onCancel={event => { event.preventDefault(); onClose() }}
      onClick={event => { if (event.currentTarget === event.target) onClose() }}
    >
      <div className="rotina-mobile-drawer-body">
        <header>
          <h2 ref={titleRef} tabIndex={-1} id="rotina-mobile-drawer-title">{title}</h2>
          <button type="button" className="rotina-mobile-icon-button" aria-label="Fechar" onClick={onClose}><Control name="close" size={22} /></button>
        </header>
        {view === 'agentes' && <AgentList onSelect={onSelect} />}
        {agent && (
          <div className="rotina-mobile-agent-detail">
            <p>{agent.description}.</p>
            <p>Espaço reservado para o agente. Ele está em preparação.</p>
            {agent.id === 'agente-suporte' && <button type="button" onClick={() => onSelect('conteudos')}>Ver meus conteúdos <Control name="arrow" size={16} /></button>}
          </div>
        )}
        {view === 'mais' && (
          <nav aria-label="Seções do Rotina">
            {menu.map(item => (
              <button type="button" key={item.id} onClick={() => onSelect(item.id)}>
                <AppIcon name={item.icone} size={18} /><span>{item.label}</span><Control name="chevron" size={15} />
              </button>
            ))}
            <button type="button" onClick={onSignOut}><span>Sair</span></button>
          </nav>
        )}
      </div>
    </dialog>
  )
}
