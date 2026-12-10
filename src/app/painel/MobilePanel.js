'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import AppIcon from '@/app/components/AppIcon'

const agents = [
  {
    id: 'agente-vendas',
    label: 'Agente de vendas',
    description: 'Atendimento, WhatsApp e fechamento',
    icon: 'comments',
    examples: [
      ['Como retomo uma conversa que esfriou?', 'Volte pelo que a cliente já mostrou interesse. Você pode dizer “Oi, Ana! Lembrei que você gostou daquele conjunto preto. Quer que eu te mande um vídeo dele no corpo?”'],
      ['O que eu falo quando a cliente acha caro?', 'Pergunte o que pesou para ela. Se for orçamento, mostre uma opção na faixa de preço dela e explique a diferença entre as duas peças.'],
    ],
  },
  {
    id: 'agente-conteudo',
    label: 'Conteúdo personalizado',
    description: 'Posts, legendas e roteiros para sua loja',
    icon: 'quickAssistant',
    examples: [
      ['O que eu posso postar hoje?', 'Mostre uma peça da sua loja em dois jeitos de usar. No último Story, pergunte qual look a cliente escolheria e chame quem responder para conversar.'],
      ['Me dá um roteiro curto para Stories', 'Mostre a peça de perto. Depois, mostre no corpo e fale do caimento. No último Story, diga quais tamanhos você tem e convide a chamar no WhatsApp.'],
    ],
  },
  {
    id: 'agente-suporte',
    label: 'Suporte de conteúdo',
    description: 'Dúvidas sobre aulas, materiais e campanhas',
    icon: 'support',
    examples: [
      ['Onde vejo as aulas do meu plano?', 'Abra Meus conteúdos e toque em Meus cursos. Ali aparecem as aulas dos cursos liberados para você.'],
      ['Como eu encontro o calendário?', 'Vá em Meus conteúdos e procure Calendário. Se ele estiver liberado no seu plano, você pode abrir o calendário do mês e conferir as ideias por data.'],
    ],
  },
]

const controls = {
  arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
  chevron: <path d="m9 6 6 6-6 6" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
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
        <figure className="rotina-mobile-portrait">
          <Image src="/suzana-autoridade.jpg" alt="Suzana Zatorre" fill sizes="(max-width: 419px) 48vw, 254px" loading="eager" />
          <figcaption>Suzana Zatorre</figcaption>
        </figure>
        <div className="rotina-mobile-intro">
          <p>Oi, {nome}.</p>
          <h1 id="rotina-mobile-title">O que você <span>quer fazer <em>hoje?</em></span></h1>
        </div>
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
        <button type="button" className="rotina-mobile-avatar" aria-label="Abrir menu do perfil" aria-haspopup="dialog" onClick={() => onSelect('menu')}>{nome.slice(0, 1).toUpperCase()}</button>
      </div>
    </header>
  )
}

export function MobilePanelNavigation({ secao, onSelect, rotinaLiberada, assistenteLiberado }) {
  const items = [
    { id: 'inicio', label: 'Hoje', icon: 'home' },
    ...(rotinaLiberada ? [{ id: 'rotina', label: 'Rotina', icon: 'routine' }] : []),
    ...(assistenteLiberado ? [{ id: 'agentes', label: 'Agentes', icon: 'quickAssistant' }] : []),
    { id: 'menu', label: 'Menu' },
  ]
  return (
    <nav className="rotina-mobile-nav" aria-label="Menu principal">
      {items.map(item => (
        <button type="button" key={item.id} aria-current={secao === item.id ? 'page' : undefined} onClick={() => onSelect(item.id)}>
          {item.id === 'menu' ? <Control name="menu" size={20} /> : <AppIcon name={item.icon} size={20} />}<span>{item.label}</span>
        </button>
      ))}
    </nav>
  )
}

function AgentPreview({ agent, onSelect }) {
  const [example, setExample] = useState(null)

  return (
    <div className="rotina-mobile-agent-detail">
      <div className="rotina-mobile-agent-intro">
        <span className="rotina-mobile-agent-icon"><AppIcon name={agent.icon} size={20} /></span>
        <div><strong>Conversa de exemplo</strong><p>Toque em uma pergunta para experimentar.</p></div>
      </div>
      <ul className="rotina-mobile-agent-questions">
        {agent.examples.map(([question, answer]) => (
          <li key={question}>
            <button type="button" aria-pressed={example?.question === question} onClick={() => setExample({ question, answer })}>
              <span>{question}</span><Control name="arrow" size={16} />
            </button>
          </li>
        ))}
      </ul>
      <div className="rotina-mobile-conversation" aria-live="polite">
        {example && <><p className="rotina-mobile-user-message">{example.question}</p><p className="rotina-mobile-agent-message">{example.answer}</p></>}
      </div>
      {agent.id === 'agente-suporte' && <button type="button" className="rotina-mobile-content-link" onClick={() => onSelect('conteudos')}>Ver meus conteúdos <Control name="arrow" size={16} /></button>}
    </div>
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
        {agent && <AgentPreview key={agent.id} agent={agent} onSelect={onSelect} />}
        {view === 'menu' && (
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
