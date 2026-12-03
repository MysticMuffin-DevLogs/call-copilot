// Call Copilot — local server
// Holds your API keys (from .env), relays call audio from the Chrome extension
// to Deepgram for live transcription, and asks Claude for suggested answers.
// Runs only on your machine.

import 'dotenv/config';
import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { loadKnowledge } from './knowledge.js';
import { answersEnabled, isClearQuestion, looksLikeQuestion, suggestAnswer, warmCache } from './answer.js';
import { clearDocs, docsStatus, loadDocs, searchDocs } from './docs.js';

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
  });

// ---------- HTTP endpoints ----------
// GET  /health  → is the server running?
// GET  /docs    → which company docs are loaded
// POST /docs    → { url } crawl and load a company's dev docs
// DELETE /docs  → unload docs

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || '';
  const fromExtension = origin.startsWith('chrome-extension://');
  if (fromExtension) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(fromExtension ? 204 : 403);
    res.end();
    return;
  }

  try {
    if (req.url === '/health') return json(res, 200, { ok: true, answers: answersEnabled });

    if (req.url === '/docs') {
      if (origin && !fromExtension) return json(res, 403, { error: 'Forbidden' });
      if (req.method === 'GET') return json(res, 200, docsStatus());
      if (req.method === 'DELETE') {
        clearDocs();
        return json(res, 200, docsStatus());
      }
      if (req.method === 'POST') {
        const { url } = JSON.parse((await readBody(req)) || '{}');
        return json(res, 200, await loadDocs(url));
      }
    }

    json(res, 404, { error: 'Not found' });
  } catch (err) {
    console.error('Docs error:', err.message);
    json(res, 400, { error: err.message });
  }
});

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 10_000) req.destroy();
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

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
  const activeAnswers = new Set(); // in-flight answers, cancelled only if the extension disconnects

  // Pre-load the knowledge base into the prompt cache so the first answer is fast
  if (answersEnabled) warmCache(knowledge.text);

  send(client, {
    type: 'status',
    answers: answersEnabled,
    knowledgeFiles: knowledge.files,
    docs: docsStatus(),
  });

  // ---------- Suggested answers ----------

  function runAnswer(turn, force) {
    if (!answersEnabled) {
      send(client, { type: 'error', message: 'Add ANTHROPIC_API_KEY to server/.env for suggested answers.' });
      return;
    }
    // Let every answer finish: a new question no longer cancels the previous answer
    const heardAt = Date.now();
    const controller = new AbortController();
    activeAnswers.add(controller);

    const context = history.filter((t) => t !== turn).slice(-HISTORY_TURNS);
    console.log(`${force ? 'Question' : 'Maybe a question'}: "${turn}"`);

    // Pull the company doc excerpts that best match this question (plus a bit of context)
    const docs = searchDocs(`${context.slice(-1).join(' ')} ${turn}`, 3);

    suggestAnswer({
      knowledge: knowledge.text,
      docs,
      history: context,
      turn,
      force,
      signal: controller.signal,
      send: (msg) => send(client, msg),
    })
      .then(({ answered, reason, stopReason, timing }) => {
        const waited = Date.now() - heardAt;
        if (answered) {
          console.log(`  → answered (stop_reason: ${stopReason}) | ${timing}`);
          return;
        }
        console.log(`  → no answer: ${reason}${timing ? ` | ${timing}` : ''} (${waited}ms)`);
        if (reason === 'AI replied NO_QUESTION' && !force) {
          send(client, { type: 'skipped', question: turn });
        } else {
          send(client, { type: 'error', message: `No answer for "${turn}": ${reason}` });
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return; // call ended
        console.error('Claude error:', err.message);
        send(client, { type: 'error', message: `Claude: ${err.message}` });
      })
      .finally(() => activeAnswers.delete(controller));
  }

  function finishTurn() {
    const turn = currentTurn.trim();
    currentTurn = '';
    if (!turn) return;
    lastTurn = turn;
    history.push(turn);
    if (history.length > 50) history.shift();
    if (!answersEnabled) return;
    if (isClearQuestion(turn)) runAnswer(turn, true); // always answer
    else if (looksLikeQuestion(turn)) runAnswer(turn, false); // let Claude decide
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

      // Only finished phrases are used; partial text is ignored
      if (msg.is_final) {
        currentTurn = `${currentTurn} ${alt.transcript}`.trim();
        // Speaker paused on something that's clearly a question: answer now
        // instead of waiting a full second for the turn to end
        if (msg.speech_final && isClearQuestion(currentTurn)) finishTurn();
      }
    } else if (msg.type === 'UtteranceEnd') {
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

    // "Answer last question" button, or a typed question
    if (msg.type === 'ask') {
      const typed = typeof msg.text === 'string' ? msg.text.trim().slice(0, 1000) : '';
      const turn = typed || currentTurn.trim() || lastTurn;
      if (!turn) {
        send(client, { type: 'error', message: 'Nothing to answer yet.' });
        return;
      }
      runAnswer(turn, true);
    }
  });

  client.on('close', () => {
    console.log('Extension disconnected');
    for (const controller of activeAnswers) controller.abort();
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
