# AI MD Exporter

![AI MD Exporter — export ChatGPT, Claude, Gemini, and Grok Bots chats to Markdown](assets/ai-md-exporter-grok-bots.png)

**AI MD Exporter v2.3.0**

A lightweight Chrome extension (Manifest V3) to export conversations from **ChatGPT**, **Claude**, **Gemini**, and **Grok** (including Grok Bots) into clean Markdown (`.md`) files ready for Obsidian, GitHub, or any local knowledge base. It runs locally in your browser: no analytics and no external servers.

> **What's new in v2.3.0 — built for Grok & Grok Bots**
>
> - **Full long conversations from Grok Bots** (`grok.com/bot/...`): export complete threads, with raised auto-scroll limits so long Grok Bot conversations are captured from start to finish.
> - **Install it on a bot's computer**: the extension can be installed directly in the browser on a bot's computer, as well as locally in Chrome or any Chromium-based browser.

## Supported Platforms

- **ChatGPT** (`chatgpt.com`, `chat.openai.com`) — API-first export with automatic DOM fallback.
- **Claude** (`claude.ai`) — API-based export with attachment markers.
- **Gemini** (`gemini.google.com`) — DOM-based export with automatic history scroll-up.
- **Grok** (`grok.com/c/...` and `grok.com/bot/...`) — Two-phase chronological DOM collector supporting both standard chats and Grok Bots.

## Installation (Chrome Developer Mode)

1. Click **Code → Download ZIP** and unzip the folder (or run `git clone https://github.com/sasha-kunitsyn/ai-md-exporter.git`).
2. Open `chrome://extensions/` in Chrome.
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select the unzipped folder.
5. Open any supported chat. The export button will appear on the page.

## Usage

Open any saved conversation on a supported platform and click the floating **Export ... .MD** button in the bottom-right corner. The transcript will download automatically in its original conversation language with standardized English metadata headers.

## License

MIT. Copyright (c) 2026 [Sasha Kunitsyn](https://sasha-kunitsyn.com/) (A Quiet Builder).
