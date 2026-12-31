<!-- SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors -->
<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Run this website under your own brand

You need a Linux server or a Mac with Node.js 22, git and your brand folder. Building needs much more
memory than running: a server with 1.8 GB of memory was too small. How to make a brand folder: `brand/README.md` in the main repo, AI-WorkDeck/aiworkdeck.

## Build and start

```bash
git clone https://github.com/AI-WorkDeck/aiworkdeck-website.git && cd aiworkdeck-website
npm ci
export AWD_BRAND_DIR=/path/to/your-brand     # absolute path
export NEXT_PUBLIC_AWD_SITE=cn               # cn or intl, a site that your brand.json enables
npm run build
npm start -- -p 3000
```

Do not edit a file of this repo. Everything about your brand is in your folder, and an update stays a plain `git pull`.
If the folder lacks something, `npm run build` stops and names the value and the file. To look at an unfinished brand,
also set `AWD_BRAND_DRAFT=1`.

Two sites (`cn` and `intl`) are two builds in two copies of the repo, each with its own data.

## The two sites

| | `cn` | `intl` |
|---|---|---|
| Account | phone number (SMS, Aliyun) | email address (Resend) |
| Payment | CNY, WeChat Pay | USD, Stripe |
| Human check | Aliyun Captcha | Cloudflare Turnstile |

## Settings

Put them into `.env.local` in the repo folder, one `NAME=value` per line. Git ignores this file; it holds your secrets.
If you set the server up with `awd-host.sh`, that script writes the file from `host.env`; put further lines into
`/etc/aiworkdeck/website-extra.env`. Settings that start with `NEXT_PUBLIC_` are read while building, so build again after
a change; for the others a restart is enough.

This table is complete. `DEPLOY.md` is the log of our own servers; you do not need it.

### Every site

| Setting | Needed? | Without it | How to get it |
|---|---|---|---|
| `NEXT_PUBLIC_AWD_SITE` | required | the build makes the `cn` site | `cn` or `intl` |
| `AWD_ADMIN_TOKEN` | required | `/zh/admin` is closed | `openssl rand -hex 24`; at least 16 characters |
| `AWD_KEY_ENCRYPTION_SECRET` | required | no AI and no stored keys | `openssl rand -hex 32`; never change it later, and keep a copy |
| `AWD_RUNTIME_TOKEN_SECRET` | recommended | AI tokens are signed with `AWD_KEY_ENCRYPTION_SECRET` | `openssl rand -hex 32`; at least 32 characters and a value of its own. Setting or changing it ends the AI tokens already issued: apps fetch a new one, phones and Office add-ins may have to sign in again |
| `GW_SIGNUP_GRANT_CENTS` | **decide** | **every new account gets 1990, that is ¥19.90 (`cn`) or $19.90 (`intl`), and you pay the AI provider for it** | your choice, in fen or US cents; `0` gives nothing |
| `GW_SIGNUP_GRANT_START_AT`, `GW_SIGNUP_GRANT_END_AT` | optional | the gift has no start or end | a time such as `2027-01-31T23:59:59+08:00` |
| `NEXT_PUBLIC_AWD_ORIGIN_OVERRIDE`, `NEXT_PUBLIC_AWD_ADDIN_ORIGIN_OVERRIDE`, `NEXT_PUBLIC_AWD_INTL_CONTACT_EMAIL` | optional | the addresses of `brand.json` | only for a test server with another address |
| `NEXT_PUBLIC_BASE_URL` | optional | the address of the site | only if payment answers must go to another address |
| `AWD_WEB_FONTS` | optional | the build downloads the fonts from Google Fonts | set `npm` in the environment of the build, not in `.env.local`, where Google cannot be reached, for example in mainland China; the same fonts then come from npm packages |
| `WEB_ASSET_ORIGIN` | optional | browser editor engine and fonts are served from this site itself at versioned `/web/editor/lowa/<setId>/*` and `/web/editor/compressed/<setId>/*` paths (no `/api/web/asset-config` request on startup; verify this versioned-path migration separately when upgrading from unversioned paths) | an `https://` CDN origin (no path) serving versioned `/web/editor/lowa/<setId>/*` and `/web/editor/compressed/<setId>/*` with `Cross-Origin-Resource-Policy: cross-origin` (replacing origin `same-origin`), CORS, `Access-Control-Expose-Headers: Content-Encoding`, and browser `Cache-Control: no-cache`; delivered to `/web` via `Server-Timing` (with cookie fallback) and zero extra startup requests; when nginx serves `/web/editor/editor.html` directly, also sync/remove this origin in nginx CSP headers; clearing `WEB_ASSET_ORIGIN` and restarting restores same-origin for new sessions (already-open tabs switch back after refresh) |
| `AWD_CODE_SEND_DAILY_CAP` | optional | at most 2000 sign-in codes a day | raise it when you grow |
| `AWD_RELAY_SOURCE_IPS` | optional | signed client-address forwarding is off | comma-separated exact backend source addresses; requires the relay secret too |
| `AWD_RELAY_SECRET` | optional | relay headers are ignored; existing limits and password queues stay unchanged | at least 32 characters, shared only with your own backend; enable only after the privacy notice covers forwarding client addresses |
| `AWD_RELAY_SEND_CAP` | optional | 200 relayed codes per 10 minutes when forwarding is enabled | a positive integer; per-user limits still apply; signature format and examples: `doc/relay-client-ip.md` |

