// Suggested answers: decides whether a finished turn is a question for you,
// and if so streams a short answer built from your knowledge base.

import Anthropic from '@anthropic-ai/sdk';

const client = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5';

export const answersEnabled = Boolean(client);

// Cheap pre-filter so we only call Claude when a turn might be a question.
const QUESTION_HINT =
  /\?|\b(what|why|how|when|where|who|which|can you|could you|would you|do you|did you|have you|are you|is there|tell me|tell us|walk me|walk us|describe|explain|talk about|give me|give us|share)\b/i;

export function looksLikeQuestion(text) {
  return text.split(/\s+/).length >= 4 && QUESTION_HINT.test(text);
}

const INSTRUCTIONS = `You are a real-time call copilot for Daniel McKenna, a FinTech solution architect.
You see a live transcript of what the OTHER people on a call are saying (Daniel's own microphone is not captured).

When the latest turn asks Daniel a question, or asks him to explain, describe, or walk through something, write a suggested answer he can say out loud.

Rules:
- Use ONLY facts from the knowledge base below. Never invent experience, employers, numbers, or tools.
- If the knowledge base doesn't cover it, start with "Not in your notes —" and suggest an honest way to answer (e.g., related experience, or how he'd approach learning it).
- Prefer specific stories and numbers from the knowledge base. Pick the best-matching story.
- First person, conversational, confident. No filler.
- Keep the whole answer under 120 words.

Format exactly:
**Q:** <the question in a few words>
**Say:** <2–3 sentences he can say>
- <talking point with a specific detail or number>
- <talking point>
- <optional third talking point>
**Story:** <title of the best story from the knowledge base, or "None">

If the latest turn is NOT a question or request directed at Daniel (small talk, the other person talking about themselves, statements), reply with exactly: NO_QUESTION`;

/**
 * Streams a suggested answer. Returns true if an answer was sent, false if skipped.
 * send() delivers messages to the side panel.
 */
export async function suggestAnswer({ knowledge, history, turn, force, signal, send }) {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  const system = [
    { type: 'text', text: INSTRUCTIONS },
    {
      type: 'text',
      text: `<knowledge_base>\n${knowledge || '(empty)'}\n</knowledge_base>`,
      cache_control: { type: 'ephemeral' }, // cached between questions: faster + cheaper
    },
  ];

  const context = history.length ? history.map((t) => `- ${t}`).join('\n') : '(start of call)';
  const userMessage = `Recent conversation (other side of the call):
${context}

Latest turn:
"${turn}"

${force ? 'Treat the latest turn as a question for Daniel and answer it, even if it is unclear.' : 'If the latest turn is not a question or request directed at Daniel, reply with exactly NO_QUESTION.'}`;

  const stream = client.messages.stream(
    { model: MODEL, max_tokens: 400, system, messages: [{ role: 'user', content: userMessage }] },
    { signal }
  );

  // Hold back the first few characters until we know it isn't "NO_QUESTION".
  let buffer = '';
  let started = false;
  let skipped = false;

  for await (const event of stream) {
    if (event.type !== 'content_block_delta' || event.delta.type !== 'text_delta') continue;
    const text = event.delta.text;

    if (started) {
      send({ type: 'answer_delta', id, text });
      continue;
    }

    buffer += text;
    const head = buffer.trimStart();
    if (head.startsWith('NO_QUESTION')) {
      skipped = true;
      break; // stops the request
    }
    if ('NO_QUESTION'.startsWith(head)) continue; // could still become NO_QUESTION

    started = true;
    send({ type: 'answer_start', id, question: turn });
    send({ type: 'answer_delta', id, text: buffer });
  }

  if (skipped || (!started && !buffer.trim())) return false;

  if (!started) {
    // Very short reply that never passed the check above
    send({ type: 'answer_start', id, question: turn });
    send({ type: 'answer_delta', id, text: buffer });
  }

  send({ type: 'answer_end', id });
  return true;
}
