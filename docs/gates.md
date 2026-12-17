# Gates

Um comando roda tudo, sem parar na primeira falha, e termina com uma linha por violação (`<ID> <arquivo>`).
Sai com código diferente de zero se qualquer regra falhar.

```
./scripts/gates.sh                    # todas as regras (~2s, não precisa de banco nem do ambiente no ar)
./scripts/gates.sh --only G1,G2       # só tipo e lint
```

Exemplo de saída final (dependência sem uso traz o nome na mesma linha):

```
G4 api/src/http/routes/stats.ts
G10 api/package.json left-pad
```

O hook `.githooks/pre-commit` roda `./scripts/gates.sh` (inclui G1 tipo e G2 lint) e bloqueia o commit se falhar.
Ele é ativado por `git config core.hooksPath .githooks`, que o `scripts/up.sh` faz.

## Regras e ferramentas

| ID | Regra | Ferramenta (config) |
|---|---|---|
| G1 | Zero erro de tipo em `api/` e `web/` | `tsc --noEmit` (`api/tsconfig.json`, `web/tsconfig.json`); a saída é parseada para extrair o arquivo |
| G2 | Lint sem erro nem warning, sem variável/import sem uso e sem `any` | ESLint + typescript-eslint, `--max-warnings 0` (`api/eslint.config.mjs`, `web/eslint.config.mjs`) |
| G3 | Testes unitários `api/src/**/*.test.ts` passam | `vitest run` (`api/vitest.config.mts`); a falha é atribuída ao arquivo de teste |
| G4 | `api/src/http/` não importa `@prisma/client` nem `api/src/repositories/` | dependency-cruiser (`.dependency-cruiser.cjs`, regras `G4-*`) |
| G5 | `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` | varredura por AST do TypeScript (`scripts/gates/scan.mjs`); pega `process['env']`, `const { env } = process`, `import { env } from 'node:process'`, `import.meta['env']` |
| G6 | `api/src/services/` não importa `express`, `multer` nem `api/src/http/` (nem só tipo) | dependency-cruiser, regras `G6-*` |
| G7 | `openai` só em `api/src/integrations/` | dependency-cruiser, regra `G7-openai` |
| G8 | `web/` não importa nada de `api/` (nem só tipo) | dependency-cruiser, regra `G8-web-importa-api` |
| G9 | Sem import circular em `api/src` e `web/src` | dependency-cruiser, regra `G9-circular`; cada arquivo do ciclo vira uma linha |
| G10 | Sem arquivo, export/tipo ou dependência sem uso | knip (`api/knip.json`, `web/knip.json`); dependência vira `G10 <pasta>/package.json <nome>` |
| G11 | Regra própria: endereço fixo | AST (`scan.mjs`) |
| G12 | Regra própria: `new PrismaClient` fora de `repositories/prisma.ts` | AST (`scan.mjs`) |
| G13 | Regra própria: comentário de supressão | texto (`scan.mjs`) |

Pontos que importam:

- dependency-cruiser roda com `tsPreCompilationDeps: true`, que faz `import type`, `import { type X }` e
  `export type ... from` contarem como dependência (sem isso o TypeScript apaga o import e a regra não vê).
  Pega também `export * from`, `require()` e `import('...')`, com ou sem extensão.
- Nada de `api/src` ou `web/src` fica fora das verificações. A única exceção é a que define a regra
  (`api/src/config/` na G5 e na G11, `web/src/config/` idem, `api/src/repositories/prisma.ts` na G12).
- knip tem entradas explícitas: `api/src/main.ts`, `api/src/jobs/triage-worker.ts`, `api/prisma/seed.ts`,
  testes (`src/**/*.test.ts`, `test/**/*.test.ts`), `web/src/main.tsx` e `web/vite.config.ts`.
- Sem supressão (`eslint-disable`, `@ts-ignore`...) no código: a G13 barra.
- Ao mexer na configuração de uma ferramenta, rode de novo os exemplos (abaixo) para ter certeza de que
  nenhuma regra foi desligada sem aviso.

## Regras próprias

### G11: endereço fixo fora de `config/`

Motivação: o Balcão achava que era a única cópia no mundo. `localhost:4000`, `localhost:5173`, `:5432` e
`/tmp/balcao` escritos no código fazem duas worktrees dividirem porta, banco e pasta de anexos (ou uma
apontar para a outra). O endereço vem de `api/src/config/` ou `web/src/config/`, que leem o ambiente da
cópia, definido pelo `scripts/up.sh`. Vale para literais de string e template em `api/src` e `web/src`.

### G12: `new PrismaClient` só em `api/src/repositories/prisma.ts`

Motivação: cada instância abre o seu pool de conexões. O Balcão tinha rotas e serviços criando cliente
próprio, o que estoura conexões, foge dos repositórios (G4) e dificulta trocar o banco por cópia. Existe um
cliente por processo, e quem precisa de dados usa um repositório.

### G13: sem comentário de supressão

Motivação: `eslint-disable`, `@ts-ignore`, `@ts-expect-error` e `@ts-nocheck` esconderiam o problema que os
gates existem para mostrar. A violação é corrigida, não silenciada. Vale para `api/src` e `web/src`.

## Aplicar os exemplos de violação

Os exemplos ficam em `gates/regras-proprias/violacoes/`, fora de `api/src` e `web/src`, no formato do
`kit-gates/`: uma pasta por exemplo, com `manifesto` (`regra=` e `cita=`) e `arquivos/**/*.modelo`
(o caminho dentro de `arquivos/` é o destino no repositório, sem o `.modelo`).

```
scripts/aplicar-violacao.sh              # todos os exemplos, um de cada vez
scripts/aplicar-violacao.sh G11          # só os da regra G11 (ou o nome da pasta, ex.: G12-prisma-fora-do-repositorio)
scripts/aplicar-violacao.sh -d kit-gates/violacoes G4   # o mesmo script serve para outra pasta no formato do kit
```

Para cada exemplo o script copia os arquivos, roda `./scripts/gates.sh`, confere que a lista final tem uma
linha `<ID> <arquivo>` e desfaz tudo. Imprime `barrada` ou `NÃO BARRADA` e sai com 0 só se todos foram barrados.
Dá para aplicar na mão: copie o `.modelo` para o destino sem a extensão, rode `./scripts/gates.sh` e apague.