If nobody can buy credits on your site, the gift is all a new user has: with `0` they cannot use AI until you give them a
gift code in `/zh/admin`.

### Sign-in

| Setting | Needed? | Without it | How to get it |
|---|---|---|---|
| `AWD_SMS_ACCESS_KEY_ID`, `AWD_SMS_ACCESS_KEY_SECRET` | `cn`: required | nobody new can sign up | Aliyun: a RAM user with the right `AliyunDysmsFullAccess` |
| `AWD_SMS_SIGN_NAME`, `AWD_SMS_TEMPLATE_CODE` | `cn`: required, here or as `messaging.sms` in `brand.json` | the same | Aliyun SMS: a signature and a template for codes; the variable in the template is `${code}` |
| `AWD_SMS_GF_ACCESS_KEY_ID`, `AWD_SMS_GF_ACCESS_KEY_SECRET`, `AWD_SMS_GF_SIGN_NAME`, `AWD_SMS_GF_TEMPLATE_CODE` | `cn`: optional, all four | only the original SMS account sends codes | a second Aliyun SMS account, with its own signature and code template; brand defaults apply only to the original account |
| `AWD_MAIL_SMTP_USERNAME`, `AWD_MAIL_SMTP_PASSWORD`, `AWD_MAIL_SMTP_FROM` | `cn`: optional, all three | no code and no notices by email. The mainland site never sends through Resend | Aliyun DirectMail: a verified domain, a sender address and its SMTP password; `Name <no-reply@send.example.com>` |
| `AWD_MAIL_RESEND_KEY`, `AWD_MAIL_FROM` | `intl`: required; `cn`: not used | `intl`: no code by email, people sign up with a password only and their address is not checked; no notices by email | resend.com: an API key, and a domain that Resend shows as verified; `Name <no-reply@send.example.com>` |
| `NEXT_PUBLIC_AWD_ALIYUN_CAPTCHA_SCENE_ID`, `NEXT_PUBLIC_AWD_ALIYUN_CAPTCHA_PREFIX`, `AWD_ALIYUN_CAPTCHA_ACCESS_KEY_ID`, `AWD_ALIYUN_CAPTCHA_ACCESS_KEY_SECRET` | `cn`: strongly advised, all four | no human check. Programs can ask for codes and you pay for each SMS; only the limits per address and per day protect you | Aliyun Captcha 2.0: the scene from the list of scenes, the prefix from the card with the basic data of the instance on the overview page, and a RAM user with the right to use the captcha |
| `NEXT_PUBLIC_AWD_TURNSTILE_SITE_KEY`, `AWD_TURNSTILE_SECRET` | `intl`: strongly advised, both | the same, with emails | Cloudflare Turnstile: add your domain; site key and secret key |
| `NEXT_PUBLIC_AUTH_PHONE_BINDING_DEADLINE` | leave out | nothing for a new site | for old accounts without a phone number |
| `ACCOUNT_REQUESTS_ENABLED` | optional | `intl`: people can send a request about their account, also when they cannot sign in; `cn`: they cannot | `true` or `false`; you answer in `/zh/admin` |
| `ACCOUNT_REQUEST_RETENTION_YEARS` | optional | a completed request is deleted after 3 years | whole years, 1 to 99 |
| `AUTH_REVIEW_ACCOUNT_IDENTITY`, `AUTH_REVIEW_ACCOUNT_CODE` | optional | no fixed code | an address and six digits for the people who check your app for a store; empty them afterwards |

