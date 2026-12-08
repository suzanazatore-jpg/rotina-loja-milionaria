'use client'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import styles from '../../ContractFields.module.css'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'

const STATUS = { draft: 'Aguardando aprovação', pending: 'Aguardando assinatura', viewed: 'Visualizado', signed: 'Assinado', canceled: 'Cancelado' }
const ACCESS = { completed: 'Liberado', awaiting_signature: 'Aguardando assinatura', not_gated: 'Liberado no pagamento', retry: 'Falhou — liberar', awaiting_contract: 'Aguardando assinatura', disabled: 'Liberação desligada' }
const TASK_STATE = { ready: 'Na fila', retry: 'Nova tentativa pendente', processing: 'Processando', accepted: 'Aceito pelo serviço', completed: 'Concluído', canceled: 'Cancelado', failed: 'Falhou — revisar' }
const EVENTS = { created: 'Contrato gerado', approved: 'Aprovado para envio', sent: 'Link enviado', reminder_sent: 'Lembrete enviado', viewed: 'Visualizado', otp_sent: 'Código enviado', otp_failed: 'Código incorreto', document_mismatch: 'CPF divergente', signed: 'Assinado', pdf_generated: 'PDF gerado', pdf_failed: 'Falha no PDF', signed_copy_sent: 'Cópia enviada', access_released: 'Acesso liberado', access_failed: 'Falha ao liberar acesso', canceled: 'Cancelado' }
const when = v => v ? new Date(v).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '—'

