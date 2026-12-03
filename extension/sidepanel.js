// Call Copilot — side panel
// Captures the current tab's audio, streams it to the local server,
// and shows suggested answers to questions asked on the call.

const SERVER = 'localhost:3001';
const SERVER_WS = `ws://${SERVER}/listen`;
const SERVER_HTTP = `http://${SERVER}`;

const toggleBtn = document.getElementById('toggle');
const clearBtn = document.getElementById('clear');
const askBtn = document.getElementById('ask');
const typeForm = document.getElementById('type-form');
const typeInput = document.getElementById('type-input');
const typeSend = document.getElementById('type-send');
const statusEl = document.getElementById('status');
const infoEl = document.getElementById('info');
const answersEl = document.getElementById('answers');
const docsForm = document.getElementById('docs-form');
const docsUrl = document.getElementById('docs-url');
const docsLoadBtn = document.getElementById('docs-load');
const docsStatusEl = document.getElementById('docs-status');
const docsClearBtn = document.getElementById('docs-clear');

const EMPTY_ANSWERS = '<p class="empty">Answers appear here when someone asks you a question.</p>';

let ws = null;
let stream = null;
let recorder = null;
let audioCtx = null;
const answerCards = new Map(); // answer id → { el, body, raw }

toggleBtn.addEventListener('click', () => (recorder ? stop() : start()));
askBtn.addEventListener('click', () => {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'ask' }));
});
typeForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const text = typeInput.value.trim();
  if (!text || ws?.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ type: 'ask', text }));
  typeInput.value = '';
});

function setListeningControls(listening) {
  askBtn.disabled = !listening;
  typeInput.disabled = !listening;
  typeSend.disabled = !listening;
}

clearBtn.addEventListener('click', () => {
  answersEl.innerHTML = EMPTY_ANSWERS;
  answerCards.clear();
});

// ---------- Listening ----------

async function start() {
  try {
    setStatus('Starting…');

    // 1. Find the tab the call is in
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) throw new Error('No active tab found.');

    // 2. Capture that tab's audio
    const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } },
      video: false,
    });

    // Capturing a tab mutes it, so play the audio back so you can still hear the call
    audioCtx = new AudioContext();
    audioCtx.createMediaStreamSource(stream).connect(audioCtx.destination);

    // 3. Connect to the local server
    ws = new WebSocket(SERVER_WS);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = () => reject(new Error(serverDownMessage()));
    });
    ws.onmessage = (event) => handleMessage(JSON.parse(event.data));
    ws.onclose = () => {
      if (recorder) stop('Server disconnected.');
    };

    // 4. Send audio in small chunks (every 250 ms)
    recorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0 && ws?.readyState === WebSocket.OPEN) ws.send(event.data);
    };
    recorder.start(250);

    toggleBtn.textContent = 'Stop listening';
    toggleBtn.classList.add('active');
    setListeningControls(true);
    setStatus(`Listening to: ${tab.title}`);
  } catch (err) {
    console.error(err);
    cleanup();
    setStatus(friendlyError(err), true);
  }
}

function stop(message = 'Stopped.') {
  cleanup();
  setStatus(message);
}

function cleanup() {
  if (recorder && recorder.state !== 'inactive') recorder.stop();
  recorder = null;

  stream?.getTracks().forEach((track) => track.stop());
  stream = null;

  audioCtx?.close();
  audioCtx = null;

  if (ws) {
    ws.onclose = null;
    ws.close();
    ws = null;
  }

  toggleBtn.textContent = 'Start listening';
  toggleBtn.classList.remove('active');
  setListeningControls(false);
}

// ---------- Messages from the server ----------

function handleMessage(msg) {
  switch (msg.type) {
    case 'status':
      showServerStatus(msg);
      break;

    case 'answer_start':
      startAnswer(msg.id, msg.question);
      break;

    case 'answer_delta': {
      const card = answerCards.get(msg.id);
      if (!card) break;
      card.raw += msg.text;
      card.body.innerHTML = renderMarkdown(card.raw);
      break;
    }

    case 'skipped': {
      answersEl.querySelector('.empty')?.remove();
      const note = document.createElement('p');
      note.className = 'skipped';
      note.textContent = `Skipped (not a question): "${msg.question}"`;
      answersEl.prepend(note);
      break;
    }

    case 'answer_end':
      answerCards.get(msg.id)?.el.classList.remove('streaming');
      break;

    case 'error':
      setInfo(msg.message, true);
      break;
  }
}

