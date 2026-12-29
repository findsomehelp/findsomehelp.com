(() => {
  'use strict';

  const PATCH_EXAMPLES = {
    go: {
      filename: 'auth/download.go',
      cwe: 'CWE-22 · Path Traversal',
      summary: 'Canonical path verified · Regression test added',
      lines: [
        { type: 'ctx', text: 'clean := filepath.Clean(filepath.Join(baseDir, name))' },
        { type: 'del', text: 'return os.ReadFile(filepath.Join(baseDir, name))' },
        { type: 'add', text: 'rel, err := filepath.Rel(baseDir, clean)' },
        { type: 'add', text: 'if err != nil || strings.HasPrefix(rel, "..") {' },
        { type: 'add', text: '    return nil, ErrForbidden' },
        { type: 'add', text: '}' },
        { type: 'add', text: 'return os.ReadFile(clean)' }
      ]
    },
    python: {
      filename: 'billing/reports.py',
      cwe: 'CWE-78 · Command Injection',
      summary: 'Shell disabled · Origin allowlisted',
      lines: [
        { type: 'del', text: 'subprocess.run(f"wkhtmltopdf {url} {out}", shell=True, check=True)' },
        { type: 'add', text: 'if not is_allowed_origin(url):' },
        { type: 'add', text: '    raise ValueError("Untrusted report origin")' },
        { type: 'add', text: 'subprocess.run(' },
        { type: 'add', text: '    ["wkhtmltopdf", "--", url, out],' },
        { type: 'add', text: '    shell=False, check=True, timeout=30,' },
        { type: 'add', text: ')' }
      ]
    },
    php: {
      filename: 'api/InvoiceRepo.php',
      cwe: 'CWE-89 · SQL Injection',
      summary: 'Parameterized query · Zero schema impact',
      lines: [
        { type: 'del', text: '$sql = "SELECT * FROM invoices WHERE org_id = {$orgId} AND ref = \'{$ref}\'";' },
        { type: 'del', text: 'return $pdo->query($sql)->fetchAll();' },
        { type: 'add', text: '$stmt = $pdo->prepare(' },
        { type: 'add', text: "    'SELECT * FROM invoices WHERE org_id = :org AND ref = :ref'" },
        { type: 'add', text: ');' },
        { type: 'add', text: "$stmt->execute(['org' => $orgId, 'ref' => $ref]);" },
        { type: 'add', text: 'return $stmt->fetchAll();' }
      ]
    },
    typescript: {
      filename: 'src/config/merge.ts',
      cwe: 'CWE-1321 · Prototype Pollution',
      summary: 'Dangerous keys blocked · Own properties only',
      lines: [
        { type: 'ctx', text: 'for (const [key, value] of Object.entries(input)) {' },
        { type: 'del', text: '  target[key] = value;' },
        { type: 'add', text: "  if (key === '__proto__' || key === 'constructor' || key === 'prototype') {" },
        { type: 'add', text: '    continue;' },
        { type: 'add', text: '  }' },
        { type: 'add', text: '  if (Object.hasOwn(input, key)) target[key] = value;' },
        { type: 'ctx', text: '}' }
      ]
    },
    java: {
      filename: 'xml/ParserFactory.java',
      cwe: 'CWE-611 · XXE Injection',
      summary: 'External entities & DTDs disabled',
      lines: [
        { type: 'ctx', text: 'DocumentBuilderFactory dbf = DocumentBuilderFactory.newInstance();' },
        { type: 'add', text: 'dbf.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);' },
        { type: 'add', text: 'dbf.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);' },
        { type: 'add', text: 'dbf.setXIncludeAware(false);' },
        { type: 'add', text: 'dbf.setExpandEntityReferences(false);' },
        { type: 'ctx', text: 'return dbf.newDocumentBuilder();' }
      ]
    }
  };

  function initYear() {
    const el = document.getElementById('year');
    if (el) {
      el.textContent = String(new Date().getFullYear());
    }
  }

  function renderPatchExample(langKey) {
    const example = PATCH_EXAMPLES[langKey];
    if (!example) return;

    const filenameEl = document.getElementById('patch-filename');
    const cweEl = document.getElementById('patch-cwe');
    const summaryEl = document.getElementById('patch-summary');
    const diffEl = document.getElementById('patch-diff');

    if (filenameEl) filenameEl.textContent = example.filename;
    if (cweEl) cweEl.textContent = example.cwe;
    if (summaryEl) summaryEl.textContent = example.summary;

    if (diffEl) {
      const code = document.createElement('code');
      const sigilMap = { ctx: ' ', del: '-', add: '+' };

      for (const line of example.lines) {
        const lineSpan = document.createElement('span');
        lineSpan.className = `diff-line diff-${line.type}`;

        const sigSpan = document.createElement('span');
        sigSpan.className = 'diff-sig';
        sigSpan.textContent = sigilMap[line.type] || ' ';

        lineSpan.appendChild(sigSpan);
        lineSpan.appendChild(document.createTextNode(line.text));
        code.appendChild(lineSpan);
      }

      diffEl.replaceChildren(code);
    }
  }

  function initPatchTabs() {
    const tabs = Array.from(document.querySelectorAll('.patch-tab'));
    if (!tabs.length) return;

    function activateTab(tab) {
      for (const t of tabs) {
        const isCurrent = t === tab;
        t.classList.toggle('is-active', isCurrent);
        t.setAttribute('aria-selected', String(isCurrent));
      }
      renderPatchExample(tab.dataset.lang);
    }

    for (const tab of tabs) {
      tab.addEventListener('click', () => activateTab(tab));
      tab.addEventListener('keydown', (event) => {
        const idx = tabs.indexOf(tab);
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          const next = tabs[(idx + 1) % tabs.length];
          next.focus();
          activateTab(next);
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault();
          const prev = tabs[(idx - 1 + tabs.length) % tabs.length];
          prev.focus();
          activateTab(prev);
        }
      });
    }
  }

  function initCopyButtons() {
    const buttons = document.querySelectorAll('[data-copy-value]');

    for (const button of buttons) {
      const labelEl = button.querySelector('.copy-label') || button;
      const originalText = labelEl.textContent;
      let timerId = null;

      button.addEventListener('click', async () => {
        const value = button.dataset.copyValue;
        if (!value) return;

        let copied = false;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(value);
            copied = true;
          }
        } catch {
          copied = false;
        }

        if (!copied) {
          const temp = document.createElement('textarea');
          temp.value = value;
          temp.setAttribute('readonly', '');
          temp.className = 'hp-field';
          document.body.appendChild(temp);
          temp.select();
          try {
            copied = document.execCommand('copy');
          } catch {
            copied = false;
          }
          temp.remove();
        }

        if (copied) {
          clearTimeout(timerId);
          labelEl.textContent = 'Copied';
          button.classList.add('is-copied');
          timerId = window.setTimeout(() => {
            labelEl.textContent = originalText;
            button.classList.remove('is-copied');
          }, 1800);
        }
      });
    }
  }

  function buildMailtoHref(contactEmail, payload) {
    const urgencyLabel = payload.urgency ? `[${payload.urgency.toUpperCase()}] ` : '';
    const stackLabel = payload.stack ? ` (${payload.stack})` : '';
    const subject = `${urgencyLabel}Security Patch Inquiry${stackLabel}`;
    const bodyLines = [
      `Name: ${payload.name}`,
      `Email: ${payload.email}`,
      payload.phone ? `Phone: ${payload.phone}` : null,
      payload.stack ? `Language / Stack: ${payload.stack}` : null,
      `Urgency: ${payload.urgency}`,
      '',
      payload.message
    ].filter((line) => line !== null);

    return `mailto:${encodeURIComponent(contactEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyLines.join('\n'))}`;
  }

  function initContactForm() {
    const form = document.getElementById('contact-form');
    const feedback = document.getElementById('form-feedback');
    const submitBtn = document.getElementById('submit-btn');
    if (!form || !feedback || !submitBtn) return;

    const btnLabel = submitBtn.querySelector('.btn-label');
    const contactEmail = document.body.dataset.contactEmail || 'help@findsomehelp.com';
    const contactPhone = document.body.dataset.contactPhone || '+1 (555) 019-2834';

    function setLoading(loading) {
      submitBtn.disabled = loading;
      submitBtn.classList.toggle('is-loading', loading);
      if (btnLabel) {
        btnLabel.textContent = loading ? 'Sending...' : 'Send inquiry';
      }
    }

    function showFeedback(variant, text, options = {}) {
      feedback.hidden = false;
      feedback.className = `form-feedback is-${variant}`;
      feedback.replaceChildren();

      const msg = document.createElement('div');
      msg.textContent = text;
      feedback.appendChild(msg);

      if (options.referenceId) {
        const ref = document.createElement('span');
        ref.className = 'feedback-ref';
        ref.textContent = `Reference: ${options.referenceId}`;
        feedback.appendChild(ref);
      }

      if (options.mailtoHref) {
        const actions = document.createElement('div');
        actions.className = 'feedback-actions';

        const link = document.createElement('a');
        link.className = 'btn btn-secondary btn-sm';
        link.href = options.mailtoHref;
        link.textContent = `Send via email (${contactEmail})`;

        actions.appendChild(link);
        feedback.appendChild(actions);
      }
    }

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      feedback.hidden = true;

      const formData = new FormData(form);
      const payload = {
        name: String(formData.get('name') || '').trim(),
        email: String(formData.get('email') || '').trim(),
        phone: String(formData.get('phone') || '').trim(),
        stack: String(formData.get('stack') || '').trim(),
        urgency: String(formData.get('urgency') || 'standard').trim(),
        message: String(formData.get('message') || '').trim(),
        website: String(formData.get('website') || '').trim()
      };

      if (!payload.name) {
        showFeedback('error', 'Please enter your name.');
        form.elements.name.focus();
        return;
      }

      if (!payload.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) {
        showFeedback('error', 'Please enter a valid email address so we can reply.');
        form.elements.email.focus();
        return;
      }

      if (payload.message.length < 10) {
        showFeedback('error', 'Please include a short description of what needs patching (at least 10 characters).');
        form.elements.message.focus();
        return;
      }

      setLoading(true);

      try {
        const response = await fetch('/api/contact', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json'
          },
          body: JSON.stringify(payload)
        });

        let data = null;
        try {
          data = await response.json();
        } catch {
          data = null;
        }

        if (response.ok && data && data.ok) {
          form.reset();
          showFeedback(
            'success',
            'Inquiry received. One of our engineers will follow up directly.',
            { referenceId: data.id }
          );
          return;
        }

        if (response.status === 404 || response.status === 405 || (data && data.code === 'NOT_CONFIGURED')) {
          showFeedback(
            'warn',
            `Direct web delivery is not active yet. Click below to send this pre-filled message straight to ${contactEmail}, or call ${contactPhone}.`,
            { mailtoHref: buildMailtoHref(contactEmail, payload) }
          );
          return;
        }

        const errorMessage = (data && data.error) || `Could not send right now. Please email ${contactEmail} or call ${contactPhone}.`;
        showFeedback('error', errorMessage, {
          mailtoHref: buildMailtoHref(contactEmail, payload)
        });
      } catch {
        showFeedback(
          'warn',
          `Could not reach the form endpoint. You can send your pre-filled brief directly via email or call ${contactPhone}.`,
          { mailtoHref: buildMailtoHref(contactEmail, payload) }
        );
      } finally {
        setLoading(false);
      }
    });
  }

  initYear();
  initPatchTabs();
  initCopyButtons();
  initContactForm();
})();
