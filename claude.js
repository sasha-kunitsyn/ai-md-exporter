(function () {
  function injectExportButton() {
    if (document.getElementById('ai-md-export-btn')) return;

    const btn = document.createElement('button');
    btn.id = 'ai-md-export-btn';
    btn.innerHTML = '📥 Export Claude .MD';
    Object.assign(btn.style, {
      position: 'fixed',
      bottom: '24px',
      right: '24px',
      zIndex: '9999',
      padding: '10px 16px',
      backgroundColor: '#d97757',
      color: '#ffffff',
      border: 'none',
      borderRadius: '8px',
      fontSize: '14px',
      fontWeight: '600',
      cursor: 'pointer',
      boxShadow: '0 4px 12px rgba(0,0,0,0.25)',
      transition: 'opacity 0.2s'
    });

    btn.onmouseenter = () => (btn.style.opacity = '0.9');
    btn.onmouseleave = () => (btn.style.opacity = '1');
    btn.onclick = handleExport;

    document.body.appendChild(btn);
  }

  async function getOrganizationId() {
    const cookieMatch = document.cookie.match(/lastActiveOrg=([a-f0-9-]{36})/i);
    if (cookieMatch) return cookieMatch[1];

    const res = await fetch('/api/organizations', { credentials: 'include' });
    if (!res.ok) throw new Error('Не удалось получить ID организации Claude');
    const orgs = await res.json();
    if (!orgs || !orgs.length) throw new Error('Список организаций пуст');
    return orgs[0].uuid;
  }

  async function handleExport() {
    const btn = document.getElementById('ai-md-export-btn');
    const match = window.location.pathname.match(/\/chat\/([a-f0-9-]{36})/i);

    if (!match) {
      alert('Откройте конкретный диалог в Claude (в URL должен быть /chat/...).');
      return;
    }

    const chatId = match[1];
    const originalText = btn.innerHTML;
    btn.innerHTML = '⏳ Сборка...';
    btn.disabled = true;

    try {
      const orgId = await getOrganizationId();
      const convUrl = `/api/organizations/${orgId}/chat_conversations/${chatId}?tree=True&rendering_mode=messages&render_all_tools=true`;
      const convRes = await fetch(convUrl, { credentials: 'include' });

      if (!convRes.ok) throw new Error(`Ошибка загрузки чата (HTTP ${convRes.status})`);
      const convData = await convRes.json();

      const markdown = buildMarkdown(convData, chatId);

      const safeTitle = (convData.name || 'Claude_Chat')
        .replace(/[\\/:*?"<>|]/g, '_')
        .trim();
      const dateStr = new Date().toISOString().slice(0, 10);
      downloadTextFile(markdown, `${safeTitle}_${dateStr}.md`);

      btn.innerHTML = '✅ Готово!';
      setTimeout(() => (btn.innerHTML = originalText), 2000);
    } catch (err) {
      console.error('[Claude MD Exporter Error]:', err);
      alert('Ошибка при экспорте: ' + err.message);
      btn.innerHTML = originalText;
    } finally {
      btn.disabled = false;
    }
  }

  function extractLinearMessages(convData) {
    const allMessages = convData.chat_messages || [];
    if (!allMessages.length) return [];

    const leafId = convData.current_leaf_message_uuid;
    if (leafId) {
      const msgMap = new Map();
      for (const m of allMessages) msgMap.set(m.uuid, m);

      const thread = [];
      let currId = leafId;
      while (currId && msgMap.has(currId)) {
        const msg = msgMap.get(currId);
        thread.push(msg);
        currId = msg.parent_message_uuid;
      }
      if (thread.length > 0) return thread.reverse();
    }
    return [...allMessages].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  }

  function formatClaudeArtifacts(text) {
    if (!text) return '';
    return text.replace(
      /<antArtifact[^>]*title="([^"]*)"[^>]*type="([^"]*)"[^>]*>([\s\S]*?)<\/antArtifact>/g,
      (fullMatch, title, type, innerContent) => {
        return `\n\n> 🧩 **[Артефакт Claude: ${title}]** *(${type})*\n\n\`\`\`\n${innerContent.trim()}\n\`\`\`\n\n`;
      }
    );
  }

  function buildMarkdown(convData, chatId) {
    const title = convData.name || 'Диалог Claude';
    const createDate = convData.created_at
      ? new Date(convData.created_at).toLocaleString()
      : new Date().toLocaleString();

    let md = `# ${title}\n`;
    md += `*Платформа: Claude.ai*  \n`;
    md += `*Дата создания чата: ${createDate}*  \n`;
    md += `*URL: https://claude.ai/chat/${chatId}*\n\n---\n\n`;

    const messages = extractLinearMessages(convData);

    for (const msg of messages) {
      const sender = msg.sender;
      if (!sender) continue;

      const markers = [];
      const textBlocks = [];

      const attachments = msg.attachments || [];
      for (const att of attachments) {
        const fileName = att.file_name || 'Без_имени';
        const fileType = att.file_type || 'документ';
        markers.push(`> 📎 **[Вложение пользователя]:** \`${fileName}\` *(${fileType})*`);
      }

      const uploadedFiles = msg.files_v2 || msg.files || [];
      for (const f of uploadedFiles) {
        const fName = f.file_name || 'file';
        const fKind = f.file_kind === 'image' ? '🖼️ Загружено изображение' : '📎 Прикрепленный файл';
        markers.push(`> **[${fKind}]:** \`${fName}\``);
      }

      if (Array.isArray(msg.content) && msg.content.length > 0) {
        for (const block of msg.content) {
          if (block.type === 'text' && block.text) {
            textBlocks.push(formatClaudeArtifacts(block.text));
          } else if (block.type === 'tool_use' && block.name === 'artifacts') {
            const artTitle = block.input?.title || 'Без названия';
            const artType = block.input?.type || 'artifact';
            const artContent = block.input?.content || '';
            const lang = block.input?.language || '';
            if (artContent) {
              textBlocks.push(
                `\n> 🧩 **[Артефакт Claude: ${artTitle}]** *(${artType})*\n\n\`\`\`${lang}\n${artContent.trim()}\n\`\`\`\n`
              );
            } else {
              markers.push(`> 🧩 **[Обновлен Артефакт Claude]:** \`${artTitle}\``);
            }
          }
        }
      } else if (typeof msg.text === 'string' && msg.text.trim()) {
        textBlocks.push(formatClaudeArtifacts(msg.text));
      }

      const bodyText = textBlocks.join('\n\n').trim();
      if (!bodyText && markers.length === 0) continue;

      const roleTitle = sender === 'human' ? '### 👤 Вы' : '### 🤖 Claude';
      md += `${roleTitle}\n\n`;

      if (markers.length > 0) md += markers.join('\n') + '\n\n';
      if (bodyText) md += `${bodyText}\n\n`;

      md += `---\n\n`;
    }
    return md;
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

  injectExportButton();
  new MutationObserver(() => injectExportButton()).observe(document.body, {
    childList: true,
    subtree: true
  });
})();