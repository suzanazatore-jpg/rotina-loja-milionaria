'use client'

import { useEffect, useState } from 'react'
import TutorialVideoPlayer from './TutorialVideoPlayer'
import { toEmbedUrl } from '@/lib/tutorialVideos'

// Vídeo explicativo das ferramentas: um botão discreto que abre o vídeo grande
// numa janela por cima, em vez de ocupar a primeira tela antes da ferramenta.
// Sem vídeo cadastrado, nada é exibido (nada de "Em breve").
export default function HowToVideoButton({ videoUrl, title = 'Como usar', label = 'Assistir: como usar', inline = false, ouro = '#B08A3E', cores = {} }) {
  const [aberto, setAberto] = useState(false)

  useEffect(() => {
    if (!aberto) return undefined
    const onKey = event => { if (event.key === 'Escape') setAberto(false) }
    window.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [aberto])

  if (!toEmbedUrl(videoUrl)) return null

  return (
    <>
      <div className="howto-video-bar" style={{ display: 'flex', justifyContent: 'flex-end', margin: inline ? 0 : '0 0 14px' }}>
        <button
          type="button"
          onClick={() => setAberto(true)}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '9px', padding: '9px 15px 9px 9px', borderRadius: '999px', border: `1px solid ${cores.borda || 'rgba(0,0,0,.12)'}`, background: cores.card || '#FFF', color: cores.tx || '#1A1A1A', fontSize: '13px', fontWeight: 700, cursor: 'pointer' }}
        >
          <span aria-hidden="true" style={{ width: '26px', height: '26px', borderRadius: '50%', display: 'grid', placeItems: 'center', background: ouro, color: '#FFF', fontSize: '11px', paddingLeft: '2px', boxSizing: 'border-box' }}>▶</span>
          {label}
        </button>
      </div>
      {aberto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onClick={() => setAberto(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(10,10,10,.82)', display: 'grid', placeItems: 'center', padding: '16px' }}
        >
          <div onClick={event => event.stopPropagation()} style={{ width: 'min(1100px, 100%, calc((100vh - 120px) * 16 / 9))' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '10px', color: '#FFF' }}>
              <strong style={{ fontSize: '15px' }}>{title}</strong>
              <button type="button" onClick={() => setAberto(false)} aria-label="Fechar vídeo" style={{ width: '38px', height: '38px', borderRadius: '50%', border: '1px solid rgba(255,255,255,.35)', background: 'transparent', color: '#FFF', fontSize: '18px', cursor: 'pointer' }}>✕</button>
            </div>
            <div style={{ width: '100%', aspectRatio: '16/9', borderRadius: '14px', overflow: 'hidden', background: '#000' }}>
              <TutorialVideoPlayer videoUrl={videoUrl} title={title} />
            </div>
          </div>
        </div>
      )}
    </>
  )
}
