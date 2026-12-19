'use client'

import { useParams } from 'next/navigation'
import { useState } from 'react'
import { usePanelTheme } from '@/app/painel/panel-theme'
import LinkedPanelFrame from '@/app/painel/LinkedPanelFrame'
import { abriuDesafioPeloPainel, DESAFIO_ESTOQUE_SLUG } from '@/lib/protocolRoutes'
import styles from './ProtocolLoading.module.css'

export default function ProtocolLoading() {
  const { slug } = useParams()
  const { tema } = usePanelTheme()
  const [abriuPeloPainel] = useState(abriuDesafioPeloPainel)
  const titulo = slug === DESAFIO_ESTOQUE_SLUG || abriuPeloPainel ? 'Desafio: Zerando o Estoque em 7 Dias' : 'Desafio'

  const conteudo = (
    <main className={styles.pagina} data-tema={tema} data-no-painel={abriuPeloPainel || undefined}>
      <div className={styles.conteudo}>
        {!abriuPeloPainel && <h1>{titulo}</h1>}
        <div className={styles.video} aria-hidden="true" />
        <p role="status">Carregando a aula…</p>
      </div>
    </main>
  )
  return abriuPeloPainel ? (
    <LinkedPanelFrame preview secao="desafio" titulo={titulo} desafioAtual={{ id: 'desafio', slug: DESAFIO_ESTOQUE_SLUG, title: titulo }}>
      {conteudo}
    </LinkedPanelFrame>
  ) : conteudo
}
