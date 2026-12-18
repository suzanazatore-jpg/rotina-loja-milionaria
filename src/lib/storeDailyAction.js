function normalize(value) {
  return (value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

export function routineAction(task, access) {
  const title = normalize(task?.titulo)
  if (!title) return null

  if (access.goals && (task.icone === 'goals' || /\bmeta(s)?\b/.test(title))) {
    return /lanc|registr|faturamento/.test(title)
      ? { button: 'Lançar vendas de hoje', section: 'lancar-venda' }
      : { button: 'Ver minha meta', section: 'vendas' }
  }
  if (task.icone === 'content' || /\bstor(y|ies)\b|\breels?\b|\bpost(ar|agem|s)?\b|gravar/.test(title)) {
    return access.assistant
      ? { mode: 'conteudo', button: 'Preparar meu conteúdo', prompt: 'Transforma esta tarefa em um conteúdo pra minha loja. Diz o que eu mostro, o que eu falo e como eu fecho.' }
      : access.calendar ? { button: 'Abrir meu calendário', section: 'calendario' } : null
  }
  if (access.campaigns && (task.icone === 'campaigns' || /campanh/.test(title))) {
    return { button: 'Ver a campanha', section: 'campanhas' }
  }
  if (access.assistant && (['comments', 'users'].includes(task.icone) || /whatsapp|retom|retorno|prospect|cliente|atendimento|recuperar|pos.venda/.test(title))) {
    return { mode: 'vendas', button: 'Preparar essa conversa', prompt: 'Me ajuda a aplicar essa tarefa na minha loja. Se couber WhatsApp, escreve uma mensagem curta que minha equipe possa adaptar e enviar.' }
  }
  return null
}

export function storeDailyAction({ access, goalReady, goal, task, calendar, campaign, hasCourses, hasMentorship, hasTraffic }) {
  if (access.goals && goalReady && !goal) {
    return {
      title: 'Quanto sua loja precisa vender este mês?',
      description: 'Coloca a meta do mês pra ver quanto precisa vender em cada dia de loja aberta.',
      section: 'configurar-meta',
      button: 'Definir minha meta',
    }
  }
  if (task) {
    return {
      ...(routineAction(task, access) || { button: 'Abrir minha rotina', section: 'rotina' }),
      title: task.titulo,
      description: task.descricao,
      taskId: task.id,
      context: ['Tarefa da loja', task.titulo, task.descricao].filter(Boolean).join('\n'),
    }
  }
  if (access.calendar && calendar) {
    return {
      title: calendar.title,
      description: calendar.description || 'Olha o que está previsto pra hoje e adapta pro jeito da sua loja.',
      ...(access.assistant ? {
        mode: 'conteudo', button: 'Adaptar pra minha loja',
        prompt: 'Adapta este conteúdo do calendário pra minha loja. Diz o que mostrar e escreve o texto pronto.',
        context: [calendar.title, calendar.channel, calendar.content_format, calendar.description, calendar.product_cta, calendar.content_text].filter(Boolean).join('\n'),
      } : { section: 'calendario', button: 'Abrir o calendário' }),
    }
  }
  if (access.campaigns && campaign) {
    return { title: 'Coloca a campanha do mês em prática', description: campaign.titulo, section: 'campanhas', button: 'Ver o próximo passo da campanha' }
  }
  if (hasMentorship) {
    return { title: 'Veja sua mentoria', description: 'Confere o próximo encontro ou retoma uma aula da sua mentoria.', section: 'mentoria', button: 'Abrir Mentorias' }
  }
  if (hasTraffic && !hasCourses) {
    return { title: 'Confere seus anúncios', description: 'Abre o relatório e olha os resultados do período.', section: 'trafego', button: 'Abrir Tráfego pago' }
  }
  if (hasCourses) {
    return { title: 'Retoma sua aula', description: 'Abre o curso e segue de onde você parou.', section: 'cursos', button: 'Meus cursos' }
  }
  return null
}
