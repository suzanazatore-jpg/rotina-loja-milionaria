const GUIDE = [
  {
    search: /instalar|adicionar .* tela|baixar o app/,
    answer: 'Abre a Rotina no navegador do celular. No Android, procura Instalar app ou Adicionar à tela inicial no menu. No iPhone, abre o menu de compartilhamento do Safari e toca em Adicionar à Tela de Início.',
  },
  {
    search: /(?:adicion|cadastr|ativ|inativ|configur|meta).*(?:equipe|vendedor)|(?:equipe|vendedor).*(?:adicion|cadastr|ativ|inativ|meta)/,
    requires: 'team_goals',
    label: 'Abrir Equipe',
    section: 'equipe-vendas',
    answer: 'Abre Vendas e metas e toca em Equipe. Escreve o nome da vendedora e toca em Adicionar. Se ela já está na lista, confere se está ativa. Nessa tela você também salva a meta de cada vendedora.',
  },
  {
    search: /\b(lanc(ar|o|amento)|registr(ar|o))\b.*\b(venda|vendas|faturamento)\b|\bvendas? do dia\b/,
    requires: 'team_goals',
    label: 'Lançar vendas',
    section: 'lancar-venda',
    answer: 'Abre Vendas e metas e toca em Lançar vendas. Escolhe a data, coloca o valor vendido e a quantidade de vendas de cada vendedora e toca em Salvar lançamento. Se a lista estiver vazia, cadastre uma vendedora em Equipe.',
  },
  {
    search: /\b(meta|metas)\b/,
    requires: 'team_goals',
    label: 'Configurar meta',
    section: 'configurar-meta',
    answer: 'Abre Vendas e metas e toca em Configurar meta. Coloca o valor do mês, confere os dias em que a loja abre e toca em Salvar meta do mês.',
  },
  {
    search: /\b(mentoria|mentorias|gravacao|gravacoes)\b|aulas? ao vivo|encontros? ao vivo/,
    requires: 'mentorship',
    label: 'Abrir Mentorias',
    section: 'mentoria',
    answer: 'Abre Aulas e materiais e toca em Mentorias. Escolhe a sua mentoria pra ver os encontros, as aulas e os materiais.',
  },
  {
    search: /aula|curso/,
    label: 'Ver meus cursos',
    section: 'cursos',
    answer: 'Abre Aulas e materiais e toca em Meus cursos. Escolhe o curso e toca em Começar curso ou Continuar de onde parei.',
  },
  {
    search: /\bcalendario\b|\bpostagens?\b/,
    requires: 'calendar',
    label: 'Abrir calendário',
    section: 'calendario',
    answer: 'Em Aulas e materiais, abre Calendário. Toca na data que você quer ver. O texto e as orientações pra postar aparecem no plano do dia.',
  },
  {
    search: /\bcampanhas?\b/,
    requires: 'campaigns',
    label: 'Abrir campanhas',
    section: 'campanhas',
    answer: 'Vai em Aulas e materiais, abre Campanhas e escolhe o mês. Cada fase tem orientações e materiais pra colocar a ação em prática.',
  },
  {
    search: /minha marca|voz (da|do|de) (marca|loja|perfil)/,
    requires: 'brand',
    label: 'Abrir Minha marca',
    section: 'minha-marca',
    answer: 'Abre Menu e toca em Minha marca. Preenche os dados da loja, coloca exemplos do seu jeito de falar, escolhe o tom e salva. O Conteúdo personalizado usa esses dados quando prepara seus textos.',
  },
  {
    search: /anuncios?|trafego|relatorio de trafego/,
    requires: 'traffic',
    label: 'Abrir Tráfego pago',
    section: 'trafego',
    answer: 'Abre Tráfego pago pelos acessos do seu plano e escolhe o período que você quer conferir.',
  },
  {
    search: /preco|precific|margem|calculadora|lucro/,
    requires: 'pricing',
    label: 'Abrir calculadora',
    section: 'precificacao',
    answer: 'Na Calculadora de lucro, começa pelas despesas fixas. Depois que salvar, abre Precificação e Lucro pra calcular o preço da peça.',
  },
  {
    search: /tarefas?|checklist|marcar|minha rotina/,
    requires: 'routine',
    label: 'Abrir Minha rotina',
    section: 'rotina',
    answer: 'Abre Minha rotina e escolhe o dia. Quando terminar uma tarefa, toca em Marcar. Em Hoje, você também pode tocar em Já fiz essa tarefa.',
  },
  {
    search: /notifica|meus dados|meu plano|meu acesso|telefone|whatsapp cadastrado/,
    label: 'Abrir Meus dados',
    section: 'dados',
    answer: 'Abre Menu e toca em Meus dados. Lá você confere o cadastro, as informações do plano e as opções de notificação.',
  },
]

