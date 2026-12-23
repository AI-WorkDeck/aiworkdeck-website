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

## Update

```bash
git pull --ff-only
npm ci
bash scripts/deploy-build-swap.sh && pm2 restart website --update-env
```

Set `AWD_BRAND_DIR` and `NEXT_PUBLIC_AWD_SITE` as for the first build. The script builds in a separate folder and swaps
it in when the build has succeeded, so visitors notice nothing until the restart. To go back:
`mv .next .next-bad && mv .next-old .next && pm2 restart website`.

## The document editor in the browser (`/web`), optional

```bash
npm ci --prefix web-workbench
npm run prepare:assets --prefix web-workbench   # downloads about 120 MB: the editor engine and fonts
npm run brand && npm run build:web
```

It becomes part of `public/web/`. The engine is downloaded from our server and checked against a fixed checksum. Set
`AWD_EDITOR_ASSETS_DIR` to a folder with the same files to do without that download.

## Check your build

```bash
rm -rf .next/cache
node .brand-kit/brand/tools/check-output.mjs --brand "$AWD_BRAND_DIR" .next public
npx tsx scripts/verify-brand-pages.mts http://127.0.0.1:3000 zh en
```

The first command finds names, addresses and logos of AI WorkDeck that are left in your build. The second reads the main
pages of the running site and finds broken sentences.

## Not covered by the brand folder

- Prices are in `lib/saas-pricing.ts`, `lib/pricing.ts` and `lib/pro-products.ts` and are the same for every brand.
- `public/images/` holds product pictures of AI WorkDeck. With `marketingContent: "none"` no page shows them.
