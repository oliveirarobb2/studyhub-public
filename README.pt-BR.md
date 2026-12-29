# StudyHub

🌐 [English](README.md) | **Português (BR)** | [Español](README.es.md)

**Sua fonte única de verdade para estudar.**

O StudyHub é um workspace de estudos self-hosted e livre de distrações que reúne suas **notas em Markdown + LaTeX**, **quadros de escrita à mão (Canvas)**, **PDFs**, **gravações de áudio**, **aulas do YouTube**, **fotos de quadro branco** e **links da web** — salvo no **seu próprio Google Drive** e assistido pelo **Gemini**.

> **Nota:** Este repositório é uma **release para download e deploy**. Sinta-se à vontade para baixar, fazer fork ou clonar para hospedar sua própria instância privada — edições diretas/pull requests não são aceitos neste repositório.

---

## Capturas de Tela

| Workspace & Barra Lateral Redimensionável | Subseções Aninhadas & Breadcrumbs |
| :---: | :---: |
| ![Workspace](docs/screenshots/workspace.png) | ![Subseções](docs/screenshots/subsections.png) |

| Editor Dividido de Notas & LaTeX | Painel do Assistente Gemini |
| :---: | :---: |
| ![Editor LaTeX](docs/screenshots/latex-editor.png) | ![Painel Gemini](docs/screenshots/gemini-assistant.png) |

| Player do YouTube + Notas com Timestamp | Player de Áudio + Transcrição Literal |
| :---: | :---: |
| ![YouTube](docs/screenshots/youtube-notes.png) | ![Transcrição de Áudio](docs/screenshots/audio-transcription.png) |

---

## Principais Recursos

- **Organização Estruturada e Personalizável:**
  - Crie, renomeie, mude cor/ícone e exclua categorias principais (**Classes**, **Topics**, **Projects** ou categorias personalizadas), com **Subseções** aninhadas ilimitadas (`parentId`), breadcrumbs clicáveis, contadores acumulados, **Fixados (Pinned)** e **Rascunhos (Sketch)**.
  - **Reorganização por arrastar e soltar (Drag & Drop)** para categorias principais e seções/subseções irmãs (mantendo a hierarquia raiz), com ordem personalizada (`order`) salva localmente e sincronizada no Google Drive.
  - **Exclusão segura de seções/subseções:** escolha entre apagar apenas a seção (subindo os arquivos para a seção pai ou Rascunhos) ou apagar a seção junto com todas as subseções, itens e arquivos no Drive.
  - **Busca Global (`Ctrl+K`):** busca tanto **Seções/Subseções** (ignorando acentos e maiúsculas, com clique direto para abrir) quanto todos os itens de estudo.
- **Notas + LaTeX ao Vivo:**
  - Editor Markdown com visualização dividida redimensionável (`Write` / `Split` / `Preview`), equações **KaTeX** inline (`$...$`) e em bloco (`$$...$$`), **tabelas GFM com bordas completas**, barra de snippets matemáticos, `[[Wiki-links]]` clicáveis e recuo de primeira linha + `Tab` / `Shift+Tab`.
  - **Abrir Aba (`Open Tab`):** abre um preview ampliado e atualizado em tempo real em outra aba do navegador (acompanha edições e troca de tema ao vivo).
  - **Exportação para PDF vetorial** preservando equações, recuos de parágrafo e bordas de tabela.
- **Grafo de Conhecimento Interativo & Organização com Dois Endereços (Temas, Profundidade & Pontes):**
  - Acessível pelo ícone de grafo entre a busca e o Calendário (ao fechar volta exatamente para a seção/arquivo aberto), com modos **Conceitos & Profundidade** (caminhos orgânicos flexíveis de 2 a 4 níveis com cobertura **Base / Intermediário / Avançado**) e **Seções & Pontes**.
  - **Barra Lateral com Alternador (`Seções` | `Grafo`):** alterne no topo da coluna esquerda entre sua árvore manual de Seções e a árvore temática do Grafo (recolhida por padrão, drag-and-drop entre irmãos em qualquer nível sincronizado no Drive, ordem alfabética para novos ramos, breadcrumbs e cartões interativos de subtemas) — cada arquivo mantém ambos os endereços de forma independente.
  - **Mapeamento incremental com IA (baixo consumo de tokens):** analisa apenas arquivos novos/editados com resumos compactos + seu vocabulário de caminhos e conceitos existente, salvando `aiContext` em cada item e sincronizando automaticamente no `index.json` do Google Drive.
  - Conecta arquivos relacionados de seções diferentes por conceitos da IA, tags, `[[Wiki-links]]` e similaridade local — além de **sugestões de pré-requisitos e aprofundamento com IA** com criação em 1 clique de **`+ Nota em Sketch`** (já pré-mapeada) ou subseção.
