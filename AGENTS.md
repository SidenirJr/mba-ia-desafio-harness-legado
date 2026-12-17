# AGENTS.md

Balcão: central de chamados. API Express + Prisma (`api/`), worker de triagem (`api/src/jobs/triage-worker.ts`),
front React + Vite (`web/`), suíte caixa-preta (`blackbox/`). Responda em português.

## Ambiente (Docker, Git e Node >= 22)

- Subir tudo desta cópia: `./scripts/up.sh`. Roda de novo sem derrubar. Imprime API, front, banco e anexos.
- Derrubar só esta cópia: `./scripts/down.sh` (`--db` também para o Postgres compartilhado entre cópias).
- Cada worktree tem portas, banco `balcao_<id>`, anexos (`.run/uploads`) e worker próprios. Portas em `.run/ports`, logs em `.run/logs/`.
- Não mate processos por porta: outra cópia pode estar nela. Use `./scripts/down.sh`.
- `api/.env` é gerado pelo `up.sh`; não edite à mão. IA em modo fake por padrão, sem chave.

## Gates (rode antes de dizer que terminou)

- `./scripts/gates.sh`: todas as regras, sem banco, ~2s. Termina com uma linha `<ID> <arquivo>` por violação.
- `./scripts/gates.sh --only G1,G2`: só tipo e lint.
- O hook `.githooks/pre-commit` roda os gates e bloqueia o commit. Não use `--no-verify`.
- Proibido silenciar: nada de `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, `any` explícito.
- Regras, ferramentas e regras próprias (G11–G13): `docs/gates.md`.
- Caixa-preta, com a cópia no ar: `cd blackbox && npm ci && API_URL=<API impressa pelo up.sh> npm test`.

## Regras de camada (api/src)

- `http/` (rotas, middlewares, erros) fala só com `services/` (via `services/container.ts`). Nunca `repositories/` nem `@prisma/client`.
- `services/` não conhece `express`, `multer` nem `http/` (nem `import type`). Lança `DomainError` (`domain/errors.ts`); `http/errors.ts` mapeia para status.
- `repositories/` é o único acesso ao banco; `new PrismaClient` só em `repositories/prisma.ts`.
- `openai` só em `integrations/`.
- `process.env` só em `api/src/config/`; no front, `import.meta.env` só em `web/src/config/`.
- Endereço fixo (`localhost`, portas, `/tmp/...`) só em `config/`.
- `web/` nunca importa de `api/`. Sem import circular. Sem arquivo, export ou dependência sem uso.
- Testes unitários ao lado do código: `api/src/**/*.test.ts`. Integração em `api/test/integration/`.

## Contrato que não muda

- A API HTTP (rotas, corpos, status, códigos de erro): a suíte `blackbox/` é o contrato.
- Pastas fixas: `api/src/{main.ts,config,domain,http,services,repositories,integrations,jobs/triage-worker.ts}`, `web/src/main.tsx`.

## Contas da seed

| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

## Onde está o detalhe

- Humanos, decisões e troubleshooting: `README.md`.
- Gates e regras próprias: `docs/gates.md`. Exemplos de violação: `gates/regras-proprias/violacoes/`.
- Erros de agentes e o que mudou no harness: `docs/incidentes.md`.
- No macOS o `sed -i` é BSD; prefira `perl -pi -e` em scripts.
- Gates e hook exigem Node >= 22 no PATH do shell que roda `git commit` (`node -v`).
