# Call Copilot

A Chrome extension that listens to a call tab (Google Meet, Zoom web, Teams web), transcribes it live, and (step 3) suggests answers from my resume, accomplishments, and a company's dev docs.

## How it works

```
Call tab audio → Chrome extension (side panel) → local Node server → Deepgram (speech-to-text)
                                                        ↓
                         side panel ← live transcript ←─┘
```

API keys live only in `server/.env` on this computer — never in the extension.

## Setup

1. **Install server dependencies**
   ```
   cd server
   npm install
   ```
2. **Add your keys:** copy `server/.env.example` to `server/.env` and paste your Deepgram key after `DEEPGRAM_API_KEY=`.
3. **Start the server**
   ```
   npm start
   ```
   You should see `Call Copilot server running on http://localhost:3001`.
4. **Load the extension in Chrome**
   - Go to `chrome://extensions`
   - Turn on **Developer mode** (top right)
   - Click **Load unpacked** and select the `extension` folder
   - Pin **Call Copilot** to the toolbar (puzzle-piece icon → pin)

## Use

1. Start the server (`npm start` in `server`).
2. Join the call **in Chrome** (not the desktop Zoom/Teams app).
3. On the call tab, click the **Call Copilot** icon — the side panel opens.
4. Click **Start listening**.

## Roadmap

- [x] Step 1 — Knowledge base (`accomplishments.md`, resume)
- [x] Step 2 — Tab audio capture + live transcript
- [ ] Step 3 — Question detection + suggested answers (Claude API) from resume and accomplishments
- [ ] Step 4 — Company dev-docs URL crawler
- [ ] Step 5 — Polish: answer history, hotkey, cost controls
# call-copilot
