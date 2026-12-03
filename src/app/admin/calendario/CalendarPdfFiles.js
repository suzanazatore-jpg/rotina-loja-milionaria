'use client'

import { useState } from 'react'
import MonthlyPdfButton from '@/app/components/MonthlyPdfButton'
import { calendarPdfFormats } from '@/lib/calendarPdfFormats'

export default function CalendarPdfFiles({ mesAno, pdfs, onUpload, buttonStyle }) {
  const [sending, setSending] = useState('')
  const [message, setMessage] = useState(null)

  async function upload(event, formato) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    data.set('formato', formato)
    data.set('mes_ano', mesAno)
    setSending(formato)
    setMessage(null)
    try {
      await onUpload(data)
      form.reset()
      setMessage({ text: `PDF de ${calendarPdfFormats[formato]} publicado.` })
    } catch (error) {
      setMessage({ text: error.message, error: true })
    } finally {
      setSending('')
    }
  }

  return <section aria-label="PDFs por formato" style={{ display: 'grid', gap: '10px', marginTop: '18px' }}>
    <strong>PDFs por formato</strong>
    {Object.entries(calendarPdfFormats).map(([formato, label]) => {
      const published = pdfs.some(pdf => pdf.formato === formato)
      return <form key={formato} onSubmit={event => upload(event, formato)} style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <label style={{ display: 'grid', gap: '5px', fontSize: '13px' }}>
          PDF de {label}
          <input type="file" name="arquivo" accept=".pdf,application/pdf" required disabled={Boolean(sending)} />
        </label>
        <button type="submit" style={buttonStyle} disabled={Boolean(sending)}>{sending === formato ? 'Enviando…' : `${published ? 'Substituir' : 'Publicar'} ${label}`}</button>
        {published && <MonthlyPdfButton tipo="calendario" mes={mesAno} formato={formato} style={buttonStyle}>Baixar {label}</MonthlyPdfButton>}
      </form>
    })}
    {message && <p role={message.error ? 'alert' : 'status'} style={{ margin: 0, color: message.error ? '#f99' : '#74d8aa' }}>{message.text}</p>}
  </section>
}