The `AWD_SMS_GF` prefix selects the optional second account. Keep the original account configured for resends. To use the
second account first, set `data/sms-route.json` to `{"gongfuPercent":100,"receiptTimeoutSec":15}`. If it rejects the send,
reports failed delivery, or has no delivery receipt within the timeout (3–45 seconds, default 15), the original account
resends the same code without counting another request. A missing or invalid file, or `gongfuPercent: 0`, uses only the
original account. The file is read on each request; no restart is needed. When the second account rejects a send, or both
accounts fail, `AWD_COST_ALERT_EMAIL` gets one email per reason per hour, with the reason code and the count.

### AI

| Setting | Needed? | Without it | How to get it |
|---|---|---|---|
| `DASHSCOPE_API_KEY`, `BAILIAN_WORKSPACE_ID` | `cn`: required for AI | no AI | Aliyun Bailian: an API key and the number of the workspace |
| `BAILIAN_AUTHORIZED_MODELS_FILE`, `BAILIAN_AVAILABLE_MODELS_FILE` | `cn`: required for AI | the list of models is empty | two files you write, they may be the same: `{"workspaceId":"<number>","models":["qwen3.8-max","qwen3.8-flash"]}`. Name only models that are open in the workspace |
| `BAILIAN_BASE_URL` | optional | the address of the workspace | only `https://dashscope.aliyuncs.com/compatible-mode/v1` or `https://<workspace>.cn-beijing.maas.aliyuncs.com/compatible-mode/v1` |
| `OPENROUTER_API_KEY`, `OPENROUTER_PROVISIONING_KEY` | `intl`: required for AI | no AI | openrouter.ai: an API key for the website and a management key, from which every user gets a key with a limit |
| `OPENROUTER_MODEL`, `WEB_AI_MODEL` | optional | a model we chose | the id of a model |
| `WEB_AI_ENABLED` | optional | no AI in the browser editor | `1` |
| `AWD_REMOTE_WORKBENCH_ENABLED` | optional | the remote workbench in the browser cannot sign in to the cloud backend | `1`, together with `mobile.relay.workbench-enabled` on the cloud backend |
| `OPENROUTER_API_BASE` | optional | openrouter.ai | only for tests |
| `AWD_DEEPSEEK_API_KEY`, `AWD_DEEPSEEK_BASE_URL`, `AWD_DEEPSEEK_DEFAULT_MODEL` | leave out | nothing | an experiment; with a key the list of models stays empty on `intl` |
| `AI_REGION_COUNTRY_SOURCE`, `AI_REGION_GEOIP_DB`, `AI_CLOSED_WEIGHT_FAMILIES`, `INTL_PER_REQUEST_SETTLE`, `OPENROUTER_REGION_GATED_ACCOUNT`, `OPENROUTER_RETIRED_ONLY_USERS`, `OPENROUTER_PROVISIONING_KEY_RETIRED`, `OPENROUTER_CLOSED_BLOCK_WORKSPACE_ID`, `OPENROUTER_CLOSED_BLOCK_POLICIES`, `OPENROUTER_CLOSED_BLOCK_DEFAULT_POLICY_ID` | leave out | every user sees every model | for a change of our OpenRouter account and rules per country |

