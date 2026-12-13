(function () {
  function injectExportButton() {
    if (document.getElementById('ai-md-export-btn')) return;
    if (!document.body) return;

    const btn = document.createElement('button');
    btn.id = 'ai-md-export-btn';
    btn.textContent = '📥 Export Gemini .MD';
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
      fontFamily: 'Google Sans, Roboto, sans-serif',
      fontWeight: '600',
      cursor: 'pointer',
      boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
      transition: 'opacity 0.2s'
    });

    btn.onmouseenter = () => (btn.style.opacity = '0.9');
    btn.onmouseleave = () => (btn.style.opacity = '1');
    btn.onclick = handleExport;

    document.body.appendChild(btn);
  }

  // Автоподгрузка верхних сообщений в длинных чатах Gemini
  async function ensureFullHistoryLoaded() {
    const scroller =
      document.querySelector('infinite-scroller') ||
      document.querySelector('[data-test-id="chat-history-container"]') ||
      document.querySelector('main');

    if (!scroller) return;

    let prevCount = document.querySelectorAll('user-query, model-response').length;
    for (let i = 0; i < 10; i++) {
      scroller.scrollTop = 0;
      await new Promise((r) => setTimeout(r, 450));
      const currCount = document.querySelectorAll('user-query, model-response').length;
      if (currCount <= prevCount) break;
      prevCount = currCount;
    }
    scroller.scrollTop = scroller.scrollHeight;
  }

  // Конвертер DOM-узлов Gemini в чистый Markdown
  function domToMarkdown(rootNode) {
    if (!rootNode) return '';

    function walk(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        return node.nodeValue;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return '';

      const tag = node.tagName.toLowerCase();

      if (
        ['button', 'mat-icon', 'svg', 'style', 'script', 'message-actions'].includes(tag) ||
        node.getAttribute('aria-hidden') === 'true'
      ) {
        return '';
      }

      if (tag === 'code-block') {
        const langEl = node.querySelector('.code-block-decoration span, .header-formatted-code-language');
        const lang = langEl ? langEl.textContent.trim().toLowerCase() : '';
        const codeEl = node.querySelector('pre code, pre, .code-container');
        const rawCode = codeEl ? codeEl.textContent : node.textContent;
        return `\n\n\`\`\`${lang}\n${rawCode.trim()}\n\`\`\`\n\n`;
      }

      if (tag === 'pre') {
        const codeEl = node.querySelector('code');
        const langMatch = codeEl?.className.match(/language-(\w+)/);
        const lang = langMatch ? langMatch[1] : '';
        const rawCode = codeEl ? codeEl.textContent : node.textContent;
        return `\n\n\`\`\`${lang}\n${rawCode.trim()}\n\`\`\`\n\n`;
      }

      if (tag === 'code') {
        return `\`${node.textContent}\``;
      }

      if (tag === 'img') {
        const alt = (node.getAttribute('alt') || 'изображение').trim();
        return `\n> 🖼️ **[Изображение в чате: ${alt}]**\n`;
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
          return href && !href.startsWith('javascript:') ? `[${inner.trim()}](${href})` : inner;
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

    function convertTableToMarkdown(tableEl) {
      const rows = Array.from(tableEl.querySelectorAll('tr'));
      if (!rows.length) return '';

      const mdRows = [];
      rows.forEach((tr, rowIndex) => {
        const cells = Array.from(tr.querySelectorAll('th, td')).map((cell) =>
          cell.innerText.replace(/\r?\n+/g, ' ').replace(/\|/g, '\\|').trim()
        );
        if (!cells.length) return;
        mdRows.push(`| ${cells.join(' | ')} |`);
        if (rowIndex === 0) {
          mdRows.push(`| ${cells.map(() => '---').join(' | ')} |`);
        }
      });
      return mdRows.join('\n');
    }

    return walk(rootNode)
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function extractGeminiUserMarkers(userQueryEl) {
    const markers = [];

    const imgs = userQueryEl.querySelectorAll('img');
    imgs.forEach((img) => {
      if (img.classList.contains('avatar') || img.width < 36) return;
      const alt = img.getAttribute('alt') || 'image';
      markers.push(`> 🖼️ **[Загружено изображение пользователем]:** \`${alt}\``);
    });

    const fileChips = userQueryEl.querySelectorAll(
      'user-query-file-preview, [data-test-id*="file"], .file-preview, .attachment-chip'
    );
    fileChips.forEach((chip) => {
      const name = chip.innerText.replace(/\s+/g, ' ').trim();
      if (name) {
        markers.push(`> 📎 **[Вложение пользователя]:** \`${name}\``);
      }
    });

    return markers;
  }

  async function handleExport() {
    const btn = document.getElementById('ai-md-export-btn');
    const originalText = btn.textContent;
    btn.textContent = '⏳ Сканирование...';
    btn.disabled = true;

    try {
      await ensureFullHistoryLoaded();

      const turns = document.querySelectorAll('user-query, model-response');
      if (!turns.length) {
        alert('Сообщения не найдены. Откройте диалог в Gemini и попробуйте снова.');
        return;
      }

      const activeTitleEl =
        document.querySelector('.conversation.selected .conversation-title') ||
        document.querySelector('[data-test-id="conversation-title"]');
      const rawTitle =
        activeTitleEl?.innerText?.trim() ||
        document.title.replace(/ - Gemini$/i, '').trim() ||
        'Gemini_Chat';

      let md = `# ${rawTitle}\n`;
      md += `*Платформа: Google Gemini*  \n`;
      md += `*Дата экспорта: ${new Date().toLocaleString()}*  \n`;
      md += `*URL: ${window.location.href}*\n\n---\n\n`;

      turns.forEach((turnEl) => {
        const tag = turnEl.tagName.toLowerCase();

        if (tag === 'user-query') {
          const markers = extractGeminiUserMarkers(turnEl);
          const textContainer =
            turnEl.querySelector('.query-text') ||
            turnEl.querySelector('.user-query-container') ||
            turnEl;

          const bodyText = domToMarkdown(textContainer);
          if (!bodyText && !markers.length) return;

          md += `### 👤 Вы\n\n`;
          if (markers.length > 0) md += markers.join('\n') + '\n\n';
          if (bodyText) md += `${bodyText}\n\n`;
          md += `---\n\n`;
        } else if (tag === 'model-response') {
          const contentContainer =
            turnEl.querySelector('message-content') ||
            turnEl.querySelector('.model-response-text') ||
            turnEl.querySelector('.markdown') ||
            turnEl;

          const bodyText = domToMarkdown(contentContainer);
          if (!bodyText) return;

          md += `### ✨ Gemini\n\n`;
          md += `${bodyText}\n\n`;
          md += `---\n\n`;
        }
      });

      const safeTitle = rawTitle.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80).trim();
      const dateStr = new Date().toISOString().slice(0, 10);
      downloadTextFile(md, `${safeTitle}_${dateStr}.md`);

      btn.textContent = '✅ Готово!';
      setTimeout(() => (btn.textContent = originalText), 2000);
    } catch (err) {
      console.error('[Gemini MD Exporter Error]:', err);
      alert('Ошибка при экспорте Gemini: ' + err.message);
      btn.textContent = originalText;
    } finally {
      btn.disabled = false;
    }
  }

  function downloadTextFile(text, filename) {
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // Запускаем проверку по таймеру + MutationObserver (на случай перерисовки body в Angular)
  injectExportButton();
  setInterval(injectExportButton, 1500);
})();