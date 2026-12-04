const SECTION = /^(de manhã|ainda à tarde|à tarde|à noite|ao meio-dia|no fim do dia|às \d{1,2}h(?:\d{2})?|stories do dia|abertura(?: na tela)?|fechamento(?: na tela)?|legenda|capa|roteiro(?: ou slides completos)?|(?:card|slide) \d+(?:\/\d+)?)(?:\s*[:—–-]\s*(.*))?$/iu
const STICKER = /^(.*[”"])\s+(📲\s*.+)$/u

export function calendarScriptSections(text) {
  const sections = []
  let section = { title: '', paragraphs: [] }
  let joinPrevious = false

  function addLine(line) {
    const kind = /^\s*[“"]/.test(line) ? 'speech' : line.startsWith('📲') ? 'sticker' : 'instruction'
    const previous = section.paragraphs.at(-1)
    if (joinPrevious && kind === 'instruction' && previous?.kind === kind) {
      previous.text += `\n${line}`
    } else {
      section.paragraphs.push({ kind, text: line })
    }
    joinPrevious = kind === 'instruction'
  }

  for (const rawLine of String(text || '').split(/\r\n?|[\n\u2028\u2029]/u)) {
    const line = rawLine.trim()
    if (!line) {
      joinPrevious = false
      continue
    }
    const heading = line.match(SECTION)
    if (heading) {
      if (section.title || section.paragraphs.length) sections.push(section)
      section = { title: heading[1], paragraphs: [] }
      joinPrevious = false
    }
    const content = heading ? heading[2] : line
    if (!content) continue
    const sticker = content.match(STICKER)
    if (sticker) {
      addLine(sticker[1])
      addLine(sticker[2])
    } else {
      addLine(content)
    }
  }
  if (section.title || section.paragraphs.length) sections.push(section)
  return sections
}
