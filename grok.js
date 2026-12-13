(function () {
  function setButtonLabel(btn, text) {
    while (btn.firstChild) {
      btn.removeChild(btn.firstChild);
    }
    btn.appendChild(document.createTextNode(text));
  }

  function injectExportButton() {
    if (document.getElementById('ai-md-export-btn')) return;
    const root = document.body || document.documentElement;
    if (!root) return;

    const btn = document.createElement('button');
    btn.setAttribute('id', 'ai-md-export-btn');
    btn.setAttribute('type', 'button');
    setButtonLabel(btn, '📥 Export Grok .MD');

    Object.assign(btn.style, {
      position: 'fixed',
      bottom: '24px',
      right: '24px',
      zIndex: '2147483647',
      padding: '10px 16px',
      backgroundColor: '#111827',
      color: '#ffffff',
      border: '1px solid #374151',
      borderRadius: '8px',
      fontSize: '14px',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      fontWeight: '600',
      cursor: 'pointer',
      boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
      transition: 'opacity 0.2s'
    });

    btn.onmouseenter = () => (btn.style.opacity = '0.9');
    btn.onmouseleave = () => (btn.style.opacity = '1');
    btn.onclick = handleExport;

    root.appendChild(btn);
  }

  function isBotPage() {
    return (
      window.location.pathname.startsWith('/bot/') ||
      Boolean(document.querySelector('[data-testid="bot-transcript-scroller"]'))
    );
  }

  function getMessageElements() {
    // 1. Dedicated logic for Grok Bot pages (grok.com/bot/...)
    const actionSlots = Array.from(document.querySelectorAll('[data-testid="bot-entry-actions-slot"]'));
    if (actionSlots.length > 0) {
      const parents = [];
      const seen = new Set();
      for (const slot of actionSlots) {
        const entry = slot.parentElement;
        if (entry && !seen.has(entry)) {
          seen.add(entry);
          parents.push(entry);
        }
      }
      if (parents.length > 0) return parents;
    }

    // 2. Standard Grok chats (grok.com/c/...)
    const selectors = [
      '[data-message-author-role]',
      '[data-testid^="conversation-turn"]',
      '[data-testid*="message"]'
    ];

    for (const sel of selectors) {
      const nodes = Array.from(document.querySelectorAll(sel));
      if (nodes.length > 0) {
        return nodes.filter((el) => !el.parentElement?.closest(sel));
      }
    }

    const main = document.querySelector('main') || document.body;
    const candidates = Array.from(main.querySelectorAll('article, [role="article"], div[class*="message"]'));
    return candidates.filter((el) => {
      const txt = (el.textContent || '').trim();
      return txt.length > 0 && !el.parentElement?.closest('article, [role="article"], div[class*="message"]');
    });
  }

  function findScrollContainer() {
    const candidates = [
      document.querySelector('[data-testid="bot-transcript-scroller"]'),
      document.querySelector('main [class*="overflow-y"]'),
      document.querySelector('[data-testid="chat-history"]'),
      document.querySelector('main'),
      document.scrollingElement
    ].filter(Boolean);

    for (const el of candidates) {
      if (el.scrollHeight > el.clientHeight + 40) return el;
    }

    let el = getMessageElements()[0] || document.querySelector('main');
    while (el && el !== document.body) {
      const style = window.getComputedStyle(el);
      if (
        (style.overflowY === 'auto' || style.overflowY === 'scroll' || style.overflowY === 'overlay') &&
        el.scrollHeight > el.clientHeight + 40
      ) {
        return el;
      }
      el = el.parentElement;
    }
    return document.scrollingElement || document.documentElement;
  }

  function triggerScrollEvents(scroller, deltaY = -900) {
    scroller.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }));
    scroller.dispatchEvent(new Event('scroll', { bubbles: true }));
    window.dispatchEvent(new Event('scroll', { bubbles: true }));
  }

  function detectRole(el, index) {
    // Grok Bot pages (/bot/...)
    if (
      el.getAttribute('data-testid') === 'user-message' ||
      el.querySelector('[data-testid="user-message"]')
    ) {
      return 'user';
    }
    if (isBotPage() && el.querySelector('[data-testid="bot-entry-actions-slot"]')) {
      return 'assistant';
    }

    // Standard chats (/c/...)
    const attrRole = (el.getAttribute('data-message-author-role') || '').toLowerCase();
    if (attrRole === 'user' || attrRole === 'human') return 'user';
    if (attrRole === 'assistant' || attrRole === 'grok' || attrRole === 'model') return 'assistant';

    const testId = (el.getAttribute('data-testid') || '').toLowerCase();
    if (testId.includes('user') || testId.includes('human')) return 'user';
    if (testId.includes('assistant') || testId.includes('grok') || testId.includes('bot')) return 'assistant';

    const cls = (typeof el.className === 'string' ? el.className : '').toLowerCase();
    if (cls.includes('user') || cls.includes('items-end') || cls.includes('justify-end')) return 'user';
    if (cls.includes('assistant') || cls.includes('grok')) return 'assistant';

    return index % 2 === 0 ? 'user' : 'assistant';
  }

  function convertTableToMarkdown(tableEl) {
    const rows = Array.from(tableEl.querySelectorAll('tr'));
    if (!rows.length) return '';

    const mdRows = [];
    rows.forEach((tr, rowIndex) => {
      const cells = Array.from(tr.querySelectorAll('th, td')).map((cell) =>
        (cell.textContent || '').replace(/\r?\n+/g, ' ').replace(/\|/g, '\\|').trim()
      );
      if (!cells.length) return;
      mdRows.push(`| ${cells.join(' | ')} |`);
      if (rowIndex === 0) {
        mdRows.push(`| ${cells.map(() => '---').join(' | ')} |`);
      }
    });
    return mdRows.join('\n');
  }

  function domToMarkdown(rootNode) {
    if (!rootNode) return '';

    function walk(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        return node.nodeValue || '';
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return '';

      const tag = node.tagName.toLowerCase();
      const testId = node.getAttribute('data-testid') || '';

      if (
        ['button', 'svg', 'style', 'script', 'noscript', 'textarea', 'input'].includes(tag) ||
        testId === 'bot-entry-actions-slot' ||
        testId === 'bot-transcript-file-card' ||
        node.getAttribute('aria-hidden') === 'true' ||
        node.classList?.contains('sr-only') ||
        node.classList?.contains('visually-hidden')
      ) {
        return '';
      }

      if (tag === 'pre') {
        const codeEl = node.querySelector('code');
        const langAttr =
          codeEl?.className?.match(/language-([a-zA-Z0-9_-]+)/)?.[1] ||
          node.querySelector('[data-language], span[class*="language"]')?.textContent?.trim() ||
          '';
        const rawCode = codeEl ? codeEl.textContent : node.textContent;
        return `\n\n\`\`\`${langAttr.toLowerCase()}\n${(rawCode || '').trim()}\n\`\`\`\n\n`;
      }

      if (tag === 'code') {
        return `\`${node.textContent || ''}\``;
      }

      if (tag === 'img') {
        if (node.width > 0 && node.width < 32 && node.height > 0 && node.height < 32) {
          return '';
        }
        const alt = (node.getAttribute('alt') || 'image').trim();
        return `\n> 🖼️ **[Image in chat: ${alt}]**\n`;
      }

      if (tag === 'table') {
        return '\n\n' + convertTableToMarkdown(node) + '\n\n';
      }

      if (tag === 'ul') {
        let out = '\n';
        for (const li of node.children) {
          if (li.tagName?.toLowerCase() === 'li') {
            out += `* ${walkChildren(li).trim().replace(/\n+/g, ' ')}\n`;
          }
        }
        return out + '\n';
      }

      if (tag === 'ol') {
        let out = '\n';
        let idx = 1;
        for (const li of node.children) {
          if (li.tagName?.toLowerCase() === 'li') {
            out += `${idx++}. ${walkChildren(li).trim().replace(/\n+/g, ' ')}\n`;
          }
        }
        return out + '\n';
      }

      const inner = walkChildren(node);

      switch (tag) {
        case 'h1':
          return `\n# ${inner.trim()}\n\n`;
        case 'h2':
          return `\n## ${inner.trim()}\n\n`;
        case 'h3':
          return `\n### ${inner.trim()}\n\n`;
        case 'h4':
          return `\n#### ${inner.trim()}\n\n`;
        case 'strong':
        case 'b':
          return inner.trim() ? `**${inner.trim()}**` : '';
        case 'em':
        case 'i':
          return inner.trim() ? `*${inner.trim()}*` : '';
        case 'blockquote':
          return `\n> ${inner.trim().replace(/\n/g, '\n> ')}\n\n`;
        case 'hr':
          return `\n---\n\n`;
        case 'br':
          return '  \n';
        case 'p':
          return `\n${inner.trim()}\n\n`;
        case 'a': {
          const href = node.getAttribute('href');
          const label = inner.trim();
          if (!label) return '';
          return href && !href.startsWith('javascript:') ? `[${label}](${href})` : label;
        }
        default:
          return inner;
      }
    }

    function walkChildren(parent) {
      let res = '';
      for (const child of parent.childNodes) {
        res += walk(child);
      }
      return res;
    }

    return walk(rootNode)
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function extractGrokAttachments(msgEl) {
    const seen = new Set();
    const markers = [];

    const addMarker = (m) => {
      if (!seen.has(m)) {
        seen.add(m);
        markers.push(m);
      }
    };

    msgEl.querySelectorAll('img').forEach((img) => {
      if (img.width > 0 && img.width < 32 && img.height > 0 && img.height < 32) return;
      const alt = (img.getAttribute('alt') || 'image').trim();
      addMarker(`> 🖼️ **[Image in chat]:** \`${alt}\``);
    });

    msgEl
      .querySelectorAll(
        '[data-testid="bot-transcript-file-card"], [data-testid*="attachment"], [data-testid*="file"], .attachment, a[download]'
      )
      .forEach((el) => {
        if (el.tagName.toLowerCase() === 'img') return;
        const name = (el.getAttribute('download') || el.textContent || '')
          .replace(/\s+/g, ' ')
          .trim();
        if (name && name.length < 150) {
          addMarker(`> 📎 **[File in chat]:** \`${name}\``);
        }
      });

    return markers;
  }

  function buildMessageBlock(el, idx) {
    const role = detectRole(el, idx);
    const markers = extractGrokAttachments(el);
    const bodyText = domToMarkdown(el).trim();

    if (!bodyText && markers.length === 0) return null;

    const roleTitle = role === 'user' ? '### 👤 You' : '### ⚡ Grok';
    let block = `${roleTitle}\n\n`;

    if (markers.length > 0) {
      block += markers.join('\n') + '\n\n';
    }
    if (bodyText) {
      block += `${bodyText}\n\n`;
    }
    block += `---\n\n`;

    return {
      key: `${role}::${markers.join('|')}::${bodyText}`,
      block
    };
  }

  async function collectAllMessagesChronologically(btn) {
    const scroller = findScrollContainer();

    // PHASE 1: Scroll to the very top without capturing to load full history
    if (scroller) {
      let prevCount = getMessageElements().length;
      let prevScrollHeight = scroller.scrollHeight;
      let noGrowthCycles = 0;

      for (let step = 0; step < 200; step++) {
        setButtonLabel(btn, `⏳ Scrolling up (${step + 1})...`);

        const firstEl = getMessageElements()[0];
        if (firstEl) {
          firstEl.scrollIntoView({ behavior: 'instant', block: 'start' });
        }

        scroller.scrollTop = 0;
        triggerScrollEvents(scroller, -900);
        await new Promise((r) => setTimeout(r, 750));

        const currCount = getMessageElements().length;
        const currScrollHeight = scroller.scrollHeight;

        if (currCount > prevCount || currScrollHeight > prevScrollHeight + 30) {
          prevCount = currCount;
          prevScrollHeight = currScrollHeight;
          noGrowthCycles = 0;
        } else {
          noGrowthCycles++;
          if (noGrowthCycles >= 4 && scroller.scrollTop <= 5) break;
        }
      }
    }

    // PHASE 2: Capture strictly top-to-bottom (Map preserves insertion order)
    const collected = new Map();
    const captureVisible = () => {
      const msgEls = getMessageElements();
      msgEls.forEach((el, idx) => {
        const item = buildMessageBlock(el, idx);
        if (item && !collected.has(item.key)) {
          collected.set(item.key, item.block);
        }
      });
    };

    captureVisible();

    if (scroller) {
      const stepSize = Math.max(450, Math.floor(scroller.clientHeight * 0.75));
      let stableBottomChecks = 0;

      for (let downStep = 0; downStep < 1500; downStep++) {
        setButtonLabel(btn, `⏳ Collecting (${collected.size})...`);
        const prevTop = scroller.scrollTop;
        const prevHeight = scroller.scrollHeight;
        const prevCollected = collected.size;

        scroller.scrollTop = Math.min(scroller.scrollHeight, scroller.scrollTop + stepSize);
        triggerScrollEvents(scroller, stepSize);
        await new Promise((r) => setTimeout(r, 350));
        captureVisible();

        const atBottom = scroller.scrollTop >= scroller.scrollHeight - scroller.clientHeight - 15;
        const stuck = scroller.scrollTop === prevTop;

        if (atBottom || stuck) {
          // Nudge the last rendered element in case virtualization is still loading newer messages
          const visibleEls = getMessageElements();
          const lastEl = visibleEls[visibleEls.length - 1];
          if (lastEl) {
            lastEl.scrollIntoView({ behavior: 'instant', block: 'end' });
          }
          scroller.scrollTop = scroller.scrollHeight;
          triggerScrollEvents(scroller, stepSize);
          await new Promise((r) => setTimeout(r, 650));
          captureVisible();

          const grew = scroller.scrollHeight > prevHeight + 20 || collected.size > prevCollected;
          if (grew) {
            stableBottomChecks = 0;
          } else {
            stableBottomChecks++;
            if (stableBottomChecks >= 5) break;
          }
        } else {
          stableBottomChecks = 0;
        }
      }
    }

    return Array.from(collected.values()).join('');
  }

  async function handleExport() {
    const btn = document.getElementById('ai-md-export-btn');
    setButtonLabel(btn, '⏳ Scanning...');
    btn.disabled = true;

    try {
      const bodyMd = await collectAllMessagesChronologically(btn);
      if (!bodyMd.trim()) {
        alert('No messages found. Open a Grok conversation and try again.');
        setButtonLabel(btn, '📥 Export Grok .MD');
        return;
      }

      const rawTitle = (document.title || '')
        .replace(/\s*[-|–]\s*Grok.*$/i, '')
        .replace(/^Grok\s*[-|–]\s*/i, '')
        .trim() || 'Grok_Chat';

      let md = `# ${rawTitle}\n`;
      md += `*Platform: Grok (xAI)*  \n`;
      md += `*Export date: ${new Date().toLocaleString('en-US')}*  \n`;
      md += `*URL: ${window.location.href}*\n\n---\n\n`;
      md += bodyMd;

      const safeTitle = rawTitle.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80).trim();
      const dateStr = new Date().toISOString().slice(0, 10);
      downloadTextFile(md, `${safeTitle}_${dateStr}.md`);

      setButtonLabel(btn, '✅ Done!');
      setTimeout(() => setButtonLabel(btn, '📥 Export Grok .MD'), 2000);
    } catch (err) {
      console.error('[Grok MD Exporter Error]:', err);
      alert('Grok export error: ' + err.message);
      setButtonLabel(btn, '📥 Export Grok .MD');
    } finally {
      btn.disabled = false;
    }
  }

  function downloadTextFile(text, filename) {
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('href', url);
    a.setAttribute('download', filename);
    document.documentElement.appendChild(a);
    a.click();
    document.documentElement.removeChild(a);
    URL.revokeObjectURL(url);
  }

  injectExportButton();
  setInterval(injectExportButton, 1500);
})();