function showServerStatus({ answers, knowledgeFiles = [], docs }) {
  if (!answers) {
    setInfo('No ANTHROPIC_API_KEY in server/.env: no suggested answers.', true);
  } else if (!knowledgeFiles.length) {
    setInfo("No files in the knowledge folder: answers won't use your experience.", true);
  } else {
    setInfo(`Knowledge loaded: ${knowledgeFiles.join(', ')}`);
  }
  if (docs) showDocsStatus(docs);
}

// ---------- Company docs ----------

docsForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const url = docsUrl.value.trim();
  if (!url) return;

  docsLoadBtn.disabled = true;
  docsLoadBtn.textContent = 'Loading…';
  setDocsStatus('Reading docs… this can take up to a minute.');

  try {
    const res = await fetch(`${SERVER_HTTP}/docs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not load docs.');
    showDocsStatus(data);
    docsUrl.value = '';
  } catch (err) {
    setDocsStatus(err instanceof TypeError ? serverDownMessage() : err.message, 'error');
  } finally {
    docsLoadBtn.disabled = false;
    docsLoadBtn.textContent = 'Load';
  }
});

docsClearBtn.addEventListener('click', async () => {
  try {
    const res = await fetch(`${SERVER_HTTP}/docs`, { method: 'DELETE' });
    showDocsStatus(await res.json());
  } catch {
    setDocsStatus(serverDownMessage(), 'error');
  }
});

function showDocsStatus(docs) {
  if (!docs?.loaded) {
    setDocsStatus('No docs loaded.');
    docsClearBtn.hidden = true;
    return;
  }
  const host = new URL(docs.url).host;
  const via = docs.source === 'crawl' ? '' : ` via ${docs.source}`;
  setDocsStatus(`✓ ${host}: ${docs.pages} pages${via}`, 'ok');
  docsClearBtn.hidden = false;
}

function setDocsStatus(text, kind = '') {
  docsStatusEl.textContent = text;
  docsStatusEl.className = kind;
}

// Show what's loaded when the panel opens
fetch(`${SERVER_HTTP}/docs`)
  .then((res) => res.json())
  .then(showDocsStatus)
  .catch(() => setDocsStatus('Server not running: start it to load docs.', 'error'));

// ---------- Suggested answers ----------

function startAnswer(id, question) {
  answersEl.querySelector('.empty')?.remove();

  const el = document.createElement('div');
  el.className = 'answer streaming';

  const asked = document.createElement('p');
  asked.className = 'asked';
  asked.textContent = `Heard: "${question}"`;

  const body = document.createElement('div');
  el.append(asked, body);
  answersEl.prepend(el); // newest on top

  answerCards.set(id, { el, body, raw: '' });
  window.scrollTo(0, 0);
}

// Tiny markdown renderer: **bold**, "- " bullets, paragraphs.
function renderMarkdown(text) {
  const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inline = (s) => escape(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

  let html = '';
  let inList = false;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const bullet = line.match(/^[-•*]\s+(.*)/);
    if (bullet) {
      if (!inList) {
        html += '<ul>';
        inList = true;
      }
      html += `<li>${inline(bullet[1])}</li>`;
    } else {
      if (inList) {
        html += '</ul>';
        inList = false;
      }
      html += `<p>${inline(line)}</p>`;
    }
  }
  if (inList) html += '</ul>';
  return html;
}

// ---------- Helpers ----------

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle('error', isError);
}

function setInfo(text, isError = false) {
  infoEl.textContent = text;
  infoEl.classList.toggle('error', isError);
}

function serverDownMessage() {
  return "Can't reach the local server. Is it running? (npm start in the server folder)";
}

function friendlyError(err) {
  const msg = err?.message || String(err);
  if (msg.includes('invoked') || msg.includes('activeTab')) {
    return 'Click the Call Copilot icon while on the call tab, then press Start.';
  }
  if (msg.includes('active stream')) {
    return 'This tab is already being captured. Reload the side panel and try again.';
  }
  return msg;
}
