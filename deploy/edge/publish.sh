#!/usr/bin/env bash
set -euo pipefail

domain=planner.noeinsolutions.com
edge_ip=77.42.70.26
nginx=bep-generator-nginx-1
registry=/opt/sites/_vhosts
vhost="$registry/planner.conf"
cert_dir="/etc/letsencrypt/live/$domain"
config_dir="$(cd "$(dirname "$0")" && pwd)"

reload_nginx() {
  docker exec "$nginx" nginx -t && docker exec "$nginx" nginx -s reload
}

if [[ ! -d "$registry" ]] || ! docker network inspect edge >/dev/null ||
   ! docker exec "$nginx" nginx -t ||
   ! getent ahostsv4 "$domain" | awk -v ip="$edge_ip" '$1 == ip { found=1 } END { exit !found }'; then
  echo "The shared edge or DNS for $domain is not ready." >&2
  exit 1
fi
command -v certbot >/dev/null
curl -fsS --max-time 10 https://app.noeinsolutions.com/health >/dev/null
if [[ "${1:-}" == --check ]]; then
  exit 0
fi

previous=$(mktemp)
had_vhost=false
if [[ -f "$vhost" ]]; then
  cp "$vhost" "$previous"
  had_vhost=true
fi

published=false
cleanup() {
  local result=$?
  trap - EXIT
  if ! "$published"; then
    if "$had_vhost"; then
      install -m 644 "$previous" "$vhost"
    else
      rm -f "$vhost"
    fi
    reload_nginx || result=1
  fi
  rm -f "$previous"
  exit "$result"
}
trap cleanup EXIT

if [[ ! -s "$cert_dir/fullchain.pem" || ! -s "$cert_dir/privkey.pem" ]]; then
  install -m 644 "$config_dir/planner.bootstrap.conf" "$vhost"
  reload_nginx
  certbot certonly --webroot -w /var/www/certbot -d "$domain" \
    --non-interactive --agree-tos --email andrea.aita@noeinsolutions.com --keep-until-expiring
fi

install -m 644 "$config_dir/planner.conf" "$vhost"
reload_nginx

check_https() {
  local url="https://$domain"
  curl -fsS --max-time 5 "$url/healthz" >/dev/null &&
    curl -fsS --max-time 5 "$url/api/healthz" >/dev/null &&
    curl -fsS --max-time 5 "$url/" >/dev/null &&
    [[ "$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' "$url/api/auth/me")" == 401 ]] &&
    curl -fsS --max-time 5 https://app.noeinsolutions.com/health >/dev/null
}

for attempt in {1..5}; do
  if check_https; then
    published=true
    echo "HTTPS and authentication checks passed for $domain"
    exit 0
  fi
  sleep 2
done
echo "Edge health checks failed for $domain or Capsar." >&2
exit 1
