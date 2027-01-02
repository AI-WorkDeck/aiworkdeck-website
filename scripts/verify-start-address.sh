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
# 品牌提供的页面答 200，没提供的答 404；哪些提供由 lib/features.ts 说了算，要用和构建时一样的品牌与站点变量跑本脚本
expected="$(npx tsx -e "import { isOffered } from './lib/features'; for (const p of ['quiz', 'community', 'pricing', 'faq']) console.log(p, isOffered('/' + p) ? 200 : 404)")"
[ -n "$expected" ] || fail 'cannot tell which pages the brand offers'
while read -r page want; do
  got="$(code "http://127.0.0.1:$port/zh/$page")"
  [ "$got" = "$want" ] || fail "/zh/$page answers $got, expected $want"
done <<< "$expected"
[ "$(code "http://127.0.0.1:$port/api/admin/charges")" = 401 ] || fail 'admin interface without a session'
[ "$(code -X POST -H 'Content-Type: application/json' -d '{"token":"wrong"}' "http://127.0.0.1:$port/api/admin/login")" = 401 ] || fail 'admin login'
[ "$(code -H 'X-Awd-Not-Offered: 1' "http://127.0.0.1:$port/zh/start")" = 404 ] || fail 'the internal header is accepted from outside'
echo 'ok - pages, security.txt and the admin login answer as before'
