'use client'
import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { BRAND_PATH, hasBrandAccess } from '@/lib/brandOnboarding'
import { DESAFIO_BONUS_PATH, DESAFIO_ESTOQUE_SLUG } from '@/lib/protocolRoutes'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import HomeDashboard from './HomeDashboard'
import { MobilePanelDrawer, MobilePanelHeader, MobilePanelNavigation, PanelDesktopSidebar, mobileAccessItems } from './MobilePanel'
import ProtocolAccess from './ProtocolAccess'
import { PanelEmpty, PanelSectionHeader } from './PanelSection'
import { painelCores, usePanelTheme } from './panel-theme'
import { registerContentAccess } from '@/lib/contentAccess'
import CampaignJourney from './CampaignJourney'
import InteractiveCalendar from './InteractiveCalendar'
import WeeklyRoutineCard from './WeeklyRoutineCard'
import RoutinePdfButton from '@/app/components/RoutinePdfButton'
import AppIcon from '@/app/components/AppIcon'
import NotificationCenter from '@/app/components/NotificationCenter'
import NotificationPreference from './NotificationPreference'
import { AGENTES } from '@/app/components/AgentChat'
import DockableTutorialVideo from '@/app/components/DockableTutorialVideo'
import { toEmbedUrl } from '@/lib/tutorialVideos'
import './premium.css'
import './mobile-panel.css'
import './panel-sections.css'

const CursosArea = dynamic(() => import('./CursosArea'), {
  loading: () => <SectionLoading label="Abrindo seus cursos..." />,
})
const SupportCenter = dynamic(() => import('./SupportCenter'), {
  loading: () => <SectionLoading label="Abrindo o suporte..." />,
})
const VirtualAssistant = dynamic(() => import('./VirtualAssistant'), {
  loading: () => <SectionLoading label="Abrindo o assistente..." />,
})
const SalesCenter = dynamic(() => import('./SalesCenter'), {
  loading: () => <SectionLoading label="Abrindo vendas e metas..." />,
})
const PricingCenter = dynamic(() => import('./PricingGate'), {
  loading: () => <SectionLoading label="Abrindo precificação e lucro..." />,
})

// ════════ NÚMERO DO WHATSAPP DO SUPORTE ════════
const WHATSAPP = '558499814124'

// ════════ E-MAIL DO ADMIN ════════
const ADMIN_EMAIL = 'suporte@suzanazatorre.com.br'

// Banners exibidos enquanto não houver conteúdo cadastrado no ADM.
const BANNERS_PADRAO = [
  { tag: '📣 Aviso', titulo: 'Bem-vinda à sua área exclusiva!', texto: 'Use este espaço para avisos e novidades.' },
  { tag: '🎁 Bônus', titulo: 'Novos materiais liberados', texto: 'Confira os conteúdos do mês na área de conteúdos.' },
  { tag: '🔥 Oferta', titulo: 'Mentoria mensal ao vivo', texto: 'Não perca a próxima mentoria gravada.' },
]

const PAINEL_SECOES = {
  conteudos: { titulo: 'Acesse seus materiais', descricao: 'Cursos, campanhas e calendários do seu plano.' },
  rotina: { titulo: 'Minha rotina', descricao: 'Escolha o dia e marque o que já fez na loja.' },
  precificacao: { titulo: 'Calculadora de lucro', descricao: 'Calcule o preço da peça e veja quanto sobra em cada venda.' },
  vendas: { titulo: 'Vendas e metas', descricao: 'Acompanhe o mês e registre as vendas da equipe.' },
  campanhas: { titulo: 'Campanhas de venda', descricao: 'Escolha o mês e acompanhe as ações da campanha.' },
  calendario: { titulo: 'Calendário de conteúdo', descricao: 'Abra o dia para ver o que postar e marcar o que já saiu.' },
  cursos: { titulo: 'Meus cursos', descricao: 'Retome uma aula ou escolha o que estudar.' },
  bonus: { titulo: 'Bônus do Desafio' },
  ajuda: { titulo: 'Ajuda com o aplicativo', descricao: 'Me diz o que você quer fazer na Rotina.' },
  suporte: { titulo: 'Falar com a equipe' },
  assistente: { titulo: 'Ajuda com o aplicativo' },
  dados: { titulo: 'Meus dados' },
  mais: { titulo: 'Conta e ferramentas' },
  acessos: { titulo: 'Seus acessos' },
}

const SECOES_POR_URL = ['inicio', 'rotina', 'vendas', 'conteudos', 'calendario', 'campanhas', 'precificacao', 'bonus', 'cursos', 'dados', 'ajuda', 'suporte', 'assistente']

// Rotina e Calculadora estão no menu principal: não precisam de "voltar".
const SECOES_COM_VOLTA = new Set(['campanhas', 'calendario', 'cursos', 'bonus', 'suporte', 'assistente'])


function SectionLoading({ label = 'Carregando...' }) {
  return (
    <div role="status" aria-live="polite" style={{ minHeight: '180px', display: 'grid', placeItems: 'center', padding: '28px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: '#D4AF37', fontSize: '13px', fontWeight: 800 }}>
        <span className="premium-loading-spinner" aria-hidden="true" />
        {label}
      </div>
    </div>
  )
}

// ════════ HELPERS DE MÊS (usados na seção Calendário) ════════
const NOMES_MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
const MESES_OCULTOS = new Set(['2026-03', '2026-06', '2026-07', '2026-08'])
const mesOculto = mesAno => MESES_OCULTOS.has(mesAno)

function mesAtualValor() {
  const hoje = new Date()
  return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`
}

function rotuloMesCurto(mesAno) {
  if (!mesAno) return ''
  const [ano, mes] = mesAno.split('-')
  return `${NOMES_MESES[parseInt(mes, 10) - 1].slice(0, 3)}/${ano.slice(2)}`
}

function rotuloMesCompleto(mesAno) {
  if (!mesAno) return ''
  const [ano, mes] = mesAno.split('-')
  return `${NOMES_MESES[parseInt(mes, 10) - 1]} de ${ano}`
}

// ════════ HELPERS DE SEMANA (usados na seção Rotina) ════════
function segundaFeiraAtual() {
  const hoje = new Date()
  const diaSemana = hoje.getDay() // 0=dom, 1=seg, ..., 6=sab
  // No domingo, já mostra a rotina da semana que está começando (a próxima segunda)
  const diff = diaSemana === 0 ? 1 : 1 - diaSemana
  const segunda = new Date(hoje)
  segunda.setDate(hoje.getDate() + diff)
  const ano = segunda.getFullYear()
  const mes = String(segunda.getMonth() + 1).padStart(2, '0')
  const dia = String(segunda.getDate()).padStart(2, '0')
  return `${ano}-${mes}-${dia}`
}

function rotuloSemana(semanaInicio) {
  if (!semanaInicio) return ''
  const [ano, mes, dia] = semanaInicio.split('-').map(Number)
  const inicio = new Date(ano, mes - 1, dia)
  const fim = new Date(inicio)
  fim.setDate(inicio.getDate() + 6)
  const fmt = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`
  return `Semana de ${fmt(inicio)} a ${fmt(fim)}`
}

function formatarDataConta(value, includeTime = false) {
  if (!value) return 'Não informado'
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value
  const date = new Date(normalized)
  if (Number.isNaN(date.getTime())) return 'Não informado'
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: includeTime ? 'short' : 'long',
    ...(includeTime ? { timeStyle: 'short' } : {}),
  }).format(date)
}

// ════════ HELPER: verifica se o acesso está liberado ════════
// Retorna { liberado: bool, motivo: 'expirado' | 'atrasado' | 'cancelado' | null }
function verificarAcesso(perfil) {
  if (!perfil) return { liberado: true, motivo: null } // sem dados ainda, não bloqueia

  const tipo = perfil.tipo_acesso

  if (tipo === 'assinatura') {
    if (perfil.status_assinatura === 'atrasado') return { liberado: false, motivo: 'atrasado' }
    if (['cancelado', 'reembolsado', 'reembolsada', 'refunded'].includes(perfil.status_assinatura)) return { liberado: false, motivo: 'cancelado' }
    return { liberado: true, motivo: null } // 'ativo' ou nulo (não bloqueia por padrão)
  }

  if (tipo === 'teste' || tipo === 'avista') {
    if (perfil.acesso_expira_em && new Date(perfil.acesso_expira_em) < new Date()) {
      return { liberado: false, motivo: 'expirado' }
    }
    return { liberado: true, motivo: null }
  }

  return { liberado: true, motivo: null }
}

