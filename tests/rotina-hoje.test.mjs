import test from 'node:test'
import assert from 'node:assert/strict'
import { routineAction, storeDailyAction } from '../src/lib/storeDailyAction.js'
import { appHelp } from '../src/lib/rotinaAppHelp.js'

const access = { goals: true, calendar: true, campaigns: true, assistant: true }

test('a missing monthly goal routes to its setup before asking to check progress', () => {
  const action = storeDailyAction({ access, goalReady: true, goal: 0, task: { icone: 'goals', titulo: 'Conferir a meta do dia' } })
  assert.equal(action.section, 'configurar-meta')
  assert.equal(action.taskId, undefined)
})

test('a routine action passes the task context to the right agent only when allowed', () => {
  const task = { id: 'whatsapp', titulo: 'Retomar as clientes que ficaram de decidir', descricao: 'Separe as três conversas abertas.' }
  const action = storeDailyAction({ access, goalReady: true, goal: 20_000, task })
  assert.equal(action.mode, 'vendas')
  assert.equal(action.taskId, task.id)
  assert.ok(action.context.includes(task.descricao))
  assert.equal(routineAction(task, { ...access, assistant: false }), null)
  assert.equal(routineAction({ titulo: 'Fazer Stories e Status' }, access).mode, 'conteudo')
})

test('calendar adaptation includes the actual action and falls back to its screen', () => {
  const calendar = { title: 'Três looks da arara', content_text: 'Mostre o caimento no corpo.' }
  const action = storeDailyAction({ access, calendar })
  assert.equal(action.mode, 'conteudo')
  assert.ok(action.context.includes(calendar.content_text))
  assert.equal(storeDailyAction({ access: { ...access, assistant: false }, calendar }).section, 'calendario')
})

test('app help opens the actual sales form and respects plan access', () => {
  const question = 'Como eu lanço as vendas do dia?'
  assert.equal(appHelp(question, { contents: ['team_goals'] }).actions[0].section, 'lancar-venda')
  assert.equal(appHelp(question).actions[0].section, 'suporte')
  assert.equal(appHelp('Onde vejo as aulas ao vivo?', { contents: ['mentorship'] }).actions[0].section, 'mentoria')
})

test('help sends strategy and human support questions to the correct places', () => {
  assert.equal(appHelp('O que eu posto no Instagram?', { agents: true }).actions[0].section, 'agente-conteudo')
  assert.equal(appHelp('Como eu vendo pelo WhatsApp?', { agents: false }).actions[0].section, 'suporte')
  assert.equal(appHelp('Minha compra foi cobrada duas vezes', { agents: true }).actions[0].section, 'suporte')
})
