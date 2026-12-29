import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import {
  onRequestPost,
  validatePayload,
  escapeHtml,
  escapeSlackMrkdwn,
  formatSlackPayload,
  buildSubject,
  formatNotificationHtml
} from '../functions/api/contact.js';

function makeJsonRequest(body, headers = {}) {
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  return new Request('https://findsomehelp.com/api/contact', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...headers
    },
    body: payload
  });
}

test('validatePayload accepts valid inquiry and normalizes urgency', () => {
  const result = validatePayload({
    name: '  Jane Doe ',
    email: 'jane@example.com',
    phone: '+1 (555) 123-4567',
    stack: 'PHP 7.4 / Laravel',
    urgency: 'URGENT',
    message: 'Need an urgent SQLi remediation before Friday audit.'
  });

  assert.equal(result.ok, true);
  assert.equal(result.honeypot, false);
  assert.deepEqual(result.data, {
    name: 'Jane Doe',
    email: 'jane@example.com',
    phone: '+1 (555) 123-4567',
    stack: 'PHP 7.4 / Laravel',
    urgency: 'urgent',
    message: 'Need an urgent SQLi remediation before Friday audit.'
  });
});

test('validatePayload rejects CR/LF header injection in email or name', () => {
  const badEmail = validatePayload({
    name: 'Jane',
    email: 'jane@example.com\r\nBcc: attacker@evil.test',
    message: 'Valid length message body here.'
  });
  assert.equal(badEmail.ok, false);

  const badName = validatePayload({
    name: 'Jane\nInjected',
    email: 'jane@example.com',
    message: 'Valid length message body here.'
  });
  assert.equal(badName.ok, false);
});

test('validatePayload rejects invalid phone characters and short message', () => {
  const badPhone = validatePayload({
    name: 'Jane',
    email: 'jane@example.com',
    phone: '555-1234; DROP TABLE',
    message: 'Valid length message body here.'
  });
  assert.equal(badPhone.ok, false);

  const shortMsg = validatePayload({
    name: 'Jane',
    email: 'jane@example.com',
    message: 'Too short'
  });
  assert.equal(shortMsg.ok, false);
});

test('formatNotificationHtml escapes HTML metacharacters safely', () => {
  const html = formatNotificationHtml({
    id: 'FSH-1234ABCD',
    name: '<script>alert(1)</script>',
    email: 'a@b.co',
    phone: '',
    stack: 'C++ & Rust',
    urgency: 'priority',
    receivedAt: '2026-12-29T12:00:00.000Z',
    message: 'Check <img src=x onerror=alert(1)> & "quotes"'
  });

  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('<img'), false);
  assert.equal(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), true);
  assert.equal(html.includes('C++ &amp; Rust'), true);
  assert.equal(escapeHtml(`'test'`), '&#39;test&#39;');
});

test('onRequestPost rejects non-JSON Content-Type with 415', async () => {
  const request = new Request('https://findsomehelp.com/api/contact', {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: 'hello'
  });

  const res = await onRequestPost({ request, env: {} });
  assert.equal(res.status, 415);
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('onRequestPost rejects oversized payload with 413', async () => {
  const big = 'A'.repeat(20 * 1024);
  const request = makeJsonRequest({
    name: 'Jane',
    email: 'jane@example.com',
    message: big
  });

  const res = await onRequestPost({ request, env: {} });
  assert.equal(res.status, 413);
});

test('onRequestPost silently drops honeypot submissions with 200', async () => {
  let fetchCalled = false;
  const request = makeJsonRequest({
    name: 'Bot',
    email: 'bot@spam.test',
    website: 'https://spam.example',
    message: 'Buy links now please very urgent!'
  });

  const res = await onRequestPost({
    request,
    env: { CONTACT_WEBHOOK_URL: 'https://hooks.example.com/test' },
    fetchImpl: async () => {
      fetchCalled = true;
      return new Response('ok', { status: 200 });
    }
  });

  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.match(data.id, /^FSH-[0-9A-F]{8}$/);
  assert.equal(fetchCalled, false);
});

test('onRequestPost returns 503 NOT_CONFIGURED when no delivery env vars exist', async () => {
  const request = makeJsonRequest({
    name: 'Alex',
    email: 'alex@company.com',
    message: 'We have a CVE in an older Java service we need patched.'
  });

  const res = await onRequestPost({ request, env: {} });
  assert.equal(res.status, 503);
  const data = await res.json();
  assert.equal(data.ok, false);
  assert.equal(data.code, 'NOT_CONFIGURED');
});

test('onRequestPost delivers via Resend with reply_to and returns reference ID', async () => {
  const calls = [];
  const request = makeJsonRequest({
    name: 'Alex Rivera',
    email: 'alex@company.com',
    phone: '+1 555 222 3333',
    stack: 'Go 1.21',
    urgency: 'priority',
    message: 'We need a patch for a path traversal finding from our pen-test.'
  });

  const res = await onRequestPost({
    request,
    env: {
      RESEND_API_KEY: 're_test_key',
      CONTACT_TO_EMAIL: 'team@findsomehelp.com, ops@findsomehelp.com'
    },
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ id: 'email_123' }), { status: 200 });
    }
  });

  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.match(data.id, /^FSH-[0-9A-F]{8}$/);

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.resend.com/emails');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer re_test_key');

  const sent = JSON.parse(calls[0].init.body);
  assert.deepEqual(sent.to, ['team@findsomehelp.com', 'ops@findsomehelp.com']);
  assert.equal(sent.reply_to, 'alex@company.com');
  assert.equal(
    sent.subject,
    buildSubject({ name: 'Alex Rivera', stack: 'Go 1.21', urgency: 'priority' })
  );
  assert.equal(sent.text.includes('Go 1.21'), true);
});

