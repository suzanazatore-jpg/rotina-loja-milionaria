import { useState } from 'react'
import { calendarScriptSections } from '@/lib/calendarScript'

export default function CalendarScript({ text, cores, ouro }) {
  const sections = calendarScriptSections(text)
  const [copyStatus, setCopyStatus] = useState('')

  async function copyScript() {
    const script = sections
      .map(({ title, paragraphs }) => [title, ...paragraphs.map(paragraph => paragraph.text)].filter(Boolean).join('\n\n'))
      .join('\n\n')
    try {
      await navigator.clipboard.writeText(script)
      setCopyStatus('Copiado!')
    } catch {
      setCopyStatus('Selecione o texto para copiar.')
    }
  }

  if (!sections.length) return null

  return <div className="interactive-calendar-script" style={{
    '--script-background': cores.card2,
    '--script-border': cores.borda,
    '--script-text': cores.tx,
    '--script-accent': ouro,
  }}>
    <div className="interactive-calendar-script-actions">
      <span role="status">{copyStatus}</span>
      <button type="button" className="interactive-calendar-copy-button" aria-label="Copiar roteiro" onClick={copyScript}>Copiar</button>
    </div>
    {sections.map(({ title, paragraphs }, index) => (
      <section key={index} className="interactive-calendar-script-section">
        {title && <h5>{title}</h5>}
        {paragraphs.map(({ kind, text }, paragraphIndex) => (
          <p key={paragraphIndex} className={`script-${kind}`}>{text}</p>
        ))}
      </section>
    ))}
  </div>
}
