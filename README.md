# findsomehelp.com

Static landing page + Cloudflare Pages Function for **findsomehelp.com** — a senior software engineering team focused on security patching in nearly any language.

- **Zero build step**: plain HTML, CSS, and vanilla JS in [`public/`](public/)
- **Hardened headers**: strict Content-Security-Policy (no `unsafe-inline`), HSTS, `X-Frame-Options: DENY`, and `/.well-known/security.txt`
- **Serverless contact endpoint**: [`functions/api/contact.js`](functions/api/contact.js) handles `POST /api/contact` with validation, honeypot spam filtering, and delivery via Resend and/or an HTTPS webhook (Slack, Discord, n8n, Zapier, etc.)

---

## 1. Set your real email & phone number

Before deploying, replace the placeholder contact info in two files:

1. [`public/index.html`](public/index.html):
   - Replace `help@findsomehelp.com` with your real email address (appears in `data-contact-email`, the hero, contact card, and footer).
   - Replace `+1 (555) 019-2834` and `+15550192834` with your real phone number.
2. [`public/.well-known/security.txt`](public/.well-known/security.txt):
   - Update `Contact: mailto:help@findsomehelp.com`.

---

## 2. Local preview & testing

### Preview the static site (instant, no install)

```bash
python3 -m http.server 8080 -d public
# Open http://localhost:8080
```

### Preview with the Cloudflare Pages Function active

```bash
cp .dev.vars.example .dev.vars
# Edit .dev.vars with your Resend API key and/or webhook URL

npx wrangler pages dev
```

### Run function unit tests (Node 22+, zero dependencies)

```bash
node --test tests/contact.test.mjs
```

---

## 3. Deploy free on Cloudflare Pages

### Option A: Git-connected auto-deploys (recommended)

1. Push this repository to GitHub or GitLab.
2. In the **Cloudflare Dashboard**, go to **Workers & Pages → Create → Pages → Connect to Git**.
3. Select the repository and use these build settings:
   - **Framework preset**: `None`
   - **Build command**: *(leave blank)*
   - **Build output directory**: `public`
4. Click **Save and Deploy**. Cloudflare automatically detects [`functions/api/contact.js`](functions/api/contact.js).

### Option B: Direct deploy via Wrangler CLI

```bash
npx wrangler login
npx wrangler pages deploy public --project-name findsomehelp
```

---

## 4. Connect `findsomehelp.com`

1. In your Cloudflare Pages project, open **Custom domains → Set up a custom domain**.
2. Add `findsomehelp.com` (and optionally `www.findsomehelp.com`).
3. If your domain DNS is on Cloudflare, DNS records and SSL certificates are provisioned automatically. Otherwise, follow the CNAME instructions Cloudflare provides.

---

## 5. Enable contact form delivery

Even before configuring secrets, visitors can still click your direct email/phone links or use the form's pre-filled `mailto:` fallback.

To deliver form submissions automatically, add environment variables in **Cloudflare Pages → Project → Settings → Environment variables** (add to both *Production* and *Preview* if desired, and mark API keys/webhook URLs as **Encrypted**):

### Option 1: Email via Resend (free tier: 3,000 emails/month)

1. Create a free account at [resend.com](https://resend.com) and verify `findsomehelp.com`.
2. Add these variables in Cloudflare Pages:
   - `RESEND_API_KEY` — your Resend API key (`re_...`)
   - `CONTACT_TO_EMAIL` — recipient address(es), comma-separated (e.g. `team@findsomehelp.com`)
   - `CONTACT_FROM_EMAIL` *(optional)* — defaults to `findsomehelp.com <noreply@findsomehelp.com>`

### Option 2: Slack / Discord / custom webhook

- `CONTACT_WEBHOOK_URL` — any `https://` webhook URL (Slack Incoming Webhooks, Discord webhooks, n8n, Zapier, etc.)

You can configure Resend, a webhook, or **both at the same time**. After saving environment variables, trigger a redeploy in Cloudflare Pages for the new secrets to take effect.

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
│   ├── _headers                   # Cloudflare Pages HTTP security & caching headers
│   └── .well-known/
│       └── security.txt           # RFC 9116 security contact metadata
├── functions/
│   └── api/
│       └── contact.js             # Cloudflare Pages Function (POST /api/contact)
├── tests/
│   └── contact.test.mjs           # Node native unit tests
├── wrangler.toml                  # Cloudflare Pages configuration
└── .dev.vars.example              # Local secrets template
```
