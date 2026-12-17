#!/usr/bin/env bash
# Aplica exemplos de violação (formato do kit-gates: pasta com `manifesto` e `arquivos/**/*.modelo`),
# roda os gates, confere a linha "<ID> <arquivo>" na lista final e desfaz tudo.
# Uso: scripts/aplicar-violacao.sh [-d <pasta-de-violacoes>] [regra-ou-nome ...]
#   sem -d: gates/regras-proprias/violacoes (regras próprias G11, G12, G13)
#   sem regra/nome: roda todos os exemplos da pasta. Ex.: scripts/aplicar-violacao.sh G11
# Sai com 0 só se todos os exemplos foram barrados.
set -u
export LC_ALL=C
RAIZ=$(cd "$(dirname "$0")/.." && pwd)
cd "$RAIZ" || exit 2
BASE="gates/regras-proprias/violacoes"
if [ "${1:-}" = "-d" ]; then BASE=$2; shift 2; fi
[ -d "$BASE" ] || { echo "pasta não encontrada: $BASE" >&2; exit 2; }

campo() { grep -E "^$1=" "$2/manifesto" | head -1 | cut -d= -f2- | tr -d '\r'; }

CRIADOS=""
PKG_BKP=""
desfazer() {
  local f
  for f in $CRIADOS; do rm -f "$f"; done
  for f in $CRIADOS; do d=$(dirname "$f"); while [ "$d" != "." ] && [ -d "$d" ] && [ -z "$(ls -A "$d")" ]; do rmdir "$d"; d=$(dirname "$d"); done; done
  CRIADOS=""
  if [ -n "$PKG_BKP" ]; then cp "$PKG_BKP" "$PKG_ALVO" && rm -f "$PKG_BKP"; PKG_BKP=""; fi
}
trap desfazer EXIT
trap 'exit 130' INT TERM

FALHAS=0
for V in "$BASE"/*/; do
  V=${V%/}
  [ -f "$V/manifesto" ] || continue
  NOME=$(basename "$V"); ID=$(campo regra "$V"); TERMOS=$(campo cita "$V"); DEP=$(campo dependencia "$V")
  if [ $# -gt 0 ]; then
    ok=0; for a in "$@"; do [ "$a" = "$ID" ] || [ "$a" = "$NOME" ] && ok=1; done
    [ $ok -eq 1 ] || continue
  fi
  PULAR=0
  FILES=$(cd "$V/arquivos" 2>/dev/null && find . -type f -name '*.modelo' | sed 's|^\./||' | sort)
  for f in $FILES; do [ -e "${f%.modelo}" ] && PULAR=1; done
  [ $PULAR -eq 1 ] && { echo "$NOME ... PULADA (o repositório já tem o arquivo)"; continue; }
  for f in $FILES; do
    mkdir -p "$(dirname "${f%.modelo}")"; cp "$V/arquivos/$f" "${f%.modelo}"; CRIADOS="$CRIADOS ${f%.modelo}"
  done
  if [ -n "$DEP" ]; then
    read -r DP_DIR DP_NOME DP_VER <<< "$DEP"
    PKG_ALVO="$DP_DIR/package.json"; PKG_BKP=$(mktemp); cp "$PKG_ALVO" "$PKG_BKP"
    (cd "$DP_DIR" && npm pkg set "dependencies.$DP_NOME=$DP_VER" >/dev/null 2>&1)
  fi
  SAIDA=$(./scripts/gates.sh 2>&1); RC=$?
  desfazer
  RES="NÃO BARRADA"
  if [ $RC -ne 0 ]; then
    RES="sem o arquivo na lista"
    IFS='|' read -r -a TS <<< "$TERMOS"
    for t in "${TS[@]}"; do
      echo "$SAIDA" | grep -E "^$ID " | grep -qF -- "$t" && RES="barrada"
    done
  fi
  echo "$NOME ... $RES"
  [ "$RES" = "barrada" ] || { FALHAS=1; echo "$SAIDA" | tail -15; }
done
exit $FALHAS
