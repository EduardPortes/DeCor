# Memorizar escrevendo

Aprovado pelo usuário em 24/12/2026. Substitui os quatro passos e o "Revelar" do documento do MVP.

**Por quê:** escrever obriga a lembrar cada palavra, e o app mede o resultado em vez de perguntar. Referência: Bible Memory, "só que melhorado". O usuário também quer guardar os erros e ver a evolução de cada texto.

## Pedido e aprovado
- Digita-se **a primeira letra** de cada palavra; acerto acende a palavra e a marca dela no arco.
- Três passos: **Escrever** (texto apagado, à vista), **Completar** (metade das palavras some, com escolha nova a cada vez) e **De cor** (só a referência).
- Uma letra errada dá segunda chance. A segunda errada mostra a palavra e conta erro. Acentos e maiúsculas não importam.
- "Não lembro" mostra a palavra e conta erro.
- As palavras erradas da última vez são as primeiras a sumir em Completar.
- Resultado automático: até 5% de erros vale "De cor"; até 20%, "Com esforço"; acima, "Esqueci". Um único erro nunca vale "Esqueci".
- As datas de revisão e o progresso existente continuam.
- **Guardar os erros e a evolução de cada texto, para análise.**

## Decisões nossas
- Primeira letra foi a recomendação; o usuário respondeu "ótimo" sem escolher a palavra inteira.
- Terminar Escrever sempre avança, porque o texto está à vista. Em Completar, "De cor" avança, "Com esforço" repete e "Esqueci" volta. Só De cor agenda datas; esquecer nele volta a Completar, ainda hoje.
- Conversão do progresso salvo: Ler → Escrever; Completar e Lembrar → Completar; Recitar → De cor. Datas e memória não mudam.
- Sair no meio não registra a tentativa; o versículo recomeça.
- Cada tentativa guarda palavras, erros (qual palavra, se foi letra errada ou "Não lembro", o que foi digitado), escorregões perdoados e duração. Tudo só no aparelho.
- A evolução fica na tela do versículo, aberta por Meus versículos: precisão de cada tentativa como marcas verticais, a primeira comparada com a mais recente, e as palavras mais erradas destacadas no texto. Respostas antigas, sem medição, não entram no gráfico.

## Fora do escopo
Digitar a palavra inteira, falar o versículo, ranking, metas e gráficos gerais de todos os textos.

## Caminhos considerados
- **Primeira letra com um campo invisível e o teclado do iPhone (escolhido):** teclado conhecido e em português. O iPhone só abre o teclado depois de um toque, então a tela tem o botão "Escrever".
- **Teclado próprio na tela:** abre sozinho, mas digitar é pior e ocupa mais do desenho.
- **Palavra inteira:** exige mais, mas é lento no celular, e a correção automática atrapalha.