- **Calendário de Estudos + Planejador de Ementa por IA:**
  - Calendário mensal acessível ao lado da barra de pesquisa com adição/edição manual (`Estudo`, `Prova`, `Trabalho`, `Revisão`), marcação de concluídos, filtro por seção e sincronização com o Google Drive.
  - **Plano com IA (Ementas Vinculadas & Atualização Inteligente):** envie um novo arquivo de ementa (`PDF`, `Imagem`, `.txt`, `.md`) — salvo automaticamente na seção e sincronizado no Google Drive — ou escolha um arquivo já salvo no StudyHub. Cada evento fica vinculado ao arquivo fonte (`sourceItemId`); se você editar ou substituir a ementa depois, o StudyHub sinaliza automaticamente e permite ao Gemini atualizar as atividades pendentes preservando tudo o que já foi concluído — ou excluir o arquivo junto com todas as tarefas vinculadas em um clique. Ao fechar o calendário, você volta exatamente para a seção/arquivo que estava aberto.
  - **Timer de Estudos:** botão no cabeçalho ao lado do Calendário com modo **Timer regressivo** (atalhos `5/15/25/45/60m` + tempo personalizado) e **Cronômetro**, tempo ao vivo no cabeçalho e alerta sonoro suave opcional.
- **Calculadora Científica Flutuante + Plotter de Gráficos:**
  - Janela flutuante arrastável e redimensionável verticalmente com alternância `DEG`/`RAD`, fechamento automático de parênteses em funções e histórico clicável.
  - **Resolvedor de Equações (`f(x) = 0`):** digite qualquer expressão com `x` (ex.: `x^2 - 4`, `cos(x)`, `2x + 1 = 5`) para encontrar raízes reais e plotar automaticamente a curva com marcação das raízes na aba **Gráfico**.
  - **Plotter Interativo:** plota até 5 funções `f(x)` simultâneas com arrasto (pan), zoom com scroll e leitura de coordenadas `(x, y)` ao passar o mouse.
  - **Salvar na Seção:** exporte todo o histórico de cálculos como nota em tabela Markdown ou o gráfico como imagem PNG direto para a pasta da seção atual.
- **Canvas de Escrita à Mão:** Tela sensível à pressão para caneta/stylus (caneta, marca-texto, borracha, cores, espessura, desfazer/refazer) com fundos **quadriculado / pautado / em branco**. Salva PNGs no Google Drive e converte escrita à mão em LaTeX via Gemini Vision.
- **PDF, Áudio, YouTube, Imagens & Links:**
  - Upload via arrastar e soltar para PDFs, áudios (`.mp3`, `.wav`, `.ogg`, `.opus`, `.oga`, `.m4a`, `.aac`, `.flac`, `.wma`, `.webm`), imagens e notas `.md`/`.txt`, além de **painel lateral de Anotações e Notas redimensionável**.
  - **PDFs:** visualizador integrado com anotações por página (`p.12`), botão **Abrir em Janela** para leitura confortável em janela separada e leitura nativa pelo Gemini.
  - **Áudio:** gravação direta do microfone, upload, reprodução com timestamps clicáveis e **transcrição literal** em 1 clique direto na caixa pesquisável de **Transcrição**.
  - **YouTube:** player integrado via YouTube IFrame API com **marcador de tempo ao vivo** (acompanha reprodução e pausa automaticamente), pulo instantâneo (`seekTo`), preenchimento automático do título do vídeo e anotações `mm:ss` clicáveis (espelhado em `.md` na pasta `notes/` do Drive).
  - **Links da Web:** título automático a partir da URL/página, **resumo conciso com IA** em 1 clique (refinando o título e substituindo o texto das notas) e botão **Criar Nota** (também espelhado em `.md` na pasta `notes/` do Drive).
  - **Imagens / Quadros Brancos:** visualização ampliada + **Download** e **Extrair Texto / LaTeX** em 1 clique.
- **Temas & Idiomas:**
  - Botão de troca rápida de tema na barra superior alternando entre **Escuro**, **Claro** e **Cinza**.
  - Interface disponível em **Inglês**, **Português** e **Espanhol** (nas Configurações).
- **Assistente Gemini Integrado:**
  - Modos **Este Item** (anexa nativamente PDFs, imagens ou áudios abertos), **Minha Biblioteca** (pesquisa notas, transcrições e anotações) e **Web** (pesquisa no Google).
  - Ações rápidas: **Criar Nota**, **Inserir na nota** e **Salvar na Transcrição**.
- **Sandbox `/demo` Embutido:**
  - Acessar `/demo` abre um **sandbox 100% isolado no navegador** com dados de exemplo e IA simulada (zero chamadas ao seu servidor, Google Drive ou chave Gemini).
  - Visitantes podem opcionalmente colar sua própria chave gratuita do Gemini nas Configurações do Demo (as chamadas vão direto do navegador para o Google).
