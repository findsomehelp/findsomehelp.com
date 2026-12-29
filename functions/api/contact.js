const MAX_BODY_BYTES = 16 * 1024;
const ALLOWED_URGENCIES = new Set(['standard', 'priority', 'urgent']);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^[0-9+\-().\s/xX]+$/;
const CONTROL_CHAR_RE = /[\r\n\0]/;

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function generateReferenceId() {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `FSH-${hex}`;
}

function asCleanSingleLine(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function validatePayload(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const website = typeof raw.website === 'string' ? raw.website.trim() : '';
  if (website.length > 0) {
    return { ok: true, honeypot: true };
  }

  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  const email = typeof raw.email === 'string' ? raw.email.trim() : '';
  const phone = typeof raw.phone === 'string' ? raw.phone.trim() : '';
  const stack = typeof raw.stack === 'string' ? raw.stack.trim() : '';
  const urgency = typeof raw.urgency === 'string' && raw.urgency.trim() ? raw.urgency.trim().toLowerCase() : 'standard';
  const message = typeof raw.message === 'string' ? raw.message.trim() : '';

  if (!name || name.length > 120 || CONTROL_CHAR_RE.test(name)) {
    return { ok: false, error: 'Please provide a valid name (up to 120 characters).' };
  }

  if (!email || email.length > 254 || CONTROL_CHAR_RE.test(email) || !EMAIL_RE.test(email)) {
    return { ok: false, error: 'Please provide a valid email address.' };
  }

  if (phone && (phone.length > 40 || CONTROL_CHAR_RE.test(phone) || !PHONE_RE.test(phone))) {
    return { ok: false, error: 'Please provide a valid phone number.' };
  }

  if (stack && (stack.length > 120 || CONTROL_CHAR_RE.test(stack))) {
    return { ok: false, error: 'Language / stack must be a single line up to 120 characters.' };
  }

  if (!ALLOWED_URGENCIES.has(urgency)) {
    return { ok: false, error: 'Urgency must be standard, priority, or urgent.' };
  }

  if (message.length < 10 || message.length > 4000) {
    return { ok: false, error: 'Message must be between 10 and 4000 characters.' };
  }

  return {
    ok: true,
    honeypot: false,
    data: {
      name: asCleanSingleLine(name, 120),
      email: asCleanSingleLine(email, 254),
      phone: asCleanSingleLine(phone, 40),
      stack: asCleanSingleLine(stack, 120),
      urgency,
      message
    }
  };
}

export function buildSubject(inquiry) {
  const urgencyTag = inquiry.urgency === 'standard' ? '' : `[${inquiry.urgency.toUpperCase()}] `;
  const stackSuffix = inquiry.stack ? ` (${inquiry.stack})` : '';
  return `${urgencyTag}findsomehelp.com inquiry from ${inquiry.name}${stackSuffix}`;
}

export function formatNotificationText(inquiry) {
  const lines = [
    `New security patching inquiry (${inquiry.id})`,
    '----------------------------------------',
    `Name:     ${inquiry.name}`,
    `Email:    ${inquiry.email}`,
    `Phone:    ${inquiry.phone || 'Not provided'}`,
    `Stack:    ${inquiry.stack || 'Not specified'}`,
    `Urgency:  ${inquiry.urgency.toUpperCase()}`,
    `Received: ${inquiry.receivedAt}`,
    '',
    'Message:',
    inquiry.message
  ];
  return lines.join('\n');
}

export function formatNotificationHtml(inquiry) {
  const rows = [
    ['Reference', inquiry.id],
    ['Name', inquiry.name],
    ['Email', inquiry.email],
    ['Phone', inquiry.phone || 'Not provided'],
    ['Language / Stack', inquiry.stack || 'Not specified'],
    ['Urgency', inquiry.urgency.toUpperCase()],
    ['Received', inquiry.receivedAt]
  ];

  const tableRows = rows
    .map(
      ([label, val]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#64748b;font-family:monospace;font-size:13px;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:6px 0;color:#0f172a;font-size:14px;">${escapeHtml(val)}</td></tr>`
    )
    .join('');

  return [
    '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;max-width:640px;color:#0f172a;">',
    '<h2 style="margin:0 0 12px;font-size:18px;">New findsomehelp.com inquiry</h2>',
    `<table style="border-collapse:collapse;margin-bottom:16px;">${tableRows}</table>`,
    '<div style="padding:14px 16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;white-space:pre-wrap;font-size:14px;line-height:1.55;">',
    escapeHtml(inquiry.message),
    '</div>',
    '</div>'
  ].join('');
}

async function sendViaResend(env, inquiry, fetchImpl) {
  const from = env.CONTACT_FROM_EMAIL || 'findsomehelp.com <noreply@findsomehelp.com>';
  const to = env.CONTACT_TO_EMAIL.split(',').map((addr) => addr.trim()).filter(Boolean);

  const response = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from,
      to,
      reply_to: inquiry.email,
      subject: buildSubject(inquiry),
      text: formatNotificationText(inquiry),
      html: formatNotificationHtml(inquiry)
    }),
    signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined
  });

  if (!response.ok) {
    throw new Error(`Resend returned HTTP ${response.status}`);
  }
}

