'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { NANOS_PER_USD, usageMonthInBrazil } from '@/lib/assistantUsage'
import office from '../Office.module.css'
import { useOfficeTheme } from '../officeTheme'
import { readAssistantUsage } from './usageClient'
import styles from './Usage.module.css'

const integer = new Intl.NumberFormat('pt-BR')
const dollars = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 })

function cost(nanos) {
  const amount = Number(nanos) / NANOS_PER_USD
  return amount > 0 && amount < 0.0001 ? '< US$ 0,0001' : dollars.format(amount)
}

function monthLabel(month) {
  return new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(month + '-01T12:00:00Z'))
}

export default function AssistantUsagePage() {
  const [theme] = useOfficeTheme()
  const [month, setMonth] = useState(usageMonthInBrazil)
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [refresh, setRefresh] = useState(0)
  const [result, setResult] = useState(null)
  const key = JSON.stringify([month, query, page, refresh])
  const active = result?.key === key ? result : null
  const data = active?.data

  useEffect(() => {
    const controller = new AbortController()
    readAssistantUsage({ mes: month, busca: query, pagina: page }, controller.signal).then(response => {
      if (!controller.signal.aborted) setResult({ key, data: response })
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ key, error: error.message })
    })
    return () => controller.abort()
  }, [month, query, page, key])

  const totalPages = data ? Math.max(1, Math.ceil(data.matches / data.page_size)) : 1

  return (
    <div className={office.office} data-theme={theme}>
      <header className={office.header}>
        <div className={office.brand}>
          <Link className={`${office.back} ${styles.back}`} href="/admin">← Meu Escritório</Link>
          <h1>Consumo da IA</h1>
        </div>
        <button className={office.back} type="button" onClick={() => setRefresh(value => value + 1)}>Atualizar</button>
      </header>
      <main className={styles.main}>
        <p className={styles.description}>Acompanhe o custo estimado da OpenAI por aluna. O uso continua liberado e o painel serve para acompanhamento interno.</p>
        <form className={styles.filters} onSubmit={event => { event.preventDefault(); setQuery(draft.trim()); setPage(1) }}>
          <label>Mês
            <input type="month" value={month} max={usageMonthInBrazil()} onChange={event => {
              if (!event.target.value) return
              setMonth(event.target.value)
              setPage(1)
            }} />
          </label>
          <label>Buscar aluna ou loja
            <input type="search" value={draft} maxLength={100} onChange={event => setDraft(event.target.value)} placeholder="Nome, loja ou e-mail" />
          </label>
          <button className={office.back} type="submit">Buscar</button>
        </form>

        {!active && <p role="status">Carregando o consumo da IA…</p>}
        {active?.error && <p className={styles.notice} role="alert">{active.error}</p>}
        {data && <>
          <section className={styles.summary} aria-label={'Resumo de ' + monthLabel(data.month)}>
            <div><span>Custo estimado</span><strong>{cost(data.summary.cost_nanos_usd)}</strong></div>
            <div><span>Respostas</span><strong>{integer.format(data.summary.responses)}</strong></div>
            <div><span>Lojas com uso</span><strong>{integer.format(data.summary.stores)}</strong></div>
            <div><span>Lojas em alerta</span><strong>{integer.format(data.summary.alerts)}</strong></div>
          </section>

          <p className={data.summary.alerts ? styles.notice : styles.description} role={data.summary.alerts ? 'status' : undefined}>
            {data.summary.alerts > 0
              ? `${integer.format(data.summary.alerts)} ${data.summary.alerts === 1 ? 'loja atingiu' : 'lojas atingiram'} o alerta mensal de ${cost(data.alert_nanos)} por loja.`
              : `Alerta de acompanhamento a partir de ${cost(data.alert_nanos)} por loja no mês.`}
          </p>
          {data.summary.unpriced > 0 && <p className={styles.notice} role="status">{integer.format(data.summary.unpriced)} chamadas ainda estão sem estimativa de preço. O total é parcial.</p>}

          {data.rows.length ? <>
            <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Tabela de consumo por aluna">
              <table>
                <thead><tr><th scope="col">Aluna e loja</th><th scope="col">Respostas</th><th scope="col">Tokens de entrada</th><th scope="col">Tokens de saída</th><th scope="col">Custo estimado</th></tr></thead>
                <tbody>{data.rows.map(row => <tr key={row.owner_id}>
                  <th scope="row"><strong>{row.student || row.email || 'Aluna sem nome cadastrado'}</strong>{row.store && <small>{row.store}</small>}{row.email && row.student && <small>{row.email}</small>}</th>
                  <td>{integer.format(row.responses)}</td>
                  <td>{integer.format(row.input_tokens)}{Number(row.cached_input_tokens) > 0 && <small>{integer.format(row.cached_input_tokens)} em cache</small>}</td>
                  <td>{integer.format(row.output_tokens)}</td>
                  <td><strong>{cost(row.cost_nanos_usd)}</strong>{row.unpriced > 0 && <small>Estimativa parcial</small>}{row.alert && <small className={styles.badge}>Em alerta</small>}</td>
                </tr>)}</tbody>
              </table>
            </div>
            {totalPages > 1 && <nav className={styles.paging} aria-label="Páginas do consumo">
              <button className={office.back} type="button" disabled={page === 1} onClick={() => setPage(value => value - 1)}>Anterior</button>
              <span>Página {page} de {totalPages}</span>
              <button className={office.back} type="button" disabled={page >= totalPages} onClick={() => setPage(value => value + 1)}>Próxima</button>
            </nav>}
          </> : <p className={styles.empty}>{query ? 'Nenhuma aluna ou loja encontrada para essa busca.' : 'Ainda não há consumo registrado nesse mês.'}</p>}
          <p className={styles.description}>A entrada inclui a busca de contexto. Os valores são em dólar e começam a ser registrados na ativação desta tela.</p>
        </>}
      </main>
    </div>
  )
}
