// Call Copilot — local server
// Holds your API keys (from .env), relays call audio from the Chrome extension
// to Deepgram for live transcription, and asks Claude for suggested answers.
// Runs only on your machine.

import 'dotenv/config';
import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { loadKnowledge } from './knowledge.js';
import { answersEnabled, looksLikeQuestion, suggestAnswer } from './answer.js';

const PORT = Number(process.env.PORT) || 3001;
const DEEPGRAM_API_KEY = process.env.DEEPGRAM_API_KEY;
const HISTORY_TURNS = 8; // how many previous turns Claude sees for context

if (!DEEPGRAM_API_KEY) {
  console.error('Missing DEEPGRAM_API_KEY. Copy .env.example to .env and paste your key in.');
  process.exit(1);
}
if (!answersEnabled) {
  console.warn('No ANTHROPIC_API_KEY in .env: transcript only, no suggested answers.');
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
    res.end(JSON.stringify({ ok: true, answers: answersEnabled }));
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

  // Per-call state
  const knowledge = loadKnowledge();
  const history = []; // finished turns from the other side
  let currentTurn = ''; // final text of the turn in progress
  let lastTurn = '';
  let answerController = null; // lets a new question cancel an older answer

  send(client, {
    type: 'status',
    answers: answersEnabled,
    knowledgeFiles: knowledge.files,
  });

  // ---------- Suggested answers ----------

  function runAnswer(turn, force) {
    if (!answersEnabled) {
      send(client, { type: 'error', message: 'Add ANTHROPIC_API_KEY to server/.env for suggested answers.' });
      return;
    }
    answerController?.abort();
    const controller = new AbortController();
    answerController = controller;

    const context = history.filter((t) => t !== turn).slice(-HISTORY_TURNS);
    console.log(`${force ? 'Answering (manual)' : 'Checking'}: "${turn}"`);

    suggestAnswer({
      knowledge: knowledge.text,
      history: context,
      turn,
      force,
      signal: controller.signal,
      send: (msg) => send(client, msg),
    })
      .then((answered) => {
        if (!answered) console.log('  → not a question, skipped');
      })
      .catch((err) => {
        if (controller.signal.aborted) return; // replaced by a newer question
        console.error('Claude error:', err.message);
        send(client, { type: 'error', message: `Claude: ${err.message}` });
      });
  }

  function finishTurn() {
    const turn = currentTurn.trim();
    currentTurn = '';
    if (!turn) return;
    lastTurn = turn;
    history.push(turn);
    if (history.length > 50) history.shift();
    if (answersEnabled && looksLikeQuestion(turn)) runAnswer(turn, false);
  }

  // ---------- Deepgram ----------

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

      if (msg.is_final) {
        currentTurn = `${currentTurn} ${alt.transcript}`.trim();
        // A clear question mark at a pause: answer now instead of waiting for the full turn end
        if (msg.speech_final && currentTurn.endsWith('?')) finishTurn();
      }
    } else if (msg.type === 'UtteranceEnd') {
      send(client, { type: 'utterance_end' });
      finishTurn();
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

  // ---------- Messages from the extension ----------

  client.on('message', (data, isBinary) => {
    if (isBinary) {
      // Audio chunk → Deepgram
      if (deepgram.readyState === WebSocket.OPEN) deepgram.send(data);
      else if (deepgram.readyState === WebSocket.CONNECTING) pending.push(data);
      return;
    }

    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return;
    }

    // "Answer last question" button
    if (msg.type === 'ask') {
      const turn = currentTurn.trim() || lastTurn;
      if (!turn) {
        send(client, { type: 'error', message: 'Nothing to answer yet.' });
        return;
      }
      runAnswer(turn, true);
    }
  });

  client.on('close', () => {
    console.log('Extension disconnected');
    answerController?.abort();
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
