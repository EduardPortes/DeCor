# DeCor: plano do MVP

Dec 22, 2026

## Foco do MVP

O DeCor, app de memorização de versículos, faz uma coisa: todo dia, mostra os versículos que você está prestes a esquecer e faz você dizê-los de memória.

Um versículo novo passa por quatro passos, cada um com menos apoio:

1.  **Ler** o texto completo.

2.  **Completar** o texto com algumas palavras apagadas.

3.  **Lembrar** só com a primeira letra de cada palavra.

4.  **Recitar** vendo apenas a referência.

Depois de recitar, você revela o texto e responde “Esqueci”, “Com esforço” ou “De cor”. A resposta define a próxima revisão: logo, se esqueceu; cada vez mais espaçada, se lembrou.

**O MVP deu certo se**, depois de duas semanas, você abre o app quase todo dia e recita de cor versículos que não sabia antes.

**Fica fora do MVP:** login, outras pessoas, Bíblia completa para navegar, áudio, sequências de dias com cobrança e publicação na App Store.

## Telas

Cinco telas bastam. O app abre direto na primeira, e a revisão do dia começa com um toque.

| Tela | O que mostra | O que você faz |
|----|----|----|
| Hoje | Quantos versículos revisar e a referência do próximo | Começa a revisão |
| Revisão | Um versículo por vez, em tela cheia, no passo em que ele está | Recita, revela o texto e responde como foi |
| Pacotes | Conjuntos prontos por tema, na tradução escolhida | Adiciona o pacote inteiro ou só alguns versículos |
| Adicionar | Campos para referência, tradução e texto | Busca pela referência ou cola o texto de outra tradução |
| Meus versículos | A lista completa, com o passo de cada um e a próxima revisão | Busca, edita, apaga e salva uma cópia de segurança |

## Pacotes e traduções

Um pacote guarda só uma lista de referências, como Salmos 23:1 e João 3:16. O texto vem da tradução que você escolher, então o mesmo pacote serve para todas.

