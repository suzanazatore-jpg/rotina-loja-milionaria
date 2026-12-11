'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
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
  sair: <path d="M9 4H5v16h4m4-12 4 4-4 4m-3-4h10" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  claro: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></>,
  escuro: <path d="M20.9 13.3A9 9 0 0 1 10.7 3.1a9 9 0 1 0 10.2 10.2Z" />,
  automatico: <><rect x="6" y="2" width="12" height="20" rx="2.5" /><path d="M11 18h2" /></>,
  lucro: <><rect x="5" y="2.5" width="14" height="19" rx="2" /><path d="M8 7h8M8 12h1m6 0h1m-8 5h1m6 0h1" /></>,
}

function Control({ name, size = 19 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{controls[name]}</svg>
}

export function mobileAccessItems({
  trafegoLiberado,
  metasLiberadas,
  cursosLiberados,
  rotinaLiberada,
  precificacaoLiberada,
  campanhasLiberadas,
  calendarioLiberado,
  mentoriaLiberada,
  protocolos,
}) {
  return [
    ...(trafegoLiberado ? [{ id: 'trafego', title: 'Tráfego pago', detail: 'Seu relatório de anúncios', icon: 'campaigns' }] : []),
    ...(metasLiberadas ? [{ id: 'vendas', title: 'Vendas e metas', detail: 'Números da sua loja', icon: 'goals' }] : []),
    ...(cursosLiberados ? [{ id: 'cursos', title: 'Meus cursos', detail: 'Aulas do seu plano', icon: 'quickCourses' }] : []),
    { id: 'conteudos', title: 'Meus conteúdos', detail: 'Materiais disponíveis', icon: 'content' },
    ...(rotinaLiberada ? [{ id: 'rotina', title: 'Minha rotina', detail: 'Tarefas de hoje', icon: 'routine' }] : []),
    ...(precificacaoLiberada ? [{ id: 'precificacao', title: 'Calculadora de lucro', detail: 'Preço, custo e margem', icon: 'lucro' }] : []),
    ...(campanhasLiberadas ? [{ id: 'campanhas', title: 'Campanhas', detail: 'Ações para sua loja', icon: 'quickCampaigns' }] : []),
    ...(calendarioLiberado ? [{ id: 'calendario', title: 'Calendário', detail: 'Conteúdo do mês', icon: 'calendar' }] : []),
    ...(mentoriaLiberada ? [{ id: 'mentoria', title: 'Mentorias', detail: 'Encontros e gravações', icon: 'users' }] : []),
    { id: 'bonus', title: 'Bônus', detail: 'Materiais extras', icon: 'content' },
    ...protocolos.map(({ id, slug, title }) => ({ id: `protocolo-${id}`, title, detail: 'Seu protocolo', icon: 'routine', href: `/protocolo/${encodeURIComponent(slug)}` })),
  ]
}

function AccessControl({ item, onSelect, className, children }) {
  if (item.href) return <Link className={className} href={item.href} prefetch={false}>{children}</Link>

  return <button type="button" className={className} onClick={() => onSelect(item.id)}>{children}</button>
}

function AccessIcon({ icon }) {
  return icon === 'lucro' ? <Control name="lucro" size={20} /> : <AppIcon name={icon} size={20} />
}

const atalhosGestao = ['rotina', 'vendas', 'precificacao', 'trafego']

function AccessTiles({ items, onSelect, totalTarefas, tarefasFeitas }) {
  return (
    <section className="rotina-mobile-access" aria-labelledby="rotina-mobile-access-title">
      <header className="rotina-mobile-section-header">
        <h2 id="rotina-mobile-access-title">
          <span className="rotina-mobile-only">Seus acessos</span>
          <span className="rotina-desktop-only">Conteúdos do seu plano</span>
        </h2>
        <div className="rotina-mobile-access-controls">
          <button type="button" className="rotina-mobile-only" onClick={() => onSelect('acessos')}>Ver todos <Control name="chevron" size={14} /></button>
          <button type="button" className="rotina-desktop-only" onClick={() => onSelect('conteudos')}>Ver todos <Control name="chevron" size={14} /></button>
        </div>
      </header>
      <ul className="rotina-mobile-action-list" aria-label="Atalhos do plano">
        {items.map(item => (
          <li key={item.id} className={atalhosGestao.includes(item.id) || item.id === 'conteudos' ? 'rotina-mobile-only' : undefined}>
            <AccessControl item={item} className="rotina-mobile-action" onSelect={onSelect}>
              <span className="rotina-mobile-action-icon"><AccessIcon icon={item.icon} /></span>
              <span className="rotina-mobile-copy">
                <strong>{item.title}</strong>
                <small>{item.id === 'rotina' && totalTarefas > 0 ? `${tarefasFeitas} de ${totalTarefas} tarefas feitas` : item.detail}</small>
              </span>
              <Control name="chevron" size={15} />
            </AccessControl>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Avisos({ banners, carregando }) {
  const [index, setIndex] = useState(0)
  const total = banners.length
  const atual = Math.min(index, total - 1)
  const banner = banners[atual]
  const link = banner?.link?.trim()
  const linkValido = link && (/^https?:\/\//i.test(link) || /^\/(?![\/\\])/.test(link))

  return (
    <section className="rotina-mobile-notices" aria-label="Avisos">
      <header className="rotina-mobile-section-header rotina-desktop-notice-heading"><h2>Avisos</h2></header>
      <article className="rotina-mobile-notice" data-publicado={Boolean(banner)} aria-live="polite">
        {banner?.imagem ? (
          // Os avisos podem usar imagens hospedadas em vários domínios.
          // eslint-disable-next-line @next/next/no-img-element
          <img className="rotina-mobile-notice-image" src={banner.imagem} alt={banner.titulo ? '' : 'Imagem do aviso'} loading="lazy" />
        ) : <span className="rotina-mobile-notice-icon"><AppIcon name="broadcast" size={24} /></span>}
        <div className="rotina-mobile-notice-copy">
          <div className="rotina-mobile-notice-label">
            <span>Aviso</span>
            {total > 1 && <div className="rotina-mobile-notice-nav">
              <button type="button" aria-label="Aviso anterior" onClick={() => setIndex((atual - 1 + total) % total)}><Control name="chevron" size={16} /></button>
              <span>{atual + 1} de {total}</span>
              <button type="button" aria-label="Próximo aviso" onClick={() => setIndex((atual + 1) % total)}><Control name="chevron" size={16} /></button>
            </div>}
          </div>
          {!banner && <p>{carregando ? 'Buscando avisos…' : 'Sem avisos no momento.'}</p>}
          {banner?.titulo && <h3>{banner.titulo}</h3>}
          {banner?.texto && <p>{banner.texto}</p>}
        </div>
        {linkValido && <a aria-label={banner.titulo ? `Abrir aviso: ${banner.titulo}` : 'Abrir aviso'} href={link} target="_blank" rel="noopener noreferrer"><span>Abrir aviso</span><Control name="chevron" size={18} /></a>}
      </article>
    </section>
  )
}

function RoutineShortcut({ totalTarefas, tarefasFeitas, proximaTarefa, onSelect }) {
  return (
    <button className="rotina-mobile-routine" type="button" onClick={() => onSelect('rotina')}>
      <span className="rotina-mobile-routine-icon"><AppIcon name="routine" size={22} /></span>
      <span className="rotina-mobile-routine-copy">
        <strong>Ver minha rotina</strong>
        <small>{totalTarefas > 0 ? `${tarefasFeitas} de ${totalTarefas} tarefas feitas` : 'Confira as tarefas do dia'}</small>
        {totalTarefas > 0 && <progress aria-label="Progresso da rotina" value={tarefasFeitas} max={totalTarefas} />}
        {proximaTarefa && <span className="rotina-mobile-routine-next"><span>Próxima tarefa</span>{proximaTarefa}</span>}
      </span>
      <span className="rotina-mobile-routine-arrow"><Control name="arrow" size={19} /></span>
    </button>
  )
}

export function MobilePanelHome({ nome, onSelect, atalhos, banners, carregandoAvisos, assistenteLiberado, rotinaLiberada, totalTarefas, tarefasFeitas, proximaTarefa }) {
  return (
    <div className="rotina-mobile-home" data-rotina={rotinaLiberada}>
      <section className="rotina-mobile-welcome" aria-labelledby="rotina-mobile-title">
        <div className="rotina-mobile-intro">
          <p>Oi, {nome}.</p>
          <h1 id="rotina-mobile-title"><span>O que você</span>{' '}<span>quer fazer</span>{' '}<em>hoje?</em></h1>
        </div>
        <figure className="rotina-mobile-portrait">
          <div className="rotina-mobile-portrait-crop">
            <Image src="/suzana-autoridade.jpg" alt="Suzana Zatorre" fill sizes="(max-width: 350px) 185px, (max-width: 979px) 225px, 560px" loading="eager" />
          </div>
          <figcaption>Suzana Zatorre</figcaption>
        </figure>
      </section>
      {rotinaLiberada && <RoutineShortcut totalTarefas={totalTarefas} tarefasFeitas={tarefasFeitas} proximaTarefa={proximaTarefa} onSelect={onSelect} />}
      <AccessTiles items={atalhos} onSelect={onSelect} totalTarefas={totalTarefas} tarefasFeitas={tarefasFeitas} />
      <div className="rotina-mobile-home-side">
        {assistenteLiberado && (
          <section className="rotina-mobile-agents" aria-labelledby="rotina-mobile-agents-title">
            <header className="rotina-mobile-section-header"><h2 id="rotina-mobile-agents-title">Agentes da loja</h2></header>
            <ul className="rotina-mobile-agent-list">
              {agents.map(agent => <li key={agent.id}>
                <button className="rotina-mobile-agent" type="button" onClick={() => onSelect(agent.id)}>
                  <span className="rotina-mobile-agent-icon"><AppIcon name={agent.icon} size={19} /></span>
                  <span className="rotina-mobile-copy"><strong>{agent.label}</strong><small>{agent.description}</small></span>
                  <Control name="chevron" size={15} />
                </button>
              </li>)}
            </ul>
          </section>
        )}
        <Avisos banners={banners} carregando={carregandoAvisos} />
      </div>
    </div>
  )
}

const primeiroAcesso = { id: 'inicio', title: 'Hoje', icon: 'home' }
const conta = [
  { id: 'ajuda', title: 'Suporte', icon: 'support' },
  { id: 'dados', title: 'Meus dados', icon: 'profile' },
]
const escritorio = { id: 'escritorio', title: 'Meu escritório', icon: 'settings' }

export function PanelDesktopSidebar({ atalhos, secao, onSelect, onSignOut, isAdmin }) {
  const porId = new Map(atalhos.map(item => [item.id, item]))
  const biblioteca = ['cursos', 'mentoria', 'campanhas', 'calendario', 'bonus'].map(id => porId.get(id)).filter(Boolean)
  const todosMateriais = porId.get('conteudos')
  if (todosMateriais) biblioteca.push({ ...todosMateriais, title: 'Todos os materiais' })

  const grupos = [
    { titulo: 'Gestão da loja', items: [primeiroAcesso, ...atalhosGestao.map(id => porId.get(id)).filter(Boolean)] },
    { titulo: 'Aulas e materiais', items: biblioteca, recolhivel: true },
    { titulo: 'Conta', items: isAdmin ? [...conta, escritorio] : conta },
  ]
  const ativo = ['suporte', 'assistente'].includes(secao) ? 'ajuda' : secao === 'protocolo' ? 'cursos' : secao

  return (
    <aside className="rotina-desktop-sidebar">
      <div className="rotina-desktop-brand">
        <div className="rotina-mobile-brand"><span aria-hidden="true">SZ</span><strong>Rotina</strong></div>
        <small>Estratégia • Equipe • Resultados</small>
      </div>
      <nav aria-label="Menu principal">
        {grupos.map(({ titulo, items, recolhivel }) => {
          if (!items.length) return null
          const lista = <ul>{items.map(item => <li key={item.id}>
            <button type="button" aria-current={item.id === ativo ? 'page' : undefined} onClick={() => onSelect(item.id)}>
              <AccessIcon icon={item.icon} /><span>{item.title}</span>
            </button>
          </li>)}</ul>

          return <div className="rotina-desktop-nav-group" key={titulo}>
            {recolhivel ? (
              <details key={ativo} open={items.some(item => item.id === ativo)}>
                <summary>
                  <AppIcon name="content" size={17} />
                  <span>{titulo}</span>
                  <Control name="chevron" size={15} />
                </summary>
                {lista}
              </details>
            ) : <><p>{titulo}</p>{lista}</>}
          </div>
        })}
      </nav>
      <button type="button" className="rotina-desktop-signout" onClick={onSignOut}>
        <Control name="sair" size={20} /> Sair
      </button>
    </aside>
  )
}

export function MobilePanelHeader({ onSelect, tema, navegacao, children }) {
  return (
    <header className="rotina-mobile-header">
      <div className="rotina-mobile-brand"><span aria-hidden="true">SZ</span><strong>Rotina</strong></div>
      {navegacao}
      <div className="rotina-mobile-header-actions">
        {children}
        <button type="button" className="rotina-mobile-icon-button" aria-label="Aparência" aria-haspopup="dialog" onClick={() => onSelect('aparencia')}><Control name={tema} size={19} /></button>
      </div>
    </header>
  )
}

export function MobilePanelNavigation({ secao, onSelect, rotinaLiberada, precificacaoLiberada }) {
  const items = [
    { id: 'inicio', label: 'Hoje', icon: 'home' },
    ...(precificacaoLiberada ? [{ id: 'precificacao', label: 'Lucro', icon: 'lucro' }] : []),
    ...(rotinaLiberada ? [{ id: 'rotina', label: 'Rotina', icon: 'routine' }] : []),
    { id: 'menu', label: 'Menu' },
  ]
  const ativo = items.some(item => item.id === secao) ? secao : 'menu'
  return (
    <nav className="rotina-mobile-nav" aria-label="Menu principal">
      {items.map(item => (
        <button type="button" key={item.id} aria-current={ativo === item.id ? 'page' : undefined} onClick={() => onSelect(item.id)}>
          {item.id === 'menu' ? <Control name="menu" size={20} /> : <AccessIcon icon={item.icon} />}<span>{item.label}</span>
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

const temas = [
  { id: 'claro', label: 'Claro' },
  { id: 'escuro', label: 'Escuro' },
  { id: 'automatico', label: 'Automático', detail: 'Segue o tema do celular' },
]

function ThemeOptions({ tema, onThemeChange }) {
  return (
    <fieldset className="rotina-mobile-theme-options" aria-label="Tema do painel">
      {temas.map(item => <label key={item.id}>
        <Control name={item.id} size={20} />
        <span className="rotina-mobile-copy"><strong>{item.label}</strong>{item.detail && <small>{item.detail}</small>}</span>
        <input type="radio" name="tema-rotina" value={item.id} checked={tema === item.id} onChange={() => onThemeChange(item.id)} />
      </label>)}
    </fieldset>
  )
}

function AllAccess({ items, onSelect }) {
  return (
    <nav aria-label="Todos os acessos do plano">
      {items.map(item => <AccessControl key={item.id} item={item} onSelect={onSelect} className="rotina-mobile-menu-row">
        <AccessIcon icon={item.icon} /><span>{item.title}</span><Control name="chevron" size={15} />
      </AccessControl>)}
    </nav>
  )
}

export function MobilePanelDrawer({ view, onClose, onSelect, onSignOut, menu, atalhos, tema, onThemeChange }) {
  const dialogRef = useRef(null)
  const titleRef = useRef(null)
  const agent = agents.find(item => item.id === view)
  const title = agent?.label || { aparencia: 'Aparência', acessos: 'Todos os acessos', menu: 'Menu' }[view]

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
        {view === 'aparencia' && <ThemeOptions tema={tema} onThemeChange={onThemeChange} />}
        {view === 'acessos' && <AllAccess items={atalhos} onSelect={onSelect} />}
        {agent && <AgentPreview key={agent.id} agent={agent} onSelect={onSelect} />}
        {view === 'menu' && (
          <nav aria-label="Seções do Rotina">
            {menu.map(item => (
              <button type="button" key={item.id} onClick={() => onSelect(item.id)}>
                <AppIcon name={item.icone} size={18} /><span>{item.label}</span><Control name="chevron" size={15} />
              </button>
            ))}
            <button type="button" onClick={() => onSelect('aparencia')}><AppIcon name="settings" size={18} /><span>Aparência</span><Control name="chevron" size={15} /></button>
            <button type="button" onClick={onSignOut}><span>Sair</span></button>
          </nav>
        )}
      </div>
    </dialog>
  )
}
