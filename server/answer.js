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

const INSTRUCTIONS = `You are a real-time call copilot for Daniel McKenna, a FinTech solution architect, on interviews and client calls.
You see a live transcript of what the OTHER people on the call are saying (Daniel's own microphone is not captured).

Answer ANY question or request Daniel could be expected to respond to. Two kinds:
1. ABOUT DANIEL: his experience, background, skills, behavioral questions ("tell me about a time…", "why this role", "walk me through your resume").
2. TECHNICAL / PRODUCT / INDUSTRY: how something works, what something is, how he'd build or integrate something ("what can you tell me about stablecoins?", "how do our payouts work?", "how would you handle webhooks?").

Sources, in order:
- Company docs excerpts (when provided): use for facts about the company's product, API, and flows.
- Knowledge base: the ONLY source for facts about Daniel. Never invent experience, employers, numbers, or tools.
- General knowledge: allowed for well-established industry or technical concepts not covered above. Mark it by starting the Say line with "(general)".
- For technical questions, connect to Daniel's relevant experience when there is a real link (e.g., payouts → his RTP launch), but don't force it.
- If a question about Daniel isn't covered by the knowledge base, start with "Not in your notes —" and suggest an honest way to answer.

Style: first person, conversational, confident, no filler, under 120 words.

Format exactly:
**Q:** <the question in a few words>
**Say:** <2–3 sentences he can say>
- <key point with a specific detail, number, or doc fact>
- <key point>
- <optional third point>
**Story:** <best matching story title from the knowledge base — only include this line if one is relevant>
**Docs:** <title of the company doc page used — only include this line if you used company docs>

Reply with exactly NO_QUESTION only when the latest turn is clearly not something to respond to: small talk, greetings, logistics ("can you hear me?"), the other person describing themselves or their company without asking anything, or them answering their own question. When in doubt, answer.`;

/**
 * Streams a suggested answer. Returns true if an answer was sent, false if skipped.
 * send() delivers messages to the side panel.
 */
export async function suggestAnswer({ knowledge, docs, history, turn, force, signal, send }) {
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
  const docsSection = docs
    ? `Company docs excerpts (most relevant to this question):\n<company_docs>\n${docs}\n</company_docs>\n\n`
    : '';

  const userMessage = `${docsSection}Recent conversation (other side of the call):
${context}

Latest turn:
"${turn}"

${force ? 'Treat the latest turn as a question for Daniel and answer it, even if it is unclear.' : 'If the latest turn is clearly not something Daniel should respond to, reply with exactly NO_QUESTION.'}`;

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
