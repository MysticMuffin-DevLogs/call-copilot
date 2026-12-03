// Call Copilot — side panel
// Captures the current tab's audio, streams it to the local server,
// shows the live transcript, and shows suggested answers to questions.

const SERVER_URL = 'ws://localhost:3001/listen';

const toggleBtn = document.getElementById('toggle');
const clearBtn = document.getElementById('clear');
const askBtn = document.getElementById('ask');
const statusEl = document.getElementById('status');
const infoEl = document.getElementById('info');
const answersEl = document.getElementById('answers');
const transcriptEl = document.getElementById('transcript');
const interimEl = document.getElementById('interim');

let ws = null;
let stream = null;
let recorder = null;
let audioCtx = null;
let currentLine = null; // the transcript paragraph we're adding final text to
const answerCards = new Map(); // answer id → { el, body, raw }

toggleBtn.addEventListener('click', () => (recorder ? stop() : start()));
askBtn.addEventListener('click', () => {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'ask' }));
});
clearBtn.addEventListener('click', () => {
  transcriptEl.innerHTML = '';
  interimEl.textContent = '';
  answersEl.innerHTML = '<p class="empty">Answers appear here when someone asks you a question.</p>';
  answerCards.clear();
  currentLine = null;
});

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
    ws = new WebSocket(SERVER_URL);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = () =>
        reject(new Error("Can't reach the local server. Is it running? (npm start in the server folder)"));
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
    askBtn.disabled = false;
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

  interimEl.textContent = '';
  currentLine = null;
  toggleBtn.textContent = 'Start listening';
  toggleBtn.classList.remove('active');
  askBtn.disabled = true;
}

// ---------- Messages from the server ----------

function handleMessage(msg) {
  switch (msg.type) {
    case 'status':
      showServerStatus(msg);
      break;

    case 'transcript':
      if (msg.isFinal) {
        addFinalText(msg.text, msg.speaker);
        interimEl.textContent = '';
        if (msg.speechFinal) currentLine = null; // speaker paused: start a new paragraph next time
      } else {
        interimEl.textContent = msg.text;
      }
      break;

    case 'utterance_end':
      currentLine = null;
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

    case 'answer_end':
      answerCards.get(msg.id)?.el.classList.remove('streaming');
      break;

    case 'error':
      setInfo(msg.message, true);
      break;
  }
}

function showServerStatus({ answers, knowledgeFiles = [] }) {
  if (!answers) {
    setInfo('No ANTHROPIC_API_KEY in server/.env: transcript only.', true);
  } else if (!knowledgeFiles.length) {
    setInfo('No files in the knowledge folder: answers won\'t use your experience.', true);
  } else {
    setInfo(`Knowledge loaded: ${knowledgeFiles.join(', ')}`);
  }
}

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
  const escape = (s) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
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

// ---------- Transcript ----------

function addFinalText(text, speaker) {
  if (!currentLine || currentLine.dataset.speaker !== String(speaker)) {
    currentLine = document.createElement('p');
    currentLine.className = 'line';
    currentLine.dataset.speaker = String(speaker);

    const label = document.createElement('span');
    label.className = 'speaker';
    label.textContent = speaker === null ? 'Speaker' : `Speaker ${speaker + 1}`;

    const body = document.createElement('span');
    body.className = 'text';

    currentLine.append(label, body);
    transcriptEl.append(currentLine);
  }

  const body = currentLine.querySelector('.text');
  body.textContent = body.textContent ? `${body.textContent} ${text}` : text;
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