| Traduções | De onde vem o texto | Situação |
|----|----|----|
| Bíblia Livre | Arquivo dentro do app | [Creative Commons](https://ebible.org/porbr2018/copyright.htm), com crédito aos autores |
| Nova Bíblia Viva, edição aberta | Arquivo dentro do app | [Creative Commons](https://ebible.org/details.php?id=poronbv), com crédito e mesma licença |
| ARA, ARC, NAA, NTLH e NVT | [API.Bible](https://api.bible/bibles) | Protegidas; o [plano gratuito](https://care.api.bible/article/378-comparing-api-bible-plans) permite até 3, sem fins comerciais |
| NVI | API.Bible | Exige [acordo próprio com o detentor dos direitos](https://docs.api.bible/quick-start/licensing-and-access) |
| Qualquer outra | Texto colado por você | Para seu uso pessoal |

A proposta é começar pelas duas traduções livres: funcionam sem internet, sem chave e sem servidor. Antes de incluí-las, falta conferir se os arquivos trazem a Bíblia completa.

**O que muda com a API.Bible**

- A [chave de acesso não pode ser exposta](https://api.bible/terms-and-conditions) a terceiros, e o código do site é público. A saída é um pequeno servidor que guarde a chave ou, no uso pessoal, você digitar a sua no iPhone. Falta testar se a API aceita essa segunda forma.

- O plano gratuito tem limite de [5.000 chamadas por mês](https://care.api.bible/article/378-comparing-api-bible-plans).

- Textos salvos no aparelho precisam ser [conferidos a cada 30 dias](https://api.bible/terms-and-conditions).

**Pacotes iniciais sugeridos:** Primeiros passos, Ansiedade e paz, Fé, Oração, Sabedoria e Salmos conhecidos, com 8 a 12 versículos cada.

## Tecnologia para iPhone

A recomendação é um site instalável na tela de início (PWA): não tem taxa nem prazo de validade e abre em tela cheia, como um app.

| Caminho | Custo | Precisa de Mac | Limite principal |
|----|----|----|----|
| **Site instalável (recomendado)** | Sem taxa | Não | Lembrete diário próprio exigiria um servidor |
| App nativo, conta gratuita da Apple | Sem taxa | Sim, para usar o Xcode | [Para de abrir após 7 dias](https://expo.dev/blog/apple-developer-program-explained-free-vs-paid), até reinstalar |
| App nativo, conta paga | [US\$ 99 por ano](https://expo.dev/blog/apple-developer-program-explained-free-vs-paid) | Sim, para usar o Xcode | Mais trabalho antes da primeira versão |

O nativo só compensa se widgets na tela bloqueada ou publicação na App Store virarem prioridade.

**Como seria feito**

- **Base:** Angular 22 com TypeScript. O [suporte oficial a PWA](https://angular.dev/ecosystem/service-workers/getting-started) cuida da instalação e do uso sem internet.

- **Repetição espaçada:** a biblioteca aberta [ts-fsrs](https://www.npmjs.com/package/ts-fsrs), de licença MIT, calcula a data de cada revisão.

- **Dados:** os versículos ficam só no seu iPhone. O sistema [pode apagar dados de sites](https://webkit.org/?p=14403) quando falta espaço. O app pedirá armazenamento persistente, e a cópia de segurança em arquivo cobre o risco que restar.

- **Hospedagem:** GitHub Pages. No plano gratuito, [o repositório precisa ser público](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages). Ficariam visíveis o código e o site vazio, nunca os seus versículos.

- **Lembrete diário:** no MVP, um alarme no app Lembretes do iPhone.

## Arquitetura

As telas e as regras nunca sabem onde os dados ficam. Trocar o banco do iPhone por uma API significa escrever uma nova implementação da camada de dados, sem refazer as telas.

| Camada | Responsabilidade | O que conhece |
|----|----|----|
| Telas | Mostrar e receber toques | Só os casos de uso |
| Casos de uso | Adicionar versículo, listar os de hoje, registrar revisão | As regras e o contrato de dados |
| Regras | Passos de memorização e data da próxima revisão | Nada de Angular nem de banco |
| Contrato de dados | Define as operações: salvar, buscar, listar, apagar | Só os modelos |
| Implementação atual | Guarda no banco do iPhone (IndexedDB) | O contrato |
| Implementação futura | Chama a API, por exemplo em Spring | O contrato |

O Angular escolhe a implementação em um único ponto de configuração. Os textos bíblicos seguem a mesma ideia, com um contrato separado: hoje leem um arquivo do app e, no futuro, podem vir da API.Bible.

**O que é guardado**

- **Versículo:** referência, tradução, texto e datas de criação e alteração.

- **Progresso:** passo atual, nível de memorização e data da próxima revisão.

- **Revisões:** data e resposta de cada uma, para manter o histórico.

**Cuidados desde o início para a API caber depois**

- Todas as operações de dados são assíncronas, como seriam em uma chamada de rede.

- Os identificadores são UUIDs gerados no aparelho, para não colidirem ao sincronizar.

- Itens apagados ficam marcados como apagados, para a exclusão poder chegar a outros aparelhos.

- A cópia de segurança tem número de versão e serve para importar os dados na API.

Uma API ainda traria trabalho próprio: login, sincronização e solução de conflitos entre aparelhos.

## Direção visual

O app é escuro, com um brilho verde-água suave e um único elemento de destaque por tela. As referências são o Opal e o Guitar Wiz, sem roxo e sem laranja.

<img src="decor-mvp-esboco.png" style="width:6in;height:4.09091in" alt="Três telas escuras do app: Hoje com um anel de progresso, revisão com palavras escondidas e resposta em fundo verde" />

- **Do Opal:** fundo quase preto, anel de progresso com brilho e uma informação grande no centro.

- **Do Guitar Wiz:** arco de marcas como o do afinador, botões redondos translúcidos e fundo que muda de cor quando você acerta.

- **Botões:** brancos com texto preto para a ação principal; translúcidos para o resto.

- **Arco da revisão:** cada marca é uma palavra do versículo. Ela se apaga quando a palavra é escondida e acende ao revelar.

- **Letras:** a fonte do próprio iPhone, forte e grande no versículo. O esboço usa a Inter, que é parecida.

- **Sem clichês:** nada de cruzes, pergaminhos ou fotos de pôr do sol.

Texto do esboço: Salmos 119:11, [Bíblia Livre](https://ebible.org/porbr2018/PSA119.htm), de Diego Santos, Mario Sérgio e Marco Teles, [CC BY 3.0 Brasil](https://ebible.org/porbr2018/copyright.htm).

## Etapas de construção

Cada etapa termina com algo que você testa no iPhone antes de a próxima começar.

1.  **Revisar de verdade.** Adicionar um versículo, passar pelos quatro passos e receber a data da próxima revisão. O app já fica instalado no iPhone com o nome DeCor e guarda os dados, com as camadas separadas desde o início.

2.  **Visual completo.** Pacotes, escolha de tradução e as cinco telas com o visual escuro, o anel, o arco de palavras e as animações.

3.  **Uso diário seguro.** Funcionamento sem internet, cópia de segurança e restauração, busca e edição.

4.  **Duas semanas de uso.** Você usa todo dia e ajustamos o que incomodar.

**Depois do MVP, se fizer falta:** traduções protegidas pela API.Bible, pacotes criados por você, lembrete próprio do app, API com sincronização entre aparelhos e uso por outras pessoas.

## O que aprovar

- [ ] Foco e os quatro passos de memorização

- [ ] As cinco telas, os pacotes e as traduções

- [ ] Site instalável, com repositório público no GitHub

- [ ] Direção visual

- [ ] Ordem das etapas

## Decisões de 23/12/2026

Complementam o documento onde ele deixava uma regra em aberto. Valem sobre o esboço quando houver diferença.

- **Ritmo:** o versículo novo passa pelos quatro passos na mesma sessão, intercalado com outros versículos quando houver. Sair no meio não perde o passo.
- **Respostas nos passos 2 e 3:** "De cor" avança um passo, "Com esforço" repete e "Esqueci" volta um. Só o passo 4 (Recitar) agenda datas.
- **Primeira recitação:** a revisão seguinte é sempre no dia seguinte. Depois disso, o intervalo vem do `ts-fsrs`.
- **Esquecer no passo 4:** volta ao passo 3 e continua para hoje.
- **Meta de lembrança: 93%, com intervalo máximo de 180 dias.** No padrão da biblioteca (90%), acertar duas vezes saltaria de 1 para 18 dias, longo demais para decorar palavra por palavra. Com 93%, a sequência de "De cor" é 1, 8, 25, 66, 165 e 180 dias.
- **Pacotes:** são um catálogo por temas. O usuário escolhe o pacote inteiro ou alguns versículos, e todos os escolhidos entram para memorizar. O app não limita quantos por dia. As revisões vencidas vêm antes dos versículos novos.
- **Restaurar cópia de segurança:** junta com o que já existe, e vale a alteração mais recente de cada item. Nunca apaga o que só existe no aparelho.
- **Adicionar (pedido após o teste da Etapa 1):** a referência é escolhida por toque, em três passos: livro, capítulo e versículo. Dá para escolher um versículo ou um trecho seguido do mesmo capítulo. Nas traduções livres, o texto aparece sozinho; em outra tradução, a referência é escolhida do mesmo jeito e o texto é colado. Substitui a digitação da referência.
- **Traduções (mudou):** os textos vêm da API.Bible, com até 3 traduções protegidas no plano gratuito. As duas Bíblias dentro do app saem do MVP. O usuário digita a própria chave no iPhone, e ela fica só no aparelho, fora do código e da cópia de segurança. Testado em 23/12: a API aceita chamadas diretas do navegador com a chave no cabeçalho.
- **Sem internet:** revisar funciona com o que já foi salvo; buscar versículos novos exige conexão.
- **Obrigações com a API.Bible:** uso sem fins comerciais, link para https://api.bible, créditos da tradução, aviso de exibição (FUMS) e conferência dos textos salvos a cada 30 dias.
- **Memorizar escrevendo (24/12):** os quatro passos e o "Revelar" dão lugar a três passos com digitação da primeira letra. Ver `2026-12-24-memorizar-escrevendo-design.md`.
