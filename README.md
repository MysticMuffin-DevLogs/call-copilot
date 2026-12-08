# Call Copilot

A Chrome extension that listens to a call tab (Google Meet, Zoom web, Teams web) and suggests answers to questions using my resume, my accomplishments, and the company's dev docs.

**New here?** Open [`setup-guide.html`](setup-guide.html) in your browser for a step-by-step Windows/Mac setup walkthrough.

## How it works

```
Call tab audio → Chrome extension (side panel) → local Node server → Deepgram (speech-to-text)
                                                        │
                                       turn ends + looks like a question
                                                        ↓
        Claude + knowledge base (resume, accomplishments) + matching company doc excerpts
                                                        ↓
                                side panel ← suggested answers
```

- **API keys** live only in `server/.env` on this computer, never in the extension.
- **Knowledge base:** every `.md` / `.txt` file in `knowledge/` is loaded each time you press Start. It's git-ignored so personal info stays off GitHub.
- **Question detection:** when the other person finishes a turn, a quick filter checks for question words. Only then is Claude called; it replies `NO_QUESTION` if it wasn't really a question for you.
- **Company docs:** paste a docs URL in the side panel. The server tries `/llms-full.txt`, then `/llms.txt`, then crawls up to 60 pages under that URL. Pages are split into chunks, and the best-matching chunks for each question are found with BM25 keyword search. Docs are saved to `server/docs-cache.json` so they survive a restart.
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
3. On the call tab, click the **Call Copilot** icon.
4. Optional: paste the company's docs URL under **Company docs** and click **Load**.
5. Click **Start listening**.
6. Suggested answers appear automatically. If one is missed, click **Answer last question**.

## Roadmap

- [x] Step 1 — Knowledge base (`accomplishments.md`, resume)
- [x] Step 2 — Tab audio capture + live transcript
- [x] Step 3 — Question detection + suggested answers from the knowledge base
- [x] Step 4 — Company dev-docs URL crawler + search
- [ ] Step 5 — Polish: answer history, hotkey, pre-call summary, cost controls
