# Central de Decisões • DevControl

A revisão semanal começa por **Onde agir agora**: olhe primeiro disponibilidade e prazos; depois confira se os projetos evoluíram e escolha uma hipótese para validar. Use 7 dias para a operação da semana, 30 para comparação e 90 para olhar a tendência. A comparação é com uma janela anterior de tamanho igual, não com o mês calendário. Use o filtro de sistema para comparar um projeto consigo mesmo.

## Decisões por tipo de projeto

| Tipo | Medir agora no DevControl | Próxima métrica se houver instrumentação |
| --- | --- | --- |
| SaaS (agenda, barbearia) | Entregas, atrasos, clientes ativos e recorrência cadastrada | Uso por semana e retenção por estabelecimento |
| ERP e sistemas sob medida | Entregas aceitas, pendências vencidas e sinais de disponibilidade | Tempo economizado em uma rotina e taxa de retrabalho |
| Landing pages | Entrega registrada e funcionamento do link | Contatos qualificados e conversões com eventos reais |
| Lojas virtuais | Marcos da implantação e resposta do endereço público | Conversão e abandono de checkout no analytics da loja |

A evolução usa implantações datadas de cartões, inclusive histórico de cartões reabertos, contadas uma vez por janela. O prazo mediano conta dias corridos entre solicitação registrada e implantação, somente com as duas datas (a tela mostra o tamanho da amostra). Não confundir com lead time técnico do [DORA](https://dora.dev/guides/dora-metrics/), que vai do commit à produção. Adoção, conversão, margem, frequência real de deploy, falhas de deploy e disponibilidade contínua não foram instrumentadas neste módulo.

## Oportunidades

Registre melhoria ou lançamento com hipótese, próximo teste e critério de resultado. Use uma escala de 1 a 5 para impacto, confiança nas evidências e esforço. A prioridade sugerida é impacto × confiança ÷ esforço; não é previsão, aprovação ou estimativa de receita. Uma hipótese registrada cria um cartão em Solicitado sob um sistema existente; não cadastra clientes nem publica produtos. Para algo que já está no Kanban, reaproveite o cartão existente em vez de abrir outro.

## Saúde e caixa

A saúde é a checagem mais recente de cada URL. Inconclusivo não significa fora do ar; checagens de mais de sete dias são sinalizadas como antigas. Cobranças vencidas e tarefas abertas mostram a posição atual. Recebido usa a data da baixa; a recorrência cadastrada não é dinheiro recebido.

Teste do modelo: `node --test tests/decisions.test.cjs`.
