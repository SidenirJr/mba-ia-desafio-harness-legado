#!/usr/bin/env bash
# Sobe o Balcão desta cópia: Postgres compartilhado, banco próprio, migrations, seed, API, worker e front.
# Roda quantas vezes quiser (reinicia o que já estava no ar). Só exige Docker, Git e Node >= 22.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
RUN="$ROOT/.run"
cd "$ROOT"

for cmd in docker node npm curl; do
  command -v "$cmd" >/dev/null || { echo "erro: '$cmd' não encontrado no PATH" >&2; exit 1; }
done
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ] || { echo "erro: precisa de Node 22 ou superior (achei $(node -v))" >&2; exit 1; }
docker info >/dev/null 2>&1 || { echo "erro: o Docker não está rodando" >&2; exit 1; }

mkdir -p "$RUN/logs" "$RUN/uploads"

# Identificador estável da cópia: hash do caminho absoluto. Dá o nome do banco.
ID="$(node -p "require('crypto').createHash('sha1').update(process.argv[1]).digest('hex').slice(0,8)" "$ROOT")"
DB_NAME="balcao_$ID"

# porta ocupada? testa IPv4 e IPv6 (o vite costuma escutar só em ::1)
in_use() {
  node -e "const n=require('net');let f=0;for(const h of ['127.0.0.1','::1']){const s=n.connect(+process.argv[1],h);s.on('connect',()=>process.exit(0));s.on('error',()=>{if(++f==2)process.exit(1)})}" "$1"
}
# primeira porta livre a partir de $1, pulando $2 (nunca devolve 3000)
free_port() {
  local p="$1"
  while in_use "$p" || [ "$p" = 3000 ] || [ "$p" = "${2:-}" ]; do p=$((p + 1)); done
  echo "$p"
}

# 1. Para o que esta cópia já tinha no ar (idempotência), liberando as portas dela.
"$ROOT/scripts/down.sh" >/dev/null

# 2. Portas da cópia: reaproveita as salvas se ainda estão livres; senão escolhe novas.
API_PORT=""; WEB_PORT=""
[ -f "$RUN/ports" ] && . "$RUN/ports"
if [ -z "$API_PORT" ] || in_use "$API_PORT"; then API_PORT="$(free_port 4000)"; fi
if [ -z "$WEB_PORT" ] || in_use "$WEB_PORT" || [ "$WEB_PORT" = "$API_PORT" ]; then WEB_PORT="$(free_port 5173 "$API_PORT")"; fi
printf 'API_PORT=%s\nWEB_PORT=%s\n' "$API_PORT" "$WEB_PORT" > "$RUN/ports"

# 3. Postgres compartilhado (projeto docker fixo "balcao": todas as cópias reusam o mesmo container).
DC=(docker compose -p balcao -f "$ROOT/docker-compose.yml")
if [ -n "$("${DC[@]}" ps --status running -q db)" ]; then
  DB_PORT="$("${DC[@]}" port db 5432 | awk -F: '{print $NF}')"
else
  DB_PORT="${BALCAO_DB_PORT:-$(free_port 5432)}"
  BALCAO_DB_PORT="$DB_PORT" "${DC[@]}" up -d --wait db
fi
psql_admin() { "${DC[@]}" exec -T db psql -U balcao -d postgres -v ON_ERROR_STOP=1 "$@"; }
if [ "$(psql_admin -tAc "SELECT 1 FROM pg_database WHERE datname='$DB_NAME'")" != 1 ]; then
  psql_admin -c "CREATE DATABASE $DB_NAME" >/dev/null
fi

# 4. api/.env gerado a partir do .env.example, com os valores desta cópia.
UPLOAD_DIR="$RUN/uploads"
{
  grep -vE '^(DATABASE_URL|DATABASE_URL_TEST|PORT|UPLOAD_DIR|CORS_ORIGIN)=' api/.env.example
  echo "DATABASE_URL=postgresql://balcao:balcao@localhost:$DB_PORT/$DB_NAME"
  echo "DATABASE_URL_TEST=postgresql://balcao:balcao@localhost:$DB_PORT/balcao_test"
  echo "PORT=$API_PORT"
  echo "UPLOAD_DIR=$UPLOAD_DIR"
  echo "CORS_ORIGIN=http://localhost:$WEB_PORT"
} > api/.env

# 5. Dependências: npm ci só se faltar node_modules ou o package.json/lock mudou.
install_deps() {
  local dir="$1" sum
  sum="$(cat "$dir/package.json" "$dir/package-lock.json" | cksum)"
  if [ ! -d "$dir/node_modules" ] || [ "$(cat "$RUN/$dir.deps" 2>/dev/null)" != "$sum" ]; then
    echo "npm ci em $dir/"
    (cd "$dir" && npm ci --no-audit --no-fund)
    echo "$sum" > "$RUN/$dir.deps"
  fi
}
install_deps api
install_deps web

# 6. Migrations e seed (a seed é idempotente).
(
  cd api
  set -a; . ./.env; set +a
  npx prisma generate >/dev/null
  npx prisma migrate deploy
  npm run --silent seed
)

# 7. Processos em background; set -m dá a cada um o próprio grupo (o down.sh mata o grupo todo).
start() { # nome dir comando...
  local name="$1" dir="$2"; shift 2
  (
    cd "$dir"
    set -m
    nohup "$@" >"$RUN/logs/$name.log" 2>&1 </dev/null &
    echo $! > "$RUN/$name.pid"
  )
}
start api api npm run dev
start worker api npm run worker
VITE_API_URL="http://localhost:$API_PORT" WEB_PORT="$WEB_PORT" start web web npm run dev

wait_url() {
  for _ in $(seq 1 60); do curl -fs "$1" >/dev/null 2>&1 && return 0; sleep 1; done
  echo "erro: $1 não respondeu em 60s (veja $RUN/logs/)" >&2; exit 1
}
wait_url "http://localhost:$API_PORT/api/health"
wait_url "http://localhost:$WEB_PORT/"
sleep 1
kill -0 "$(cat "$RUN/worker.pid")" 2>/dev/null || { echo "erro: o worker caiu (veja $RUN/logs/worker.log)" >&2; exit 1; }

# 8. Hook do Git (o diretório .githooks é versionado).
if git rev-parse --git-dir >/dev/null 2>&1; then git config core.hooksPath .githooks; fi

cat <<MSG

Balcão no ar
  API:     http://localhost:$API_PORT
  Front:   http://localhost:$WEB_PORT
  Banco:   $DB_NAME (Postgres compartilhado, porta $DB_PORT)
  Anexos:  $UPLOAD_DIR
  Logs:    $RUN/logs/
  Derrubar: ./scripts/down.sh
MSG
