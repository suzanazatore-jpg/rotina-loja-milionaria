const GUIDE = [
  {
    search: /\b(lanc(ar|o|amento)|registr(ar|o))\b.*\b(venda|vendas|faturamento)\b|\bvendas? do dia\b/,
    requires: 'team_goals',
    label: 'Lançar vendas',
    section: 'lancar-venda',
    answer: 'Abre Vendas e metas e toca em Lançar vendas. Escolhe a data, coloca o valor vendido e a quantidade de vendas de cada vendedora e toca em Salvar lançamento.',
  },
  {
    search: /\b(meta|metas)\b/,
    requires: 'team_goals',
    label: 'Configurar meta',
    section: 'configurar-meta',
    answer: 'Abre Vendas e metas e toca em Configurar meta. Coloca o valor do mês, confere a distribuição pelos dias em que a loja abre e toca em Salvar meta do mês.',
  },
  {
    search: /\b(mentoria|mentorias|gravacao|gravacoes)\b|aulas? ao vivo|encontros? ao vivo/,
    requires: 'mentorship',
    label: 'Abrir Mentorias',
    section: 'mentoria',
    answer: 'Abre Aulas e materiais e toca em Mentorias. Escolhe a sua mentoria pra ver os encontros, as aulas e os materiais.',
  },
  {
    search: /aula|curso|certificado/,
    label: 'Ver meus cursos',
    section: 'cursos',
    answer: 'Abre Aulas e materiais e toca em Meus cursos. Os cursos que estão liberados pra você aparecem nessa tela.',
  },
  {
    search: /\b(calendario|postagem|postagens)\b/,
    requires: 'calendar',
    label: 'Abrir calendário',
    section: 'calendario',
    answer: 'Em Aulas e materiais, abre Calendário. Toca na data que você quer ver. O texto e as orientações pra postar aparecem no plano do dia.',
  },
  {
    search: /\bcampanha(s)?\b/,
    requires: 'campaigns',
    label: 'Abrir campanhas',
    section: 'campanhas',
    answer: 'Vai em Aulas e materiais, abre Campanhas e escolhe o mês. Cada fase tem uma orientação e os materiais pra colocar a ação em prática.',
  },
  {
    search: /preco|precific|margem|calculadora|lucro/,
    requires: 'pricing',
    label: 'Abrir calculadora',
    section: 'precificacao',
    answer: 'Na Calculadora de lucro, começa pelas despesas fixas. Depois que salvar, abre a etapa Precificação e Lucro pra calcular o preço da peça.',
  },
  {
    search: /tarefas?|checklist|marcar|minha rotina/,
    requires: 'routine',
    label: 'Abrir Minha rotina',
    section: 'rotina',
    answer: 'Abre Minha rotina e escolhe o dia. Quando terminar uma tarefa, toca em Marcar nessa tarefa.',
  },
  {
    search: /instalar|adicionar .* tela|baixar o app/,
    answer: 'Abre a Rotina no navegador do celular. No Android, procura Instalar app ou Adicionar à tela inicial no menu. No iPhone, abre o menu de compartilhamento do Safari e toca em Adicionar à Tela de Início.',
  },
  {
    search: /(?:notifica|dados|meu plano|meu acesso|telefone|whatsapp cadastrado)/,
    label: 'Abrir Meus dados',
    section: 'dados',
    answer: 'Abre Menu e toca em Meus dados. Lá você confere seu cadastro e encontra as opções de notificação.',
  },
]

const support = { label: 'Falar com a equipe', section: 'suporte' }

export function appHelp(question, { contents = [], agents = false } = {}) {
  const q = question.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
  if (/erro|travou|pagamento|reembolso|bloquead|senha|cobranca|cobraram/.test(q)) {
    return { answer: 'Me conta em qual tela isso aconteceu quando abrir o chamado. Se tiver um print da mensagem do app, manda junto pra equipe entender mais rápido.', actions: [support] }
  }
  const askingStrategy = /o que (eu )?(fa[çc]o|posto|falo|mando)|como (eu )?(vender|responder|fechar|melhorar|bater|atrair)|escrev|cria(r| um| uma)|me (da|ajuda) .*\b(ideia|roteiro|mensagem)/.test(q)
  if (askingStrategy && /venda|cliente|whats|post|campanha|story|stories|insta|meta|conteudo/.test(q)) {
    const content = /post|story|stories|insta|legenda|conteudo/.test(q)
    return {
      answer: content ? 'Essa é uma dúvida de conteúdo. Conta qual peça ou campanha você quer mostrar pra preparar o post no jeito da sua loja.' : 'Essa é uma dúvida de vendas. Conta o que aconteceu no atendimento ou em que parte a venda travou.',
      actions: agents ? [content ? { label: 'Abrir Conteúdo personalizado', section: 'agente-conteudo' } : { label: 'Abrir Agente de vendas', section: 'agente-vendas' }] : [support],
    }
  }
  const match = GUIDE.find(item => item.search.test(q))
  if (!match) return { answer: 'Qual tela você está tentando usar? Me conta o nome dela e o que você quer fazer ali. Se preferir, pode falar com a equipe.', actions: [support] }
  if (match.requires && !contents.includes(match.requires)) {
    return { answer: 'Essa ferramenta não apareceu entre os acessos da sua conta. A equipe pode conferir o que está liberado pra você.', actions: [support] }
  }
  return { answer: match.answer, actions: match.section ? [{ label: match.label, section: match.section }] : [] }
}