export default function Painel() {
  const [usuario, setUsuario] = useState(null)
  const [carregando, setCarregando] = useState(true)
  const [secao, setSecao] = useState('inicio')
  const [vendasAbaInicial, setVendasAbaInicial] = useState('painel')
  const [tema, setTema] = useState(() => {
    if (typeof window === 'undefined') return 'claro'
    const salvo = window.localStorage.getItem('rotina-tema')
    return salvo === 'escuro' ? 'escuro' : 'claro'
  })
  const [aulaAberta, setAulaAberta] = useState(0)
  const [menuMobile, setMenuMobile] = useState(false)
  const [mobilePreview, setMobilePreview] = useState(false)
  const [agentDraft, setAgentDraft] = useState('')
  const [mobileDrawer, setMobileDrawer] = useState(null)
  const { preferencia: temaMobile, tema: temaResolvido, alterarTema: alterarTemaMobile } = usePanelTheme()
  const [bannerAtual, setBannerAtual] = useState(0)
  const [banners, setBanners] = useState([])
  const [termosPendentes, setTermosPendentes] = useState(null)
  const [confirmouTermos, setConfirmouTermos] = useState(false)
  const [aceitandoTermos, setAceitandoTermos] = useState(false)
  const [erroTermos, setErroTermos] = useState('')

  // Meus Dados
  const [nome, setNome] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [msgSalvo, setMsgSalvo] = useState('')
  const [dadosConta, setDadosConta] = useState({ planos: [], inicio_em: null, ultimo_acesso_em: null, expira_em: null })

  // Controle de acesso (novo)
  const [tipoAcesso, setTipoAcesso] = useState('rotina')
  const [acesso, setAcesso] = useState({ liberado: true, motivo: null })

  // Aulas (vindas do banco)
  const [aulas, setAulas] = useState([])
  const [cursosLiberados, setCursosLiberados] = useState(false)
  const [origemCursos, setOrigemCursos] = useState('conteudos')
  const [mentoriaLiberada, setMentoriaLiberada] = useState(false)
  const [assistenteLiberado, setAssistenteLiberado] = useState(false)
  const [metasLiberadas, setMetasLiberadas] = useState(false)
  const [precificacaoLiberada, setPrecificacaoLiberada] = useState(false)
  const [protocolos, setProtocolos] = useState([])
  const [conteudosLiberados, setConteudosLiberados] = useState([])
  const [trafegoLiberado,setTrafegoLiberado] = useState(false)
  // Calendário (vindo do banco)
  const [calendario, setCalendario] = useState([])
  const [pdfsCalendario, setPdfsCalendario] = useState([])
  const [acoesCalendario, setAcoesCalendario] = useState([])
  const [mesSelecionado, setMesSelecionado] = useState(mesAtualValor())
  // Campanhas (vindo do banco)
  const [campanhas, setCampanhas] = useState([])
  const [mesSelecionadoCamp, setMesSelecionadoCamp] = useState(mesAtualValor())
  // Última rotina publicada, executada novamente a cada semana.
  const [rotinaSemanal, setRotinaSemanal] = useState(null)
  const [videosExplicativos, setVideosExplicativos] = useState({})
  const [conteudosCarregando, setConteudosCarregando] = useState(true)

  const router = useRouter()
  const desafioLiberado = protocolos.some(item => item.slug === DESAFIO_ESTOQUE_SLUG)

  useEffect(() => {
    if (!carregando && secao === 'bonus' && desafioLiberado) router.replace(DESAFIO_BONUS_PATH)
  }, [carregando, desafioLiberado, router, secao])

  useEffect(() => {
    const destino = new URLSearchParams(window.location.search).get('secao')
    if (destino === 'instalacao-app') { window.location.replace('/admin/app-instalacao'); return }
    const timer = window.setTimeout(() => {
      if (SECOES_POR_URL.includes(destino)) setSecao(destino)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [])

  // Mantém o endereço igual à tela aberta: atualizar a página ou voltar no navegador não perde a seção.
  useEffect(() => {
    const url = new URL(window.location.href)
    const atual = url.searchParams.get('secao')
    const desejado = secao === 'inicio' || !SECOES_POR_URL.includes(secao) ? null : secao
    if (atual === desejado) return
    if (desejado) url.searchParams.set('secao', desejado)
    else url.searchParams.delete('secao')
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
  }, [secao])

  function alterarTema(novoTema) {
    setTema(novoTema)
    window.localStorage.setItem('rotina-tema', novoTema)
  }

  const temaPainel = mobilePreview ? temaResolvido : tema
  const cores = mobilePreview
    ? painelCores
    : temaPainel === 'escuro'
    ? { bg: '#0A0A0A', card: '#111111', card2: '#1A1A1A', borda: '#2A2A2A', tx: '#FFFFFF', tx2: '#888888', tx3: '#555555' }
    : { bg: '#F7F6F2', card: '#FFFFFF', card2: '#F0EFEA', borda: '#E2E0D8', tx: '#1A1A18', tx2: '#6A6A62', tx3: '#A0A098' }
  const temAcessoPremium = ['implementacao', 'mentoria'].includes(tipoAcesso)
  const ouro = mobilePreview ? 'var(--mobile-accent)' : '#D4AF37'
  const ouroGrad = mobilePreview ? 'var(--mobile-fill)' : 'linear-gradient(135deg, #D4AF37, #F5D76E)'
  const bannersLegados = banners.length ? banners : BANNERS_PADRAO
  const totalBannersLegados = bannersLegados.length

  // Faz duas cargas consolidadas: primeiro o indispensável, depois os conteúdos.
  // Assim a sessão é validada uma vez por etapa e o painel evita várias chamadas repetidas.
  useEffect(() => {
    let cancelado = false
    let timerSecundario

    async function fetchJson(url, headers) {
      const resposta = await fetch(url, { headers })
      const dados = await resposta.json()
      return { ok: resposta.ok, dados }
    }

    async function carregarSecundarios(session) {
      const headers = { Authorization: `Bearer ${session.access_token}` }

      try {
        const { ok, dados } = await fetchJson(
          `/api/painel-bootstrap?scope=content&semana_inicio=${segundaFeiraAtual()}`,
          headers,
        )
        if (cancelado || !ok) return

        const calData = (dados.calendarios || []).filter(item => !mesOculto(item.mes_ano))
        const actionData = (dados.acoes_calendario || []).filter(item => !mesOculto(item.planning_month || String(item.action_date).slice(0, 7)))
        const pdfData = (dados.pdfs_calendario || []).filter(item => !mesOculto(item.mes_ano))
        setCalendario(calData)
        setPdfsCalendario(pdfData)
        setAcoesCalendario(actionData)
        const mesesCalendario = [...new Set([
          ...calData.map(item => item.mes_ano),
          ...pdfData.map(item => item.mes_ano),
          ...actionData.map(item => item.planning_month || String(item.action_date).slice(0, 7)),
        ])].filter(Boolean).sort().reverse()
        setMesSelecionado(atual => mesesCalendario.includes(atual) ? atual : (mesesCalendario.includes(mesAtualValor()) ? mesAtualValor() : mesesCalendario[0] || mesAtualValor()))

        const campData = (dados.campanhas || []).filter(item => !mesOculto(item.mes_ano))
        setCampanhas(campData)
        const campanhasTemMesAtual = campData.some(c => c.mes_ano === mesAtualValor())
        if (!campanhasTemMesAtual && campData.length > 0) setMesSelecionadoCamp(campData[0].mes_ano)

        setRotinaSemanal(dados.rotina || null)
        setVideosExplicativos(Object.fromEntries((dados.tutorial_videos || []).map(item => [item.module_key, item])))
        setBanners((dados.banners || []).map(item => ({
          id: item.id,
          tag: item.tag,
          titulo: item.title,
          texto: item.body,
          imagem: item.image_url,
          link: item.link_url,
        })))
      } finally {
        if (!cancelado) setConteudosCarregando(false)
      }
    }

    async function init() {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session) { router.push('/login'); return }
        if (cancelado) return

        setUsuario(session.user)
        const headers = { Authorization: `Bearer ${session.access_token}` }

        const { ok, dados } = await fetchJson('/api/painel-bootstrap?scope=critical', headers)
        if (!ok) throw new Error(dados.error || 'Não foi possível carregar o painel.')
        if (cancelado) return

        if (dados.termos?.termos?.is_required && !dados.termos.aceito) {
          setTermosPendentes(dados.termos.termos)
        }

        if (dados.perfil) {
          const perfil = dados.perfil
          setNome(perfil.nome || '')
          setWhatsapp(perfil.whatsapp || '')
          setTipoAcesso(perfil.tipo_acesso || 'rotina')
          if (session.user.email !== ADMIN_EMAIL) setAcesso(verificarAcesso(perfil))
        }

        const preview = dados.acessos?.mobile_visual_preview === true
        setMobilePreview(preview)
        if (preview) {
          const destino = new URLSearchParams(window.location.search).get('secao')
          if (['dados', 'ajuda', 'cursos'].includes(destino)) setSecao(destino)
        }
        setMentoriaLiberada(dados.mentoria?.liberado === true)
        setAulas(dados.mentoria?.aulas || [])
        setCursosLiberados(dados.acessos?.has_courses === true)
        setAssistenteLiberado(dados.acessos?.assistant === true)
        setMetasLiberadas(dados.acessos?.team_goals === true)
        setPrecificacaoLiberada(dados.acessos?.pricing === true)
        setTrafegoLiberado(dados.acessos?.traffic === true)
        setProtocolos(dados.acessos?.protocols || [])
        setConteudosLiberados(dados.acessos?.contents || [])
        setDadosConta(dados.conta || { planos: [], inicio_em: null, ultimo_acesso_em: null, expira_em: null })

        setCarregando(false)
        timerSecundario = window.setTimeout(() => {
          void carregarSecundarios(session)
        }, 0)
      } catch {
        if (!cancelado) router.push('/login')
      }
    }

    void init()
    return () => {
      cancelado = true
      if (timerSecundario) window.clearTimeout(timerSecundario)
    }
  }, [router])

  // Depois que a tela principal aparece, baixa os módulos mais usados em tempo ocioso.
  // O primeiro toque em Cursos ou Vendas deixa de esperar o download do componente.
  useEffect(() => {
    if (carregando) return undefined

    const preload = () => {
      if (mentoriaLiberada) router.prefetch('/mentoria')
      void Promise.allSettled([
        import('./CursosArea'),
        import('./SalesCenter'),
        import('./SupportCenter'),
        import('./PricingCenter'),
        import('./VirtualAssistant'),
      ])
    }

    if ('requestIdleCallback' in window) {
      const idleId = window.requestIdleCallback(preload, { timeout: 1800 })
      return () => window.cancelIdleCallback(idleId)
    }

    const timer = window.setTimeout(preload, 600)
    return () => window.clearTimeout(timer)
  }, [carregando, mentoriaLiberada, router])

  useEffect(() => {
    if (carregando || !usuario?.id) return
    const titles = {
      inicio: 'Hoje', rotina: 'Rotina', vendas: 'Vendas e Metas', conteudos: 'Conteúdos',
      calendario: 'Calendário de Postagens', campanhas: 'Campanhas', precificacao: 'Precificação e Lucro',
      cursos: 'Meus Cursos', mentoria: 'Mentorias', dados: 'Meus Dados', ajuda: 'Suporte', assistente: 'Assistente',
    }
    void registerContentAccess({
      event_type: secao === 'inicio' ? 'app_open' : 'section_open',
      content_type: secao === 'inicio' ? 'app' : 'section',
      content_id: secao,
      content_title: titles[secao] || secao,
    })
  }, [carregando, secao, usuario?.id])

  // Carrossel automático
  useEffect(() => {
    if (mobilePreview || totalBannersLegados < 2) return undefined
    const t = setInterval(() => setBannerAtual(b => (b + 1) % totalBannersLegados), 4000)
    return () => clearInterval(t)
  }, [mobilePreview, totalBannersLegados])

  useEffect(() => {
    if (mobilePreview) window.scrollTo({ top: 0, behavior: 'instant' })
  }, [mobilePreview, secao])

  async function sair() {
    await supabase.auth.signOut()
    router.push('/login')
  }

  async function aceitarTermos() {
    if (!termosPendentes || !confirmouTermos) return
    setAceitandoTermos(true); setErroTermos('')
    const { data: { session } } = await supabase.auth.getSession()
    try {
      const resposta = await fetch('/api/termos', {
        method: 'POST', headers: { Authorization: `Bearer ${session?.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ terms_id: termosPendentes.id }),
      })
      const dados = await resposta.json()
      if (!resposta.ok) throw new Error(dados.error || 'Não foi possível registrar o aceite.')
      setTermosPendentes(null)
    } catch (error) { setErroTermos(error.message) }
    setAceitandoTermos(false)
  }

  async function salvarDados() {
    if (!usuario) return
    setSalvando(true); setMsgSalvo('')
    try {
      const { error } = await supabase.from('perfis').upsert({
        id: usuario.id, nome, whatsapp, email: usuario.email
      })
      if (error) throw error
      setMsgSalvo('✓ Dados salvos com sucesso!')
    } catch (e) {
      setMsgSalvo('⚠ Erro ao salvar. Confira se a tabela "perfis" existe no Supabase.')
    }
    setSalvando(false)
    setTimeout(() => setMsgSalvo(''), 4000)
  }

  // Baixa o PDF forçando o download (em vez de só abrir)
  async function baixarPdf(item) {
    try {
      const resposta = await fetch(item.arquivo_url)
      const blob = await resposta.blob()
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = item.arquivo_nome || `${item.titulo || 'calendario'}.pdf`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      window.URL.revokeObjectURL(url)
    } catch (e) {
      // Se der erro (ex: CORS), abre em nova aba como alternativa
      window.open(item.arquivo_url, '_blank')
    }
  }

  const hora = new Date().getHours()
  const saudacao = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite'
  const nomeExibe = nome
    ? nome.split(' ')[0]
    : (usuario?.email ? usuario.email.split('@')[0].charAt(0).toUpperCase() + usuario.email.split('@')[0].slice(1) : 'Aluna')

  // É admin? (mostra o botão de escritório só pra ela)
  const isAdmin = usuario?.email === ADMIN_EMAIL

  const rotinaLiberada = conteudosLiberados.includes('routine')
  const campanhasLiberadas = conteudosLiberados.includes('campaigns')
  const calendarioLiberado = conteudosLiberados.includes('calendar')
  // Minha marca: cadastro da voz da loja, usada pelo agente de Conteúdo personalizado.
  const minhaMarcaLiberada = hasBrandAccess(conteudosLiberados)

  const atalhosMobile = mobilePreview ? mobileAccessItems({
    trafegoLiberado,
    metasLiberadas,
    cursosLiberados,
    rotinaLiberada,
    precificacaoLiberada,
    campanhasLiberadas,
    calendarioLiberado,
    mentoriaLiberada,
    protocolos,
  }) : []

  // Mesmos nomes do menu lateral do computador.
  const menu = [
    { id: 'inicio', icone: 'home', label: 'Hoje' },
    ...(rotinaLiberada ? [{ id: 'rotina', icone: 'routine', label: 'Minha rotina' }] : []),
    ...(metasLiberadas ? [{ id: 'vendas', icone: 'goals', label: 'Vendas e metas' }] : []),
    ...(precificacaoLiberada ? [{ id: 'precificacao', icone: 'content', label: 'Calculadora de lucro' }] : []),
    ...(trafegoLiberado ? [{ id: 'trafego', icone: 'campaigns', label: 'Tráfego pago' }] : []),
    { id: 'conteudos', icone: 'content', label: 'Aulas e materiais' },
    ...(minhaMarcaLiberada ? [{ id: 'minha-marca', icone: 'content', label: 'Minha marca' }] : []),
    { id: 'ajuda', icone: 'support', label: 'Ajuda' },
    { id: 'dados', icone: 'profile', label: 'Meus dados' },
  ]

  const menuMobileItens = [
    { id: 'inicio', icone: 'home', label: 'Hoje' },
    { id: 'conteudos', icone: 'content', label: 'Conteúdos' },
    { id: 'ajuda', icone: 'support', label: 'Ajuda' },
    { id: 'dados', icone: 'profile', label: 'Meus Dados' },
  ]

  const menuMobileDrawer = [
    { id: 'inicio', icone: 'home', label: 'Hoje' },
    ...(metasLiberadas ? [{ id: 'vendas', icone: 'goals', label: 'Vendas e Metas' }] : []),
    ...(rotinaLiberada ? [{ id: 'rotina', icone: 'routine', label: 'Rotina' }] : []),
    { id: 'conteudos', icone: 'content', label: 'Conteúdos' },
    { id: 'dados', icone: 'profile', label: 'Meus Dados' },
    { id: 'mais', icone: 'more', label: 'Mais' },
  ]

  if (carregando) {
    return (
      <div style={{ minHeight: '100vh', background: '#0A0A0A', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ color: '#888', fontSize: '15px' }}>Carregando...</p>
      </div>
    )
  }

  if (termosPendentes) {
    return <div style={{ minHeight: '100vh', background: '#0A0A0A', color: '#FFF', display: 'grid', placeItems: 'center', padding: '20px', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }}>
      <section style={{ width: '100%', maxWidth: '680px', background: '#111', border: '1px solid #34302A', borderRadius: '18px', overflow: 'hidden', boxShadow: '0 24px 80px rgba(0,0,0,.5)' }}>
        <header style={{ padding: '20px 22px 15px', borderBottom: '1px solid #2A2A2A' }}><p style={{ color: ouro, fontSize: '10px', fontWeight: 800, letterSpacing: '.12em', margin: '0 0 5px' }}>ROTINA DA LOJA MILIONÁRIA</p><h1 style={{ fontSize: '21px', margin: 0 }}>Termos de Uso</h1><p style={{ color: '#888', fontSize: '13px', margin: '5px 0 0' }}>Leia para continuar. Versão {termosPendentes.version}.</p></header>
        <div style={{ margin: '18px 22px', maxHeight: '48vh', overflowY: 'auto', whiteSpace: 'pre-wrap', background: '#0A0A0A', border: '1px solid #2A2A2A', borderRadius: '10px', padding: '17px', color: '#CCC', fontSize: '13px', lineHeight: 1.65 }}>{termosPendentes.content}</div>
        <footer style={{ padding: '0 22px 20px' }}>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', color: '#DDD', fontSize: '13px', cursor: 'pointer', marginBottom: '15px' }}><input type="checkbox" checked={confirmouTermos} onChange={e => setConfirmouTermos(e.target.checked)} style={{ marginTop: '2px' }} /> Li e aceito os Termos de Uso da plataforma.</label>
          {erroTermos && <p style={{ color: '#FF7777', fontSize: '12px' }}>{erroTermos}</p>}
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px' }}><button onClick={sair} style={{ background: 'transparent', color: '#888', border: '1px solid #333', borderRadius: '8px', padding: '10px 16px', cursor: 'pointer' }}>Sair</button><button onClick={aceitarTermos} disabled={!confirmouTermos || aceitandoTermos} style={{ background: confirmouTermos ? ouroGrad : '#292929', color: confirmouTermos ? '#090909' : '#666', border: 0, borderRadius: '8px', padding: '11px 18px', fontWeight: 900, cursor: confirmouTermos ? 'pointer' : 'not-allowed' }}>{aceitandoTermos ? 'Registrando...' : 'Aceitar e continuar'}</button></div>
        </footer>
      </section>
    </div>
  }

  // ── Bloqueio de acesso (teste expirado / à vista expirado / assinatura atrasada ou cancelada) ──
  if (!acesso.liberado) {
    const ouroGradLocal = 'linear-gradient(135deg, #D4AF37, #F5D76E)'
    const textos = {
      expirado: { titulo: 'Seu acesso expirou', texto: 'O período do seu plano chegou ao fim. Fale com o suporte para renovar e continuar aproveitando a Rotina da Loja Milionária.' },
      atrasado: { titulo: 'Pagamento pendente', texto: 'Identificamos um atraso no pagamento da sua assinatura. Regularize para voltar a ter acesso completo.' },
      cancelado: { titulo: 'Assinatura cancelada', texto: 'Sua assinatura foi cancelada. Para reativar o acesso, fale com o suporte ou assine novamente.' },
    }
    const info = textos[acesso.motivo] || textos.expirado
    return (
      <div style={{ minHeight: '100vh', background: '#0A0A0A', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px', textAlign: 'center' }}>
        <div style={{ fontSize: '48px', marginBottom: '14px' }}>🔒</div>
        <h1 style={{ color: '#FFF', fontSize: '20px', margin: '0 0 8px' }}>{info.titulo}</h1>
        <p style={{ color: '#888', fontSize: '14px', margin: '0 0 22px', maxWidth: '320px', lineHeight: 1.5 }}>{info.texto}</p>
        <a
          href={`https://api.whatsapp.com/send?phone=${WHATSAPP}&text=Quero%20renovar%20meu%20acesso`}
          target="_blank"
          rel="noopener noreferrer"
          style={{ background: ouroGradLocal, color: '#0A0A0A', borderRadius: '8px', padding: '12px 22px', fontSize: '14px', fontWeight: 800, textDecoration: 'none', marginBottom: '12px' }}
        >
          💬 Falar com o suporte no WhatsApp
        </a>
        <button onClick={sair} style={{ background: 'transparent', color: '#888', border: '1px solid #2A2A2A', borderRadius: '8px', padding: '10px 20px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>Sair</button>
      </div>
    )
  }

  function irPara(id, draft) {
    setMobileDrawer(null)
    if (id === 'trafego') { if (trafegoLiberado) router.push('/trafego'); setMenuMobile(false); return }
    if ((id === 'rotina' && !rotinaLiberada) || (id === 'campanhas' && !campanhasLiberadas) || (id === 'calendario' && !calendarioLiberado)) { setSecao('conteudos'); setMenuMobile(false); return }
    if (id === 'minha-marca') { router.push(BRAND_PATH); return }
    if (id === 'calculadora') { router.push('/calculadora'); return }
    if (id === 'markup') { router.push('/markup'); return }
    if (id === 'mentoria') { router.push('/mentoria'); return }
    if (id === 'cursos') setOrigemCursos(secao === 'inicio' ? 'inicio' : 'conteudos')
    if (id === 'assistente' || id === 'agente-suporte') { setSecao('ajuda'); setMenuMobile(false); return }
    if ((id === 'agente-vendas' || id === 'agente-conteudo') && assistenteLiberado) { setAgentDraft(draft || ''); setMobileDrawer(id); return }
    if (['vendas', 'lancar-venda', 'configurar-meta', 'equipe-vendas'].includes(id) && !metasLiberadas) { setSecao('metas-bloqueadas'); setMenuMobile(false); return }
    if (id === 'precificacao' && !precificacaoLiberada) { setSecao('precificacao-bloqueada'); setMenuMobile(false); return }
    if (['lancar-venda', 'configurar-meta', 'equipe-vendas'].includes(id)) { setVendasAbaInicial(id === 'lancar-venda' ? 'lancar' : id === 'equipe-vendas' ? 'equipe' : 'meta'); setSecao('vendas'); setMenuMobile(false); return }
    if (id === 'vendas') setVendasAbaInicial('painel')
    setSecao(id)
    setMenuMobile(false)
  }

  function abrirNoMobile(id, draft) {
    if (['menu', 'aparencia', 'acessos'].includes(id)) { setMobileDrawer(id); return }
    if (id === 'escritorio' && isAdmin) { setMobileDrawer(null); router.push('/admin'); return }
    irPara(id, draft)
  }

  const tituloSecao = [...menu, ...menuMobileDrawer].find(m => m.id === secao)?.label || (secao === 'bonus' ? 'Bônus' : secao === 'dados' ? 'Meus Dados' : secao === 'precificacao' ? 'Precificação e Lucro' : '')

  const secaoEditorial = mobilePreview ? PAINEL_SECOES[secao] : null
  const videoDaRotina = secao === 'rotina' && toEmbedUrl(videosExplicativos.routine?.video_url)
    ? <VideoExplicativo editorial={mobilePreview} cores={cores} ouro={ouro} titulo={videosExplicativos.routine?.title || 'Como executar a rotina da loja'} videoUrl={videosExplicativos.routine?.video_url} coverUrl={videosExplicativos.routine?.cover_image_url} />
    : null
  const videoDaCalculadora = secao === 'precificacao' && toEmbedUrl(videosExplicativos.pricing?.video_url)
    ? <VideoExplicativo editorial={mobilePreview} cores={cores} ouro={ouro} titulo={videosExplicativos.pricing?.title || 'Como usar a calculadora de precificação'} videoUrl={videosExplicativos.pricing?.video_url} coverUrl={videosExplicativos.pricing?.cover_image_url} />
    : null
  const videoDaCampanha = secao === 'campanhas' && toEmbedUrl(videosExplicativos.campaigns?.video_url)
    ? <VideoExplicativo editorial={mobilePreview} cores={cores} ouro={ouro} titulo={videosExplicativos.campaigns?.title || 'Como usar a campanha do mês'} videoUrl={videosExplicativos.campaigns?.video_url} coverUrl={videosExplicativos.campaigns?.cover_image_url} />
    : null
  const videoDoCalendario = secao === 'calendario' && toEmbedUrl(videosExplicativos.calendar?.video_url)
    ? <VideoExplicativo editorial={mobilePreview} cores={cores} ouro={ouro} titulo={videosExplicativos.calendar?.title || 'Como usar o calendário de postagens'} videoUrl={videosExplicativos.calendar?.video_url} coverUrl={videosExplicativos.calendar?.cover_image_url} />
    : null
  const campanhaAtiva = campanhas.find(item => item.mes_ano === mesSelecionadoCamp) || campanhas[0]
  function voltarSecao() {
    if (secao === 'cursos') return irPara(origemCursos)
    if (secao === 'suporte' || secao === 'assistente') return irPara('ajuda')
    irPara('conteudos')
  }

  return (
    <div className={`premium-painel tema-${temaPainel}${mobilePreview ? ' rotina-mobile-visual' : ''}`} style={{ display: 'flex', minHeight: '100vh', background: cores.bg, color: cores.tx, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', transition: 'background .2s, color .2s' }}>

      {mobilePreview ? <PanelDesktopSidebar atalhos={atalhosMobile} secao={secao} onSelect={abrirNoMobile} onSignOut={sair} isAdmin={isAdmin} minhaMarca={minhaMarcaLiberada} />
        : <NotificationCenter cores={cores} ouro={ouro} onNavigate={irPara} />}

      {/* ═══════ SIDEBAR (desktop) ═══════ */}
      {!mobilePreview && <aside className="sidebar-desktop" style={{ width: '230px', minWidth: '230px', background: cores.card, borderRight: `1px solid ${cores.borda}`, display: 'flex', flexDirection: 'column', position: 'sticky', top: 0, height: '100vh' }}>
        <div style={{ padding: '20px 18px', borderBottom: `1px solid ${cores.borda}` }}>
          <p style={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.12em', color: ouro, textTransform: 'uppercase', margin: 0 }}>Rotina da Loja</p>
          <p style={{ fontSize: '16px', fontWeight: 800, color: cores.tx, margin: '2px 0 0' }}>Milionária 👑</p>
        </div>
        <nav style={{ flex: 1, padding: '10px 0', overflowY: 'auto' }}>
          {menu.map(item => (
            <div key={item.id} onClick={() => irPara(item.id)} style={{
              display: 'flex', alignItems: 'center', gap: '11px', padding: '12px 18px', cursor: 'pointer', fontSize: '14px',
              color: secao === item.id ? ouro : cores.tx2,
              background: secao === item.id ? (tema === 'escuro' ? '#1A1A1A' : '#F0EFEA') : 'transparent',
              borderLeft: secao === item.id ? `3px solid ${ouro}` : '3px solid transparent',
              fontWeight: secao === item.id ? 700 : 500,
            }}>
              <AppIcon name={item.icone} size={18} /> {item.label}
            </div>
          ))}
        </nav>
        <div style={{ padding: '14px 16px', borderTop: `1px solid ${cores.borda}` }}>
          {isAdmin && (
            <button onClick={() => router.push('/admin')} style={{ width: '100%', padding: '10px', marginBottom: '8px', background: ouroGrad, color: '#0A0A0A', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 800, cursor: 'pointer' }}>⚙️ Meu Escritório</button>
          )}
          <button onClick={sair} style={{ width: '100%', padding: '10px', background: 'transparent', color: ouro, border: `1px solid ${ouro}`, borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>Sair</button>
        </div>
      </aside>}

      {/* ═══════ COLUNA PRINCIPAL ═══════ */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>

        {mobilePreview ? (
          <MobilePanelHeader
            onSelect={abrirNoMobile}
            tema={temaPainel}
            navegacao={<MobilePanelNavigation secao={mobileDrawer === 'menu' ? 'menu' : secao} onSelect={abrirNoMobile} rotinaLiberada={rotinaLiberada} precificacaoLiberada={precificacaoLiberada} metasLiberadas={metasLiberadas} />}
          >
            <NotificationCenter cores={cores} ouro={ouro} onNavigate={irPara} />
          </MobilePanelHeader>
        ) : <header className={secao === 'inicio' ? 'topbar-hide-mobile' : ''} style={{ background: cores.card, borderBottom: `1px solid ${cores.borda}`, padding: '13px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'sticky', top: 0, zIndex: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <button onClick={() => setMenuMobile(true)} className="menu-mobile-btn" style={{ display: 'none', background: 'transparent', border: 'none', color: cores.tx, fontSize: '22px', cursor: 'pointer' }}>☰</button>
            <div>
              <p style={{ fontSize: '15px', fontWeight: 800, color: cores.tx, margin: 0 }}>Rotina da Loja Milionária 👑</p>
              <p style={{ fontSize: '11px', color: cores.tx3, margin: 0 }}>{tituloSecao}</p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '4px' }}>
            <button onClick={() => alterarTema('claro')} style={{ background: tema === 'claro' ? ouro : 'transparent', border: `1px solid ${cores.borda}`, borderRadius: '7px', padding: '6px 9px', cursor: 'pointer', fontSize: '13px' }}>☀</button>
            <button onClick={() => alterarTema('escuro')} style={{ background: tema === 'escuro' ? ouro : 'transparent', border: `1px solid ${cores.borda}`, borderRadius: '7px', padding: '6px 9px', cursor: 'pointer', fontSize: '13px' }}>☾</button>
          </div>
        </header>}

        <main className={mobilePreview ? 'rotina-panel-main' : undefined} style={{ flex: 1, overflowY: 'auto', paddingBottom: '80px' }}>

          {/* ─── INÍCIO ─── */}
          {secao === 'inicio' && (
            <HomeDashboard
              mobilePreview={mobilePreview}
              onMobileSelect={abrirNoMobile}
              atalhosMobile={atalhosMobile}
              conteudosCarregando={conteudosCarregando}
              rotinaLiberada={rotinaLiberada}
              campanhasLiberadas={campanhasLiberadas}
              calendarioLiberado={calendarioLiberado}
              protocols={protocolos}
              userId={usuario?.id}
              nome={nomeExibe}
              saudacao={saudacao}
              banners={mobilePreview ? banners : bannersLegados}
              bannerAtual={bannerAtual}
              setBannerAtual={setBannerAtual}
              cores={cores}
              ouro={ouro}
              ouroGrad={ouroGrad}
              irPara={irPara}
              tema={tema}
              setTema={alterarTema}
              cursosLiberados={cursosLiberados}
              mentoriaLiberada={mentoriaLiberada}
              temAcessoPremium={temAcessoPremium}
              assistenteLiberado={assistenteLiberado}
              metasLiberadas={metasLiberadas}
              precificacaoLiberada={precificacaoLiberada}
              trafegoLiberado={trafegoLiberado}
              rotinaSemanal={rotinaSemanal}
              calendarActions={acoesCalendario}
              campaign={campanhas.find(item => item.mes_ano === mesAtualValor()) || campanhas[0] || null}
            />
          )}

          {/* ─── conteúdo interno (com padding) ─── */}
          {secao !== 'inicio' && (
            <div className={mobilePreview ? 'rotina-panel-section' : undefined} data-secao={mobilePreview ? secao : undefined} style={mobilePreview ? undefined : { padding: '20px 18px' }}>
              {secaoEditorial && <PanelSectionHeader {...secaoEditorial}
                onBack={SECOES_COM_VOLTA.has(secao) ? voltarSecao : undefined}
                textoVoltar={secao === 'cursos' && origemCursos === 'inicio' ? 'Voltar para Hoje' : secao === 'suporte' || secao === 'assistente' ? 'Voltar à ajuda' : undefined}
              />}

              {/* TODOS OS ACESSOS — conteúdo completo em cascata no desktop */}
              {secao === 'acessos' && (
                <div className="premium-hub premium-mobile-all-access premium-access-cascade">
                  <div className="premium-hub-heading" hidden={mobilePreview}><p>SEUS ACESSOS</p><h2>Tudo o que está liberado</h2><span>Role a página para acessar todos os conteúdos disponíveis no seu plano.</span></div>

                  <BlocoCascata titulo="Calendário" subtitulo="Planejamento mensal de conteúdo" cores={cores} ouro={ouro}>
                    {calendario.length ? calendario.map(item => <ItemCascata key={item.id} titulo={item.titulo} descricao={item.descricao || rotuloMesCompleto(item.mes_ano)} url={item.arquivo_url} textoLink="Visualizar calendário" onDownload={() => baixarPdf(item)} cores={cores} ouroGrad={ouroGrad} />) : <VazioCascata texto="Nenhum calendário disponível." cores={cores} />}
                  </BlocoCascata>

                  <BlocoCascata titulo="Campanhas" subtitulo="Campanhas e ações de vendas" cores={cores} ouro={ouro}>
                    {campanhas.length ? campanhas.map(item => <ItemCascata key={item.id} titulo={item.titulo} descricao={item.descricao || rotuloMesCompleto(item.mes_ano)} url={item.arquivo_url} textoLink="Visualizar campanha" onDownload={() => baixarPdf(item)} cores={cores} ouroGrad={ouroGrad} />) : <VazioCascata texto="Nenhuma campanha disponível." cores={cores} />}
                  </BlocoCascata>

                  <BlocoCascata titulo="Rotina" subtitulo="Execução da semana" cores={cores} ouro={ouro}>
                    {rotinaSemanal ? <ItemCascata rotinaPdf={rotinaSemanal} titulo={rotinaSemanal.titulo} descricao={rotinaSemanal.descricao || rotuloSemana(rotinaSemanal.semana_inicio)} url={rotinaSemanal.arquivo_url} textoLink="Visualizar rotina" onDownload={() => baixarPdf(rotinaSemanal)} cores={cores} ouroGrad={ouroGrad} /> : <VazioCascata texto="A rotina ainda não foi publicada." cores={cores} />}
                  </BlocoCascata>

                  {metasLiberadas && <BlocoCascata titulo="Calculadora de Metas" subtitulo="Metas, ranking e histórico da equipe" cores={cores} ouro={ouro}>
                    <SalesCenter cores={cores} ouro={ouro} ouroGrad={ouroGrad} />
                  </BlocoCascata>}

                  <BlocoCascata titulo="Meus Cursos" subtitulo="Cursos liberados para você" cores={cores} ouro={ouro}>
                    <CursosArea cores={cores} ouro={ouro} ouroGrad={ouroGrad} authenticatedUser={usuario} />
                  </BlocoCascata>

                  {mentoriaLiberada && <BlocoCascata titulo="Aulas da Mentoria" subtitulo="Gravações liberadas para você" cores={cores} ouro={ouro}>
                    <div className="premium-cascade-tools"><button onClick={() => irPara('mentoria')}><strong>Abrir Mentorias</strong></button></div>
                    <div className="premium-cascade-lessons">{aulas.map(aula => <button key={aula.id} onClick={() => router.push(`/mentoria?aula=${aula.id}`)}><span>{aula.ordem}</span><div><strong>{aula.titulo}</strong><small>{aula.descricao || 'Assistir aula'}</small></div><b>Assistir →</b></button>)}</div>
                  </BlocoCascata>}

                  {precificacaoLiberada && <BlocoCascata titulo="Precificação e Lucro" subtitulo="Preço ideal, margem, descontos e histórico" cores={cores} ouro={ouro}>
                    <div className="premium-cascade-tools"><button onClick={() => irPara('precificacao')}><strong>Abrir calculadora de lucro</strong><span>Precifique e simule descontos com segurança →</span></button></div>
                  </BlocoCascata>}
                </div>
              )}

              {/* CONTEÚDOS */}
              {secao === 'conteudos' && (
                <div className="premium-hub">
                  <ProtocolAccess protocols={protocolos} cores={cores} />
                  <div className="premium-hub-heading" hidden={mobilePreview}><p>CONTEÚDOS LIBERADOS</p><h2>Acesse seus materiais</h2><span>Cursos, campanhas, calendários e mentorias em um só lugar.</span></div>
                  <div className="premium-hub-grid">
                    {trafegoLiberado && <CardAcesso editorial={mobilePreview} apenasMobile cores={cores} icone="content" titulo="Meus relatórios de tráfego" sub="Anúncios e resultados da sua loja" onClick={() => irPara('trafego')} destaque ouroGrad={ouroGrad} />}
                    {campanhasLiberadas && <CardAcesso editorial={mobilePreview} cores={cores} icone="quickCampaigns" titulo="Campanhas" sub="Vendas prontas" onClick={() => irPara('campanhas')} destaque ouroGrad={ouroGrad} />}
                    {calendarioLiberado && <CardAcesso editorial={mobilePreview} cores={cores} icone="quickCalendar" titulo="Calendário" sub="Conteúdo do mês" onClick={() => irPara('calendario')} />}
                    {precificacaoLiberada && <CardAcesso editorial={mobilePreview} apenasMobile cores={cores} icone="content" titulo="Precificação e Lucro" sub="Preço, margem e descontos" onClick={() => irPara('precificacao')} />}
                    {cursosLiberados && <CardAcesso editorial={mobilePreview} cores={cores} icone="quickCourses" titulo="Meus Cursos" sub="Aulas dos seus cursos" onClick={() => irPara('cursos')} />}
                    {mentoriaLiberada && <CardAcesso editorial={mobilePreview} cores={cores} icone="quickCourses" titulo="Mentorias" sub="Aulas gravadas" onClick={() => irPara('mentoria')} />}
                  </div>
                </div>
              )}

              {['ajuda', 'assistente'].includes(secao) && (
                <div className="premium-hub premium-mobile-support">
                  <div className="premium-hub-heading" hidden={mobilePreview}><h2>Ajuda com o aplicativo</h2><span>Me diz o que você quer fazer na Rotina.</span></div>
                  <VirtualAssistant mode="suporte" editorial cores={cores} ouro={ouro} ouroGrad={ouroGrad}
                    loadHistory={false} welcome={AGENTES.suporte.welcome} suggestions={AGENTES.suporte.suggestions}
                    placeholder={AGENTES.suporte.placeholder} onNavigate={irPara} onOpenSupport={() => irPara('suporte')} />
                  <div className="premium-hub-grid" style={{ marginTop: 14 }}>
                    <CardAcesso editorial={mobilePreview} cores={cores} icone="support" titulo="Falar com a equipe" sub="Abrir ou acompanhar um chamado" onClick={() => irPara('suporte')} />
                  </div>
                </div>
              )}

              {/* MAIS — mantido no desktop */}
              {secao === 'mais' && (
                <div className="premium-hub">
                  <div className="premium-hub-heading" hidden={mobilePreview}><p>CONTA E FERRAMENTAS</p><h2>Mais opções</h2><span>Atendimento, configurações e ferramentas da sua loja.</span></div>
                  <div className="premium-hub-grid">
                    {precificacaoLiberada && <CardAcesso editorial={mobilePreview} cores={cores} icone="content" titulo="Precificação e Lucro" sub="Preço, margem e descontos" onClick={() => irPara('precificacao')} destaque ouroGrad={ouroGrad} />}
                    <CardAcesso editorial={mobilePreview} cores={cores} icone="support" titulo="Ajuda com o aplicativo" sub="Passo a passo e atendimento" onClick={() => irPara('ajuda')} />
                    <CardAcesso editorial={mobilePreview} cores={cores} icone="profile" titulo="Meus Dados" sub="Informações da conta" onClick={() => irPara('dados')} />
                  </div>
                </div>
              )}

              {/* MEUS DADOS (somente leitura — só o admin pode editar) */}
              {secao === 'dados' && (
                <div style={{ maxWidth: '500px', margin: '0 auto' }}>
                  <div style={{ background: cores.card, border: `1px solid ${cores.borda}`, borderRadius: '14px', padding: '20px' }}>
                    {!mobilePreview && <h2 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 16px', color: cores.tx }}>👤 Meus Dados</h2>}
                    <Campo label="Nome" valor={nome || '—'} onChange={() => {}} placeholder="" cores={cores} ouro={ouro} disabled />
                    <Campo label="E-mail" valor={usuario?.email || ''} onChange={() => {}} placeholder="" cores={cores} ouro={ouro} disabled />
                    <Campo label="WhatsApp" valor={whatsapp || '—'} onChange={() => {}} placeholder="" cores={cores} ouro={ouro} disabled />
                    <div style={{ borderTop: `1px solid ${cores.borda}`, marginTop: '18px', paddingTop: '18px' }}>
                      <p style={{ color: ouro, fontSize: '10px', fontWeight: 900, letterSpacing: '.12em', margin: '0 0 12px' }}>INFORMAÇÕES DO ACESSO</p>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
                        <DadoAcesso label="Plano do aluno" value={dadosConta.planos?.length ? dadosConta.planos.join(' + ') : 'Não informado'} cores={cores} />
                        <DadoAcesso label="Data de início" value={formatarDataConta(dadosConta.inicio_em)} cores={cores} />
                        <DadoAcesso label="Último acesso" value={formatarDataConta(dadosConta.ultimo_acesso_em, true)} cores={cores} />
                        <DadoAcesso label="Data que expira" value={dadosConta.expira_em ? formatarDataConta(dadosConta.expira_em) : 'Sem vencimento definido'} cores={cores} />
                      </div>
                    </div>
                    <NotificationPreference cores={cores} ouro={ouro} ouroGrad={ouroGrad} />
                    <p style={{ fontSize: '12px', color: cores.tx3, margin: '10px 0 0', textAlign: 'center', lineHeight: 1.5 }}>
                      Seus dados cadastrais são gerenciados pela administração. Para alterá-los, fale com o suporte.{!mobilePreview && ' 💬'}
                    </p>
                  </div>
                </div>
              )}

              {/* MENTORIA / AULAS */}
              {secao === 'bonus' && (desafioLiberado
                ? <SectionLoading label="Abrindo os bônus do Desafio…" />
                : <p>Os bônus estão disponíveis para quem tem acesso ao Desafio de 7 dias.</p>)}
              {secao === 'cursos' && <CursosArea editorial={mobilePreview} cores={cores} ouro={ouro} ouroGrad={ouroGrad} authenticatedUser={usuario} onBack={() => setSecao(origemCursos)} />}

              {secao === 'mentoria' && (
                <div style={{ maxWidth: '720px', margin: '0 auto' }}>
                  <VoltarConteudos onClick={() => setSecao('conteudos')} cores={cores} />
                  <div style={{ background: cores.card, border: `1px solid ${cores.borda}`, borderRadius: '14px', padding: '18px', marginBottom: '16px' }}>
                    <h2 style={{ fontSize: '19px', fontWeight: 800, margin: '0 0 5px', color: cores.tx }}>🎓 Mentoria Mensal</h2>
                    <p style={{ fontSize: '13px', color: cores.tx2, margin: 0, lineHeight: 1.5 }}>Aulas gravadas ao vivo. A primeira já fica aberta — é só apertar o play.</p>
                  </div>
                  {aulas.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '50px 20px', color: cores.tx3 }}>
                      <div style={{ fontSize: '40px', marginBottom: '10px' }}>🎬</div>
                      <p style={{ fontSize: '14px', margin: 0 }}>Nenhuma aula disponível ainda. Em breve! 👑</p>
                    </div>
                  ) : (
                    aulas.map((aula, i) => (
                      <div key={aula.id} onClick={() => setAulaAberta(aulaAberta === i ? -1 : i)} style={{ background: cores.card, border: `1px solid ${aulaAberta === i ? ouro : cores.borda}`, borderRadius: '14px', padding: '14px', marginBottom: '12px', cursor: 'pointer' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <div style={{ width: '34px', height: '34px', borderRadius: '50%', background: ouroGrad, color: '#0A0A0A', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '13px', fontWeight: 800, flexShrink: 0 }}>{aula.ordem}</div>
                          <div>
                            <h3 style={{ fontSize: '14px', fontWeight: 700, margin: 0, color: cores.tx }}>{aula.titulo}</h3>
                            <p style={{ fontSize: '12px', color: cores.tx2, margin: '2px 0 0' }}>{aula.descricao || ''}</p>
                          </div>
                        </div>
                        {aulaAberta === i && (
                          <div style={{ marginTop: '12px' }}>
                            {aula.video_url ? (
                              <iframe src={aula.video_url} title={aula.titulo} allowFullScreen style={{ width: '100%', aspectRatio: '16/9', border: 0, borderRadius: '10px' }} />
                            ) : (
                              <div style={{ width: '100%', aspectRatio: '16/9', background: cores.card2, borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: cores.tx3, fontSize: '13px' }}>🎬 Vídeo em breve</div>
                            )}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {secao === 'precificacao' && (
                precificacaoLiberada ? <div style={{ maxWidth: '1040px', margin: '0 auto' }}>
                  <PricingCenter userId={usuario?.id} cores={cores} ouro={ouro} ouroGrad={ouroGrad} tutorial={videoDaCalculadora} />
                </div> : <AcessoBloqueado titulo="Precificação e Lucro" texto="Esta ferramenta não está incluída no seu plano atual." ouroGrad={ouroGrad} cores={cores} />
              )}

              {secao === 'precificacao-bloqueada' && <AcessoBloqueado titulo="Precificação e Lucro" texto="Esta ferramenta não está incluída no seu plano atual." ouroGrad={ouroGrad} cores={cores} />}

              {/* SUPORTE */}
              {secao === 'suporte' && (
                <div style={{ maxWidth: '720px', margin: '0 auto' }}>
                  <SupportCenter editorial={mobilePreview} cores={cores} ouro={ouro} ouroGrad={ouroGrad} whatsapp={WHATSAPP} />
                </div>
              )}

              {secao === 'vendas' && (
                metasLiberadas ? <div style={{ maxWidth: '980px', margin: '0 auto' }}><VideoExplicativo editorial={mobilePreview} cores={cores} ouro={ouro} titulo={videosExplicativos.team_goals?.title || 'Como usar a calculadora de metas'} videoUrl={videosExplicativos.team_goals?.video_url} coverUrl={videosExplicativos.team_goals?.cover_image_url} /><SalesCenter cores={cores} ouro={ouro} ouroGrad={ouroGrad} initialTab={vendasAbaInicial} rotinaSemanal={rotinaSemanal} onOpenRoutine={() => irPara('rotina')} /></div> : <AcessoBloqueado titulo="Calculadora de Metas" texto="Esta ferramenta não está incluída no seu plano atual." ouroGrad={ouroGrad} cores={cores} />
              )}

              {secao === 'metas-bloqueadas' && <AcessoBloqueado titulo="Calculadora de Metas" texto="Esta ferramenta não está incluída no seu plano atual." ouroGrad={ouroGrad} cores={cores} />}

              {((secao === 'rotina' && !rotinaLiberada) || (secao === 'campanhas' && !campanhasLiberadas) || (secao === 'calendario' && !calendarioLiberado)) && <div style={{ padding: 24 }}><p>Este conteúdo não está incluído no seu acesso.</p><VoltarConteudos onClick={() => setSecao('conteudos')} cores={cores} /></div>}

              {/* CAMPANHAS DE VENDA (PDFs por mês) */}
              {secao === 'campanhas' && campanhasLiberadas && (
                <div style={{ maxWidth: '760px', margin: '0 auto' }}>
                  {!mobilePreview && <VoltarConteudos onClick={() => setSecao('conteudos')} cores={cores} />}
                  {(!mobilePreview || conteudosCarregando || !campanhaAtiva) && videoDaCampanha}
                  {!mobilePreview && <div style={{ position: 'relative', overflow: 'hidden', background: tema === 'escuro' ? 'linear-gradient(135deg,#1b1608,#111 65%)' : 'linear-gradient(135deg,#fff4c7,#fff 70%)', border: `1px solid ${tema === 'escuro' ? '#554717' : '#ddc779'}`, borderRadius: '18px', padding: '23px', marginBottom: '18px' }}>
                    <div style={{ position: 'absolute', right: '-18px', top: '-22px', fontSize: '100px', opacity: .055 }}>🎯</div>
                    <p style={{ color: ouro, fontSize: '10px', fontWeight: 900, letterSpacing: '.13em', margin: '0 0 7px' }}>AÇÃO DO MÊS</p>
                    <h2 style={{ fontSize: '22px', fontWeight: 900, margin: '0 0 6px', color: cores.tx }}>Campanhas de Venda</h2>
                    <p style={{ fontSize: '13px', color: cores.tx2, margin: 0, lineHeight: 1.55, maxWidth: '520px' }}>Estratégias prontas para movimentar sua loja, ativar clientes e vender mais.</p>
                  </div>}

                  {conteudosCarregando ? <SectionLoading label="Carregando campanhas..." /> : !campanhaAtiva ? (mobilePreview ? <PanelEmpty icon="campaigns" title="Ainda não há campanha para este mês" /> : <div style={{ textAlign: 'center', padding: '54px 20px', background: cores.card, border: `1px solid ${cores.borda}`, borderRadius: '16px', color: cores.tx3 }}><div style={{ fontSize: '42px', marginBottom: '10px' }}>🎯</div><strong style={{ color: cores.tx2 }}>A próxima campanha aparecerá aqui</strong><p style={{ fontSize: '13px', margin: '6px 0 0' }}>Ainda não há material disponível.</p></div>) : (
                    <div className={mobilePreview && videoDaCampanha ? 'tool-tutorial-layout monthly-tool-layout' : undefined}>
                      {mobilePreview && videoDaCampanha}
                      <SeletorMeses meses={campanhas.map(item => item.mes_ano)} mesAtivo={campanhaAtiva.mes_ano} onSelect={setMesSelecionadoCamp} label="Mês da campanha" cores={cores} ouro={ouro} tema={tema} />
                      <CampaignJourney key={campanhaAtiva.id} item={campanhaAtiva} userId={usuario?.id} cores={cores} ouro={ouro} ouroGrad={ouroGrad} onDownload={() => baixarPdf(campanhaAtiva)} />
                    </div>
                  )}
                </div>
              )}

              {/* CALENDÁRIO DE CONTEÚDO INTERATIVO */}
              {secao === 'calendario' && calendarioLiberado && (
                <div style={{ maxWidth: '760px', margin: '0 auto' }}>
                  {!mobilePreview && <VoltarConteudos onClick={() => setSecao('conteudos')} cores={cores} />}
                  {(!mobilePreview || conteudosCarregando) && videoDoCalendario}
                  {!mobilePreview && <div style={{ background: tema === 'escuro' ? 'linear-gradient(145deg,#17150f,#111)' : 'linear-gradient(145deg,#fffaf0,#fff)', border: `1px solid ${tema === 'escuro' ? '#4a4020' : '#ddc779'}`, borderRadius: '18px', padding: '22px', marginBottom: '18px' }}>
                    <p style={{ color: ouro, fontSize: '10px', fontWeight: 900, letterSpacing: '.13em', margin: '0 0 7px' }}>PLANEJAMENTO MENSAL</p>
                    <h2 style={{ fontSize: '22px', fontWeight: 900, margin: '0 0 6px', color: cores.tx }}>Calendário de Conteúdo</h2>
                    <p style={{ fontSize: '13px', color: cores.tx2, margin: 0, lineHeight: 1.55 }}>Abra cada data, execute a ação e acompanhe seu progresso durante o mês.</p>
                  </div>}

                  {conteudosCarregando ? <SectionLoading label="Carregando calendário..." /> : (() => {
                    const meses = [...new Set([
                      ...calendario.map(item => item.mes_ano),
                      ...pdfsCalendario.map(item => item.mes_ano),
                      ...acoesCalendario.map(item => item.planning_month || String(item.action_date).slice(0, 7)),
                    ])].filter(Boolean).sort().reverse()
                    if (!meses.length) return mobilePreview ? <>{videoDoCalendario}<PanelEmpty icon="calendar" title="Ainda não há ações no calendário" /></> : <div style={{ textAlign: 'center', padding: '54px 20px', background: cores.card, border: `1px solid ${cores.borda}`, borderRadius: '16px', color: cores.tx3 }}><div style={{ fontSize: '42px', marginBottom: '10px' }}>📅</div><strong style={{ color: cores.tx2 }}>O próximo calendário aparecerá aqui</strong><p style={{ fontSize: '13px', margin: '6px 0 0' }}>Ainda não há ações disponíveis.</p></div>
                    const mesAtivo = meses.includes(mesSelecionado) ? mesSelecionado : meses[0]
                    const itemPdf = calendario.find(item => item.mes_ano === mesAtivo)
                    const acoesDoMes = acoesCalendario.filter(item => (item.planning_month || String(item.action_date).slice(0, 7)) === mesAtivo)
                    return <div className={mobilePreview && videoDoCalendario ? 'tool-tutorial-layout monthly-tool-layout' : undefined}>
                      {mobilePreview && videoDoCalendario}
                      <SeletorMeses meses={meses} mesAtivo={mesAtivo} onSelect={setMesSelecionado} label="Mês do calendário" cores={cores} ouro={ouro} tema={tema} />
                      <InteractiveCalendar key={mesAtivo} mesAno={mesAtivo} actions={acoesDoMes} pdfItem={itemPdf} pdfs={pdfsCalendario.filter(item => item.mes_ano === mesAtivo)} userId={usuario?.id} cores={cores} ouro={ouro} ouroGrad={ouroGrad} onDownload={() => itemPdf && baixarPdf(itemPdf)} />
                    </div>
                  })()}
                </div>
              )}

              {/* ROTINA SEMANAL INTERATIVA */}
              {secao === 'rotina' && rotinaLiberada && (
                <div style={{ maxWidth: '760px', margin: '0 auto' }}>
                  {(conteudosCarregando || !rotinaSemanal) && videoDaRotina}

                  {conteudosCarregando ? <SectionLoading label="Carregando rotina..." /> : !rotinaSemanal ? (
                    mobilePreview ? <PanelEmpty icon="routine" title="A rotina da semana ainda não foi publicada" /> :
                    <div style={{ textAlign: 'center', padding: '54px 20px', background: cores.card, border: `1px solid ${cores.borda}`, borderRadius: '16px', color: cores.tx3 }}>
                      <div style={{ fontSize: '42px', marginBottom: '10px' }}>🔄</div>
                      <strong style={{ color: cores.tx2 }}>Sua rotina aparecerá aqui</strong><p style={{ fontSize: '13px', margin: '6px 0 0' }}>O material ainda não foi publicado.</p>
                    </div>
                  ) : <WeeklyRoutineCard item={rotinaSemanal} userId={usuario?.id} cores={cores} ouro={ouro} ouroGrad={ouroGrad} tutorial={videoDaRotina} onNavigate={irPara} access={{ goals: metasLiberadas, assistant: assistenteLiberado, calendar: calendarioLiberado, campaigns: campanhasLiberadas }} onDownload={() => baixarPdf(rotinaSemanal)} />}
                </div>
              )}

            </div>
          )}

        </main>
      </div>

      {/* ═══════ MENU MOBILE (drawer) com MEUS DADOS ═══════ */}
      {!mobilePreview && menuMobile && (
        <div onClick={() => setMenuMobile(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 200 }}>
          <div onClick={e => e.stopPropagation()} style={{ width: '280px', height: '100%', background: cores.card, padding: '0', overflowY: 'auto' }}>
            {/* Cabeçalho do menu com dados */}
            <div style={{ background: ouroGrad, padding: '20px 18px', color: '#0A0A0A' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ width: '46px', height: '46px', borderRadius: '50%', background: 'rgba(0,0,0,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '22px' }}>👤</div>
                <button onClick={() => setMenuMobile(false)} style={{ background: 'transparent', border: 'none', color: '#0A0A0A', fontSize: '20px', cursor: 'pointer' }}>✕</button>
              </div>
              <p style={{ fontSize: '16px', fontWeight: 800, margin: '10px 0 1px' }}>{nome || nomeExibe}</p>
              <p style={{ fontSize: '12px', margin: 0, opacity: 0.75 }}>{usuario?.email}</p>
              {whatsapp && <p style={{ fontSize: '12px', margin: '1px 0 0', opacity: 0.75 }}>{whatsapp}</p>}
              <button onClick={() => { setSecao('dados'); setMenuMobile(false) }} style={{ marginTop: '12px', padding: '7px 12px', background: '#0A0A0A', color: ouro, border: 'none', borderRadius: '8px', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}>Ver meus dados</button>
            </div>
            {/* Itens do menu */}
            <div style={{ padding: '8px 14px 14px' }}>
              {menu.map(item => (
                <div key={item.id} onClick={() => irPara(item.id)} style={{ display: 'flex', alignItems: 'center', gap: '11px', padding: '13px 6px', cursor: 'pointer', fontSize: '15px', color: cores.tx, borderBottom: `1px solid ${cores.borda}`, fontWeight: 600 }}>
                  <AppIcon name={item.icone} size={19} /> {item.label}
                </div>
              ))}
              <button onClick={sair} style={{ width: '100%', marginTop: '16px', padding: '11px', background: 'transparent', color: ouro, border: `1px solid ${ouro}`, borderRadius: '8px', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}>Sair</button>
              {isAdmin && (
                <button onClick={() => router.push('/admin')} style={{ width: '100%', marginTop: '10px', padding: '11px', background: ouroGrad, color: '#0A0A0A', border: 'none', borderRadius: '8px', fontSize: '14px', fontWeight: 800, cursor: 'pointer' }}>⚙️ Meu Escritório</button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ═══════ BOTTOM NAV (mobile) — visível desde a primeira tela ═══════ */}
      {mobileDrawer && <MobilePanelDrawer
          view={mobileDrawer}
          agentDraft={agentDraft}
          accentColors={mobilePreview ? undefined : { '--mobile-surface': cores.card, '--mobile-tint': cores.card2, '--mobile-paper': cores.tx, '--mobile-muted': cores.tx2, '--mobile-line': cores.borda, '--mobile-accent': ouro }}
          onClose={() => setMobileDrawer(null)}
          onSelect={abrirNoMobile}
          onSignOut={sair}
          atalhos={atalhosMobile}
          tema={temaMobile}
          onThemeChange={alterarTemaMobile}
          menu={isAdmin ? [...menu, { id: 'escritorio', label: 'Meu escritório', icone: 'settings' }] : menu}
        />}
      {!mobilePreview && <nav className="bottom-nav" aria-label="Menu principal" style={{ display: 'none', position: 'fixed', bottom: 0, left: 0, right: 0, height: '68px', background: cores.card, borderTop: `1px solid ${cores.borda}`, zIndex: 90, boxShadow: '0 -8px 24px rgba(0,0,0,.08)' }}>
          <div style={{ display: 'flex', height: '100%' }}>
            {menuMobileItens.map(item => (
              <button key={item.id} onClick={() => irPara(item.id)} aria-current={secao === item.id ? 'page' : undefined} style={bniStyle(cores, ouro, secao === item.id)}><AppIcon name={item.icone} size={20} />{item.label}</button>
            ))}
          </div>
        </nav>}

      <style>{`
        .premium-loading-spinner {
          width: 18px;
          height: 18px;
          border: 2px solid rgba(212,175,55,.25);
          border-top-color: #D4AF37;
          border-radius: 50%;
          animation: premium-spin .7s linear infinite;
        }
        @keyframes premium-spin { to { transform: rotate(360deg); } }
        @media (max-width: 720px) {
          .sidebar-desktop { display: none !important; }
          .menu-mobile-btn { display: block !important; }
          .bottom-nav { display: block !important; }
          .topbar-hide-mobile { display: none !important; }
        }
        @media (min-width: 721px) {
          .hero-dourado { border-radius: 0 !important; }
        }
      `}</style>
    </div>
  )
}

function VoltarConteudos({ onClick, cores }) {
  return <button onClick={onClick} style={{ background: 'transparent', border: `1px solid ${cores.borda}`, borderRadius: '9px', color: cores.tx, padding: '9px 12px', fontSize: '13px', fontWeight: 800, cursor: 'pointer', marginBottom: '14px' }}>← Voltar aos conteúdos</button>
}

// Vídeo explicativo na tela; ao rolar com o vídeo tocando, ele vira um mini player no canto.
function VideoExplicativo({ editorial, cores, ouro, titulo, videoUrl, coverUrl }) {
  return <DockableTutorialVideo className={editorial ? 'rotina-panel-tutorial' : undefined} videoUrl={videoUrl} coverUrl={coverUrl} title={titulo} cores={cores} ouro={ouro} />
}

function SeletorMeses({ meses, mesAtivo, onSelect, label, cores, ouro, tema }) {
  return <nav className="rotina-panel-months" aria-label={label}>
    {meses.map(mes => {
      const selecionado = mes === mesAtivo
      return <button key={mes} type="button" aria-pressed={selecionado} onClick={() => onSelect(mes)} style={{
        border: `1px solid ${selecionado ? ouro : cores.borda}`,
        background: selecionado ? (tema === 'escuro' ? '#2d270f' : '#fff5cf') : cores.card,
        color: selecionado ? ouro : cores.tx2,
      }}>{rotuloMesCurto(mes)}</button>
    })}
  </nav>
}

function bniStyle(cores, ouro, ativo) {
  return { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '2px', background: 'none', border: 'none', cursor: 'pointer', color: ativo ? ouro : cores.tx3, fontSize: '9px', fontWeight: 700 }
}

function BlocoCascata({ titulo, subtitulo, cores, ouro, children }) {
  return <section className="premium-cascade-section" style={{ background: cores.card, border: `1px solid ${cores.borda}` }}>
    <header><p style={{ color: ouro }}>{titulo}</p><span style={{ color: cores.tx2 }}>{subtitulo}</span></header>
    <div>{children}</div>
  </section>
}

function ItemCascata({ titulo, descricao, url, textoLink, onDownload, cores, ouroGrad, rotinaPdf }) {
  return <article className="premium-cascade-item" style={{ background: cores.card2, border: `1px solid ${cores.borda}` }}>
    <div><strong style={{ color: cores.tx }}>{titulo}</strong><p style={{ color: cores.tx2 }}>{descricao}</p></div>
    <aside>{url && <a href={url} target="_blank" rel="noopener noreferrer" style={{ color: cores.tx, border: `1px solid ${cores.borda}` }}>{textoLink}</a>}{rotinaPdf ? <RoutinePdfButton item={rotinaPdf} style={{ background: ouroGrad, border: 0, borderRadius: 9, padding: '10px 14px', color: '#111', fontWeight: 800, cursor: 'pointer' }} /> : url && <button onClick={onDownload} style={{ background: ouroGrad }}>Baixar</button>}</aside>
  </article>
}

function VazioCascata({ texto, cores }) {
  return <div className="premium-cascade-empty" style={{ color: cores.tx2, border: `1px dashed ${cores.borda}` }}>{texto}</div>
}

function AcessoBloqueado({ titulo, texto, ouroGrad, cores }) {
  return <div style={{ maxWidth: 620, margin: '38px auto', padding: '42px 22px', textAlign: 'center', background: cores.card, border: `1px solid ${cores.borda}`, borderRadius: 20 }}>
    <div style={{ width: 64, height: 64, margin: '0 auto 16px', display: 'grid', placeItems: 'center', borderRadius: 20, background: ouroGrad, color: '#211A0E', fontSize: 28 }}>🔒</div>
    <h2 style={{ color: cores.tx, margin: '0 0 8px' }}>{titulo}</h2>
    <p style={{ color: cores.tx2, lineHeight: 1.55, margin: '0 0 18px' }}>{texto}<br />Fale com o suporte para conhecer os planos que liberam o acesso.</p>
    <a href={`https://api.whatsapp.com/send?phone=${WHATSAPP}&text=Quero%20liberar%20a%20Calculadora%20de%20Metas`} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', background: ouroGrad, color: '#211A0E', borderRadius: 11, padding: '12px 18px', fontWeight: 900, textDecoration: 'none' }}>Conhecer planos</a>
  </div>
}

function CardAcesso({ editorial, apenasMobile, cores, icone, titulo, sub, onClick, destaque, ouroGrad }) {
  if (editorial) return <button type="button" className={`rotina-panel-directory-item${apenasMobile ? ' rotina-mobile-only' : ''}`} onClick={onClick}>
    <span className="rotina-panel-directory-icon"><AppIcon name={icone} size={21} /></span>
    <span><strong>{titulo}</strong><small>{sub}</small></span>
    <span className="rotina-panel-directory-arrow" aria-hidden="true">↗</span>
  </button>
  return (
    <div onClick={onClick} style={{
      background: destaque ? ouroGrad : cores.card,
      border: `1px solid ${destaque ? 'transparent' : cores.borda}`,
      borderRadius: '14px', padding: '16px', cursor: onClick ? 'pointer' : 'default',
    }}>
      <div style={{ width: 46, height: 46, display: 'grid', placeItems: 'center', borderRadius: '50%', marginBottom: 11, color: destaque ? '#211A0E' : '#D4AF37', background: destaque ? 'rgba(255,255,255,.22)' : 'rgba(212,175,55,.10)', border: `1px solid ${destaque ? 'rgba(33,26,14,.25)' : 'rgba(212,175,55,.28)'}` }}><AppIcon name={icone} size={30} strokeWidth={1.45} /></div>
      <h3 style={{ fontSize: '14px', fontWeight: 700, margin: '0 0 2px', color: destaque ? '#0A0A0A' : cores.tx }}>{titulo}</h3>
      <p style={{ fontSize: '11px', margin: 0, color: destaque ? '#0A0A0A' : cores.tx2, opacity: destaque ? 0.8 : 1 }}>{sub}</p>
    </div>
  )
}

function Campo({ label, valor, onChange, placeholder, cores, ouro, disabled }) {
  return (
    <div style={{ marginBottom: '13px' }}>
      <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: cores.tx2, marginBottom: '5px' }}>{label}</label>
      <input value={valor} onChange={e => onChange(e.target.value)} placeholder={placeholder} disabled={disabled} style={{
        width: '100%', padding: '11px 13px', background: disabled ? cores.card2 : cores.bg, border: `1px solid ${cores.borda}`, borderRadius: '9px',
        fontSize: '14px', color: disabled ? cores.tx3 : cores.tx, outline: 'none', boxSizing: 'border-box',
      }} />
    </div>
  )
}

function DadoAcesso({ label, value, cores }) {
  return (
    <div style={{ background: cores.card2, border: `1px solid ${cores.borda}`, borderRadius: '10px', padding: '12px 13px', minHeight: '68px' }}>
      <span style={{ display: 'block', color: cores.tx2, fontSize: '11px', fontWeight: 700, marginBottom: '5px' }}>{label}</span>
      <strong style={{ display: 'block', color: cores.tx, fontSize: '14px', lineHeight: 1.35 }}>{value}</strong>
    </div>
  )
}
