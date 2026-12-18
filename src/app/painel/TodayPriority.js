'use client'

import { AskAgentButton } from '@/app/components/AgentChat'

export default function TodayPriority({ action, onNavigate, onComplete, onSupport, busy, error, remaining, cores, ouroGrad }) {
  if (!action) return null
  return <section className="rotina-today-priority" aria-labelledby="today-action-title" style={{
    '--priority-surface': cores.card,
    '--priority-text': cores.tx,
    '--priority-secondary': cores.tx2,
    '--priority-border': cores.borda,
    '--priority-fill': ouroGrad,
  }}>
    <header><span>Comece por aqui</span>{remaining > 0 && <small>{remaining} {remaining === 1 ? 'tarefa restante' : 'tarefas restantes'}</small>}</header>
    <h2 id="today-action-title">{action.title}</h2>
    {action.description && <p>{action.description}</p>}
    <div className="rotina-today-priority-actions">
      {action.mode
        ? <AskAgentButton mode={action.mode} label={action.button} prompt={action.prompt} context={action.context}
            onNavigate={onNavigate} onOpenSupport={onSupport} enabled primary />
        : <button className="rotina-today-cta" type="button" onClick={() => onNavigate(action.section)}>{action.button}</button>}
      {action.taskId && <button className="rotina-today-done" type="button" onClick={() => onComplete(action.taskId)} disabled={busy}>{busy ? 'Salvando…' : 'Já fiz essa tarefa'}</button>}
    </div>
    {error && <p role="alert">{error}</p>}
  </section>
}
