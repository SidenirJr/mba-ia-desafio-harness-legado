#!/usr/bin/env bash
# Derruba API, worker e front que o scripts/up.sh desta cópia iniciou (grupos de processo inteiros).
# Não toca em outras cópias. O Postgres compartilhado só cai com --db.
set -u
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
RUN="$ROOT/.run"

for name in web worker api; do
  pidfile="$RUN/$name.pid"
  [ -f "$pidfile" ] || continue
  pid="$(cat "$pidfile")"
  # shortcut: confia no PID salvo; se a máquina reiniciou e o PID foi reaproveitado, o kill erra o alvo.
  if kill -0 "$pid" 2>/dev/null; then
    kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null
    for _ in 1 2 3 4 5 6 7 8 9 10; do kill -0 "$pid" 2>/dev/null || break; sleep 0.5; done
    kill -0 "$pid" 2>/dev/null && kill -KILL -- "-$pid" 2>/dev/null
    echo "$name parado (grupo $pid)"
  fi
  rm -f "$pidfile"
done

if [ "${1:-}" = "--db" ]; then
  echo "Parando o Postgres compartilhado (afeta todas as cópias)"
  docker compose -p balcao -f "$ROOT/docker-compose.yml" stop db
fi
