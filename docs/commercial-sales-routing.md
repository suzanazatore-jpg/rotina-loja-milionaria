# Registro manual — vendas somente
A Central registra pagamentos já recebidos e envia evento à fila de webhooks. Papo Reto valida origem e classificação. Não alterar captação de iscas, etiquetas de seleção, funis existentes ou integração Google Sheets durante esta fase.
## Formulário
Busca no catálogo completo por produto e código, oferta, cliente, intenção comercial, seleção opcional de etiqueta comercial real consultada no Papo Reto (não é atribuída pela Central), Pix, data, conta, referência bancária obrigatória. Valor recebido informado, nunca preenchido com preço esperado. Confira o pagamento e confirme o envio. Rascunhos pendentes são recuperáveis no formulário após recarregar ou trocar de dispositivo (mesma conta). O catálogo pode retornar até 32 KiB, separado do limite de recibo.
Vincule um pedido aprovado para um Pix complementar (somente um por pedido nesta fase); o comercial soma Pix + total do checkout sem juros, usando um único ID canônico. Pix isolado não cria pedido no gateway. Não cria contrato, cobrança, conversão, mensagem, acesso ou outro lançamento.
## Entrega
API disponível somente ao administrador; confirmação restrita à produção com outbox habilitado. Migrações criam rascunhos, tipo específico sale.manual_confirmed e RPC que trava o rascunho, revalida o pedido, ambiente live confirmado e associa apenas o destino fixo do Papo Reto. A confirmação transacional cria uma entrega; repetir não cria outra. A fila existente faz a entrega assinada e registra tentativas. A interface distingue rascunho da fila de entrega; não afirma lançamento financeiro.
## Condições de publicação
1. Papo Reto PR #380 revisado e publicado via workflow, receptor atualizado antes de confirmar Pix.
2. Aplicar migrações da Central por processo normal e revisar/publicar PR #105.
3. Verificar primeiros recibos reais, conciliar com fluxos existentes e só depois liberar projeções para os indicadores e planilha, sem repetir vendas históricas.
## Validação
Sete testes JS, lint focado e teste em PostgreSQL descartável (PGlite): carregar tests/manual-sales-db.test.sql, as três migrações (*drafts*, *event_type*, *confirm_manual_sale*) e tests/manual-sales-db-checks.sql nesta ordem. A confirmação repetida não encadeia outra entrega, não cria pedido e usa exclusivamente o novo destino. Nunca executar fixtures em produção.