test('onRequestPost delivers via HTTPS webhook and rejects HTTP webhook', async () => {
  const request = makeJsonRequest({
    name: 'Sam',
    email: 'sam@company.com',
    message: 'Legacy ColdFusion app needs input sanitization patch.'
  });

  const badRes = await onRequestPost({
    request: request.clone(),
    env: { CONTACT_WEBHOOK_URL: 'http://insecure.example.com/hook' },
    fetchImpl: async () => new Response('ok', { status: 200 })
  });
  assert.equal(badRes.status, 502);

  let webhookBody = null;
  const okRes = await onRequestPost({
    request,
    env: { CONTACT_WEBHOOK_URL: 'https://hooks.example.com/abc' },
    fetchImpl: async (_url, init) => {
      webhookBody = JSON.parse(init.body);
      return new Response('ok', { status: 200 });
    }
  });
  assert.equal(okRes.status, 200);
  assert.equal(webhookBody.inquiry.email, 'sam@company.com');
  assert.equal(typeof webhookBody.text, 'string');
  assert.equal(webhookBody.content, webhookBody.text);
});

test('onRequestPost sends escaped Slack Block Kit payload to hooks.slack.com', async () => {
  const longMessage = '<!channel> Check <https://evil.test|spoof> & ' + 'X'.repeat(3200);
  const request = makeJsonRequest({
    name: 'Jordan <admin>',
    email: 'jordan@acme.io',
    phone: '(719) 555-0100',
    stack: 'Go & Rust',
    urgency: 'urgent',
    message: longMessage
  });

  let slackBody = null;
  const res = await onRequestPost({
    request,
    env: { CONTACT_WEBHOOK_URL: 'https://hooks.slack.com/example-test-hook' },
    fetchImpl: async (_url, init) => {
      slackBody = JSON.parse(init.body);
      return new Response('ok', { status: 200 });
    }
  });

  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(slackBody).sort(), ['blocks', 'text']);
  assert.equal(slackBody.text.includes('<!channel>'), false);
  assert.equal(slackBody.text.includes('&lt;!channel&gt;'), true);

  const summarySections = slackBody.blocks.filter(
    (b) => b.type === 'section' && b.text && b.text.type === 'mrkdwn'
  );
  assert.equal(summarySections.length >= 2, true);
  for (const section of summarySections) {
    assert.equal(section.text.text.length <= 3000, true);
    assert.equal(section.text.text.includes('<!channel>'), false);
    assert.equal(section.text.text.includes('<https://evil.test'), false);
  }
  assert.equal(escapeSlackMrkdwn('a < b & c > d'), 'a &lt; b &amp; c &gt; d');
  const sample = formatSlackPayload({
    id: 'FSH-00001111',
    name: 'Test',
    email: 't@example.com',
    phone: '',
    stack: '',
    urgency: 'standard',
    message: 'Short message here.',
    receivedAt: '2026-12-29T15:00:00.000Z'
  });
  assert.equal(sample.blocks[0].type, 'header');
});

test('worker routes /api/contact POST, rejects GET with 405, and delegates static assets', async () => {
  const getRes = await worker.fetch(
    new Request('https://findsomehelp.com/api/contact', { method: 'GET' }),
    {}
  );
  assert.equal(getRes.status, 405);
  assert.equal(getRes.headers.get('allow'), 'POST');

  const postRes = await worker.fetch(
    makeJsonRequest({
      name: 'Alex',
      email: 'alex@company.com',
      message: 'Need a security patch review on our API.'
    }),
    {}
  );
  assert.equal(postRes.status, 503);

  let assetRequested = null;
  const assetRes = await worker.fetch(new Request('https://findsomehelp.com/'), {
    ASSETS: {
      fetch: async (req) => {
        assetRequested = req.url;
        return new Response('<html>ok</html>', { status: 200 });
      }
    }
  });
  assert.equal(assetRes.status, 200);
  assert.equal(assetRequested, 'https://findsomehelp.com/');
});
