(function () {
  function setButtonLabel(btn, text) {
    while (btn.firstChild) {
      btn.removeChild(btn.firstChild);
    }
    btn.appendChild(document.createTextNode(text));
  }

  function injectExportButton() {
    if (document.getElementById('ai-md-export-btn')) return;
    const root = document.documentElement || document.body;
    if (!root) return;

    const btn = document.createElement('button');
    btn.setAttribute('id', 'ai-md-export-btn');
    btn.setAttribute('type', 'button');
    setButtonLabel(btn, '📥 Export Gemini .MD');

    Object.assign(btn.style, {
      position: 'fixed',
      bottom: '24px',
      right: '24px',
      zIndex: '2147483647',
      padding: '10px 16px',
      backgroundColor: '#1a73e8',
      color: '#ffffff',
      border: 'none',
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

  function getMessageNodes() {
    return Array.from(document.querySelectorAll('user-query, model-response'));
  }

  function findChatScrollContainer() {
    // Walk up from an actual message node so we never grab the left sidebar's infinite-scroller
    let el = document.querySelector('user-query, model-response');
    while (el && el !== document.body && el !== document.documentElement) {
      const tag = el.tagName ? el.tagName.toLowerCase() : '';
      const style = window.getComputedStyle(el);
      const isScrollable =
        style.overflowY === 'auto' ||
        style.overflowY === 'scroll' ||
        style.overflowY === 'overlay';

      if ((tag === 'infinite-scroller' || isScrollable) && el.scrollHeight > el.clientHeight + 40) {
        return el;
      }
      el = el.parentElement;
    }

    // Scoped fallback inside <main> only (excludes sidebar)
    const main = document.querySelector('main');
    if (main) {
      const innerScroller = main.querySelector('infinite-scroller, [data-test-id="chat-history-container"]');
      if (innerScroller && innerScroller.scrollHeight > innerScroller.clientHeight + 40) {
        return innerScroller;
      }
      if (main.scrollHeight > main.clientHeight + 40) return main;
    }

    return document.scrollingElement || document.documentElement;
  }

  function triggerScrollEvents(scroller, deltaY = -800) {
    scroller.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }));
    scroller.dispatchEvent(new Event('scroll', { bubbles: true }));
  }

  async function scrollUpToLoadHistory(btn, scroller) {
    if (!scroller) return;

    let prevCount = getMessageNodes().length;
    let prevHeight = scroller.scrollHeight;
    let stable = 0;

    for (let i = 0; i < 250; i++) {
      setButtonLabel(btn, `⏳ Scrolling up (${i + 1})...`);
      const firstNode = getMessageNodes()[0];
      if (firstNode) {
        firstNode.scrollIntoView({ behavior: 'instant', block: 'start' });
      }
      scroller.scrollTop = 0;
      triggerScrollEvents(scroller, -800);
      await new Promise((r) => setTimeout(r, 700));

      const currCount = getMessageNodes().length;
      const currHeight = scroller.scrollHeight;

      if (currCount > prevCount || currHeight > prevHeight + 30) {
        prevCount = currCount;
        prevHeight = currHeight;
        stable = 0;
      } else {
        stable++;
        if (stable >= 4 && scroller.scrollTop <= 5) break;
      }
    }
  }

  function convertTableToMarkdown(tableEl) {
    const rows = Array.from(tableEl.querySelectorAll('tr'));
    if (!rows.length) return '';
    const mdRows = [];
    rows.forEach((tr, rIdx) => {
      const cells = Array.from(tr.querySelectorAll('th, td')).map((c) =>
        (c.textContent || '').replace(/\r?\n+/g, ' ').replace(/\|/g, '\\|').trim()
      );
      if (!cells.length) return;
      mdRows.push(`| ${cells.join(' | ')} |`);
      if (rIdx === 0) mdRows.push(`| ${cells.map(() => '---').join(' | ')} |`);
    });
    return mdRows.join('\n');
  }

  function domToMarkdown(rootNode) {
    if (!rootNode) return '';

    function walk(node) {
      if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || '';
      if (node.nodeType !== Node.ELEMENT_NODE) return '';

      const tag = node.tagName.toLowerCase();
      if (
        ['button', 'svg', 'style', 'script', 'noscript', 'mat-icon', 'message-actions'].includes(tag) ||
        node.getAttribute('aria-hidden') === 'true' ||
        node.classList?.contains('cdk-visually-hidden') ||
        node.classList?.contains('visually-hidden') ||
        node.classList?.contains('sr-only')
      ) {
        return '';
      }

      if (tag === 'code-block') {
        const langEl = node.querySelector('.code-block-decoration span, .header-formatted-code-language');
        const lang = langEl ? langEl.textContent.trim().toLowerCase() : '';
        const codeEl = node.querySelector('pre code, pre, .code-container');
        const rawCode = (codeEl ? codeEl.textContent : node.textContent) || '';
        return `\n\n\`\`\`${lang}\n${rawCode.trim()}\n\`\`\`\n\n`;
      }

      if (tag === 'pre') {
        const codeEl = node.querySelector('code');
        const lang = codeEl?.className?.match(/language-([a-zA-Z0-9_-]+)/)?.[1] || '';
        const text = (codeEl ? codeEl.textContent : node.textContent) || '';
        return `\n\n\`\`\`${lang}\n${text.trim()}\n\`\`\`\n\n`;
      }

      if (tag === 'code') return `\`${node.textContent || ''}\``;

      if (tag === 'img') {
        if (node.width > 0 && node.width < 32 && node.height > 0 && node.height < 32) return '';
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
        case 'h1': return `\n# ${inner.trim()}\n\n`;
        case 'h2': return `\n## ${inner.trim()}\n\n`;
        case 'h3': return `\n### ${inner.trim()}\n\n`;
        case 'h4': return `\n#### ${inner.trim()}\n\n`;
        case 'strong': case 'b': return inner.trim() ? `**${inner.trim()}**` : '';
        case 'em': case 'i': return inner.trim() ? `*${inner.trim()}*` : '';
        case 'blockquote': return `\n> ${inner.trim().replace(/\n/g, '\n> ')}\n\n`;
        case 'hr': return `\n---\n\n`;
        case 'br': return '  \n';
        case 'p': return `\n${inner.trim()}\n\n`;
        case 'a': {
          const href = node.getAttribute('href');
          const label = inner.trim();
          if (!label) return '';
          return href && !href.startsWith('javascript:') ? `[${label}](${href})` : label;
        }
        default: return inner;
      }
    }

    function walkChildren(parent) {
      let res = '';
      for (const child of parent.childNodes) res += walk(child);
      return res;
    }

    return walk(rootNode).replace(/\n{3,}/g, '\n\n').trim();
  }

  function extractUserMarkers(userQueryEl) {
    const seen = new Set();
    const markers = [];

    const addMarker = (text) => {
      if (!seen.has(text)) {
        seen.add(text);
        markers.push(text);
      }
    };

    userQueryEl.querySelectorAll('img').forEach((img) => {
      if (img.classList.contains('avatar') || (img.width > 0 && img.width < 36)) return;
      const alt = (img.getAttribute('alt') || 'image').trim();
      addMarker(`> 🖼️ **[User uploaded image]:** \`${alt}\``);
    });

    userQueryEl
      .querySelectorAll('user-query-file-preview, [data-test-id*="file"], .file-preview, .attachment-chip')
      .forEach((chip) => {
        const name = (chip.textContent || '').replace(/\s+/g, ' ').trim();
        if (name && name.length < 150) {
          addMarker(`> 📎 **[User attachment]:** \`${name}\``);
        }
      });

    return markers;
  }

  function buildMessageBlock(el) {
    const isUser = el.tagName.toLowerCase() === 'user-query';
    const role = isUser ? 'user' : 'model';
    const roleTitle = isUser ? '### 👤 You' : '### ✨ Gemini';

    if (isUser) {
      const markers = extractUserMarkers(el);
      const container =
        el.querySelector('.query-text') ||
        el.querySelector('.query-text-line') ||
        el.querySelector('.user-query-container') ||
        el;

      let body = domToMarkdown(container);
      if (!body) {
        const clone = el.cloneNode(true);
        clone
          .querySelectorAll(
            '.cdk-visually-hidden, .visually-hidden, button, mat-icon, svg, user-query-file-preview, [data-test-id*="file"], .file-preview, .attachment-chip'
          )
          .forEach((n) => n.remove());
        body = (clone.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
      }

      if (!body && markers.length === 0) return null;

      let block = `${roleTitle}\n\n`;
      if (markers.length > 0) block += markers.join('\n') + '\n\n';
      if (body) block += `${body}\n\n`;
      block += `---\n\n`;

      return { key: `${role}::${markers.join('|')}::${body}`, block };
    } else {
      const container =
        el.querySelector('message-content') ||
        el.querySelector('.model-response-text') ||
        el.querySelector('.markdown') ||
        el;

      const body = domToMarkdown(container);
      if (!body) return null;

      return {
        key: `${role}::${body}`,
        block: `${roleTitle}\n\n${body}\n\n---\n\n`
      };
    }
  }

  async function collectAllMessages(btn) {
    const scroller = findChatScrollContainer();
    await scrollUpToLoadHistory(btn, scroller);

    const collected = new Map();
    const captureVisible = () => {
      getMessageNodes().forEach((el) => {
        const item = buildMessageBlock(el);
        if (item && !collected.has(item.key)) {
          collected.set(item.key, item.block);
        }
      });
    };

    captureVisible();

    if (scroller) {
      const stepSize = Math.max(450, Math.floor(scroller.clientHeight * 0.75));
      let stableBottomChecks = 0;

      for (let step = 0; step < 3000; step++) {
        setButtonLabel(btn, `⏳ Collecting (${collected.size})...`);
        const prevTop = scroller.scrollTop;
        const prevHeight = scroller.scrollHeight;
        const prevCollected = collected.size;

        scroller.scrollTop = Math.min(scroller.scrollHeight, scroller.scrollTop + stepSize);
        triggerScrollEvents(scroller, stepSize);
        await new Promise((r) => setTimeout(r, 300));
        captureVisible();

        const atBottom = scroller.scrollTop >= scroller.scrollHeight - scroller.clientHeight - 15;
        if (atBottom || scroller.scrollTop === prevTop) {
          const nodes = getMessageNodes();
          const lastNode = nodes[nodes.length - 1];
          if (lastNode) {
            lastNode.scrollIntoView({ behavior: 'instant', block: 'end' });
          }
          scroller.scrollTop = scroller.scrollHeight;
          triggerScrollEvents(scroller, stepSize);
          await new Promise((r) => setTimeout(r, 500));
          captureVisible();

          const grew = scroller.scrollHeight > prevHeight + 20 || collected.size > prevCollected;
          if (grew) {
            stableBottomChecks = 0;
          } else {
            stableBottomChecks++;
            if (stableBottomChecks >= 4) break;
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
      const bodyMd = await collectAllMessages(btn);
      if (!bodyMd.trim()) {
        alert('No messages found. Open a Gemini conversation and try again.');
        setButtonLabel(btn, '📥 Export Gemini .MD');
        return;
      }

      const activeTitleEl =
        document.querySelector('.conversation.selected .conversation-title') ||
        document.querySelector('[data-test-id="conversation-title"]');
      const rawTitle =
        activeTitleEl?.textContent?.trim() ||
        (document.title || '')
          .replace(/\s*[-|–]\s*Google Gemini.*$/i, '')
          .replace(/^Gemini\s*[-|–]\s*/i, '')
          .trim() ||
        'Gemini_Chat';

      let md = `# ${rawTitle}\n`;
      md += `*Platform: Gemini (Google)*  \n`;
      md += `*Export date: ${new Date().toLocaleString('en-US')}*  \n`;
      md += `*URL: ${window.location.href}*\n\n---\n\n`;
      md += bodyMd;

      const safeTitle = rawTitle.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80).trim();
      const dateStr = new Date().toISOString().slice(0, 10);
      downloadTextFile(md, `${safeTitle}_${dateStr}.md`);

      setButtonLabel(btn, '✅ Done!');
      setTimeout(() => setButtonLabel(btn, '📥 Export Gemini .MD'), 2000);
    } catch (err) {
      console.error('[Gemini MD Exporter Error]:', err);
      alert('Gemini export error: ' + err.message);
      setButtonLabel(btn, '📥 Export Gemini .MD');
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