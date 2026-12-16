#!/usr/bin/env bash
# Gates do Balcão: roda todas as verificações (G1..G10 + regras próprias G11..G13) sem parar
# na primeira falha e termina com uma linha por violação: "<ID> <arquivo>".
# Uso: ./scripts/gates.sh [--only G1,G2,...]   (sem opção, roda tudo)
# Sai com código != 0 se qualquer regra falhar. Detalhe das regras: docs/gates.md
set -u
RAIZ=$(cd "$(dirname "$0")/.." && pwd)
cd "$RAIZ" || exit 2
command -v node >/dev/null 2>&1 || { echo "gates: node não encontrado no PATH (precisa do Node LTS)" >&2; exit 2; }
# Node < 22 quebra o dependency-cruiser e o erro aparece como violação falsa em .dependency-cruiser.cjs
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ] || { echo "gates: precisa de Node 22 ou superior (achei $(node -v)); troque com nvm/fnm e rode de novo" >&2; exit 2; }
exec node scripts/gates/run.mjs "$@"