### Payment

Needed only if you have a `pricing.json`. Without these settings the prices are shown, but an order ends with an error.

| Setting | Needed? | Without it | How to get it |
|---|---|---|---|
| `WXPAY_APPID`, `WXPAY_MCHID`, `WXPAY_APIV3_KEY`, `WXPAY_SERIAL_NO`, `WXPAY_PRIVATE_KEY_PATH` | `cn`: to sell | nobody can pay | WeChat Pay merchant platform: app id, merchant number, API v3 key, number and key file of the API certificate |
| `WXPAY_PUBLIC_KEY_ID`, `WXPAY_PUBLIC_KEY_PATH` | `cn`: for merchants since 2024 | such a merchant's payments are not confirmed: the money comes, the order stays open | the same place, API security, WeChat Pay public key |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | `intl`: to sell | nobody can pay | Stripe: secret key; webhook to `https://<your site>/api/payment/stripe/webhook` for `checkout.session.completed` and `checkout.session.async_payment_succeeded` |
| `PRO_PURCHASE_ENABLED` | optional | the plan is on sale | `false` stops the sale at once |
| `WXPAY_APP_APPID`, `MOBILE_WXPAY_PRO_ENABLED`, `MOBILE_WXPAY_PRO_TEST_ACCOUNTS` | only for payment in your Android app | the app sells nothing by WeChat Pay | WeChat Open Platform: a mobile app, joined to the merchant |
| `APPSTORE_BUNDLE_ID`, `APPSTORE_APP_APPLE_ID`, `APPSTORE_ENV`, `APPSTORE_SUBSCRIPTIONS_ENABLED`, `APPSTORE_SANDBOX_ACCOUNT_IDS` | only for your iOS app | the app sells nothing | App Store Connect; the product ids stand in `pricing.json` |
| `GOOGLEPLAY_PACKAGE_NAME`, `GOOGLEPLAY_SERVICE_ACCOUNT_JSON`, `AWD_GOOGLEPLAY_RTDN_TOKEN` | only for Google Play | the app sells nothing | Google Play Console: a service account; the token is a random text of yours in the address of the notices |
| `WX_MINI_APP_SECRET`, `WX_MINI_ENV`, `WX_START_MINIAPP`, `WXVP_OFFER_ID`, `WXVP_APP_KEY`, `WXVP_APP_KEY_SANDBOX`, `WXVP_ENV`, `WXVP_PUSH_TOKEN` | only for your WeChat mini program | no sign-in by WeChat number and no payment there | WeChat mini program platform: app secret, and virtual payment |
| `AWD_POSTPAID_ENABLED`, `AWD_POSTPAID_CLEANUP_ENABLED`, `AWD_POSTPAID_RECONCILIATION_ENABLED`, `AWD_POSTPAID_SHADOW_ENABLED` | leave out | no paid cloud space beyond the plan | its prices are fixed in our code and are not yours |

### Services beside the website

