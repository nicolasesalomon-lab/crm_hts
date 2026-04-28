#!/usr/bin/env bash
set -euo pipefail

LOG_DIR="/home/nico/.local/state/crm_hts"
mkdir -p "$LOG_DIR"

printf '== systemd user services ==\n'
systemctl --user --no-pager --full status crm-hts-api.service crm-hts-caddy.service ngrok-tunnel.service || true

printf '\n== listeners 4000/8080 ==\n'
ss -ltnp | grep -E ':(4000|8080)\b' || true

printf '\n== local api health ==\n'
curl -sS -i --max-time 5 http://127.0.0.1:4000/api/health || true

printf '\n== local frontend ==\n'
curl -sS -I --max-time 5 http://127.0.0.1:8080 || true

printf '\n== ngrok api ==\n'
curl -sS http://127.0.0.1:4040/api/tunnels || true

printf '\n== recent api.log ==\n'
tail -n 80 "$LOG_DIR/api.log" 2>/dev/null || echo 'api.log missing'

printf '\n== recent caddy.log ==\n'
tail -n 80 "$LOG_DIR/caddy.log" 2>/dev/null || echo 'caddy.log missing'

printf '\n== recent ngrok.log ==\n'
tail -n 80 "$LOG_DIR/ngrok.log" 2>/dev/null || echo 'ngrok.log missing'
