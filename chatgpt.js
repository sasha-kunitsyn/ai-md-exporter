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
    setButtonLabel(btn, '📥 Export GPT .MD');

    Object.assign(btn.style, {
      position: 'fixed',
      bottom: '24px',
      right: '24px',
      zIndex: '2147483647',
      padding: '10px 16px',
      backgroundColor: '#10a37f',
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

  function extractConvIdFromUrl(pathname) {
    const cMatch = pathname.match(/\/c\/([a-zA-Z0-9_-]+)/);
    if (cMatch) return cMatch[1];

    const uuidMatch = pathname.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
    return uuidMatch ? uuidMatch[1] : null;
  }

  async function fetchConversationJson(convId) {
    const sessionRes = await fetch('/api/auth/session', { credentials: 'include' });
    if (!sessionRes.ok) {
      throw new Error(`Failed to fetch session (HTTP ${sessionRes.status})`);
    }
    const sessionData = await sessionRes.json();
    const accessToken = sessionData?.accessToken;

    const headers = { Accept: 'application/json' };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    const convRes = await fetch(`/backend-api/conversation/${convId}`, {
      method: 'GET',
      credentials: 'include',
      headers
    });

    if (!convRes.ok) {
      let detail = '';
      try {
        const errBody = await convRes.text();
        detail = errBody.slice(0, 160);
      } catch (_) {}
      throw new Error(`HTTP ${convRes.status} while fetching conversation ${convId}${detail ? `: ${detail}` : ''}`);
    }

    return await convRes.json();
  }

  function findChatScrollContainer() {
    const candidates = [
      document.querySelector('main [class*="overflow-y"]'),
      document.querySelector('[class*="react-scroll-to-bottom"] > div'),
      document.querySelector('main')
    ].filter(Boolean);

    for (const el of candidates) {
      if (el.scrollHeight > el.clientHeight + 50) return el;
    }

    let el = document.querySelector('[data-message-author-role]');
    while (el && el !== document.body) {
      const style = window.getComputedStyle(el);
      if (
        (style.overflowY === 'auto' || style.overflowY === 'scroll' || style.overflowY === 'overlay') &&
        el.scrollHeight > el.clientHeight + 50
      ) {
        return el;
      }
      el = el.parentElement;
    }

    return document.scrollingElement || document.documentElement;
  }

  function domNodeToMarkdown(rootNode) {
    if (!rootNode) return '';

    function walk(node) {
      if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || '';
      if (node.nodeType !== Node.ELEMENT_NODE) return '';

      const tag = node.tagName.toLowerCase();
      if (['button', 'svg', 'style', 'script', 'noscript'].includes(tag)) return '';
      if (node.getAttribute('aria-hidden') === 'true') return '';

      if (tag === 'pre') {
        const codeEl = node.querySelector('code');
        const lang = codeEl?.className?.match(/language-([a-zA-Z0-9_-]+)/)?.[1] || '';
        const codeText = (codeEl ? codeEl.textContent : node.textContent) || '';
        return `\n\n\`\`\`${lang}\n${codeText.trim()}\n\`\`\`\n\n`;
      }

      if (tag === 'code') return `\`${node.textContent || ''}\``;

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

      if (tag === 'table') {
        const rows = Array.from(node.querySelectorAll('tr'));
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
        return '\n\n' + mdRows.join('\n') + '\n\n';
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

  async function extractDomFallbackWithScroll(btn) {
    const scroller = findChatScrollContainer();

    // PHASE 1: Scroll to the top to load full history
    if (scroller) {
      let prevCount = document.querySelectorAll('[data-message-author-role]').length;
      let prevHeight = scroller.scrollHeight;
      let stable = 0;

      for (let i = 0; i < 150; i++) {
        setButtonLabel(btn, `⏳ DOM up (${i + 1})...`);
        scroller.scrollTop = 0;
        scroller.dispatchEvent(new Event('scroll', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 600));

        const currCount = document.querySelectorAll('[data-message-author-role]').length;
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

    // PHASE 2: Collect top-to-bottom
    const collected = new Map();
    const captureVisible = () => {
      document.querySelectorAll('[data-message-author-role]').forEach((el) => {
        const role = el.getAttribute('data-message-author-role');
        if (role !== 'user' && role !== 'assistant') return;

        const textEl = el.querySelector('.markdown, .whitespace-pre-wrap, [data-message-id]') || el;
        const body = domNodeToMarkdown(textEl) || (textEl.innerText || '').trim();
        if (!body) return;

        const roleTitle = role === 'user' ? '### 👤 You' : '### 🤖 ChatGPT';
        const key = `${role}::${body}`;
        if (!collected.has(key)) {
          collected.set(key, `${roleTitle}\n\n${body}\n\n---\n\n`);
        }
      });
    };

    captureVisible();

    if (scroller) {
      const stepSize = Math.max(450, Math.floor(scroller.clientHeight * 0.75));
      let stableBottomChecks = 0;

      for (let step = 0; step < 1200; step++) {
        setButtonLabel(btn, `⏳ DOM collect (${collected.size})...`);
        const prevTop = scroller.scrollTop;
        const prevHeight = scroller.scrollHeight;
        const prevCollected = collected.size;

        scroller.scrollTop = Math.min(scroller.scrollHeight, scroller.scrollTop + stepSize);
        scroller.dispatchEvent(new Event('scroll', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 300));
        captureVisible();

        const atBottom = scroller.scrollTop >= scroller.scrollHeight - scroller.clientHeight - 15;
        if (atBottom || scroller.scrollTop === prevTop) {
          const grew = scroller.scrollHeight > prevHeight + 20 || collected.size > prevCollected;
          if (grew) {
            stableBottomChecks = 0;
          } else {
            stableBottomChecks++;
            if (stableBottomChecks >= 3) break;
          }
        } else {
          stableBottomChecks = 0;
        }
      }
    }

    if (collected.size === 0) return null;

    const rawTitle = (document.title || '')
      .replace(/\s*[-|–]\s*ChatGPT.*$/i, '')
      .trim() || 'ChatGPT_Chat';

    let md = `# ${rawTitle}\n`;
    md += `*Platform: ChatGPT (DOM fallback)*  \n`;
    md += `*Export date: ${new Date().toLocaleString('en-US')}*  \n`;
    md += `*URL: ${window.location.href}*\n\n---\n\n`;
    md += Array.from(collected.values()).join('');

    return { title: rawTitle, markdown: md };
  }

  async function handleExport() {
    const btn = document.getElementById('ai-md-export-btn');
    const convId = extractConvIdFromUrl(window.location.pathname);

    if (!convId) {
      alert('Please open a saved conversation (the URL must contain a conversation ID).');
      return;
    }

    setButtonLabel(btn, '⏳ Exporting...');
    btn.disabled = true;

    try {
      const convData = await fetchConversationJson(convId);
      const markdown = buildMarkdown(convData);

      const safeTitle = (convData.title || 'ChatGPT_Chat')
        .replace(/[\\/:*?"<>|]/g, '_')
        .trim();
      const dateStr = new Date().toISOString().slice(0, 10);
      downloadTextFile(markdown, `${safeTitle}_${dateStr}.md`);

      setButtonLabel(btn, '✅ Done!');
      setTimeout(() => setButtonLabel(btn, '📥 Export GPT .MD'), 2000);
    } catch (err) {
      console.warn('[GPT MD Exporter] API error, falling back to DOM:', err);
      const fallback = await extractDomFallbackWithScroll(btn);
      if (fallback && fallback.markdown) {
        const safeTitle = fallback.title.replace(/[\\/:*?"<>|]/g, '_').trim();
        const dateStr = new Date().toISOString().slice(0, 10);
        downloadTextFile(fallback.markdown, `${safeTitle}_${dateStr}.md`);
        setButtonLabel(btn, '✅ Done (DOM)');
        setTimeout(() => setButtonLabel(btn, '📥 Export GPT .MD'), 2000);
      } else {
        console.error('[GPT MD Exporter Error]:', err);
        alert('Export error: ' + err.message);
        setButtonLabel(btn, '📥 Export GPT .MD');
      }
    } finally {
      btn.disabled = false;
    }
  }

  function extractLinearMessages(mapping, currentNodeId) {
    const thread = [];
    let currId = currentNodeId;
    while (currId && mapping[currId]) {
      const node = mapping[currId];
      if (node.message) thread.push(node.message);
      currId = node.parent;
    }
    return thread.reverse();
  }

  function buildMarkdown(convData) {
    const title = convData.title || 'ChatGPT Conversation';
    const createDate = convData.create_time
      ? new Date(convData.create_time * 1000).toLocaleString('en-US')
      : new Date().toLocaleString('en-US');

    let md = `# ${title}\n`;
    md += `*Platform: ChatGPT*  \n`;
    md += `*Chat created: ${createDate}*  \n`;
    md += `*Export date: ${new Date().toLocaleString('en-US')}*  \n`;
    md += `*URL: https://chatgpt.com/c/${convData.conversation_id || extractConvIdFromUrl(window.location.pathname)}*\n\n---\n\n`;

    const messages = extractLinearMessages(convData.mapping || {}, convData.current_node);

    for (const msg of messages) {
      const role = msg.author?.role;
      if (!role || role === 'system') continue;
      if (msg.metadata?.is_visually_hidden_from_conversation) continue;

      const content = msg.content || {};
      const parts = content.parts || [];
      const markers = [];
      const textBlocks = [];

      const attachments = msg.metadata?.attachments || [];
      for (const att of attachments) {
        const mime = att.mimeType || att.mime_type || 'file';
        markers.push(`> 📎 **[User attachment]:** \`${att.name}\` *(${mime})*`);
      }

      for (const part of parts) {
        if (typeof part === 'string') {
          textBlocks.push(part);
        } else if (typeof part === 'object' && part !== null) {
          if (part.content_type === 'image_asset_pointer') {
            if (role === 'user') {
              markers.push(`> 🖼️ **[User uploaded image]**`);
            } else {
              const dallePrompt = part.metadata?.dalle?.prompt;
              const promptInfo = dallePrompt ? ` *(Prompt: ${dallePrompt})*` : '';
              markers.push(`> 🎨 **[AI generated image]**${promptInfo}`);
            }
          }
        }
      }

      let bodyText = textBlocks.join('\n').trim();
      bodyText = bodyText.replace(
        /\[([^\]]+)\]\(sandbox:\/mnt\/data\/([^)]+)\)/g,
        '[📥 Generated file: $2 ($1)]'
      );

      if (!bodyText && markers.length === 0) continue;
      if (role === 'tool' && markers.length === 0) continue;

      const roleTitle = role === 'user' ? '### 👤 You' : '### 🤖 ChatGPT';
      md += `${roleTitle}\n\n`;

      if (role === 'user' && markers.length > 0) {
        md += markers.join('\n') + '\n\n';
      }
      if (bodyText) {
        md += `${bodyText}\n\n`;
      }
      if (role !== 'user' && markers.length > 0) {
        md += markers.join('\n') + '\n\n';
      }

      md += `---\n\n`;
    }
    return md;
  }

  function downloadTextFile(text, filename) {
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('href', url);
    a.setAttribute('download', filename);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  injectExportButton();
  setInterval(injectExportButton, 1500);
})();