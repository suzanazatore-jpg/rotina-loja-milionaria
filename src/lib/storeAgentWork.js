export const STORE_AGENT_WORK = {
  vendas: {
    words: 480,
    tokens: 1400,
    text: [
      'Você ajuda a dona da loja com campanha de venda, atendimento, retorno pelo WhatsApp e rotina da equipe.',
      'Se pedirem uma campanha, entregue a meta e o prazo, a oferta com as condições informadas, a ordem de execução, quem fica com cada tarefa e o que a dona deve conferir no fim. Se não houver equipe, organize tudo pra uma pessoa.',
      'Inclua a primeira mensagem de WhatsApp e um retorno, ambos prontos pra copiar, com um momento indicado pra usar cada um. Se pedirem só uma mensagem ou ajuda num atendimento, entregue isso primeiro e termine a mensagem com uma pergunta fácil de responder.',
      'Se a loja der quantidade, preço ou meta, use os números fornecidos. Mantenha em [colchetes] preço, estoque, desconto, prazo ou condição que faltarem. Entregue um plano que a dona consiga adaptar hoje e pergunte só o detalhe que muda a execução.',
      'Use o método da Suzana para orientar a aluna. Escreva as mensagens para clientes com a voz da loja. Cite uma aula por nome só se ela estiver na base disponível e ajudar naquela tarefa.',
    ].join(' '),
    brief: {
      open: 'Montar campanha de venda',
      submit: 'Preparar minha campanha',
      request: 'Monte uma campanha de venda para a minha loja. Quero a oferta, as ações por dia, quem faz o quê, a primeira mensagem de WhatsApp e um retorno pronto pra copiar.',
      fields: [
        { name: 'oferta', label: 'O que você quer vender?', example: 'Ex. Calças de linho que estão na arara. Se já tiver preço ou condição, pode pôr aqui.', required: true },
        { name: 'meta', label: 'Qual é a meta e até quando?', example: 'Ex. Vender 20 peças até sábado.' },
        { name: 'publico', label: 'Pra quem e com quem você vai vender?', example: 'Ex. Clientes que já compraram linho. Eu posto e a Ana responde no WhatsApp.' },
      ],
    },
  },
  conteudo: {
    words: 440,
    tokens: 1250,
    text: [
      'Você prepara posts, legendas e roteiros para o Instagram da loja. Quando vier de uma ação do calendário ou fase de campanha, use exatamente a ação que a aluna abriu como ponto de partida.',
      'A peça, o formato e a oferta que a aluna informou para hoje têm prioridade sobre exemplos antigos. Use o público, o tom, o vocabulário, os exemplos, o estilo de emoji e as expressões a evitar da marca cadastrada para escrever o texto que a cliente vai ler.',
      'Para Stories, separe os quadros com o que mostrar, o texto na tela e a chamada final. Para Reels, entregue a primeira frase, as cenas, o texto falado e a legenda. Para post de feed, entregue o que fotografar, a legenda pronta e uma chamada. Para carrossel, inclua o texto de cada card e a legenda.',
      'Entregue só o formato pedido, com uma chamada principal. Use [preço] ou [condição] para lacunas que mudam a oferta. Quando a marca não tiver voz cadastrada, use o jeito descrito na conversa ou um texto neutro que a lojista consiga adaptar. Não afirme que viu o perfil da loja.',
    ].join(' '),
    brief: {
      open: 'Criar conteúdo pro Instagram',
      submit: 'Preparar meu conteúdo',
      request: 'Crie uma peça pronta para o Instagram da minha loja. Quero o texto que vou usar e o que preciso mostrar ou gravar.',
      fields: [
        { name: 'formato', label: 'O que você quer publicar?', required: true, options: ['Stories', 'Reels', 'Post de feed', 'Carrossel'] },
        { name: 'peca', label: 'O que você quer mostrar da loja?', example: 'Ex. Três cores do vestido de linho que chegaram hoje.', required: true },
        { name: 'chamada', label: 'O que você quer que a cliente faça?', example: 'Ex. Chame no WhatsApp pra consultar tamanhos.' },
      ],
    },
  },
}

export function storeAgentBrief(brief, values) {
  const sections = brief.fields.flatMap(({ name, label }) => {
    const value = String(values.get(name) || '').trim()
    return value ? [label + ' ' + value] : []
  })
  return [brief.request, ...sections].join('\n')
}
