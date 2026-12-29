# findsomehelp.com

Static landing page + Cloudflare Worker (Static Assets) for **findsomehelp.com** — a senior software engineering team focused on security patching in nearly any language.

- **Zero build step**: plain HTML, CSS, and vanilla JS in [`public/`](public/)
- **Hardened headers**: strict Content-Security-Policy (no `unsafe-inline`), HSTS, `X-Frame-Options: DENY`, and `/.well-known/security.txt`
- **Serverless contact endpoint**: [`src/worker.js`](src/worker.js) routes `POST /api/contact` to [`functions/api/contact.js`](functions/api/contact.js) with validation, honeypot spam filtering, and delivery via Slack Block Kit webhook and/or Resend email

---

## 1. Updating contact info

Contact details are currently set to `help@findsomehelp.com` and `(719) 422-5010`. If you ever need to change them, update:

1. [`public/index.html`](public/index.html) (`data-contact-email`, `data-contact-phone`, `mailto:` / `tel:` links, and copy buttons)
2. [`public/app.js`](public/app.js) (fallback contact defaults)
3. [`public/.well-known/security.txt`](public/.well-known/security.txt) (`Contact:` field)

---

## 2. Local preview & testing

### Preview the static site (instant, no install)

```bash
python3 -m http.server 8080 -d public
# Open http://localhost:8080
```

### Preview locally with Wrangler (static site + `/api/contact`)

```bash
cp .dev.vars.example .dev.vars
# Edit .dev.vars with your Slack webhook URL and/or Resend API key

npx wrangler dev
```

### Run function unit tests (Node 22+, zero dependencies)

```bash
node --test tests/contact.test.mjs
```

---

## 3. Deploy free on Cloudflare Workers (Static Assets)

### Option A: Git-connected auto-deploys (recommended)

1. Push this repository to GitHub.
2. In the **Cloudflare Dashboard**, go to **Workers & Pages → Create → Import a repository**.
3. Select the repository with these settings:
   - **Build command**: *(leave blank)*
   - **Deploy command**: `npx wrangler deploy`
   - **Root directory**: `/`
4. Ensure the Worker name in Cloudflare matches `name` in [`wrangler.toml`](wrangler.toml) (`findsomehelp`).
5. Click **Deploy**. Cloudflare serves [`public/`](public/) from the edge (including [`public/_headers`](public/_headers)) and routes `POST /api/contact` through [`src/worker.js`](src/worker.js).

### Option B: Direct deploy via Wrangler CLI

```bash
npx wrangler login
npx wrangler deploy
```

---

## 4. Connect `findsomehelp.com`

1. In your Cloudflare Worker, open **Settings → Domains & Routes → Add → Custom domain**.
2. Add `findsomehelp.com` (and optionally `www.findsomehelp.com`).
3. If your domain DNS is on Cloudflare, DNS records and SSL certificates are provisioned automatically.

---

## 5. Enable contact form delivery

Even before configuring secrets, visitors can still click your direct email/phone links or use the form's pre-filled `mailto:` fallback.

To deliver form submissions automatically, add environment variables in **Cloudflare Worker → Settings → Variables and Secrets** (mark API keys/webhook URLs as **Secret**):

### Option 1: Slack / Discord / custom webhook

- `CONTACT_WEBHOOK_URL` — any `https://` webhook URL (Slack Incoming Webhooks get formatted Block Kit cards with `mrkdwn` escaping)

### Option 2: Email via Resend (free tier: 3,000 emails/month)

1. Create a free account at [resend.com](https://resend.com) and verify `findsomehelp.com`.
2. Add these variables in Cloudflare:
   - `RESEND_API_KEY` — your Resend API key (`re_...`)
   - `CONTACT_TO_EMAIL` — recipient address(es), comma-separated (e.g. `help@findsomehelp.com`)
   - `CONTACT_FROM_EMAIL` *(optional)* — defaults to `findsomehelp.com <noreply@findsomehelp.com>`

You can configure a webhook, Resend, or **both at the same time**.

---

## Project structure

```text
findsomehelp/
├── public/
│   ├── index.html                 # Main landing page
│   ├── styles.css                 # Precision dark design system
│   ├── app.js                     # Patch switcher, clipboard copy, form submission
│   ├── logo.png                   # Dark-theme transparent Find Some Help logo
│   ├── favicon.svg                # Vector lifebuoy + terminal prompt icon
│   ├── robots.txt
│   ├── _headers                   # Cloudflare HTTP security & caching headers
│   └── .well-known/
│       └── security.txt           # RFC 9116 security contact metadata
├── src/
│   └── worker.js                  # Cloudflare Worker entry point (assets + /api/contact)
├── functions/
│   └── api/
│       └── contact.js             # Contact validation + Slack/Resend delivery handler
├── tests/
│   └── contact.test.mjs           # Node native unit tests
├── wrangler.toml                  # Cloudflare Worker + Static Assets configuration
└── .dev.vars.example              # Local secrets template
```
