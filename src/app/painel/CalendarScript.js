import { calendarScriptSections } from '@/lib/calendarScript'

export default function CalendarScript({ text, cores, ouro }) {
  return <div className="interactive-calendar-script" style={{
    '--script-background': cores.card2,
    '--script-border': cores.borda,
    '--script-text': cores.tx,
    '--script-accent': ouro,
  }}>
    {calendarScriptSections(text).map(({ title, paragraphs }, index) => (
      <section key={index} className="interactive-calendar-script-section">
        {title && <h5>{title}</h5>}
        {paragraphs.map(({ kind, text }, paragraphIndex) => (
          <p key={paragraphIndex} className={`script-${kind}`}>{text}</p>
        ))}
      </section>
    ))}
  </div>
}
