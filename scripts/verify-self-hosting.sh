#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
#
# Runs the commands of docs/self-hosting.md after a build: pm2, nginx and the update. For a throwaway Linux machine with
# sudo (CI): it installs nginx and replaces its site list. The pm2 lines and the nginx block are read from the document.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
[ "${CI:-}" = true ] || { echo "This changes the nginx of the machine; run it in CI only." >&2; exit 2; }
doc=docs/self-hosting.md
block() { awk -v lang="$1" -v has="$2" '$0=="```"lang{on=1;text="";next} $0=="```"&&on{if(index(text,has)){printf "%s",text;exit}on=0} on{text=text $0 "\n"}' "$doc"; }
ok() { for _ in $(seq 40); do curl -skf -o /dev/null "$@" && return 0; sleep 1; done; echo "no answer: $*" >&2; pm2 logs --nostream --lines 30 || true; exit 1; }

# --- Keep it running (without "pm2 startup", which only prints a command for the machine's owner)
block bash "pm2 start" | grep -v "pm2 startup" > /tmp/run.sh; grep "pm2 save" "$doc" > /dev/null
grep -q "pm2 start" /tmp/run.sh; bash -euo pipefail /tmp/run.sh
ok http://127.0.0.1:3000/zh/start

# --- Behind nginx
sudo apt-get install -y -qq nginx > /dev/null
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=www.example.com -keyout /tmp/site.key -out /tmp/site.crt 2> /dev/null
block nginx proxy_pass | sed 's|# ssl_certificate and ssl_certificate_key|ssl_certificate /tmp/site.crt; ssl_certificate_key /tmp/site.key;|' | sudo tee /etc/nginx/sites-enabled/default > /dev/null
sudo nginx -t && sudo systemctl restart nginx
site=(--resolve www.example.com:443:127.0.0.1)
ok "${site[@]}" https://www.example.com/zh/start
[ "$(curl -sk -o /dev/null -w '%{http_code}' "${site[@]}" https://www.example.com/api/internal/x)" = 404 ]
where=$(curl -sk -o /dev/null -w '%{redirect_url}' "${site[@]}" https://www.example.com/)
[[ "$where" == https://www.example.com/* ]] || { echo "the first page redirects to $where" >&2; exit 1; }

# --- Update (the checkout is already the newest)
before=$(cat .next/BUILD_ID)
block bash "deploy-build-swap" | grep "deploy-build-swap" > /tmp/update.sh; bash -euo pipefail /tmp/update.sh
[ "$(cat .next/BUILD_ID)" != "$before" ]
ok "${site[@]}" https://www.example.com/zh/start
echo "docs/self-hosting.md: pm2, nginx and the update work"