export default function ContratosPage() {
  const router = useRouter()
  const [token, setToken] = useState('')
  const [data, setData] = useState(null)
  const [tab, setTab] = useState('contratos')
  const [filter, setFilter] = useState('')
  const [message, setMessage] = useState('')
  const [events, setEvents] = useState(null)
  const [draft, setDraft] = useState({})
  const [review, setReview] = useState(null)
  const [simulationPhone, setSimulationPhone] = useState('')
  const [sending, setSending] = useState(false)

  const load = useCallback(async (auth = token, status = filter) => {
    const r = await fetch(`/api/admin/contratos${status ? `?status=${status}` : ''}`, { headers: { Authorization: `Bearer ${auth}` }, cache: 'no-store' })
    const body = await r.json()
    if (!r.ok) { setMessage(body.error); return }
    setData(body)
    setDraft(Object.fromEntries(body.templates.map(t => [t.slug, { name: t.name, body: t.body }])))
  }, [token, filter])

  const openReview = useCallback(async (id, auth = token) => {
    const query = id ? `rascunho=${encodeURIComponent(id)}` : 'simulacao=evs'
    const r = await fetch(`/api/admin/contratos?${query}`, { headers: { Authorization: `Bearer ${auth}` }, cache: 'no-store' })
    const body = await r.json()
    if (!r.ok) { setMessage(body.error); return }
    setMessage('')
    setSimulationPhone('')
    setReview({ ...body, simulation: !id })
    document.getElementById('aprovacao')?.focus()
  }, [token])

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) { router.replace('/login'); return }
      setToken(session.access_token)
      await load(session.access_token, '')
      const linkedDraft = new URLSearchParams(window.location.search).get('rascunho')
      if (/^[0-9a-f-]{36}$/i.test(linkedDraft || '')) await openReview(linkedDraft, session.access_token)
    }).catch(() => setMessage('Não foi possível abrir os contratos. Atualize a página.'))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function act(payload, confirmText) {
    if (confirmText && !window.confirm(confirmText)) return
    setMessage('Processando…')
    const r = await fetch('/api/admin/contratos', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) })
    const body = await r.json()
    if (r.ok && payload.action === 'approve_and_send') {
      setReview(null)
      setMessage(body.delivery_needs_review ? 'Contrato aprovado. Confira as tentativas de envio.' : 'Contrato aprovado. Confira o envio no histórico.')
      await load()
      return
    }
    setMessage(r.ok ? payload.action === 'resend' ? 'Solicitação registrada. Confira as tentativas e o histórico.' : payload.action === 'retry_completion' ? 'Conclusão solicitada. Confira o estado do PDF e do acesso.' : payload.action === 'release_access' && body.fulfillment !== 'completed' ? 'O acesso continua pendente. Confira a configuração e o histórico.' : '✓ Feito.' : body.error)
    if (r.ok) load()
  }
  async function openPdf(id) {
    const r = await fetch(`/api/admin/contratos?pdf=${id}`, { headers: { Authorization: `Bearer ${token}` } })
    const body = await r.json()
    if (r.ok) window.open(body.url, '_blank', 'noopener'); else setMessage(body.error)
  }
  async function showEvents(c) {
    const r = await fetch(`/api/admin/contratos?eventos=${c.id}`, { headers: { Authorization: `Bearer ${token}` } })
    const body = await r.json()
    setEvents({ contract: c, list: body.eventos || [] })
  }
  async function approveReview() {
    if (review.simulation) {
      if (simulationPhone.trim()) {
        if (!window.confirm('Enviar um único link de teste ao WhatsApp informado?')) return
        setSending(true)
        setMessage('Enviando o teste pela Autentique…')
        try {
          const r = await fetch('/api/admin/contratos', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'send_autentique_simulation', phone: simulationPhone }) })
          const result = await r.json()
          if (!r.ok) { setMessage(result.error); return }
          setReview(null)
          setMessage(result.state === 'accepted'
            ? result.already_requested ? 'Este teste já foi aceito pela Autentique. Confira o WhatsApp.' : 'Teste aceito pela Autentique. Confira o link no WhatsApp.'
            : 'A solicitação de teste foi registrada. Confira a entrega antes de tentar outro envio.')
        } catch {
          setMessage('A resposta do teste ficou pendente. Confira a entrega no WhatsApp.')
        } finally { setSending(false) }
        return
      }
      if (!window.confirm('Confirmar a aprovação do contrato de exemplo?')) return
      setReview(null)
      setMessage('Simulação aprovada. O teste terminou nesta tela, sem envio de contrato.')
      return
    }
    setSending(true)
    try {
      await act({ action: 'approve_and_send', id: review.id, reviewed_hash: review.original_sha256 }, 'Aprovar este contrato e enviar o link de assinatura ao cliente?')
    } catch {
      setReview(null)
      setMessage('Confira o status do contrato no histórico antes de tentar novamente.')
      await load().catch(() => {})
    } finally { setSending(false) }
  }

  function changeFilter(status) {
    setReview(null)
    setFilter(status)
    load(token, status)
  }

  if (!data) return <main className="central-home"><p role="status" className="central-access">{message || 'Carregando contratos…'}</p></main>
  const sendingSimulation = review?.simulation && Boolean(simulationPhone.trim())
  const approvalHint = review?.simulation
    ? sendingSimulation ? 'Contrato fictício. A aprovação solicita um único link pela Autentique.' : 'Compra fictícia do EVS de 3 meses. A aprovação sem WhatsApp termina nesta tela.'
    : review
    ? review.delivery_blocker
    : 'Abra Revisar rascunho na lista de contratos para conferir os dados antes do envio.'
  return <main className="central-home">
    <div className="central-breadcrumb"><Link href="/admin/checkout/configuracoes">Configurações</Link><span>/</span><strong>Contratos</strong></div>
    <div className="central-dashboard-heading"><div><span className="central-eyebrow">CONTRATOS</span><h1>Contratos e assinaturas</h1><p>{data.autentique_ready ? 'Envios pela Autentique começam depois da aprovação do contrato.' : data.enabled ? 'Módulo ativo: compras de ofertas com contrato aguardam a assinatura para liberar o acesso.' : 'Envio automático desativado. Você já pode revisar e editar os modelos de contrato.'}</p></div></div>
    {data.delivery && <section className="central-chart-panel" aria-label="Estado dos envios">
      <h2>Envios e processamento</h2>
      <p>Fila: {data.delivery.queue_enabled ? 'habilitada' : 'pausada'} · WhatsApp: {({ botconversa: 'BotConversa', papo_reto: 'Papo_reto', disabled: 'pausado', invalid: 'configuração inválida' })[data.delivery.whatsapp.provider]}{data.delivery.whatsapp.provider !== 'disabled' && ` (${data.delivery.whatsapp.ready ? 'configurado' : 'configuração pendente'})`} · Brevo: {data.delivery.email_ready ? 'chave cadastrada' : 'configuração pendente'}</p>
      <p className="central-data-note">Configuração e aceite pelo serviço ainda precisam de validação de entrega. Os envios automáticos dependem também da ativação do módulo.</p>
    </section>}
    <nav className="central-product-tabs">{[['contratos', 'Contratos'], ['modelos', 'Modelos']].map(([k, l]) => <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}>{l}</button>)}</nav>
    {message && <p role="status" className="central-editor-message">{message}</p>}

    {tab === 'contratos' && <section id="aprovacao" tabIndex={-1} className={`central-chart-panel ${styles.approvalPanel}`} aria-labelledby="review-contract-title">
      <div className="central-section-heading">
        <h2 id="review-contract-title">{review?.simulation ? 'Simulação de contrato' : review ? 'Revisar contrato' : STATUS.draft}</h2>
        {review
          ? <button type="button" className="central-action" onClick={() => setReview(null)}>Fechar revisão</button>
          : <div className={styles.approvalFooter}>
            {filter !== 'draft' && <button type="button" className="central-action" onClick={() => changeFilter('draft')}>Ver rascunhos</button>}
            <button type="button" className="central-action" onClick={() => openReview()}>Simular contrato</button>
          </div>}
      </div>
      {review && <div className={styles.fields}>
        {review.simulation && data.autentique_ready && <label>WhatsApp para receber o teste (opcional)
          <input type="tel" autoComplete="off" maxLength={25} value={simulationPhone} onChange={e => setSimulationPhone(e.target.value)} />
        </label>}
        <label>Contrato preenchido<textarea readOnly value={sendingSimulation ? review.delivery_body : review.body} rows={16} /></label>
      </div>}
      <div className={styles.approvalFooter}>
        <button
          type="button"
          className={`central-primary ${styles.approvalButton}`}
          disabled={!review || sending || Boolean(review.delivery_blocker)}
          aria-describedby={approvalHint ? 'approval-hint' : undefined}
          onClick={approveReview}
        >{sendingSimulation ? 'Aprovar e enviar teste' : review?.simulation ? 'Aprovar simulação' : 'Aprovar e enviar'}</button>
        {approvalHint && <small id="approval-hint" className="central-data-note">{approvalHint}</small>}
      </div>
    </section>}

    {tab === 'contratos' && <section className="central-chart-panel">
      <div className="central-section-heading"><h2>Contratos</h2>
        <select aria-label="Filtrar contratos por status" value={filter} onChange={e => changeFilter(e.target.value)}><option value="">Todos</option>{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
      <div className="central-table-wrap"><table className="central-table"><thead><tr><th>Cliente</th><th>Oferta</th><th>Valor / prazo</th><th>Status</th><th>Acesso</th><th>Datas</th><th /></tr></thead><tbody>
        {data.contracts.map(c => <tr key={c.id}>
          <td>{c.customer?.name}<small>{c.customer?.email}</small><small>{c.customer?.phone}</small></td>
          <td>{c.offer}<small>Pedido {c.fields?.pedido}</small></td>
          <td>{c.fields?.valor_total}<small>{c.fields?.prazo}</small></td>
          <td><span className="central-badge">{c.status === 'pending' && ['sending', 'unconfirmed'].includes(c.fields?._autentique_delivery?.state) ? 'Envio a confirmar' : STATUS[c.status]}</span>{c.reminders_sent > 0 && <small>{c.reminders_sent} lembrete(s)</small>}</td>
          <td>{ACCESS[c.fulfillment_status] || c.fulfillment_status || '—'}</td>
          <td><small>Criado {when(c.created_at)}</small><small>Assinado {when(c.signed_at)}</small></td>
          <td>
            <button type="button" className="central-action" onClick={() => showEvents(c)}>Histórico</button>
            {c.fields?._autentique_delivery?.document_id && <a className="central-action" target="_blank" rel="noopener noreferrer" href={`https://painel.autentique.com.br/documentos/${encodeURIComponent(c.fields._autentique_delivery.document_id)}`}>Ver na Autentique</a>}
            {c.status === 'draft' && <button type="button" className="central-action" onClick={() => openReview(c.id)}>Revisar rascunho</button>}
            {c.link && <button type="button" className="central-action" onClick={async () => { try { await navigator.clipboard.writeText(c.link); setMessage('✓ Link copiado.') } catch { setMessage(c.link) } }}>Copiar link</button>}
            {c.link && <button type="button" className="central-action" onClick={() => act({ action: 'resend', id: c.id })}>Reenviar</button>}
            {c.has_pdf && <button type="button" className="central-action" onClick={() => openPdf(c.id)}>PDF</button>}
            {c.has_pdf && c.status === 'signed' && <button type="button" className="central-action" onClick={() => act({ action: 'regenerate_pdf', id: c.id, send_copy: true })}>Reenviar cópia</button>}
            {c.status === 'signed' && !c.has_pdf && <button type="button" className="central-action" onClick={() => act({ action: 'regenerate_pdf', id: c.id, send_copy: true })}>Gerar PDF</button>}
            {c.status === 'signed' && c.fulfillment_status !== 'completed' && <button type="button" className="central-action" onClick={() => act({ action: 'release_access', id: c.id })}>Liberar acesso</button>}
            {c.status === 'signed' && (!c.has_pdf || c.fulfillment_status !== 'completed') && <button type="button" className="central-action" onClick={() => act({ action: 'retry_completion', id: c.id })}>Retomar conclusão</button>}
            {(data.tasks || []).filter(task => task.contract_id === c.id).slice(0, 4).map(task => <small key={task.id}>{task.channel === 'internal' ? 'Conclusão' : task.channel === 'email' ? 'E-mail' : 'WhatsApp'}: {TASK_STATE[task.state] || task.state} · {task.attempts} tentativa(s)</small>)}
            {(c.link || c.status === 'draft') && <button type="button" className="central-action" onClick={() => act({ action: 'cancel', id: c.id }, 'Cancelar este contrato? O link deixa de funcionar e o acesso não será liberado.')}>Cancelar</button>}
          </td>
        </tr>)}
        {!data.contracts.length && <tr><td colSpan={7}>{filter === 'draft' ? 'Nenhum contrato aguardando aprovação.' : 'Nenhum contrato encontrado.'}</td></tr>}
      </tbody></table></div>
      {events && <div className="central-chart-panel"><div className="central-section-heading"><h2>Histórico — {events.contract.customer?.name}</h2><button type="button" className="central-action" onClick={() => setEvents(null)}>Fechar</button></div>
        <ul>{events.list.map((e, i) => <li key={i}>{when(e.created_at)} — {EVENTS[e.type] || e.type}{e.channel ? ` (${e.channel === 'whatsapp' ? 'WhatsApp' : 'e-mail'})` : ''}{e.detail?.status && e.detail.status !== 'sent' ? ` — ${e.detail.status}` : ''}{e.ip ? ` · IP ${e.ip}` : ''}</li>)}</ul>
      </div>}
    </section>}

    {tab === 'modelos' && data.templates.map(t => <section key={t.slug} className="central-chart-panel">
      <div className="central-section-heading"><h2>{t.name}</h2><small>Versão {t.version} · atualizado {when(t.updated_at)}</small></div>
      <div className={styles.fields}>
        <label>Nome<input value={draft[t.slug]?.name || ''} onChange={e => setDraft({ ...draft, [t.slug]: { ...draft[t.slug], name: e.target.value } })} /></label>
        <label>Texto do contrato<textarea rows={22} value={draft[t.slug]?.body || ''} onChange={e => setDraft({ ...draft, [t.slug]: { ...draft[t.slug], body: e.target.value } })} /></label>
      </div>
      <p className="central-data-note">Use <code># Título</code> e <code>## Cláusula</code> para títulos. Campos automáticos: {data.fields.map(f => <code key={f} style={{ marginRight: 6 }}>{`{${f}}`}</code>)}</p>
      <button type="button" className="central-primary" onClick={() => act({ action: 'save_template', slug: t.slug, ...draft[t.slug] })}>Salvar nova versão</button>
    </section>)}
  </main>
}

