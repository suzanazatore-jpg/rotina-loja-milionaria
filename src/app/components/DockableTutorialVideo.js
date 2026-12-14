'use client'

import { useEffect, useRef, useState } from 'react'
import TutorialVideoPlayer from './TutorialVideoPlayer'
import { toEmbedUrl } from '@/lib/tutorialVideos'

// Vídeo explicativo fica na tela, no topo da ferramenta. Depois que a aluna
// dá o play e rola a página para usar a ferramenta, o mesmo vídeo desce para
// um mini player no canto e continua tocando (o iframe não é recarregado).
export default function DockableTutorialVideo({ videoUrl, coverUrl, title = 'Vídeo explicativo', cores = {}, ouro = '#B08A3E', className }) {
  const lugarRef = useRef(null)
  const [iniciado, setIniciado] = useState(false)
  const [foraDaTela, setForaDaTela] = useState(false)
  const [fechado, setFechado] = useState(false)
  const [versao, setVersao] = useState(0)

  // O player é de outro site: quando o foco vai para dentro do iframe, a aluna clicou no vídeo.
  useEffect(() => {
    if (iniciado) return undefined
    const aoSairDaJanela = () => window.setTimeout(() => {
      if (lugarRef.current?.contains(document.activeElement) && document.activeElement?.tagName === 'IFRAME') { setIniciado(true); setFechado(false) }
    }, 0)
    window.addEventListener('blur', aoSairDaJanela)
    return () => window.removeEventListener('blur', aoSairDaJanela)
  }, [iniciado])

  useEffect(() => {
    const lugar = lugarRef.current
    if (!lugar || typeof IntersectionObserver === 'undefined') return undefined
    const observer = new IntersectionObserver(([entrada]) => setForaDaTela(!entrada.isIntersecting), { threshold: 0.25 })
    observer.observe(lugar)
    return () => observer.disconnect()
    // O vídeo chega depois do primeiro carregamento: observa de novo quando o endereço muda.
  }, [videoUrl])

  if (!toEmbedUrl(videoUrl)) return null

  const flutuando = iniciado && foraDaTela && !fechado

  function voltarAoVideo() {
    lugarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  function fecharMiniPlayer() {
    // Fecha o mini player e para o vídeo (o player volta ao início no lugar dele).
    setFechado(true)
    setIniciado(false)
    setVersao(valor => valor + 1)
  }

  return (
    <section className={className} aria-label={title} style={{ marginBottom: '18px' }}>
      <div ref={lugarRef} style={{ width: '100%', aspectRatio: '16/9', borderRadius: '16px', border: `1px solid ${cores.borda || 'rgba(0,0,0,.1)'}`, background: `linear-gradient(145deg, ${cores.card2 || '#F4EEE2'}, ${cores.card || '#FFF'})`, position: 'relative', overflow: 'hidden' }}>
        {flutuando && (
          <button type="button" onClick={voltarAoVideo} style={{ position: 'absolute', inset: 0, border: 0, background: 'transparent', color: cores.tx2 || '#6D6355', fontSize: '13px', fontWeight: 700, cursor: 'pointer' }}>
            O vídeo continua no canto da tela · voltar para cá ↑
          </button>
        )}
        <div
          className={flutuando ? 'tutorial-video-dock is-floating' : 'tutorial-video-dock'}
          onPointerDown={() => { setIniciado(true); setFechado(false) }}
          style={flutuando
            ? { position: 'fixed', zIndex: 900, right: '16px', bottom: 'calc(16px + var(--tutorial-dock-bottom, 0px))', width: 'min(380px, calc(100vw - 32px))', aspectRatio: '16/9', borderRadius: '14px', overflow: 'hidden', background: '#000', boxShadow: '0 14px 44px rgba(0,0,0,.35)' }
            : { position: 'absolute', inset: 0 }}
        >
          <TutorialVideoPlayer key={versao} videoUrl={videoUrl} coverUrl={coverUrl} title={title} />
          {flutuando && (
            <div style={{ position: 'absolute', top: '6px', right: '6px', display: 'flex', gap: '6px' }}>
              <button type="button" onClick={voltarAoVideo} aria-label="Voltar ao lugar do vídeo" title="Voltar ao lugar do vídeo" style={miniBotao(ouro)}>↑</button>
              <button type="button" onClick={fecharMiniPlayer} aria-label="Fechar vídeo" title="Fechar vídeo" style={miniBotao(ouro)}>✕</button>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

function miniBotao(ouro) {
  return { width: '30px', height: '30px', borderRadius: '50%', border: `1px solid ${ouro}`, background: 'rgba(10,10,10,.75)', color: '#FFF', fontSize: '13px', lineHeight: 1, cursor: 'pointer' }
}
