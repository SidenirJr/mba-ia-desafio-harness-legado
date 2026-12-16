# Registro de incidentes

Erros reais dos agentes (Claude Code com subagentes) durante a instalação do harness, e a mudança no harness que impede a repetição.
Confira cada uma com `git show --stat <hash>`.

## 1. `up.sh` gravava o PID errado, e o `down.sh` deixava processos órfãos

- **O que aconteceu:** o agente de ambiente escreveu `cd api && set -m && nohup … &`. O `&` mandou a lista inteira para um subshell antes do `set -m`. O PID gravado era o do subshell, e não o do líder do grupo. O `down.sh` matava o subshell, mas `tsx watch` e `vite` continuavam escutando nas portas da cópia. O subshell também segurava o stdout, e o `up.sh` ficava pendurado.
- **Mudança no harness:** cada processo é iniciado em linhas separadas (`cd; set -m; nohup … </dev/null &; echo $!`), com o próprio grupo de processos. O `down.sh` mata o grupo inteiro (`kill -- -$pid`). O `AGENTS.md` proíbe matar processos por porta.
- **Commit:** `fb3a065` (`scripts/up.sh`, `scripts/down.sh`).

## 2. Uma opção do dependency-cruiser quase desligou G4, G6 e G7 sem aviso

- **O que aconteceu:** o agente de gates pôs `exclude: node_modules` na configuração do dependency-cruiser. Com isso, os imports de `@prisma/client`, `express`, `multer` e `openai` saem do grafo. As regras G4, G6 e G7 passariam a aprovar qualquer código, e os gates continuariam verdes.
- **Mudança no harness:** o erro foi pego antes do commit, plantando violações. A exclusão nunca entrou no histórico: `.dependency-cruiser.cjs` já foi versionado sem ela. Foi criado o `scripts/aplicar-violacao.sh`, que planta exemplos de violação (inclusive os do `kit-gates/`, com `-d`) e confere a linha de cada um. O `docs/gates.md` manda rodá-lo sempre que a configuração de uma ferramenta mudar.
- **Commit:** `fafd69d` (`.dependency-cruiser.cjs`, `scripts/aplicar-violacao.sh`, `docs/gates.md`).

## 3. Um serviço passou a importar `http/` durante a refatoração

- **O que aconteceu:** ao trocar os erros dos serviços por `DomainError`, o agente de refatoração reescreveu um teste em `api/src/services/` importando `../http/errors` para conferir o status HTTP. Só com grep a dependência proibida passaria despercebida.
- **Mudança no harness:** a G6 no dependency-cruiser roda com `tsPreCompilationDeps: true`, que também barra `import type`, e o hook de pre-commit roda os gates. A conferência de status foi para `api/src/http/errors.test.ts`.
- **Commit:** `fafd69d` (`.dependency-cruiser.cjs`, `.githooks/pre-commit`).

## 4. O hook bloqueou um commit válido com um erro enganoso

- **O que aconteceu:** o agente coordenador fez commit num shell com Node 20 no PATH, onde o projeto exige 22 ou mais. O dependency-cruiser quebrou, e os gates listaram `G4 .dependency-cruiser.cjs` … `G9 .dependency-cruiser.cjs`, como se a configuração violasse as regras. O agente quase foi investigar a configuração.
- **Mudança no harness:** `scripts/gates.sh` confere a versão do Node antes de tudo. Se for menor que 22, sai com a mensagem "precisa de Node 22 ou superior". O `AGENTS.md` cita a exigência.
- **Commit:** `6d40f7f` (`scripts/gates.sh`) e `d7add10` (linha sobre Node no `AGENTS.md`).

## 5. A documentação antiga mandava rodar comandos que não existem

- **O que aconteceu:** o `CLAUDE.md` original manda rodar `npm run migrate`, que não existe. Ele também manda pôr testes em `api/tests/`, rotas em `api/src/controllers/` e `any` em handlers, e dar `kill -9` em qualquer processo na porta. Um agente que seguisse isso derrubaria a API de outra worktree e espalharia `any`. Ao reescrever o `sed -i` dos scripts, o agente de refatoração também tropeçou na diferença entre GNU e BSD no macOS.
- **Mudança no harness:** o `CLAUDE.md` virou um ponteiro para o `AGENTS.md`, um índice de 60 linhas no máximo em que todo comando e caminho existe. Ele também traz o aviso sobre `sed -i` no macOS. A G2 barra `any` explícito.
- **Commit:** `6d40f7f` (`AGENTS.md`, `CLAUDE.md`). O primeiro commit deles foi barrado pelo hook (incidente 4), e os arquivos já staged entraram junto com a correção do `scripts/gates.sh`.

## 6. Os gates deixavam passar `process.env` escrito de outras formas, e o hook validava a pasta de trabalho

- **O que aconteceu:** um agente revisor plantou violações que o kit não tem. A G5 não pegou `import proc from 'node:process'`, `import * as p from 'process'`, `import p = require('process')` nem `globalThis['process'].env`: os gates ficaram verdes. Ele também mostrou que `git add` seguido de `rm` (ou um staging parcial) fazia o hook aprovar um commit com erro de tipo.
- **Mudança no harness:** `scripts/gates/scan.mjs` passou a barrar qualquer import padrão ou de namespace do módulo `process`, `import = require('process')` e `globalThis['process']`. O `.githooks/pre-commit` bloqueia quando há mudança fora do staging, para que a pasta validada seja igual ao commit.
- **Commit:** veja `git log -1 -- .githooks/pre-commit` (mensagem "harness: G5 cobre import do módulo process…").
