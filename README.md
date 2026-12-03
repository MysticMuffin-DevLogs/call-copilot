# Call Copilot

A Chrome extension that listens to a call tab (Google Meet, Zoom web, Teams web), transcribes it live, and suggests answers to questions using my resume and accomplishments.

## How it works

```
Call tab audio → Chrome extension (side panel) → local Node server → Deepgram (speech-to-text)
                                                        │
                                       turn ends + looks like a question
                                                        ↓
                         Claude + knowledge base (resume, accomplishments)
                                                        ↓
                    side panel ← live transcript + suggested answers
```

- **API keys** live only in `server/.env` on this computer, never in the extension.
- **Knowledge base:** every `.md` / `.txt` file in `knowledge/` is loaded each time you press Start. It's git-ignored so personal info stays off GitHub.
- **Question detection:** when the other person finishes a turn, a quick filter checks for question words. Only then is Claude called; it replies `NO_QUESTION` if it wasn't really a question for you.
- **Prompt caching** keeps the knowledge base cached between questions, so answers are faster and cheaper.

## Setup

1. **Install server dependencies**
   ```
   cd server
   npm install
   ```
2. **Add your keys:** copy `server/.env.example` to `server/.env` and fill in `DEEPGRAM_API_KEY` and `ANTHROPIC_API_KEY`.
3. **Add your knowledge:** put `accomplishments.md` and your resume (`.txt` or `.md`) in a `knowledge/` folder at the project root.
4. **Start the server**
   ```
   npm start
   ```
5. **Load the extension in Chrome**
   - Go to `chrome://extensions`, turn on **Developer mode**
   - **Load unpacked** → select the `extension` folder
   - Pin **Call Copilot** to the toolbar

## Use

1. Start the server (`npm start` in `server`).
2. Join the call **in Chrome** (not the desktop Zoom/Teams app).
3. On the call tab, click the **Call Copilot** icon, then **Start listening**.
4. Suggested answers appear automatically. If one is missed, click **Answer last question**.

## Roadmap

- [x] Step 1 — Knowledge base (`accomplishments.md`, resume)
- [x] Step 2 — Tab audio capture + live transcript
- [x] Step 3 — Question detection + suggested answers from the knowledge base
- [ ] Step 4 — Company dev-docs URL crawler
- [ ] Step 5 — Polish: answer history, hotkey, pre-call summary, cost controls