- **Segurança & Propriedade dos Dados:**
  - **Senha de Acesso** opcional (`APP_PASSWORD`) + **2FA via Google Authenticator** (`TOTP_SECRET`, RFC 6238 puro, zero dependências).
  - Limite de tentativas por IP contra força bruta (8 falhas → bloqueio de 5 minutos `429`), `crypto.timingSafeEqual`, cookies `HttpOnly` / `Secure` / `SameSite=Lax`, sanitização XSS com **DOMPurify**, validação CSRF `state` no OAuth e cabeçalhos de segurança padrão.
  - Usa o escopo restrito **`drive.file`** do OAuth para que o StudyHub só acesse sua própria pasta `StudyHub/`.
  - **Trava de aba única** evita edições conflitantes em abas simultâneas no mesmo navegador.

---

## Estrutura de Armazenamento no Google Drive

Tudo fica salvo em arquivos legíveis e padrão dentro do seu próprio Google Drive — **sem aprisionamento (zero vendor lock-in)**:

```text
StudyHub/
├── index.json   # Manifesto completo (categorias, seções e ordem personalizada, itens, eventos do calendário, anotações, IDs do Drive)
├── files/       # PDFs originais, fotos, áudios e PNGs dos canvas (upload incremental)
└── notes/       # Espelhos legíveis em .md de notas, links e vídeos do YouTube (incremental via noteSyncedAt)
```

O **IndexedDB** local (Dexie) mantém sua biblioteca em cache para velocidade instantânea offline, enquanto as edições sincronizam de forma incremental com o Google Drive (apenas binários novos e canvas/notas alterados são enviados, e exclusões movem os arquivos com segurança para a **Lixeira do Google Drive**).

