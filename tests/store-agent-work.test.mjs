import test from 'node:test'
import assert from 'node:assert/strict'
import { STORE_AGENT_WORK, storeAgentBrief } from '../src/lib/storeAgentWork.js'
import { appHelp, helpTopic } from '../src/lib/rotinaAppHelp.js'
import { storeDailyAction } from '../src/lib/storeDailyAction.js'

test('campanha e conteúdo passam os dados fornecidos e deixam opcionais vazios fora do pedido', () => {
  const campanha = storeAgentBrief(STORE_AGENT_WORK.vendas.brief, new URLSearchParams({
    oferta: '  Calças de linho (36–48) ', meta: '20 peças até sábado', publico: ' ',
  }))
  assert.match(campanha, /Calças de linho \(36–48\)/)
  assert.match(campanha, /20 peças até sábado/)
  assert.match(campanha, /mensagem de WhatsApp/)
  assert.doesNotMatch(campanha, /Pra quem/)

  const instagram = storeAgentBrief(STORE_AGENT_WORK.conteudo.brief, new URLSearchParams({
    formato: 'Reels', peca: 'Vestido de festa', chamada: 'Reservar no Direct',
  }))
  assert.match(instagram, /Reels/)
  assert.match(instagram, /Vestido de festa/)
  assert.match(instagram, /Reservar no Direct/)
  assert.doesNotMatch(instagram, /Calças de linho/)
})

test('ajuda abre Equipe, Minha marca e relatórios apenas quando há acesso', () => {
  const paths = [
    ['Como cadastro uma vendedora?', 'team_goals', 'equipe-vendas'],
    ['Onde vejo o relatório dos anúncios?', 'traffic', 'trafego'],
    ['Onde fica Minha marca?', 'calendar', 'minha-marca'],
    ['Onde vejo o calendário de postagens?', 'calendar', 'calendario'],
    ['Onde vejo as aulas ao vivo?', 'mentorship', 'mentoria'],
  ]
  for (const [question, entitlement, section] of paths) {
    assert.equal(appHelp(question, { contents: [entitlement], agents: true }).actions[0].section, section)
    assert.equal(appHelp(question, { contents: [], agents: true }).actions[0].section, 'suporte')
  }
  assert.equal(helpTopic('Onde vejo o relatório dos anúncios?'), 'traffic')
  assert.equal(helpTopic('Onde vejo as aulas ao vivo?'), 'mentorship')
  assert.equal(helpTopic('Onde vejo meu curso?'), undefined)
})

test('ajuda encaminha o texto para o agente escolhido e chama equipe se houver problema', () => {
  const question = 'Me ajuda a montar uma campanha pra girar estoque?'
  assert.deepEqual(appHelp(question, { agents: true }).actions[0], {
    label: 'Abrir Agente de vendas', section: 'agente-vendas', draft: question,
  })
  const content = 'Cria uma legenda para um Reels com vestidos?'
  assert.equal(appHelp(content, { agents: true }).actions[0].draft, content)
  assert.equal(appHelp(content).actions[0].section, 'suporte')
  assert.equal(appHelp('Meu calendário não carrega', { contents: ['calendar'] }).actions[0].section, 'suporte')
})

test('Hoje oferece uma ação disponível quando a aluna só pode abrir mentoria ou tráfego', () => {
  assert.equal(storeDailyAction({ access: {}, hasMentorship: true }).section, 'mentoria')
  assert.equal(storeDailyAction({ access: {}, hasTraffic: true }).section, 'trafego')
  assert.equal(storeDailyAction({ access: {}, hasCourses: true }).section, 'cursos')
  assert.equal(storeDailyAction({ access: {} }), null)
})
