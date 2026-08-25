# Readable — Leitura colaborativa de PDFs com marcações em tempo real

Aplicação web onde usuários autenticados escolhem textos em PDF, leem em fluxo
contínuo e fazem marcações (caneta, marcador, borracha) sobre uma camada
transparente acima do documento. As marcações são salvas automaticamente e
sincronizadas em tempo real entre todos os leitores do mesmo texto, com
indicação de presença e controle de visualização por camadas de usuário.

> O PDF original **nunca** é editado. Marcações são entidades separadas, com
> coordenadas relativas à página (funcionam em qualquer zoom/tela).

---

## Sumário

- [Arquitetura](#arquitetura)
- [Stack](#stack)
- [Pré-requisitos](#pré-requisitos)
- [Instalação e execução local](#instalação-e-execução-local)
- [Variáveis de ambiente](#variáveis-de-ambiente)
- [Usuários iniciais (seed)](#usuários-iniciais-seed)
- [Rotas da API](#rotas-da-api)
- [Protocolo WebSocket](#protocolo-websocket)
- [Modelo de dados](#modelo-de-dados)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Decisões e expansão futura](#decisões-e-expansão-futura)

---

## Arquitetura

```
┌───────────────────────────┐         REST (JWT)        ┌────────────────────────────┐
│         Frontend          │  ───────────────────────► │           Backend          │
│  React + Vite + Tailwind  │                           │      Node + Fastify        │
│  PDF.js (render contínuo) │  ◄──────────────────────  │  Zod (validação)           │
│  Canvas overlay (marcas)  │        JSON responses     │  JWT (@fastify/jwt)        │
│  Zustand (estado)         │                           │  @fastify/websocket        │
│  WebSocket client         │  ◄════════════════════►   │  Prisma ORM                │
└───────────────────────────┘   WS por documento (sala) └─────────────┬──────────────┘
                                                                       │
                                                              ┌────────▼────────┐
                                                              │   PostgreSQL    │
                                                              └─────────────────┘
```

**Separação de responsabilidades (prioridade do projeto):**

- **PDF original** — arquivo imutável, servido estaticamente (ou de S3/R2 no
  futuro). Renderizado pelo PDF.js.
- **Camada de marcações** — `<canvas>` transparente por página, sobreposto ao
  PDF. Coordenadas relativas à página (escala 1).
- **Usuários** — cada marcação pertence a um usuário; cada usuário tem sua
  própria "camada".
- **Controle de visualização** — o leitor liga/desliga camadas por usuário
  (todas / nenhuma / minhas / seleção específica) sem alterar os dados.

**Fluxo de colaboração:** o usuário desenha → o frontend cria a marcação de
forma otimista e envia via WebSocket → o backend valida (Zod), persiste
(Prisma) e retransmite para os demais na sala → os outros clientes renderizam.
Cada documento aberto é uma **sala** em tempo real.

---

## Stack

**Frontend:** React 18, TypeScript, Vite, Tailwind CSS, PDF.js (`pdfjs-dist`),
Canvas overlay, Zustand, cliente WebSocket nativo (com reconexão + fila).

**Backend:** Node.js, Fastify, TypeScript, Zod, `@fastify/jwt`,
`@fastify/websocket`, `@fastify/multipart`, `@fastify/static`, Prisma ORM,
PostgreSQL, bcryptjs, `pdf-lib` (contagem de páginas — parser moderno que
suporta PDFs com xref streams / PDF 1.5+).

---

## Pré-requisitos

- **Node.js 20+** e npm
- **PostgreSQL 14+** (ou Docker para subir via `docker-compose.yml`)

---

## Instalação e execução local

### 1. Banco de dados

Com Docker (recomendado):

```bash
docker compose up -d
```

Isso sobe um PostgreSQL em `localhost:5432` (user `postgres`, senha `postgres`,
banco `readable`). Se preferir usar um PostgreSQL próprio, apenas ajuste a
`DATABASE_URL` no `.env`.

### 2. Backend

```bash
cd backend
cp .env.example .env          # ajuste os valores conforme necessário
npm install
npm run prisma:generate       # gera o Prisma Client
npm run prisma:migrate        # cria as tabelas (nomeie a migration, ex.: init)
npm run seed                  # cria o admin e um leitor de teste
npm run dev                   # sobe a API em http://localhost:3333
```

> No Windows PowerShell use `copy .env.example .env` no lugar de `cp`.

### 3. Frontend

Em outro terminal:

```bash
cd frontend
cp .env.example .env          # aponta para http://localhost:3333 por padrão
npm install
npm run dev                   # sobe o app em http://localhost:5173
```

Abra `http://localhost:5173`, faça login com o admin (abaixo), importe um PDF
e abra-o. Para testar a colaboração, abra o mesmo texto em outra aba/navegador
logado com o leitor de teste.

### Build de produção

```bash
# backend
cd backend && npm run build && npm run prisma:deploy && npm start
# frontend
cd frontend && npm run build && npm run preview
```

---

## Variáveis de ambiente

### Backend (`backend/.env`)

| Variável            | Descrição                                          | Padrão                      |
| ------------------- | -------------------------------------------------- | --------------------------- |
| `PORT`              | Porta HTTP/WebSocket                               | `3333`                      |
| `HOST`              | Host de bind                                       | `0.0.0.0`                   |
| `DATABASE_URL`      | String de conexão PostgreSQL                       | —                           |
| `JWT_SECRET`        | Segredo para assinar os JWT (troque!)              | —                           |
| `JWT_EXPIRES_IN`    | Validade do token                                  | `7d`                        |
| `CORS_ORIGIN`       | Origem(ns) do frontend, separadas por vírgula      | `http://localhost:5173`     |
| `STORAGE_DRIVER`    | Driver de storage (`local` no MVP)                 | `local`                     |
| `STORAGE_LOCAL_DIR` | Pasta de uploads local                             | `./uploads`                 |
| `ADMIN_NAME`        | Nome do admin criado no seed                       | `Administrador`             |
| `ADMIN_EMAIL`       | E-mail do admin                                    | `admin@readable.dev`        |
| `ADMIN_PASSWORD`    | Senha do admin                                     | `admin123`                  |

### Frontend (`frontend/.env`)

| Variável       | Descrição             | Padrão                  |
| -------------- | --------------------- | ----------------------- |
| `VITE_API_URL` | URL base da API REST  | `http://localhost:3333` |
| `VITE_WS_URL`  | URL base do WebSocket | `ws://localhost:3333`   |

---

## Usuários iniciais (seed)

| Papel         | E-mail                 | Senha       |
| ------------- | ---------------------- | ----------- |
| Administrador | `admin@readable.dev`   | `admin123`  |
| Leitor comum  | `leitor@readable.dev`  | `leitor123` |

O admin pode importar PDFs; o leitor comum só lê e marca. (Valores do admin
configuráveis via `.env`.)

---

## Rotas da API

Todas as respostas são JSON. Rotas protegidas exigem
`Authorization: Bearer <token>`.

### Autenticação

| Método | Rota             | Auth   | Descrição                                       |
| ------ | ---------------- | ------ | ----------------------------------------------- |
| POST   | `/auth/login`    | —      | `{ email, password }` → `{ token, user }`       |
| GET    | `/auth/me`       | user   | Dados do usuário autenticado                    |
| POST   | `/auth/register` | admin  | Cria usuário `{ name, email, password, role }`  |

### Documentos

| Método | Rota                          | Auth  | Descrição                                    |
| ------ | ----------------------------- | ----- | -------------------------------------------- |
| GET    | `/documents`                  | user  | Lista textos disponíveis                     |
| GET    | `/documents/:id`              | user  | Metadados de um documento                    |
| GET    | `/documents/:id/annotations`  | user  | Marcações ativas (bootstrap REST)            |
| POST   | `/documents`                  | admin | Importa PDF (multipart: `file`, `title?`)    |

### Marcações (REST — fallback do WebSocket)

| Método | Rota                          | Auth  | Descrição                                             |
| ------ | ----------------------------- | ----- | ---------------------------------------------------- |
| POST   | `/documents/:id/annotations`  | user  | Cria marcação (também transmite via WS)             |
| DELETE | `/documents/:id/annotations`  | user  | Apaga `{ annotationId }` (própria; admin: qualquer) |

### Outros

| Método | Rota            | Descrição                          |
| ------ | --------------- | ---------------------------------- |
| GET    | `/health`       | Healthcheck                        |
| GET    | `/files/:key`   | Serve o PDF salvo localmente       |
| WS     | `/ws/documents/:id?token=<jwt>` | Sala de colaboração |

---

## Protocolo WebSocket

Conexão: `ws://localhost:3333/ws/documents/:id?token=<jwt>` (o token vai no
query string porque o WebSocket do navegador não envia headers customizados).

**Cliente → Servidor** (mensagens JSON, validadas com Zod):

- `join-document` — reenvia o estado inicial (bootstrap)
- `leave-document` — encerra a conexão
- `ping` — heartbeat (responde `pong`)
- `annotation-created` — `{ payload: { clientId?, pageNumber, toolType, color, strokeWidth, opacity, points } }`
- `annotation-deleted` — `{ payload: { annotationId } }`
- `annotation-undone` — desfaz a última marcação do próprio usuário

**Servidor → Cliente:**

- `bootstrap` — `{ me, annotations, presence }` (enviado ao entrar)
- `presence` — lista atualizada de usuários online
- `user-online` / `user-offline` — entrada/saída de um usuário
- `annotation-created` — `{ annotation, clientId? }` (o `clientId` volta só para o autor, p/ reconciliação otimista)
- `annotation-deleted` / `annotation-undone` — `{ annotationId }`
- `error` — `{ message }`
- `pong`

Ao entrar na sala o usuário: entra no room do documento, recebe as marcações
existentes, recebe a presença atual e passa a sincronizar novas marcações.

**Resiliência:** o cliente reconecta com backoff exponencial e mantém uma fila
de mensagens durante quedas curtas, evitando perda de marcações.

---

## Modelo de dados

```
users              documents               annotations                  document_sessions
-----              ---------               -----------                  -----------------
id (uuid)          id (uuid)               id (uuid)                    id (uuid)
name               title                   document_id → documents      document_id → documents
email (unique)     file_url                user_id → users              user_id → users
password_hash      uploaded_by → users     page_number                  connected_at
role (ADMIN|USER)  total_pages             tool_type (PEN|HIGHLIGHTER)  disconnected_at
created_at         created_at              color
updated_at         updated_at              stroke_width
                                           opacity
                                           points_json   ← [{x,y}, ...] relativos à página
                                           created_at
                                           deleted_at    ← soft-delete (borracha/desfazer)
```

As coordenadas em `points_json` são **relativas à página do PDF na escala 1**,
não à tela. Exemplo:

```json
[{ "x": 120, "y": 300 }, { "x": 124, "y": 305 }, { "x": 130, "y": 310 }]
```

Assim as marcações renderizam corretamente em qualquer zoom, resolução ou
tamanho de tela: o frontend aplica `pontoNaTela = ponto * escala (+ margem)`.

Marcações são apagadas via **soft-delete** (`deleted_at`), preservando histórico
e evitando perda acidental.

---

## Estrutura do projeto

```
Readable/
├─ docker-compose.yml          # PostgreSQL local
├─ README.md
├─ backend/
│  ├─ prisma/
│  │  ├─ schema.prisma         # modelo de dados
│  │  └─ seed.ts               # admin + leitor de teste
│  └─ src/
│     ├─ server.ts             # bootstrap do Fastify
│     ├─ env.ts                # validação das envs (Zod)
│     ├─ plugins/
│     │  ├─ prisma.ts          # PrismaClient
│     │  ├─ auth.ts            # JWT + guards (authenticate / requireAdmin)
│     │  └─ websocket.ts       # salas em tempo real por documento
│     ├─ routes/
│     │  ├─ auth.routes.ts
│     │  ├─ documents.routes.ts
│     │  └─ annotations.routes.ts
│     ├─ schemas/              # validação Zod (auth, document, annotation)
│     ├─ services/             # regras de negócio (auth, document, annotation)
│     ├─ ws/rooms.ts           # gerenciador de salas/presença (em memória)
│     └─ storage/storage.ts    # abstração de storage (local → S3/R2 no futuro)
└─ frontend/
   └─ src/
      ├─ App.tsx               # rotas + guarda de autenticação
      ├─ pages/
      │  ├─ Login.tsx
      │  ├─ Documents.tsx      # lista + upload (admin)
      │  └─ Reader.tsx         # leitor + socket + atalhos
      ├─ components/
      │  ├─ PdfViewer.tsx      # render contínuo, margens, separador pontilhado
      │  ├─ AnnotationCanvas.tsx  # camada de desenho por página
      │  ├─ Toolbar.tsx        # caneta/marcador/borracha/cor/ponta/desfazer/zoom
      │  ├─ LayersSidebar.tsx  # camadas por usuário
      │  └─ OnlineUsers.tsx    # presença
      ├─ store/                # Zustand (auth, reader)
      ├─ lib/                  # api.ts (REST), socket.ts (WS)
      └─ types.ts
```

---

## Decisões e expansão futura

- **Storage plugável:** `storage/storage.ts` isola o driver de arquivos. Trocar
  o MVP local por S3, Cloudflare R2 ou Supabase Storage é implementar a
  interface `StorageDriver` — as rotas não mudam.
- **Presença em memória:** o `RoomManager` mantém salas em memória (simples e
  rápido para o MVP). Para escalar horizontalmente, trocar por um adaptador
  Redis (pub/sub) sem alterar o protocolo.
- **Assets do PDF.js:** `frontend/public/standard_fonts/` e `frontend/public/cmaps/`
  são copiados de `pdfjs-dist` e servidos estaticamente — necessários para
  renderizar fontes padrão (Helvetica/Times/Courier não embutidas) e textos com
  CMaps (CJK). Para atualizá-los após um upgrade do `pdfjs-dist`, recopie essas
  duas pastas de `node_modules/pdfjs-dist/`.
- **Render do PDF.js:** cada página serializa seu render e cancela o anterior
  antes de iniciar outro (evita o erro de "múltiplos renders no mesmo canvas"
  com React StrictMode e ao trocar o zoom).
- **Coordenadas relativas:** garantem consistência entre zooms/telas e permitem
  anotar também nas margens ampliadas (x pode ser negativo ou exceder a largura
  da página).
- **Soft-delete + reconciliação otimista:** desenho fluido (aparece na hora) e
  robusto a instabilidades (fila no cliente + confirmação por `clientId`).
- **Segurança:** toda entrada é validada com Zod; rotas protegidas exigem JWT;
  rotas de importação exigem `ADMIN`; a borracha só apaga marcações do próprio
  usuário (admin pode apagar qualquer uma).
