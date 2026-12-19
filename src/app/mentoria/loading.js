'use client'

import { usePanelTheme } from '@/app/painel/panel-theme'
import styles from './MentoriasAbrindo.module.css'

export default function MentoriasAbrindo() {
  const { tema } = usePanelTheme()

  return (
    <main className={styles.pagina} data-tema={tema}>
      <section className={styles.conteudo}>
        <h1>Mentorias</h1>
        <p role="status">Carregando mentorias…</p>
        <div className={styles.capas} aria-hidden="true"><span /><span /></div>
      </section>
    </main>
  )
}
