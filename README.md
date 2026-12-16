# Balcão

Central de chamados. Clientes abrem chamados, uma IA faz a triagem (categoria e prioridade) em segundo plano, atendentes assumem, respondem e resolvem, e o admin acompanha as estatísticas.

- `api/`: API em Express + Prisma e o worker de triagem (`api/src/jobs/triage-worker.ts`, processo separado).
- `web/`: front em React + Vite.
- `blackbox/`: testes caixa-preta da API (o contrato HTTP).
- `scripts/`: subir, derrubar e gates. `docs/`: gates e incidentes. Agentes começam pelo [`AGENTS.md`](AGENTS.md).

## Como rodar

**Pré-requisitos:** Linux ou macOS, Docker (com `docker compose`), Git e Node.js 22 ou superior (LTS). Nada mais: as dependências npm são instaladas pela subida.

```bash
./scripts/up.sh      # sobe tudo desta cópia (rode quantas vezes quiser, sem derrubar antes)
./scripts/down.sh    # derruba só o que a subida desta cópia iniciou
./scripts/gates.sh   # roda todos os gates (não precisa do ambiente no ar)
```

Num clone limpo, o `up.sh` faz tudo:

1. Sobe o Postgres (compartilhado entre as cópias).
2. Cria o banco desta cópia, roda as migrations e a seed (idempotente).
3. Gera o `api/.env`.
4. Instala as dependências com `npm ci`.
5. Sobe API, worker e front em background.
6. Ativa o hook de pre-commit.

No fim, ele informa:

```
Balcão no ar
  API:     http://localhost:4000
  Front:   http://localhost:5173
  Banco:   balcao_78e88c3b (Postgres compartilhado, porta 5432)
  Anexos:  /caminho/da/copia/.run/uploads
  Logs:    /caminho/da/copia/.run/logs/
  Derrubar: ./scripts/down.sh
```

Uma segunda worktree (`git worktree add ../copia-b && cd ../copia-b && ./scripts/up.sh`) recebe outras portas (ex.: 4001/5174), outro banco e outra pasta de anexos.

`./scripts/down.sh --db` também para o Postgres compartilhado, o que afeta as outras cópias.

A IA roda em modo fake por padrão (`AI_MODE=fake`), classificando por palavras-chave, sem chave. O modo `openai` continua compilando: use `AI_MODE=openai` e `OPENAI_API_KEY` no ambiente.

**Testes:**

- Unitários, que rodam sem banco: `cd api && npm test`.
- Caixa-preta, com a cópia no ar: `cd blackbox && npm ci && API_URL=<API informada> npm test`.

**Problemas comuns:**

- **Chamado parado em "Em triagem":** veja `.run/logs/worker.log` e rode `./scripts/up.sh` de novo.
- **Erro de CORS:** abra o front pelo endereço que a subida informou, e não por `127.0.0.1`.

## Contas da seed

| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

## Gates

`./scripts/gates.sh` roda todas as verificações sem parar na primeira falha. Termina com uma linha por violação, `<ID> <arquivo>` (dependência sem uso: `G10 api/package.json <nome>`), e sai com código diferente de zero se algo falhar. O hook `.githooks/pre-commit` roda os gates, inclusive tipo (G1) e lint (G2), e bloqueia o commit. Detalhes em [`docs/gates.md`](docs/gates.md).

| ID | Regra | Ferramenta |
|---|---|---|
| G1 | Zero erro de tipo em `api/` e `web/` | `tsc --noEmit` |
| G2 | Lint sem erro e sem warning (variável/import sem uso, `any` explícito) | ESLint + typescript-eslint, `--max-warnings 0` |
| G3 | Testes unitários `api/src/**/*.test.ts` passam | Vitest |
| G4 | `api/src/http/` não importa `@prisma/client` nem `repositories/` | dependency-cruiser |
| G5 | `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` | varredura por AST (`scripts/gates/scan.mjs`) |
| G6 | `api/src/services/` não importa `express`, `multer` nem `http/` (nem só tipo) | dependency-cruiser (`tsPreCompilationDeps: true`) |
| G7 | `openai` só em `api/src/integrations/` | dependency-cruiser |
| G8 | `web/` não importa nada de `api/` (nem só tipo) | dependency-cruiser |
| G9 | Sem import circular em `api/src` e `web/src` | dependency-cruiser |
| G10 | Sem arquivo, export ou dependência sem uso | knip |
| G11 | *Própria:* sem endereço fixo (`localhost`, portas, `/tmp/…`) fora de `config/` | varredura por AST |
| G12 | *Própria:* `new PrismaClient` só em `api/src/repositories/prisma.ts` | varredura por AST |
| G13 | *Própria:* sem comentário de supressão (`eslint-disable`, `@ts-ignore`…) | varredura de texto |

