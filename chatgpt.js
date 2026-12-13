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
    // Поддерживает /c/<id>, /g/.../c/<id>, /project/.../c/<id> и любые UUID/slug после /c/
    const cMatch = pathname.match(/\/c\/([a-zA-Z0-9_-]+)/);
    if (cMatch) return cMatch[1];

    const uuidMatch = pathname.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
    return uuidMatch ? uuidMatch[1] : null;
  }

  async function fetchConversationJson(convId) {
    const sessionRes = await fetch('/api/auth/session', { credentials: 'include' });
    if (!sessionRes.ok) {
      throw new Error(`Сессия не получена (HTTP ${sessionRes.status})`);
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
      throw new Error(`HTTP ${convRes.status} при запросе диалога ${convId}${detail ? `: ${detail}` : ''}`);
    }

    return await convRes.json();
  }

  function extractDomFallbackMarkdown() {
    const turns = document.querySelectorAll('[data-message-author-role]');
    if (!turns.length) return null;

    const rawTitle = (document.title || '')
      .replace(/\s*[-|–]\s*ChatGPT.*$/i, '')
      .trim() || 'ChatGPT_Chat';

    let md = `# ${rawTitle}\n`;
    md += `*Платформа: ChatGPT (DOM fallback)*  \n`;
    md += `*Дата экспорта: ${new Date().toLocaleString()}*  \n`;
    md += `*URL: ${window.location.href}*\n\n---\n\n`;

    turns.forEach((el) => {
      const role = el.getAttribute('data-message-author-role');
      if (role !== 'user' && role !== 'assistant') return;

      const textEl =
        el.querySelector('.markdown, .whitespace-pre-wrap, [data-message-id]') || el;
      const body = (textEl.innerText || '').trim();
      if (!body) return;

      const roleTitle = role === 'user' ? '### 👤 Вы' : '### 🤖 ChatGPT';
      md += `${roleTitle}\n\n${body}\n\n---\n\n`;
    });

    return { title: rawTitle, markdown: md };
  }

  async function handleExport() {
    const btn = document.getElementById('ai-md-export-btn');
    const convId = extractConvIdFromUrl(window.location.pathname);

    if (!convId) {
      alert('Откройте конкретный сохраненный чат (в URL должен быть идентификатор диалога).');
      return;
    }

    setButtonLabel(btn, '⏳ Сборка...');
    btn.disabled = true;

    try {
      const convData = await fetchConversationJson(convId);
      const markdown = buildMarkdown(convData);

      const safeTitle = (convData.title || 'ChatGPT_Chat')
        .replace(/[\\/:*?"<>|]/g, '_')
        .trim();
      const dateStr = new Date().toISOString().slice(0, 10);
      downloadTextFile(markdown, `${safeTitle}_${dateStr}.md`);

      setButtonLabel(btn, '✅ Готово!');
      setTimeout(() => setButtonLabel(btn, '📥 Export GPT .MD'), 2000);
    } catch (err) {
      console.warn('[GPT MD Exporter] API ошибка, пробуем DOM-фоллбэк:', err);
      const fallback = extractDomFallbackMarkdown();
      if (fallback && fallback.markdown) {
        const safeTitle = fallback.title.replace(/[\\/:*?"<>|]/g, '_').trim();
        const dateStr = new Date().toISOString().slice(0, 10);
        downloadTextFile(fallback.markdown, `${safeTitle}_${dateStr}.md`);
        setButtonLabel(btn, '✅ Готово (DOM)');
        setTimeout(() => setButtonLabel(btn, '📥 Export GPT .MD'), 2000);
      } else {
        console.error('[GPT MD Exporter Error]:', err);
        alert('Ошибка при экспорте: ' + err.message);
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
    const title = convData.title || 'Диалог ChatGPT';
    const createDate = convData.create_time
      ? new Date(convData.create_time * 1000).toLocaleString()
      : new Date().toLocaleString();

    let md = `# ${title}\n`;
    md += `*Платформа: ChatGPT*  \n`;
    md += `*Дата создания чата: ${createDate}*  \n`;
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
        const mime = att.mimeType || att.mime_type || 'файл';
        markers.push(`> 📎 **[Вложение пользователя]:** \`${att.name}\` *(${mime})*`);
      }

      for (const part of parts) {
        if (typeof part === 'string') {
          textBlocks.push(part);
        } else if (typeof part === 'object' && part !== null) {
          if (part.content_type === 'image_asset_pointer') {
            if (role === 'user') {
              markers.push(`> 🖼️ **[Загружено изображение пользователем]**`);
            } else {
              const dallePrompt = part.metadata?.dalle?.prompt;
              const promptInfo = dallePrompt ? ` *(Промпт: ${dallePrompt})*` : '';
              markers.push(`> 🎨 **[Сгенерировано изображение ИИ]**${promptInfo}`);
            }
          }
        }
      }

      let bodyText = textBlocks.join('\n').trim();
      bodyText = bodyText.replace(
        /\[([^\]]+)\]\(sandbox:\/mnt\/data\/([^)]+)\)/g,
        '[📥 Сгенерированный файл: $2 ($1)]'
      );

      if (!bodyText && markers.length === 0) continue;
      if (role === 'tool' && markers.length === 0) continue;

      const roleTitle = role === 'user' ? '### 👤 Вы' : '### 🤖 ChatGPT';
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