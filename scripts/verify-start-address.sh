#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# 对着已经用 npm start 起好、设了 AWD_ADMIN_TOKEN 的站查：只有本机的 127.0.0.1 连得上，带着 nginx 的请求头各类地址照常。
# 用法：bash scripts/verify-start-address.sh <端口>
set -euo pipefail
port="${1:?usage: verify-start-address.sh <port>}"
fail() { echo "FAIL $*" >&2; exit 1; }
code() { curl -s -m 30 -o /dev/null -w '%{http_code}' -H 'X-Forwarded-Proto: https' "$@" || true; }

[ "$(code "http://127.0.0.1:$port/zh/start")" = 200 ] || fail '127.0.0.1 does not answer'
others="$(node -p "Object.values(os.networkInterfaces()).flat().filter(a => !a.internal && a.family === 'IPv4').map(a => a.address).join(' ')")"
[ -n "$others" ] || fail 'this machine has no other address to test with'
for host in $others '[::1]'; do
  [ "$(code "http://$host:$port/zh/start")" = 000 ] || fail "answers on another address of this machine: $host"
done
echo 'ok - only 127.0.0.1 answers'

[ "$(code "http://127.0.0.1:$port/.well-known/security.txt")" = 200 ] || fail 'security.txt'
curl -s "http://127.0.0.1:$port/.well-known/security.txt" | grep -q '^Contact: ' || fail 'security.txt has no contact'
[ "$(code "http://127.0.0.1:$port/zh/no-such-page")" = 404 ] || fail 'unknown page'
for page in quiz community pricing faq; do # 品牌没提供的页面由站自己答 404，不是 500
  case "$(code "http://127.0.0.1:$port/zh/$page")" in 200|404) ;; *) fail "/zh/$page" ;; esac
done
[ "$(code "http://127.0.0.1:$port/api/admin/charges")" = 401 ] || fail 'admin interface without a session'
[ "$(code -X POST -H 'Content-Type: application/json' -d '{"token":"wrong"}' "http://127.0.0.1:$port/api/admin/login")" = 401 ] || fail 'admin login'
[ "$(code -H 'X-Awd-Not-Offered: 1' "http://127.0.0.1:$port/zh/start")" = 404 ] || fail 'the internal header is accepted from outside'
echo 'ok - pages, security.txt and the admin login answer as before'
