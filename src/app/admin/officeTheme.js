'use client'

import { useSyncExternalStore } from 'react'

const THEME_KEY = 'sz-meu-escritorio-tema'
let fallbackTheme = 'escuro'

function subscribe(callback) {
  window.addEventListener('storage', callback)
  window.addEventListener('sz-office-theme', callback)
  return () => {
    window.removeEventListener('storage', callback)
    window.removeEventListener('sz-office-theme', callback)
  }
}

function readTheme() {
  try {
    const value = window.localStorage.getItem(THEME_KEY)
    return ['claro', 'escuro'].includes(value) ? value : fallbackTheme
  } catch {
    return fallbackTheme
  }
}

function changeTheme(value) {
  fallbackTheme = value
  try { window.localStorage.setItem(THEME_KEY, value) } catch {}
  window.dispatchEvent(new Event('sz-office-theme'))
}

const serverTheme = () => 'escuro'

export function useOfficeTheme() {
  return [useSyncExternalStore(subscribe, readTheme, serverTheme), changeTheme]
}