| Setting | Needed? | Without it | How to get it |
|---|---|---|---|
| `AWD_PLUGIN_SIGNING_KEY_FILE` or `AWD_PLUGIN_SIGNING_KEY` | required for skills and plugins | no plugin can be approved | the private key to `trust.registryKeys` of `brand.json`: a file, or its text |
| `AWD_MOBILE_BILLING_SECRET`, `AWD_TRANSFER_BILLING_SECRET`, `AWD_COLLAB_DIRECTORY_SECRET`, `AWD_SHARED_MEMORY_SECRET` | required with the cloud backend | the phone apps, file transfer, invitations by name or shared memory do not work | `openssl rand -hex 32` for each, all different; the same value in the settings of the backend |
| `AWD_SIGN_IN_CHANGE_READERS` | required with the cloud backend | a deleted account may stay on the backend | `cloud`, or `cloud,case` with a case library |
| `AWD_FIRM_AUDIT_URL`, `AWD_FIRM_AUDIT_SECRET` | with a case library | it gets no record of changes in law firms | its internal address, and a secret as above |
| `AWD_FEEDBACK_INBOX_BASE`, `AWD_FEEDBACK_INBOX_TOKEN` | optional | `/zh/admin` shows no feedback | the cloud backend; its `FEEDBACK_OPTIMIZER_TOKEN` |
| `AWD_FEATURE_REQUEST_NOTIFY_TO`, `AWD_COST_ALERT_EMAIL` | optional | no email about wishes, or about costs and failed text messages | your address; needs the email settings above |
| `PLUGIN_ALLOWED_ORIGINS` | optional | the Office add-in from another address cannot ask the website | the addresses, with commas |
| `AWD_REVALIDATE_TOKEN` | optional | a new version appears on the download page after five minutes | a random text, for a call after a release |
| `AWD_DL_AUTH_KEY` | optional | download links without a signature | only if your CDN asks for signed addresses |
| `AWD_VAULT_BLOB_DIR`, `AWD_VAULT_QUOTA_BYTES` | optional | team files are in `data/vault-blobs/`, with the usual limit | a folder, a number |

### Paid sources of data

Each is optional. Without it the service answers "not available", and users can enter a key of their own. After you add
one, switch it on and set its price in `/zh/admin`.

| Setting | Service |
|---|---|
| `GW_BOCHA_API_KEY` | web search, Bocha |
| `GW_ALIYUN_AK_ID`, `GW_ALIYUN_AK_SECRET`, `GW_TINGWU_APP_KEY`, `GW_TINGWU_REGION`, `GW_OSS_BUCKET`, `GW_OSS_ENDPOINT` | speech to text, Aliyun Tingwu, with a private OSS bucket. Let the bucket delete `asr/` after one day |
| `GW_OCR_AK_ID`, `GW_OCR_AK_SECRET`, `GW_OCR_ENDPOINT`, `GW_OCR_REGION_ID` | reading text in pictures, Aliyun OCR |
| `GW_QICHACHA_KEY`, `GW_QICHACHA_SECRET`, `GW_QICHACHA_MCP_TOKEN` | companies, Qichacha |
| `GW_PKULAW_TOKEN`, `PKULAW_LOW_BALANCE_POINTS` | laws and cases, PKULaw; optional low-balance alert floor in points (default 5000) |
| `GW_TUSHARE_TOKEN` | financial data, Tushare |
| `GW_HOLD_THRESHOLD_CENTS`, `GW_HOLD_TTL_MINUTES` | from which amount a call is reserved first, and for how long; leave them out |

### Only for our own servers

Leave these out: `NEXT_PUBLIC_AWD_DRAFT`, `AWD_TERMS_CONSENT_KEEP_YEARS` (the change of company of our own international site),
`AWD_ADMIN_RELAY_TOKEN`, `AWD_TRANSPARENCY_SYNC_TOKEN` (two sites of one brand that share an admin page),
`GW_BILLING_AK_ID`, `GW_BILLING_AK_SECRET`, `GW_BILLING_GF_AK_ID`, `GW_BILLING_GF_AK_SECRET`, `AWD_RELAY_DATA_DIR`,
`AWD_RELAY_OSS_AK_ID`, `AWD_RELAY_OSS_AK_SECRET`, `AWD_RELAY_OSS_BUCKET`, `AWD_RELAY_OSS_ENDPOINT` (what our servers cost),
`PRIVATE_PLUGIN_ACCESS`, `AWD_BQT_SCAN_ENABLED`, `AWD_BQT_SCAN_AK`, `AWD_BQT_SCAN_SK`, `AWD_BQT_SCAN_SOURCE`,
`AWD_BQT_MEMBER_APP_ID`, `AWD_BQT_MEMBER_APP_SECRET`, `AWD_BQT_MEMBER_BASE_URL`, `AWD_BQT_MEMBER_VERSION`,
`AWD_BQT_MONTHLY_QINGTIAN_COINS`, `AWD_CENTS_PER_QINGTIAN_COIN` (our partners). `scripts/` sets `AWD_BUILD_DIST_DIR`.