**Por que as regras próprias** (detalhe em `docs/gates.md`):

- **G11:** endereço fixo é o que impedia duas cópias de rodarem juntas.
- **G12:** cada `PrismaClient` abre o próprio pool, e o código criava clientes fora dos repositórios.
- **G13:** violação se corrige, não se silencia.

**Aplicar os exemplos de violação das regras próprias:** ficam em `gates/regras-proprias/violacoes/`, no formato do `kit-gates/`.

```bash
scripts/aplicar-violacao.sh          # todos: planta um por vez, roda os gates, confere a linha e desfaz
scripts/aplicar-violacao.sh G11      # só os de uma regra
```

Para aplicar à mão, copie o arquivo `.modelo` para o caminho indicado dentro de `arquivos/`, sem a extensão, rode `./scripts/gates.sh` e apague. O kit oficial roda com `bash kit-gates/verificar.sh . ./scripts/gates.sh`.

## Decisões

**Isolamento das cópias:**

- **Banco:** cada cópia se identifica pelo hash do caminho absoluto. O banco é `balcao_<hash>`, criado no Postgres compartilhado: um único container, no projeto docker fixo `balcao`.
- **Portas:** a primeira cópia fica com 4000/5173 se estiverem livres. As outras pegam as próximas livres, nunca a 3000, gravadas em `.run/ports` para as subidas seguintes.
- **Anexos e worker:** os anexos ficam em `<cópia>/.run/uploads`. Cada cópia roda o próprio worker, ligado ao próprio banco.
- **Front:** recebe `VITE_API_URL` da sua API, e a API aceita CORS só do seu front.
- **Endereços:** saíram do código e vivem em `api/src/config/` e `web/src/config/` (protegido pela G11).
- **Processos:** sobem em grupos próprios, com PIDs em `.run/`. O `down.sh` mata só esses grupos.
- **Seed:** usa `upsert`, então a subida repetida não duplica nada.

**Correção das violações que já existiam** (sem mudar a API: a caixa-preta deu 51/51 antes e depois):

- **G4:** as rotas falam só com serviços, montados em `api/src/services/container.ts`. Estatísticas e health ganharam serviço e repositório.
- **G6:** os serviços lançam `DomainError` (`api/src/domain/errors.ts`), e `api/src/http/errors.ts` traduz para status e código. O upload recebe um objeto simples em vez do `Request` do Express.
- **G7:** a sugestão de resposta com OpenAI saiu da rota e foi para `api/src/integrations/ai-client.ts`.
- **G5:** `process.env` foi substituído por `env` (zod, em `api/src/config/env.ts`). No front, `import.meta.env` só em `web/src/config/`.
- **G9:** o ciclo entre `ticket-service` e `notification-service` foi quebrado.
- **G2:** os `any` viraram tipos de domínio.
- **G10:** código morto removido (`utils/legacy-sla.ts`, `formatCurrency`, exports sem uso), assim como as dependências sem uso `lodash` (api) e `axios` (web).

**Documentação para agentes:**

- O `CLAUDE.md` antigo citava comandos e pastas que não existem (`npm run migrate`, `api/tests/`, `controllers/`), mandava usar `any` e `kill -9` por porta.
- Ele virou um ponteiro para o [`AGENTS.md`](AGENTS.md): um índice curto, com subir, derrubar, gates, contas, regras de camada e onde está o detalhe. O detalhe fica em `docs/`.

## Registro de incidentes

[`docs/incidentes.md`](docs/incidentes.md): erros dos agentes durante o trabalho e a mudança no harness que impede cada um de se repetir.
