#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MODE="dev"
ACCESS="lan"
HOST=""
PUBLIC_HOST=""
APP_PORT="5173"
API_PORT="4000"
DB_PORT="5433"
SKIP_DB="0"
SKIP_SEED="0"

usage() {
  cat <<'EOF'
Uso:
  ./scripts/start-web.sh [opciones]

Opciones:
  --mode dev|preview      Modo de arranque. Default: dev
  --access lan|local      Tipo de acceso. Default: lan
  --host HOST             Host bind explícito para frontend y API
  --public-host HOST      Host público a mostrar y usar en preview
  --app-port PORT         Puerto del frontend. Default: 5173
  --api-port PORT         Puerto de la API. Default: 4000
  --db-port PORT          Puerto expuesto de Postgres. Default: 5433
  --skip-db               No levantar Postgres por docker compose
  --skip-seed             No ejecutar seed
  --help                  Mostrar ayuda
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --mode)
      MODE="${2:-}"
      shift 2
      ;;
    --access)
      ACCESS="${2:-}"
      shift 2
      ;;
    --host)
      HOST="${2:-}"
      shift 2
      ;;
    --public-host)
      PUBLIC_HOST="${2:-}"
      shift 2
      ;;
    --app-port)
      APP_PORT="${2:-}"
      shift 2
      ;;
    --api-port)
      API_PORT="${2:-}"
      shift 2
      ;;
    --db-port)
      DB_PORT="${2:-}"
      shift 2
      ;;
    --skip-db)
      SKIP_DB="1"
      shift
      ;;
    --skip-seed)
      SKIP_SEED="1"
      shift
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    *)
      echo "Opción no reconocida: $1" >&2
      usage
      exit 1
      ;;
  esac
done

if [[ "$MODE" != "dev" && "$MODE" != "preview" ]]; then
  echo "Modo inválido: $MODE" >&2
  exit 1
fi

if [[ "$ACCESS" != "lan" && "$ACCESS" != "local" ]]; then
  echo "Access inválido: $ACCESS" >&2
  exit 1
fi

if [[ -z "$HOST" ]]; then
  if [[ "$ACCESS" == "local" ]]; then
    HOST="127.0.0.1"
  else
    HOST="0.0.0.0"
  fi
fi

if [[ -z "$PUBLIC_HOST" ]]; then
  if [[ "$ACCESS" == "local" ]]; then
    PUBLIC_HOST="127.0.0.1"
  elif [[ "$HOST" == "0.0.0.0" ]]; then
    PUBLIC_HOST="$(hostname -I | awk '{print $1}')"
  else
    PUBLIC_HOST="$HOST"
  fi
fi

DATABASE_URL="postgresql://crm_hts:crm_hts@localhost:${DB_PORT}/crm_hts?schema=public"
LOG_DIR="$(mktemp -d "${TMPDIR:-/tmp}/crm-hts-start.XXXXXX")"
API_LOG="$LOG_DIR/api.log"
APP_LOG="$LOG_DIR/app.log"
API_PID=""
APP_PID=""

cleanup() {
  set +e
  if [[ -n "$APP_PID" ]]; then
    kill "$APP_PID" >/dev/null 2>&1 || true
  fi
  if [[ -n "$API_PID" ]]; then
    kill "$API_PID" >/dev/null 2>&1 || true
  fi
}

trap cleanup EXIT INT TERM

echo "==> Configuración"
echo "modo        : $MODE"
echo "access      : $ACCESS"
echo "host bind   : $HOST"
echo "host público: $PUBLIC_HOST"
echo "frontend    : $APP_PORT"
echo "api         : $API_PORT"
echo "postgres    : $DB_PORT"
echo

if [[ "$SKIP_DB" != "1" ]]; then
  echo "==> Levantando Postgres"
  (
    cd "$ROOT_DIR"
    POSTGRES_HOST_PORT="$DB_PORT" docker compose up -d postgres
  )
fi

echo "==> Generando cliente Prisma"
(
  cd "$ROOT_DIR/api"
  npm run prisma:generate >/dev/null
)

if [[ "$SKIP_SEED" != "1" ]]; then
  echo "==> Sembrando datos demo"
  (
    cd "$ROOT_DIR/api"
    DATABASE_URL="$DATABASE_URL" npm run db:seed >/dev/null
  )
fi

echo "==> Arrancando API"
if [[ "$MODE" == "preview" ]]; then
  (
    cd "$ROOT_DIR/api"
    DATABASE_URL="$DATABASE_URL" HOST="$HOST" PORT="$API_PORT" npm run build >/dev/null
    DATABASE_URL="$DATABASE_URL" HOST="$HOST" PORT="$API_PORT" npm run start
  ) >"$API_LOG" 2>&1 &
else
  (
    cd "$ROOT_DIR/api"
    DATABASE_URL="$DATABASE_URL" HOST="$HOST" PORT="$API_PORT" npm run dev
  ) >"$API_LOG" 2>&1 &
fi
API_PID="$!"

sleep 2

echo "==> Arrancando frontend"
if [[ "$MODE" == "preview" ]]; then
  (
    cd "$ROOT_DIR/app"
    VITE_API_BASE_URL="http://${PUBLIC_HOST}:${API_PORT}" npm run build >/dev/null
    VITE_API_BASE_URL="http://${PUBLIC_HOST}:${API_PORT}" npm run preview -- --host "$HOST" --port "$APP_PORT"
  ) >"$APP_LOG" 2>&1 &
else
  (
    cd "$ROOT_DIR/app"
    npm run dev -- --host "$HOST" --port "$APP_PORT"
  ) >"$APP_LOG" 2>&1 &
fi
APP_PID="$!"

sleep 3

echo
echo "==> Web lista"
echo "Frontend local : http://127.0.0.1:${APP_PORT}"
if [[ "$ACCESS" == "lan" ]]; then
  echo "Frontend LAN   : http://${PUBLIC_HOST}:${APP_PORT}"
fi
echo "API local      : http://127.0.0.1:${API_PORT}"
if [[ "$ACCESS" == "lan" ]]; then
  echo "API LAN        : http://${PUBLIC_HOST}:${API_PORT}"
fi
echo
echo "Credenciales demo:"
echo "  admin@hts.local / ChangeMe123!"
echo "  user@hts.local / ChangeMe123!"
echo "  readonly@hts.local / ChangeMe123!"
echo
echo "Logs:"
echo "  API      $API_LOG"
echo "  Frontend $APP_LOG"
echo
echo "Presioná Ctrl+C para cortar ambos procesos."

wait "$API_PID" "$APP_PID"