## Prices and optional sections

Without a file `pricing.json` in your brand folder nothing is for sale: no pricing page, no plan, no top-up, no paid skills,
and the server refuses such orders. With the file, each part you write is sold and each part you leave out is not. All
amounts are in the smallest unit: fen on `cn`, US cents on `intl`.

| Part of a site | What it sells |
|---|---|
| `pro` | one plan for 30 days, with `name`, `monthly`, `credits` and perhaps `intro`, the price of each of the first three months |
| `topUp` | credits; `amounts` are the buttons, and people can enter another amount |
| `unlocks` | `clipboard.unlimited` and `stage.unlimited`, each bought once |
| `marketplace` | skills and plugins with a price; `authorPercent` goes to the author as credits, `paidSubmissions` lets users offer them |

The plan contains 3 GB of cloud space; that is fixed in the code. The file decides about new
orders only: whoever pays an order that was made before you changed or removed a price gets what was ordered.

These sections are off until you switch them on in `features` of `brand.json`: `community` (forum), `chatRoom`,
`quiz` (the personality test 法人格测试), `membershipTiers` (tiers by spending; they add credits to a top-up).
`crossBorderConsent` of a site decides whether the website asks before a text for the writing help of skills is sent to an AI
model; without the key it asks. The sentence names the service: on `intl` OpenRouter in the USA, on `cn` Bailian, which is
reached in Beijing, though some of its models may run outside mainland China.

Users offer skills on every site with `paidSubmissions`; they offer plugins only on a `cn` site. Prices are in the currency
of the site. An order of another brand or of your other site, for example in a copied database, is not given out here: it is
reported once in the table `admin_audit` as `paid_order_sold_elsewhere`, and you refund it or pass it on.

## Keep it running

```bash
npm install -g pm2
pm2 start node_modules/next/dist/bin/next --name website -- start -H 127.0.0.1 -p 3000
pm2 save
pm2 startup      # prints a command; run it, so that the site starts with the server
```

Start it from the repo folder: accounts, orders and uploads are in its `data/` folder. Back up `data/` and `.env.local`.

Behind nginx:

```nginx
server {
  listen 443 ssl;
  server_name www.example.com;
  # ssl_certificate and ssl_certificate_key

  client_max_body_size 60m;
  location ^~ /api/internal/ { return 404; }   # only for services on this server
  location ^~ /update/desktop/ {               # files for the desktop app, never the website; see below
    alias /srv/desktop-updates/;
    add_header Cache-Control no-cache;
  }
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_buffering off;                       # AI answers arrive word by word
    proxy_read_timeout 300s;
  }
}
```

## Desktop installers and updates

nginx serves them from a folder, above `/srv/desktop-updates` (on a server set up with `awd-host.sh`:
`/opt/aiworkdeck/static/update/desktop`). The website has no such files. The folder holds:

| File | Who asks for it |
|---|---|
| `manifest.json`, `manifest.json.sig` | installed apps, at `update.manifestUrls` of `brand.json` |
| `assets/` | installed apps, at the address in the manifest |
| `installers/latest.json` | the website, for the buttons on the download page; at the address of the site |
| `installers/*.dmg`, `*.exe` | visitors, at `hosts.downloads` of the site; apps, at the address in the manifest |

If `hosts.downloads` is another server, `installers/` must be on both. Without `hosts.downloads` the download page shows
no buttons. Without updates set `"update": { "enabled": false }`.

