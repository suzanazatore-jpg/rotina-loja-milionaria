import { calendarScriptSections } from '@/lib/calendarScript'
import CopyTextButton from './CopyTextButton'

export default function CalendarScript({ text, cores, ouro }) {
  const sections = calendarScriptSections(text)
  if (!sections.length) return null

  const script = sections
    .map(({ title, paragraphs }) => [title, ...paragraphs.map(paragraph => paragraph.text)].filter(Boolean).join('\n\n'))
    .join('\n\n')

  return <div className="interactive-calendar-script" style={{
    '--script-background': cores.card2,
    '--script-border': cores.borda,
    '--script-text': cores.tx,
    '--script-accent': ouro,
  }}>
    <CopyTextButton text={script} accessibleLabel="Copiar roteiro" />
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
