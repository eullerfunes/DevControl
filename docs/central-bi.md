# Central de BI — DevControl

A antiga entrada Dashboard agora é Central de BI. Existem nove visões, com períodos de 7, 30 e 90 dias e filtro de projeto: Visão geral, Sistemas, Clientes, Kanban, Financeiro, Evolução, Monitoramento, Oportunidades e Qualidade (dados e configurações). Os elementos de leitura e operação do restante do aplicativo foram preservados. Gráficos SVG têm tabela equivalente e não usam scripts/fontes de terceiros.

## Semântica e decisões
- **Visão geral:** caixa no período usa data da baixa, compara com uma janela anterior de tamanho igual e não usa data do vencimento como data de recebimento.
- **Sistemas:** inclui entregas registradas, clientes ativos, carteira recorrente, caixa e último teste disponível. Projetos arquivados não entram na análise e o agrupador geral não entra na contagem de projetos.
- **Clientes:** recorrência é mensalidade cadastrada de clientes ativos; média exclui isentos e avulsos; concentração toma os três maiores contratos recorrentes sobre a recorrência.
- **Kanban e Evolução:** a idade mediana usa cartões com solicitação datada; duração da entrega requer também uma implantação datada. São etapas do DevControl, não métricas de deploy.
- **Financeiro:** realização é valor baixado com data até hoje sobre o valor que vence na janela. Pontualidade se refere à contagem de pagamentos no prazo entre as baixas datadas para os vencimentos da janela. Próximos vencimentos não pagos cobrem hoje até 29 dias adiante. Atraso é anterior a hoje.
- **Monitoramento:** cobertura usa última checagem há até sete dias. Resultados são amostras, não uptime. O alerta não usa testes antigos nem considera inconclusivo como queda.
- **Oportunidades:** recebível atrasado é recuperação de caixa, pipeline reflete mensalidades cadastradas em negociação, hipótese não tem previsão. O BI não altera preços, não aciona clientes e não registra novas contas.
- **Qualidade:** dá visibilidade a registros em falta e aponta de volta à operação para corrigir onde o dado nasce.

Sem instrumentação específica, o BI não estima margem, conversão, retenção, adoção ou uptime contínuo.
Validação do modelo: `node --test tests/*.test.cjs`.
