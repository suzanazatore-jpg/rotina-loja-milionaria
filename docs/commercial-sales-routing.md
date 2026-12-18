# Registro manual e roteamento de vendas — fase de preparação
## Objetivo e princípio
Central registra pedido aprovado e pagamento externo legítimo, sem forjar cobrança Pagar.me.
Papo Reto classifica cada venda sem substituir a Tag Original do contato. Planilha é projeção histórica, não fonte concorrente para novas operações.
## Fase 1 nesta alteração
- Tela administrativa em Vendas > Registrar venda manual: catálogo completo sincronizado (inclusive inativos identificados), busca por código/nome, oferta, cliente existente ou cadastro em rascunho, tipo declarado e sugestões opcionais de origem/etiqueta para revisão no CRM, data/conta/valor do Pix e referência opcional.
- Um Pix externo e um pedido pago existente podem ser associados a um rascunho, verificando cliente e oferta. Separação de subtotal comercial e total do checkout.
- API com verificação da sessão do administrador, RLS restritiva, chave idempotente com hash, proteção de unicidade de pedido e referência bancária quando preenchida.
- Nenhum efeito comercial na produção: rascunhos não criam pedidos, notificações, contratos, acessos, conversões Meta ou lançamento financeiro. A migração deve ser aplicada apenas quando a funcionalidade for publicada e testada.
- Nenhum roteador ou associação de etiquetas de produto na Central. A classificação final pertence exclusivamente ao Papo Reto.
## Próximas fases necessárias antes de liberar confirmação
1. Inventariar produtos e ofertas, mapear por código estável; nunca inferir categoria apenas pelo nome. Resolver assinaturas, reservas, treinamento presencial e produtos legados; etiquetas do contato e do catálogo não são suficientes por si sós.
2. API autenticada entre Central e Papo Reto para buscar as etiquetas reais do CRM e a Tag Original confirmada do contato; manter essa origem imutável. A tela de rascunho registra sugestões textuais, sem atribuir etiquetas; substituir pela busca de etiquetas reais antes da confirmação.
3. A venda canônica precisa ter ID estável, valor comercial, data e origem, tipo, produto/oferta, pagamentos associados e status. Vincular pedido efetivamente pago sem emitir novo pedido Pagar.me; pagamento manual isolado tem referência própria. Não repetir onboarding, contrato, acesso, cobrança nem conversão Meta de pedido já processado. Tratar vários pagamentos externos com tabela de parcelas de pagamento e unicidade de referência.
4. A Central deve publicar um evento autenticado e idempotente para o Papo Reto, e exclusivamente o Papo Reto deve classificar, aplicar etiquetas e distribuir Financeiro e planilha. Atualizar registro existente por ID, não inserir duplicata. Tratar cancelamento/estorno como novo evento do registro. A aba de vendas internas deve guardar valor real e tag original separadamente da categoria.
5. Roteamento: iscas gratuitas -> Isca_Gratuita (sem receita); venda nova mentoria -> Comprou_Mentoria; nova gestão de tráfego -> Ass_Clube_Trafego; low ticket -> Comprou_Perpetuo; renovação, upsell e recorrência -> Funil_Interno. Classificações desconhecidas -> revisão. Confirmar exceções da operação.
6. Alterar processamento horário legado apenas depois de demonstrar equivalência em modo sombra: Resumo_Diario e Comprou_Mentoria são consultados hoje, deixando outras abas fora da importação individual. Pabbly Atualizar Funil e Vendas envia hoje somente colunas de captação/agenda, apesar de ler A:K. Não desativar enquanto estiver sendo comparado.
7. Conciliar os três casos já identificados, preservando IDs, lançamentos e contatos existentes. Conferir pagamentos externos em leitura; não criar venda duplicada. Corrigir fórmulas que usam valor fixo de renovação e categorias diferentes.
## Validação
Testes estáticos de regras executados; necessário teste de integração com banco de homologação e revisão de segurança antes da publicação. Não rodar teste que envie mensagens ou simule pagamento aprovado real.

## Estado da integração
O receptor nativo de eventos pagos/estornados/recorrentes do Papo Reto está ativo em modo conferência (PR #380 no repositório botconversa-fake). Não escreve contatos, etiquetas, Financeiro ou planilha. Registro Pix e captura de iscas exigem adaptadores próprios antes da ativação.