A command in the main repo makes the folder from the finished desktop builds, macOS and Windows. Use a clone of that repo
at the commit named in `brand-kit.lock`, or newer:

```bash
AWD_BRAND_DIR=/path/to/your-brand UPDATE_SIGNING_KEY="$(cat update.pem)" \
  node desktop/scripts/make-update-feed.mjs build-results 0.98.0-yourbrand.1 feed --first
```

`build-results` holds everything that the builds of both platforms wrote, also `build-mac-arm64.json` and
`build-win-x64.json`; both builds must come from the same commit, brand and version. If the command refuses a change that
an installed app cannot take over, such as new colours of the desktop window, raise the second number of the version. Leave
out `--first` from the second release on. Copy the folder to the server, the lists last, and keep the older files. In the folder `feed`:

```bash
mkdir -p /srv/desktop-updates/assets /srv/desktop-updates/installers
cp -R assets/. /srv/desktop-updates/assets/
find installers -type f ! -name latest.json -exec cp {} /srv/desktop-updates/installers/ \;
cp installers/latest.json /srv/desktop-updates/installers/ && cp manifest.json* /srv/desktop-updates/
```

Then ask as the app and a visitor would. Each line must end with 200:

```bash
curl -sSL -o /dev/null -w '%{url_effective} %{http_code}\n' https://www.example.com/update/desktop/manifest.json
curl -sSL -o /dev/null -w '%{url_effective} %{http_code}\n' https://www.example.com/update/desktop/manifest.json.sig
curl -sSL -o /dev/null -w '%{url_effective} %{http_code}\n' https://www.example.com/update/desktop/installers/latest.json
curl -sSL -o /dev/null -w '%{url_effective} %{http_code}\n' 'https://www.example.com/api/download?target=mac'
curl -sSL -o /dev/null -w '%{url_effective} %{http_code}\n' 'https://www.example.com/api/download?target=win'
```

Every file that the manifest names must answer too:

```bash
curl -sS https://www.example.com/update/desktop/manifest.json | grep -oE 'https://[^"]+' | xargs -n1 curl -sSL -o /dev/null -w '%{url_effective} %{http_code}\n'
```

Of the first five, the last two addresses must be those of the installers; the download page means that the website found none. It looks
again after five minutes at most.

## Update

```bash
git pull --ff-only
npm ci
bash scripts/deploy-build-swap.sh && pm2 restart website --update-env
```

Set `AWD_BRAND_DIR` and `NEXT_PUBLIC_AWD_SITE` as for the first build. The script builds in a separate folder and swaps
it in when the build has succeeded, so visitors notice nothing until the restart. If you use the browser editor, build it
again first, with the commands below. To go back:
`mv .next .next-bad && mv .next-old .next && pm2 restart website`.

## The document editor in the browser (`/web`), optional

It is a build of its own, before `npm run build`. The website links to it only if `public/web/` was there when the site
was built. Repeat all three lines for every update, or visitors keep the old editor:

```bash
npm ci --prefix web-workbench
npm run prepare:assets --prefix web-workbench   # downloads about 120 MB: the editor engine and fonts
npm run brand && npm run build:web
```

To go without it again, delete `public/web/` and build the site. The engine is downloaded from our server and checked against a fixed checksum. Set
`AWD_EDITOR_ASSETS_DIR` to a folder with the same files to do without that download.

## Check your build

```bash
rm -rf .next/cache
node .brand-kit/brand/tools/check-output.mjs --brand "$AWD_BRAND_DIR" .next public
npx tsx scripts/verify-brand-pages.mts http://127.0.0.1:3000
```

The first command finds names, addresses and logos of AI WorkDeck that are left in your build. The second reads the main
pages of the running site and finds missing pages and broken sentences.

## Not covered by the brand folder

- The website is always light; `features.darkMode` is for the apps.
- `public/images/` holds product pictures of AI WorkDeck. With `marketingContent: "none"` no page shows them.
