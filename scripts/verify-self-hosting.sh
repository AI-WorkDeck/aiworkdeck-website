#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
#
# Runs the commands of docs/self-hosting.md after a build of the test brand onesite: pm2, nginx, the files for installed
# desktop apps (small stand-ins) and the update. For a throwaway Linux machine with
# sudo (CI): it installs nginx and replaces its site list. The pm2 lines and the nginx block are read from the document.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
[ "${CI:-}" = true ] || { echo "This changes the nginx of the machine; run it in CI only." >&2; exit 2; }
doc=docs/self-hosting.md
block() { awk -v lang="$1" -v has="$2" '$0=="```"lang{on=1;text="";next} $0=="```"&&on{if(index(text,has)){printf "%s",text;exit}on=0} on{text=text $0 "\n"}' "$doc"; }
ok() { for _ in $(seq 40); do curl -sf -o /dev/null "$@" && return 0; sleep 1; done; echo "no answer: $*" >&2; pm2 logs --nostream --lines 30 || true; exit 1; }

# The brand's own addresses lead to this machine, so that the website and an installed app are answered by this nginx.
site=www.solodesk.example files=files.solodesk.example
echo "127.0.0.1 $site $files" | sudo tee -a /etc/hosts > /dev/null
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=$site" -addext "subjectAltName=DNS:$site,DNS:$files" -keyout /tmp/site.key -out /tmp/site.crt 2> /dev/null
cat /etc/ssl/certs/ca-certificates.crt /tmp/site.crt > /tmp/all.crt
export NODE_EXTRA_CA_CERTS=/tmp/site.crt CURL_CA_BUNDLE=/tmp/all.crt

# --- Keep it running (without "pm2 startup", which only prints a command for the machine's owner)
block bash "pm2 start" | grep -v "pm2 startup" > /tmp/run.sh; grep "pm2 save" "$doc" > /dev/null
grep -q "pm2 start" /tmp/run.sh; bash -euo pipefail /tmp/run.sh
ok http://127.0.0.1:3000/zh/start

# --- Behind nginx
sudo apt-get install -y -qq nginx > /dev/null
# GitHub runners may run an outbound proxy on 127.0.0.2:443, so a wildcard listen cannot bind; listen on 127.0.0.1 only.
block nginx proxy_pass | sed -e 's|listen 443 ssl;|listen 127.0.0.1:443 ssl;|' -e 's|# ssl_certificate and ssl_certificate_key|ssl_certificate /tmp/site.crt; ssl_certificate_key /tmp/site.key;|' -e "s|www.example.com|$site $files|" | sudo tee /etc/nginx/sites-enabled/default > /dev/null
sudo nginx -t
sudo systemctl restart nginx || { sudo journalctl -u nginx --no-pager -n 40; sudo tail -20 /var/log/nginx/error.log; sudo ss -ltnp; exit 1; }
ok https://$site/zh/start
[ "$(curl -s -o /dev/null -w '%{http_code}' https://$site/api/internal/x)" = 404 ]
where=$(curl -s -o /dev/null -w '%{redirect_url}' https://$site/)
[[ "$where" == https://$site/* ]] || { echo "the first page redirects to $where" >&2; exit 1; }

# --- Desktop installers and updates, with the check of the document: the addresses an app and a visitor use
feed=$(mktemp -d); mkdir -p "$feed"/{assets,installers}; sudo chown "$USER" /srv; [ ! -e /srv/desktop-updates ]
for f in manifest.json.sig assets/patch-frontend-h5-1.0.0.tar.gz installers/Solo-Desk-1.0.0-arm64.dmg installers/Solo-Desk-Setup-1.0.0.exe; do echo "stand-in $f" > "$feed/$f"; done
echo "{\"patches\":{\"frontend-h5\":{\"urls\":[\"https://$site/update/desktop/assets/patch-frontend-h5-1.0.0.tar.gz\"]}}}" > "$feed/manifest.json"
echo '{"tag":"v1.0.0","assets":[{"name":"Solo-Desk-1.0.0-arm64.dmg","size":1048576},{"name":"Solo-Desk-Setup-1.0.0.exe","size":1048576}]}' > "$feed/installers/latest.json"
block bash "cp -R assets/." > /tmp/copy.sh; (cd "$feed" && bash -euo pipefail /tmp/copy.sh)
block bash "target=mac" | sed "s|www.example.com|$site|" > /tmp/ask.sh; [ "$(grep -c curl /tmp/ask.sh)" = 5 ]
bash -euo pipefail /tmp/ask.sh | tee /tmp/answers.txt
diff /tmp/answers.txt - <<EOF
https://$site/update/desktop/manifest.json 200
https://$site/update/desktop/manifest.json.sig 200
https://$site/update/desktop/installers/latest.json 200
https://$files/update/desktop/installers/Solo-Desk-1.0.0-arm64.dmg 200
https://$files/update/desktop/installers/Solo-Desk-Setup-1.0.0.exe 200
EOF
block bash "xargs" | sed "s|www.example.com|$site|" > /tmp/patches.sh
[ "$(bash -euo pipefail /tmp/patches.sh)" = "https://$site/update/desktop/assets/patch-frontend-h5-1.0.0.tar.gz 200" ]
curl -s https://$site/update/desktop/manifest.json | cmp - "$feed/manifest.json"
[ "$(curl -s -o /dev/null -w '%{http_code}' https://$site/update/desktop/none.json)" = 404 ]
page=$(curl -s https://$site/zh/start); [[ "$page" == *v1.0.0* ]] || { echo "the download page does not offer the installers" >&2; exit 1; }

# --- Update (the checkout is already the newest)
before=$(cat .next/BUILD_ID)
block bash "deploy-build-swap" | grep "deploy-build-swap" > /tmp/update.sh; bash -euo pipefail /tmp/update.sh
[ "$(cat .next/BUILD_ID)" != "$before" ]
ok https://$site/zh/start
echo "docs/self-hosting.md: pm2, nginx, the desktop files and the update work"
