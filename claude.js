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
    setButtonLabel(btn, '📥 Export Claude .MD');

    Object.assign(btn.style, {
      position: 'fixed',
      bottom: '24px',
      right: '24px',
      zIndex: '2147483647',
      padding: '10px 16px',
      backgroundColor: '#d97757',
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

  async function fetchClaudeConversation(chatId) {
    const orgRes = await fetch('/api/organizations', { credentials: 'include' });
    if (!orgRes.ok) {
      throw new Error(`Failed to fetch organizations (HTTP ${orgRes.status})`);
    }
    const orgs = await orgRes.json();
    const orgId = orgs?.[0]?.uuid;
    if (!orgId) {
      throw new Error('Organization ID not found.');
    }

    const convRes = await fetch(
      `/api/organizations/${orgId}/chat_conversations/${chatId}?tree=True&rendering_mode=messages`,
      { credentials: 'include' }
    );
    if (!convRes.ok) {
      throw new Error(`Failed to fetch conversation (HTTP ${convRes.status})`);
    }
    return await convRes.json();
  }

  function buildClaudeMarkdown(data) {
    const title = data.name || 'Claude Conversation';
    const created = data.created_at
      ? new Date(data.created_at).toLocaleString('en-US')
      : new Date().toLocaleString('en-US');

    let md = `# ${title}\n`;
    md += `*Platform: Claude (Anthropic)*  \n`;
    md += `*Chat created: ${created}*  \n`;
    md += `*Export date: ${new Date().toLocaleString('en-US')}*  \n`;
    md += `*URL: ${window.location.href}*\n\n---\n\n`;

    const messages = data.chat_messages || [];
    for (const msg of messages) {
      const isUser = msg.sender === 'human';
      const roleTitle = isUser ? '### 👤 You' : '### 🟠 Claude';
      const markers = [];

      if (Array.isArray(msg.attachments)) {
        for (const att of msg.attachments) {
          markers.push(`> 📎 **[Attachment]:** \`${att.file_name || 'file'}\``);
        }
      }
      if (Array.isArray(msg.files)) {
        for (const f of msg.files) {
          markers.push(`> 📎 **[File]:** \`${f.file_name || 'file'}\``);
        }
      }

      let bodyText = (msg.text || '').trim();
      if (!bodyText && Array.isArray(msg.content)) {
        bodyText = msg.content
          .filter((c) => c.type === 'text' && c.text)
          .map((c) => c.text)
          .join('\n\n')
          .trim();
      }

      if (!bodyText && markers.length === 0) continue;

      md += `${roleTitle}\n\n`;
      if (markers.length > 0) md += markers.join('\n') + '\n\n';
      if (bodyText) md += `${bodyText}\n\n`;
      md += `---\n\n`;
    }

    return { title, markdown: md };
  }

  async function handleExport() {
    const btn = document.getElementById('ai-md-export-btn');
    const match = window.location.pathname.match(/\/chat\/([a-zA-Z0-9_-]+)/);
    if (!match) {
      alert('Please open a saved Claude conversation first.');
      return;
    }

    setButtonLabel(btn, '⏳ Exporting...');
    btn.disabled = true;

    try {
      const data = await fetchClaudeConversation(match[1]);
      const { title, markdown } = buildClaudeMarkdown(data);

      const safeTitle = title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80).trim();
      const dateStr = new Date().toISOString().slice(0, 10);
      downloadTextFile(markdown, `${safeTitle}_${dateStr}.md`);

      setButtonLabel(btn, '✅ Done!');
      setTimeout(() => setButtonLabel(btn, '📥 Export Claude .MD'), 2000);
    } catch (err) {
      console.error('[Claude MD Exporter Error]:', err);
      alert('Claude export error: ' + err.message);
      setButtonLabel(btn, '📥 Export Claude .MD');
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