export function escapeSlackMrkdwn(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function chunkSlackMrkdwn(rawText, maxEscapedLen = 2800) {
  const chunks = [];
  let current = '';

  for (const ch of String(rawText)) {
    const escapedChar = escapeSlackMrkdwn(ch);
    if (current.length + escapedChar.length > maxEscapedLen) {
      chunks.push(current);
      current = escapedChar;
    } else {
      current += escapedChar;
    }
  }

  if (current.length > 0 || chunks.length === 0) {
    chunks.push(current);
  }
  return chunks;
}

export function formatSlackPayload(inquiry) {
  const urgencyBadges = {
    urgent: 'URGENT (Active incident)',
    priority: 'PRIORITY (Active SLA)',
    standard: 'Standard'
  };
  const urgencyLabel = urgencyBadges[inquiry.urgency] || inquiry.urgency.toUpperCase();
  const headerText =
    inquiry.urgency === 'urgent'
      ? `URGENT inquiry — findsomehelp.com (${inquiry.id})`
      : `New inquiry — findsomehelp.com (${inquiry.id})`;

  const messageChunks = chunkSlackMrkdwn(inquiry.message, 2800);

  const blocks = [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: headerText.slice(0, 150),
        emoji: false
      }
    },
    {
      type: 'section',
      fields: [
        { type: 'mrkdwn', text: `*Name*\n${escapeSlackMrkdwn(inquiry.name)}` },
        { type: 'mrkdwn', text: `*Urgency*\n${escapeSlackMrkdwn(urgencyLabel)}` },
        { type: 'mrkdwn', text: `*Email*\n${escapeSlackMrkdwn(inquiry.email)}` },
        { type: 'mrkdwn', text: `*Phone*\n${escapeSlackMrkdwn(inquiry.phone || 'Not provided')}` },
        { type: 'mrkdwn', text: `*Language / Stack*\n${escapeSlackMrkdwn(inquiry.stack || 'Not specified')}` },
        { type: 'mrkdwn', text: `*Reference*\n\`${escapeSlackMrkdwn(inquiry.id)}\`` }
      ]
    },
    { type: 'divider' },
    ...messageChunks.map((chunk, idx) => ({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: idx === 0 ? `*Summary*\n${chunk}` : chunk
      }
    })),
    {
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: `Received ${escapeSlackMrkdwn(inquiry.receivedAt)} via findsomehelp.com`
        }
      ]
    }
  ];

  const fallbackText = escapeSlackMrkdwn(formatNotificationText(inquiry));
  return { text: fallbackText, blocks };
}

async function sendViaWebhook(env, inquiry, fetchImpl) {
  let webhookUrl;
  try {
    webhookUrl = new URL(env.CONTACT_WEBHOOK_URL);
  } catch {
    throw new Error('Invalid CONTACT_WEBHOOK_URL');
  }

  if (webhookUrl.protocol !== 'https:') {
    throw new Error('CONTACT_WEBHOOK_URL must use https');
  }

  const isSlack = webhookUrl.hostname === 'hooks.slack.com';
  const bodyPayload = isSlack
    ? formatSlackPayload(inquiry)
    : (() => {
        const text = formatNotificationText(inquiry);
        return { text, content: text, inquiry };
      })();

  const response = await fetchImpl(webhookUrl.toString(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bodyPayload),
    signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined
  });

  if (!response.ok) {
    throw new Error(`Webhook returned HTTP ${response.status}`);
  }
}

export async function onRequestPost(context) {
  const { request, env = {} } = context;
  const fetchImpl = context.fetchImpl || fetch;

  const contentType = request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return jsonResponse({ ok: false, error: 'Content-Type must be application/json.' }, 415);
  }

  const declaredLength = Number(request.headers.get('content-length') || '0');
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return jsonResponse({ ok: false, error: 'Request payload is too large.' }, 413);
  }

  let rawText;
  try {
    rawText = await request.text();
  } catch {
    return jsonResponse({ ok: false, error: 'Unable to read request body.' }, 400);
  }

  if (new TextEncoder().encode(rawText).byteLength > MAX_BODY_BYTES) {
    return jsonResponse({ ok: false, error: 'Request payload is too large.' }, 413);
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON payload.' }, 400);
  }

  const validation = validatePayload(parsed);
  if (!validation.ok) {
    return jsonResponse({ ok: false, error: validation.error }, 400);
  }

  const id = generateReferenceId();
  if (validation.honeypot) {
    return jsonResponse({ ok: true, id }, 200);
  }

  const hasResend = Boolean(env.RESEND_API_KEY && env.CONTACT_TO_EMAIL);
  const hasWebhook = Boolean(env.CONTACT_WEBHOOK_URL);

  if (!hasResend && !hasWebhook) {
    return jsonResponse(
      {
        ok: false,
        code: 'NOT_CONFIGURED',
        error: 'Contact delivery is not configured yet. Please email or call us directly.'
      },
      503
    );
  }

  const inquiry = {
    id,
    ...validation.data,
    receivedAt: new Date().toISOString()
  };

  const deliveries = [];
  if (hasResend) deliveries.push(sendViaResend(env, inquiry, fetchImpl));
  if (hasWebhook) deliveries.push(sendViaWebhook(env, inquiry, fetchImpl));

  const results = await Promise.allSettled(deliveries);
  const succeeded = results.some((result) => result.status === 'fulfilled');

  for (const result of results) {
    if (result.status === 'rejected') {
      console.error('Contact delivery failed:', result.reason instanceof Error ? result.reason.message : 'Unknown error');
    }
  }

  if (!succeeded) {
    return jsonResponse(
      {
        ok: false,
        error: 'Unable to deliver your message right now. Please email or call us directly.'
      },
      502
    );
  }

  return jsonResponse({ ok: true, id }, 200);
}
