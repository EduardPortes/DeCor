# DeCor

App instalável no iPhone para memorizar versículos da Bíblia: todo dia ele mostra os que estão
prestes a ser esquecidos e faz você escrevê-los de memória, digitando a primeira
letra de cada palavra.

Precisa de Node `^22.22.3 || ^24.15.0 || >=26.0.0`. Instale as dependências com `npm install`.

| Para                               | Comando         |
| ---------------------------------- | --------------- |
| Rodar em `http://localhost:4200/`  | `npm start`     |
| Testar                             | `npm test`      |
| Gerar o site em `dist/`            | `npm run build` |
| Conferir camadas, testes e o build | `npm run check` |
| Redesenhar os ícones               | `npm run icons` |

## Conectar a API.Bible

Os textos bíblicos vêm da [API.Bible](https://api.bible), com a chave de cada usuário.

1. Crie uma conta em [api.bible](https://api.bible) e copie a chave.
2. No painel, abra _Plan → Edit Bible Licenses_ e escolha as 3 traduções.
3. No app, abra _Adicionar → Conectar à API.Bible_, cole a chave e toque em _Testar e salvar_.

A chave fica só no aparelho. **Nunca a coloque no código**, em testes, endereços ou commits: este
repositório é público.

## Publicar no GitHub Pages

O repositório é público: o código e a pasta `docs/` ficam visíveis para qualquer pessoa.

1. No GitHub, crie um repositório **público** chamado `DeCor`, vazio.
2. No repositório, abra _Settings → Pages_ e em _Source_ escolha **GitHub Actions**.
3. Ligue esta pasta ao repositório e envie o ramo `main`, que já deve ter o app:

   ```sh
   git remote add origin https://github.com/SEU_USUARIO/DeCor.git
   git push -u origin main
   ```

A cada envio para `main`, o GitHub testa, gera e publica o site em
`https://SEU_USUARIO.github.io/DeCor/`. O andamento aparece na aba _Actions_.

## Instalar no iPhone

> **Só adicione versículos depois de instalar.** O app instalado pode não enxergar o que foi
> salvo no Safari.

1. Abra o endereço do site no **Safari**.
2. Toque em _Compartilhar → Adicionar à Tela de Início_.
3. Abra o **DeCor** pelo ícone e então adicione os versículos.

Quando sair uma versão nova, o app se atualiza sozinho ao passar pela tela Hoje.
