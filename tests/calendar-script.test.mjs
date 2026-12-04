import test from 'node:test'
import assert from 'node:assert/strict'
import { calendarScriptSections } from '../src/lib/calendarScript.js'

test('separa horários, instruções, falas e enquetes no roteiro de Stories', () => {
  const text = 'De manhã — 5 Stories\nMostre a primeira peça.\n“Qual você prefere?” 📲 Enquete “1” — “2”\n\nÀs 14h — Mais 10 peças\nMostre uma por Story.\n\nÀs 17h\nMostre as últimas.'
  const sections = calendarScriptSections(text)
  assert.deepEqual(sections.map(section => section.title), ['De manhã', 'Às 14h', 'Às 17h'])
  assert.deepEqual(sections[0].paragraphs, [
    { kind: 'instruction', text: '5 Stories\nMostre a primeira peça.' },
    { kind: 'speech', text: '“Qual você prefere?”' },
    { kind: 'sticker', text: '📲 Enquete “1” — “2”' },
  ])
  assert.equal(sections[2].paragraphs[0].text, 'Mostre as últimas.')
})

test('separa etapas do Reel e os cards do carrossel com ou sem texto na mesma linha', () => {
  const reel = 'Grave uma vendedora.\u2028Abertura\u2028“Oi.”\nFechamento: “Me chama.”\nLegenda\nFala com a gente.'
  assert.deepEqual(calendarScriptSections(reel).map(section => section.title), ['', 'Abertura', 'Fechamento', 'Legenda'])
  const carousel = 'Capa — “Três looks”\n\nCard 2: O primeiro.\nCard 3 — O segundo.'
  assert.deepEqual(calendarScriptSections(carousel).map(section => [section.title, section.paragraphs[0].text]), [
    ['Capa', '“Três looks”'], ['Card 2', 'O primeiro.'], ['Card 3', 'O segundo.'],
  ])
})

test('preserva numeração, parágrafos e quebras dos roteiros antigos', () => {
  const text = 'STORIES DO DIA\r\n1. FOTO: manchete.\r\n2. VÍDEO: apresente.\r\n\r\nFinalize no WhatsApp.'
  const sections = calendarScriptSections(text)
  assert.equal(sections[0].title, 'STORIES DO DIA')
  assert.deepEqual(sections[0].paragraphs.map(p => p.text), ['1. FOTO: manchete.\n2. VÍDEO: apresente.', 'Finalize no WhatsApp.'])
  assert.deepEqual(calendarScriptSections('  '), [])
})
