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

Put them into `.env.local` in the repo folder. Git ignores this file; it holds your secrets. Lines that start with
`NEXT_PUBLIC_` are read while building, the others when the server starts.

| Setting | For |
|---|---|
| `AWD_ADMIN_TOKEN` | password of `/zh/admin`, at least 16 random characters |
| `AWD_KEY_ENCRYPTION_SECRET` | encrypts stored keys; never change it later |
| `AWD_SMS_ACCESS_KEY_ID`, `AWD_SMS_ACCESS_KEY_SECRET` | sign-in by phone; signature and template come from `brand.json` |
| `AWD_MAIL_RESEND_KEY`, `AWD_MAIL_FROM` | sign-in by email and notices |
| `WXPAY_*` or `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | payments |

Without a setting the feature is off; the site still runs. `DEPLOY.md` describes all settings, with the values of our own
servers as examples.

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

- Prices are in `lib/saas-pricing.ts`, `lib/pricing.ts` and `lib/pro-products.ts` and are the same for every brand.
- `public/images/` holds product pictures of AI WorkDeck. With `marketingContent: "none"` no page shows them.
