'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import TrafficDashboard from '../admin/trafego/TrafficDashboard'
import LinkedPanelFrame, { useLinkedPanelPreview } from '@/app/painel/LinkedPanelFrame'
import { reportPeriodSelection } from '@/lib/trafficReportDigest'

export default function Traffic() {
  const router = useRouter()
  const preview = useLinkedPanelPreview()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [selectedReport, setSelectedReport] = useState(null)
  const load = useCallback(() => supabase.auth.getSession()
    .then(async ({ data: { session } }) => {
      if (!session) { router.replace('/login'); return }
      const response = await fetch('/api/trafego', {
        headers: { Authorization: `Bearer ${session.access_token}` }, cache: 'no-store',
      })
      const body = await response.json()
      if (!response.ok) throw Error(body.error || 'Não foi possível carregar os relatórios.')
      const params = new URLSearchParams(window.location.search)
      const reports = body.reports || []
      const weekly = reportPeriodSelection(reports, params.get('from'), params.get('to'))
      setSelectedReport(reports.find(report => report.id === params.get('report'))
        || (weekly && reports.find(report => report.period_type === 'weekly'
          && report.period_start === weekly.period_start && report.period_end === weekly.period_end))
        || null)
      setData(body)
      setError('')
    })
    .catch(error => setError(error.message)), [router])
  useEffect(() => { load() }, [load])

  return <LinkedPanelFrame preview={preview} secao="trafego" titulo="Relatórios de tráfego" descricao="Confira o investimento e os resultados dos seus anúncios.">
    <main className="traffic-client-shell">
    {!preview && <Link href="/painel">← Meu aplicativo e minhas aulas</Link>}
    {error ? <section role="alert"><p>{error}</p><button onClick={load}>Tentar novamente</button></section>
      : !data ? <p>Carregando seus relatórios…</p>
      : data.pending ? <section className="td-panel">{!preview && <h1>Meus relatórios</h1>}<p>Seus relatórios aparecerão após a aprovação e vinculação da conta pela Suzana.</p></section>
      : <TrafficDashboard key={selectedReport?.id || 'latest'} {...data}
          editorial={preview}
          initialReport={selectedReport} initialAccountId={data.reports?.[0]?.client_id} onRefresh={load} />}
    </main>
  </LinkedPanelFrame>
}
