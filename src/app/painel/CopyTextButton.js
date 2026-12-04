import { useState } from 'react'

export default function CopyTextButton({ text, label = 'Copiar', accessibleLabel = label }) {
  const [status, setStatus] = useState('')

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setStatus('Copiado!')
    } catch {
      setStatus('Selecione o texto para copiar.')
    }
  }

  return <div className="copy-text-actions">
    <span role="status">{status}</span>
    <button type="button" className="copy-text-button" aria-label={accessibleLabel} onClick={copy}>{label}</button>
  </div>
}
