// Call Copilot — local server
// Holds your API keys (from .env) and relays call audio from the Chrome
// extension to Deepgram for live transcription. Runs only on your machine.

import 'dotenv/config';
import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';

const PORT = Number(process.env.PORT) || 3001;
const DEEPGRAM_API_KEY = process.env.DEEPGRAM_API_KEY;

if (!DEEPGRAM_API_KEY) {
  console.error('Missing DEEPGRAM_API_KEY. Copy .env.example to .env and paste your key in.');
  process.exit(1);
}

// Deepgram live transcription settings
const DEEPGRAM_URL =
  'wss://api.deepgram.com/v1/listen?' +
  new URLSearchParams({
    model: 'nova-3',
    language: 'en',
    smart_format: 'true',
    interim_results: 'true', // fast partial text while someone is talking
    endpointing: '300', // ms of silence before a phrase is "final"
    utterance_end_ms: '1000', // ms of silence before a full turn ends
    diarize: 'true', // label different speakers
  });

// Health check: open http://localhost:3001/health in a browser to confirm it's running
const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }
  res.writeHead(404);
  res.end();
});

// Only accept connections from Chrome extensions
const wss = new WebSocketServer({
  server,
  path: '/listen',
  verifyClient: ({ origin }) => typeof origin === 'string' && origin.startsWith('chrome-extension://'),
});

wss.on('connection', (client) => {
  console.log('Extension connected');

  const deepgram = new WebSocket(DEEPGRAM_URL, {
    headers: { Authorization: `Token ${DEEPGRAM_API_KEY}` },
  });

  const pending = []; // audio that arrives before Deepgram is ready
  let keepAlive;

  deepgram.on('open', () => {
    console.log('Deepgram connected');
    for (const chunk of pending) deepgram.send(chunk);
    pending.length = 0;
    // Keep the connection open during long silences
    keepAlive = setInterval(() => {
      if (deepgram.readyState === WebSocket.OPEN) deepgram.send(JSON.stringify({ type: 'KeepAlive' }));
    }, 8000);
    send(client, { type: 'status', status: 'transcribing' });
  });

  deepgram.on('unexpected-response', (_req, res) => {
    const message = `Deepgram rejected the connection (HTTP ${res.statusCode}). Check DEEPGRAM_API_KEY in .env.`;
    console.error(message);
    send(client, { type: 'error', message });
    client.close();
  });

  deepgram.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === 'Results') {
      const alt = msg.channel?.alternatives?.[0];
      if (!alt?.transcript) return;
      send(client, {
        type: 'transcript',
        text: alt.transcript,
        isFinal: Boolean(msg.is_final),
        speechFinal: Boolean(msg.speech_final),
        speaker: alt.words?.[0]?.speaker ?? null,
      });
    } else if (msg.type === 'UtteranceEnd') {
      send(client, { type: 'utterance_end' });
    }
  });

  deepgram.on('error', (err) => {
    console.error('Deepgram error:', err.message);
    send(client, { type: 'error', message: `Deepgram: ${err.message}` });
  });

  deepgram.on('close', () => {
    clearInterval(keepAlive);
    console.log('Deepgram closed');
    if (client.readyState === WebSocket.OPEN) client.close();
  });

  // Audio chunks from the extension → Deepgram
  client.on('message', (data, isBinary) => {
    if (!isBinary) return;
    if (deepgram.readyState === WebSocket.OPEN) deepgram.send(data);
    else if (deepgram.readyState === WebSocket.CONNECTING) pending.push(data);
  });

  client.on('close', () => {
    console.log('Extension disconnected');
    if (deepgram.readyState === WebSocket.OPEN) {
      deepgram.send(JSON.stringify({ type: 'CloseStream' }));
      setTimeout(() => deepgram.terminate(), 1000);
    } else {
      deepgram.terminate();
    }
  });
});

function send(ws, obj) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
}

// 127.0.0.1 = only reachable from this computer
server.listen(PORT, '127.0.0.1', () => {
  console.log(`Call Copilot server running on http://localhost:${PORT}`);
});
