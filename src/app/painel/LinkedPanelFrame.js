'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { DESAFIO_ESTOQUE_SLUG } from '@/lib/protocolRoutes'
import { MobilePanelDrawer, MobilePanelHeader, MobilePanelNavigation, PanelDesktopSidebar, mobileAccessItems } from './MobilePanel'
import { PanelSectionHeader } from './PanelSection'
import { usePanelTheme } from './panel-theme'
import './mobile-panel.css'
import './panel-sections.css'

const menu = [
  { id: 'inicio', label: 'Hoje', icone: 'home' },
  { id: 'rotina', label: 'Minha rotina', icone: 'routine' },
  { id: 'vendas', label: 'Vendas e metas', icone: 'goals' },
  { id: 'precificacao', label: 'Calculadora de lucro', icone: 'content' },
  { id: 'trafego', label: 'Tráfego pago', icone: 'campaigns' },
  { id: 'conteudos', label: 'Aulas e materiais', icone: 'content' },
  { id: 'ajuda', label: 'Suporte', icone: 'support' },
  { id: 'dados', label: 'Meus dados', icone: 'profile' },
  { id: 'escritorio', label: 'Meu escritório', icone: 'settings' },
]

const acessosDesktop = {
  trafegoLiberado: true,
  metasLiberadas: true,
  cursosLiberados: true,
  rotinaLiberada: true,
  precificacaoLiberada: true,
  campanhasLiberadas: true,
  calendarioLiberado: true,
  mentoriaLiberada: true,
}

export function useLinkedPanelPreview() {
  const [preview, setPreview] = useState(false)

  useEffect(() => {
    const request = new AbortController()

    async function load() {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session || request.signal.aborted) return
        const response = await fetch('/api/painel-bootstrap?scope=visual', {
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: 'no-store',
          signal: request.signal,
        })
        if (!response.ok) return
        const data = await response.json()
        if (!request.signal.aborted) setPreview(data.mobile_visual_preview === true)
      } catch {
        // Sem confirmação do servidor, continua no visual atual.
      }
    }

    void load()
    return () => request.abort()
  }, [])

  return preview
}

export default function LinkedPanelFrame({ preview, secao, titulo, descricao, onBack, textoVoltar, acao, modoAula = false, desafioAtual, children }) {
  const router = useRouter()
  const [drawer, setDrawer] = useState(null)
  const [desafio, setDesafio] = useState(null)
  const { tema, preferencia, alterarTema } = usePanelTheme()

  useEffect(() => {
    if (!preview || desafioAtual) return undefined
    const controller = new AbortController()
    async function carregarDesafio() {
      const { data } = await supabase.from('courses').select('id,slug,title')
        .eq('slug', DESAFIO_ESTOQUE_SLUG).eq('protocol_enabled', true).eq('is_published', true)
        .abortSignal(controller.signal).maybeSingle()
      if (!controller.signal.aborted) setDesafio(data)
    }
    void carregarDesafio()
    return () => controller.abort()
  }, [preview, desafioAtual])

  function selecionar(id) {
    if (id === 'menu' || id === 'aparencia') {
      setDrawer(id)
      return
    }
    setDrawer(null)
    if (id === secao) return
    if (id === 'trafego') router.push('/trafego')
    else if (id === 'mentoria') router.push('/mentoria')
    else if (id === 'escritorio') router.push('/admin')
    else if (id === 'minha-marca') router.push('/minha-marca')
    else router.push(id === 'inicio' ? '/painel' : `/painel?secao=${id}`)
  }

  async function sair() {
    await supabase.auth.signOut()
    router.replace('/login')
  }

  if (!preview) return children

  const protocolo = desafioAtual || desafio
  const atalhosDesktop = mobileAccessItems({ ...acessosDesktop, protocolos: protocolo ? [protocolo] : [] })

  return (
    <div className={`premium-painel rotina-mobile-visual rotina-panel-linked tema-${tema}${modoAula ? ' rotina-panel-lesson' : ''}`}>
      <PanelDesktopSidebar atalhos={atalhosDesktop} secao={secao} onSelect={selecionar} onSignOut={sair} isAdmin />
      <div className="rotina-panel-linked-workspace">
        <MobilePanelHeader onSelect={selecionar} tema={tema}
          navegacao={<MobilePanelNavigation secao={drawer === 'menu' ? 'menu' : secao} onSelect={selecionar} rotinaLiberada precificacaoLiberada metasLiberadas />}
        />
        <div className="rotina-panel-section">
          <PanelSectionHeader titulo={titulo} descricao={descricao}
            onBack={onBack || (() => selecionar('conteudos'))} textoVoltar={textoVoltar}
          >{acao}</PanelSectionHeader>
          {children}
        </div>
      </div>
      {drawer && <MobilePanelDrawer view={drawer} onClose={() => setDrawer(null)} onSelect={selecionar}
        onSignOut={sair} menu={menu} tema={preferencia} onThemeChange={alterarTema}
      />}
    </div>
  )
}
