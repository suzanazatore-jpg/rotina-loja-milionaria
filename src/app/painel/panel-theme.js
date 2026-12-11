'use client'

import { useState, useSyncExternalStore } from 'react'

const mediaQuery = '(prefers-color-scheme: dark)'
const storageKey = 'rotina-tema-mobile'

export const painelCores = {
  bg: 'var(--mobile-canvas)',
  card: 'var(--mobile-surface)',
  card2: 'var(--mobile-tint)',
  card3: 'var(--mobile-tint)',
  borda: 'var(--mobile-line)',
  borda2: 'var(--mobile-line)',
  tx: 'var(--mobile-paper)',
  tx2: 'var(--mobile-muted)',
  tx3: 'var(--mobile-muted)',
  ativo: 'var(--mobile-tint)',
  lateral: 'var(--mobile-surface)',
}

function lerPreferencia() {
  if (typeof window === 'undefined') return 'automatico'
  try {
    const tema = window.localStorage.getItem(storageKey)
    return tema === 'claro' || tema === 'escuro' ? tema : 'automatico'
  } catch {
    return 'automatico'
  }
}

function observarSistema(callback) {
  const media = window.matchMedia(mediaQuery)
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}

function lerSistema() {
  return window.matchMedia(mediaQuery).matches ? 'escuro' : 'claro'
}

const temaInicial = () => 'claro'

export function usePanelTheme() {
  const [preferencia, setPreferencia] = useState(lerPreferencia)
  const sistema = useSyncExternalStore(observarSistema, lerSistema, temaInicial)

  function alterarTema(tema) {
    setPreferencia(tema)
    try {
      window.localStorage.setItem(storageKey, tema)
    } catch {
      // A preferência ainda vale na página aberta.
    }
  }

  return { preferencia, tema: preferencia === 'automatico' ? sistema : preferencia, alterarTema }
}

function lerTemaLegado() {
  try {
    return window.localStorage.getItem('rotina-tema') === 'escuro' ? 'escuro' : 'claro'
  } catch {
    return 'claro'
  }
}

function observarTemaLegado(callback) {
  window.addEventListener('storage', callback)
  return () => window.removeEventListener('storage', callback)
}

export function useLegacyPanelTheme() {
  return useSyncExternalStore(observarTemaLegado, lerTemaLegado, temaInicial)
}