const support = { label: 'Falar com a equipe', section: 'suporte' }

function normalize(question) {
  return question.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

function intent(question) {
  if (/\berro\b|travou|nao abre|nao carrega|pagamento|reembolso|bloquead|senha|cobrad|cobranca|cobraram|certificado/.test(question)) return { support: true }
  const askingStrategy = /o que (eu )?(faco|posto|falo|mando)|como (eu )?(vender|responder|fechar|melhorar|bater|atrair)|(?:montar|planejar|criar|fazer) (?:uma )?campanha|escrev|cria(r| um| uma)|me (da|ajuda) .*\b(ideia|roteiro|mensagem)/.test(question)
  const appNavigation = /\bonde\b|qual tela|qual menu|como (eu )?(abro|acho|encontro|uso|acesso)|dentro do app/.test(question)
  if (!appNavigation && askingStrategy && /venda|cliente|whats|post|campanha|story|stories|insta|meta|conteudo|legenda|reels/.test(question)) {
    return { agent: /post|story|stories|insta|legenda|conteudo|reels/.test(question) ? 'conteudo' : 'vendas' }
  }
  return { guide: GUIDE.find(item => item.search.test(question)) }
}

export function helpTopic(question) {
  return intent(normalize(question)).guide?.requires
}

export function appHelp(question, { contents = [], agents = false } = {}) {
  const { support: needsSupport, agent, guide } = intent(normalize(question))
  if (needsSupport) {
    return { answer: 'Quando abrir o chamado, me conta em qual tela isso aconteceu. Se tiver um print da mensagem do app, manda junto pra equipe entender mais rápido.', actions: [support] }
  }
  if (agent) {
    if (!agents) return { answer: 'Os agentes de Vendas e Conteúdo não apareceram entre os acessos da sua conta. A equipe pode conferir o seu plano.', actions: [support] }
    const content = agent === 'conteudo'
    return {
      answer: content ? 'Abre Conteúdo personalizado. Sua pergunta vai junto, e você pode completar com a peça que quer mostrar.' : 'Abre o Agente de vendas. Sua pergunta vai junto, e você pode completar com o que aconteceu na loja.',
      actions: [{ label: content ? 'Abrir Conteúdo personalizado' : 'Abrir Agente de vendas', section: 'agente-' + agent, draft: question }],
    }
  }
  if (!guide) return { answer: 'Qual tela você está tentando usar? Me conta o nome dela e o que você quer fazer ali. Se preferir, pode falar com a equipe.', actions: [support] }
  const allowed = guide.requires === 'brand'
    ? contents.includes('calendar') || contents.includes('campaigns')
    : !guide.requires || contents.includes(guide.requires)
  if (!allowed) {
    return { answer: 'Essa ferramenta não apareceu entre os acessos da sua conta. A equipe pode conferir o que está liberado pra você.', actions: [support] }
  }
  return { answer: guide.answer, actions: guide.section ? [{ label: guide.label, section: guide.section }] : [] }
}
