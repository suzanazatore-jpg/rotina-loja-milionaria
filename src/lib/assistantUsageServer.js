import { randomUUID } from 'node:crypto'
import { after } from 'next/server'
import { assistantUsage } from './assistantUsage.js'

export function trackAssistantUsage(db, ownerId, mode, { kind, model, usage, serviceTier, requestId }) {
  const entry = {
    id: kind + ':' + (requestId || randomUUID()),
    owner_id: ownerId,
    agent_mode: mode,
    kind,
    model: String(model || '').slice(0, 100),
    ...assistantUsage({ kind, model, usage, serviceTier }),
    created_at: new Date().toISOString(),
  }

  after(async () => {
    // Uma repetição segura cobre falhas temporárias sem interromper a resposta.
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const { error } = await db.from('assistant_usage_events').upsert(entry, { onConflict: 'id', ignoreDuplicates: true })
        if (!error) return
        if (attempt === 2) console.error('assistant_usage_write_failed', error.code)
      } catch {
        if (attempt === 2) console.error('assistant_usage_write_failed')
      }
    }
  })
}
