'use client'

import { usePanelTheme } from '@/app/painel/panel-theme'
import styles from './CursoAbrindo.module.css'

export default function CursoAbrindo() {
  const { tema } = usePanelTheme()

  return (
    <main className={styles.pagina} data-tema={tema}>
      <div className={styles.conteudo}>
        <p role="status" className={styles.status}>Abrindo seu curso…</p>
        <div className={styles.grade} aria-hidden="true">
          <div className={styles.video} />
          <div className={styles.aulas}><span /><span /><span /></div>
        </div>
      </div>
    </main>
  )
}