Para um mapa técnico da arquitetura e regras de sincronização, veja [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## Início Rápido: Rodar Localmente

### Requisitos
- **Node.js 18+** (testado com Node 20+)
- Opcional: uma [Chave de API gratuita do Gemini](https://aistudio.google.com/apikey)

### Passos
```bash
git clone <sua-copia-deste-repositorio>
cd studyhub
npm install
npm run build
npm start
```

Abra **`http://localhost:3005`**.

*(Opcionalmente, cole sua chave do Gemini direto em **Configurações → Gemini**, ou copie `.env.example` para `.env` e defina `GEMINI_API_KEY` no servidor.)*

Para desenvolvimento com hot-reload (dois terminais):
```bash
npm run dev:server   # API Express em http://localhost:3005
npm run dev          # Interface Vite em http://localhost:5173
```

---

## Guia Completo: Hospede Sua Própria Instância Grátis (Render + Google Drive)

Siga estes passos para ter seu StudyHub privado acessível de **qualquer computador, tablet ou celular** por **R$ 0/mês**.

### Passo 1 — Suba Sua Cópia Privada no GitHub
Baixe ou clone este repositório e envie para um **novo repositório privado** na sua conta GitHub:
```bash
git remote set-url origin https://github.com/<seu-usuario>/<seu-repo-privado>.git
git push -u origin main
```

### Passo 2 — Gere uma Chave Gratuita da API Gemini
1. Acesse **[Google AI Studio](https://aistudio.google.com/apikey)**.
2. Clique em **Create API key** e copie a chave (`AIza...`).

### Passo 3 — Configure o OAuth no Google Cloud (para Sync Permanente no Google Drive)
1. Acesse o **[Google Cloud Console](https://console.cloud.google.com/)** e crie ou selecione um projeto.
2. **Ative a API do Google Drive:**
   *APIs e serviços → Biblioteca → busque **Google Drive API** → **Ativar**.*
3. **Configure a Tela de Consentimento OAuth:**
   *APIs e serviços → Tela de permissão OAuth → **Externo** → informe o nome do app (`StudyHub`) e seu e-mail → adicione seu Gmail em **Usuários de teste**.*
4. **Publique o App** *(importante — evita que o token expire em 7 dias!)*:
   Na tela de consentimento OAuth, clique em **Publicar aplicativo**. *(Não é preciso verificação do Google para uso pessoal — basta clicar em "Avançado → Continuar" uma única vez ao entrar.)*
5. **Crie as Credenciais OAuth:**
   *APIs e serviços → Credenciais → **Criar credenciais** → **ID do cliente OAuth** → Tipo: **Aplicativo da Web**.*
   Salve o **Client ID** (`xxxx.apps.googleusercontent.com`) e o **Client Secret**.

*(Você adicionará a URL do Render em Origens e URIs de redirecionamento logo após o Passo 5.)*

### Passo 4 — Gere Seu Segredo 2FA Opcional (`TOTP_SECRET`)
Se quiser **2FA com Google Authenticator** (fortemente recomendado para URLs públicas), rode este comando **localmente** no seu PC:

```powershell
node -e "const c=require('crypto'),a='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',b=c.randomBytes(20);let s='';for(let i=0;i<b.length;i+=5){let n=0n;for(let j=0;j<5;j++)n=(n<<8n)|BigInt(b[i+j]||0);for(let k=35;k>=0;k-=5)s+=a[Number((n>>BigInt(k))&31n)];}console.log(s);"
```

1. Abra o **Google Authenticator** → **`+`** → **Inserir uma chave de configuração** (`Baseada no horário`).
2. Cole esse segredo de 32 caracteres e dê o nome `StudyHub`.
3. Guarde o mesmo segredo para o Render no Passo 5. *(Nunca compartilhe esse segredo!)*

### Passo 5 — Faça Deploy no Render (Grátis)
1. Acesse **[dashboard.render.com](https://dashboard.render.com/)** → **New → Web Service**.
2. Conecte seu **repositório privado no GitHub** (o Render detecta o `render.yaml` automaticamente).
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
   - **Instance Type:** `Free`
3. Adicione estas **Environment Variables**:

| Variável | Obrigatória | Valor |
| :--- | :---: | :--- |
| `GEMINI_API_KEY` | Sim | Sua chave do Google AI Studio (`AIza...`) |
| `GEMINI_MODEL` | Não | `gemini-3.5-flash-lite` (padrão) |
| `APP_PASSWORD` | Muito recomendada | Uma senha forte para proteger sua instância |
| `TOTP_SECRET` | Recomendada | Seu segredo Base32 de 32 caracteres do Google Authenticator |
| `GOOGLE_CLIENT_ID` | Para sync Drive | Client ID OAuth Web do Google Cloud |
| `GOOGLE_CLIENT_SECRET` | Para sync Drive | Client Secret OAuth do Google Cloud |
| `GOOGLE_REFRESH_TOKEN` | Após o Passo 6 | Refresh token permanente gerado no Passo 6 |
| `PUBLIC_URL` | Não | URL base explícita se não quiser detecção automática |

4. Clique em **Create Web Service** e aguarde ~2 minutos até o Render gerar sua URL HTTPS (ex.: `https://seu-studyhub.onrender.com`).

### Passo 6 — Conecte o Google Drive Permanentemente (Uma Única Vez)
1. Volte em **Google Cloud Console → Credenciais → seu Client ID OAuth** e adicione:
   - **Origens JavaScript autorizadas:** `https://seu-studyhub.onrender.com`
   - **URIs de redirecionamento autorizados:** `https://seu-studyhub.onrender.com/api/drive/callback`
2. Abra `https://seu-studyhub.onrender.com` e entre com sua `APP_PASSWORD` (+ código 2FA de 6 dígitos).
3. Vá em **Configurações → Google Drive → Connect Permanently**.
4. Faça login com o Google (clique em *Avançado → Continuar* se avisar que é um app pessoal não verificado) e conceda a permissão `drive.file`.
5. Copie o **`GOOGLE_REFRESH_TOKEN`** exibido na tela e cole em **Render → Environment Variables → `GOOGLE_REFRESH_TOKEN`** → **Save & Deploy**.

Pronto! A partir daí, o StudyHub fica conectado permanentemente ao seu Google Drive em qualquer dispositivo, navegador e redeploy — **sem pop-ups**.

---

## Stack Tecnológica

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, KaTeX, Marked, DOMPurify, Dexie (IndexedDB), Lucide Icons
- **Backend:** Node.js + Express (servidor SPA, proxy Gemini, OAuth permanente do Google Drive, senha + 2FA TOTP)
- **Armazenamento:** Google Drive API v3 (escopo `drive.file`) + IndexedDB no navegador
- **IA:** Gemini REST API (`gemini-3.5-flash-lite` padrão)

---

## Perguntas Frequentes (FAQ)

- **O plano gratuito do Render entra em repouso?**
  Sim, após ~15 minutos de inatividade. O primeiro acesso depois de uma pausa leva cerca de 30–50 segundos para acordar; depois funciona normalmente.
- **O que acontece se eu apagar um arquivo por engano?**
  As exclusões movem os arquivos para a **Lixeira do Google Drive**, não excluem definitivamente. Você pode restaurá-los quando quiser direto no Drive.
- **Consigo manter meus dados se parar de usar o StudyHub?**
  Sim — cada nota (`.md`), PDF, áudio, foto e PNG de canvas fica salvo como arquivo comum dentro da pasta `StudyHub/` no seu Google Drive.

---

## Licença

Distribuído sob a [Licença MIT](LICENSE). Copyright (c) 2026 Rob Oliveira.

*Built by Antigravity, powered by Gemini · Orchestrated by Rob Oliveira*
