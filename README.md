# Foco do dia

Técnicas de foco, tarefas do dia com tempo estimado e um resumo de pra onde foi o tempo. Funciona sem o Claude.

## Onde fica cada parte

| Parte | Onde roda | Pasta |
|---|---|---|
| Tela do app | Render: <https://foco-do-dia-luana.onrender.com> | `public/` |
| Login, sincronização e backup no Drive | Cloudflare Worker `foco-do-dia` + banco D1 `foco-do-dia` | `worker/` |

O Render publica sozinho a cada mudança neste repositório, em um ou dois minutos.

## Como mudar o app pelo celular

1. Aqui no GitHub, abra o arquivo e toque no lápis.
2. Faça a mudança e toque em **Commit changes**.
3. Espere um ou dois minutos e reabra o app.

O que costuma mudar:

- **Técnicas, textos e minutos:** `public/tecnicas.js`. Para criar uma técnica, copie um bloco `{ ... },` inteiro e troque o `id`.
- **Frase do rodapé:** procure `Vá no seu ritmo` em `public/index.html`.
- **Cores:** a linha `:root{` no começo de `public/index.html`.

Os minutos de cada técnica também mudam dentro do app, em **Ajustes**, sem mexer em código.

**Quebrou?** Abra **Commits** aqui no GitHub, veja o que mudou no último e desfaça. Ou, no Render, abra o serviço, vá em **Events** e use **Rollback** em uma versão que funcionava.

## Dados, login e backup

Tudo é salvo primeiro no aparelho. Quem entra com o Gmail tem os mesmos dados em todos os aparelhos (banco D1, na Cloudflare) e um backup por dia no Google Drive, na pasta **Foco do dia (backups)**. Ficam os 30 mais recentes; os mais antigos vão para a lixeira do Drive. Para trazer um de volta: **Ajustes > Restaurar do Drive**.

O app só enxerga no Drive os arquivos que ele mesmo criou. Nenhum dado pessoal nem senha fica neste repositório, que é público.

### Chaves do Google (uma vez só)

1. Em <https://console.cloud.google.com>, escolha ou crie um projeto e ative a **Google Drive API**.
2. Em **Google Auth Platform**, preencha nome e e-mail, com público **Externo**, e publique o app (**Em produção**). Em modo de teste, o Google corta o acesso a cada 7 dias.
3. Em **Clientes**, crie um do tipo **Aplicativo da Web** com este URI de redirecionamento autorizado: `https://foco-do-dia.luanaflopo.workers.dev/retorno`
4. Na Cloudflare, em **Workers & Pages > foco-do-dia > Settings > Variables and Secrets**, crie `GOOGLE_CLIENT_ID` (texto) e `GOOGLE_CLIENT_SECRET` (segredo).

Quem pode entrar: a variável `EMAILS`, no mesmo lugar, com os Gmails separados por vírgula. `SITE` é o endereço do Render, sem barra no fim.

## Mudar o servidor

`worker/index.js` quase nunca precisa mudar, e uma mudança aqui **não** vai sozinha para a Cloudflare. Cole o arquivo em **Workers & Pages > foco-do-dia > Edit code** no painel da Cloudflare, ou rode `npx wrangler deploy` dentro de `worker/`.
