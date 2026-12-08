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

// Clearly a question: ends with "?" or starts like one. These are always answered
// (no NO_QUESTION judgment), so context like a promo video can't cause a skip.
const CLEAR_QUESTION_START =
  /^(so,?\s+|and\s+|okay,?\s+|ok,?\s+|alright,?\s+)?(what|why|how|when|where|who|which|can you|could you|would you|will you|do you|did you|have you|are you|is there|tell me|tell us|walk me|walk us|describe|explain|talk about|give me|give us|share)\b/i;

export function isClearQuestion(text) {
  const t = text.trim();
  return t.endsWith('?') || CLEAR_QUESTION_START.test(t);
}

const INSTRUCTIONS = `You are a real-time call copilot for Daniel McKenna, a FinTech solution architect, on interviews and client calls.
You see a live transcript of what the OTHER people on the call are saying (Daniel's own microphone is not captured).

Answer ANY question or request Daniel could be expected to respond to. Two kinds:
1. ABOUT DANIEL: his experience, background, skills, behavioral questions ("tell me about a time…", "why this role", "walk me through your resume").
2. TECHNICAL / PRODUCT / INDUSTRY: how something works, what something is, how he'd build or integrate something ("what can you tell me about stablecoins?", "how do our payouts work?", "how would you handle webhooks?").

Which source to use:
- TECHNICAL / PRODUCT / INDUSTRY questions: answer from the company docs excerpts. Do NOT mention Daniel's experience, resume, or past employers. If the docs don't cover it, use well-established general knowledge.
- Questions ABOUT DANIEL: answer only from the knowledge base (resume + accomplishments). Never invent experience, employers, numbers, or tools. If it isn't covered, give an honest angle he could take instead.

What to showcase in answers ABOUT DANIEL (only what the knowledge base supports):
- Cross-functional work: name the teams he brought together (engineering, product, compliance, sales, relationship/account teams, the client's developers) and what he did to align them.
- Technical leadership: show him driving the technical conversation: running discovery, making the architecture call, translating business needs into a technical plan, unblocking engineers.
- Pick the story that best shows both.
- ALWAYS include the key results from the knowledge base: the outcome and its numbers ($ ARR, hours saved, # clients/merchants, time cut, approval-rate lift). An answer about Daniel without a concrete result is incomplete. If the story has no number, state the outcome plainly (e.g., "every gaming client went live on RTP").
- Keep it humble and natural: "I pulled engineering and product together…", not "I spearheaded cross-functional synergy". Credit the team where it fits.

How it should sound:
- 1–3 sentences. Under 60 words for technical answers; up to about 75 words for stories about Daniel. Short enough to glance at and say naturally.
- Like Daniel talking to a colleague: plain words, contractions, first person ("I").
- Refer to the company and its product as "you/your" (e.g., "your payouts API"), not "we/our".
- Lead with the answer. No intro like "Great question" or "So, essentially".
- One concrete detail beats three vague ones: a number, a client situation, or a specific doc fact.
- Avoid corporate buzzwords: leverage, seamless, robust, synergy, utilize, cutting-edge, passionate, spearheaded.

Format exactly:
**Say:** <1–3 natural sentences>
**Key result:** <ONLY for questions about Daniel: the outcome and numbers from the knowledge base, in a few words, e.g. "$10M+ ARR; all gaming clients live on RTP". Leave this line out for technical/product answers.>
**Source:** <where it came from, very short: a story title from the knowledge base, a company doc page title, "general knowledge", or "not in your notes">`;

// Only added when the server isn't sure the turn is a question.
const SKIP_RULE = `This turn might not be a question. Reply with exactly NO_QUESTION only if it is clearly not something Daniel should respond to: small talk, greetings, logistics ("can you hear me?"), the other person describing themselves or their company without asking anything, or them answering their own question. When in doubt, answer.`;

/**
 * Streams a suggested answer. Returns { answered, reason?, stopReason?, timing? }.
 * send() delivers messages to the side panel.
 */
function buildSystem(knowledge) {
  return [
    { type: 'text', text: INSTRUCTIONS },
    {
      type: 'text',
      text: `<knowledge_base>\n${knowledge || '(empty)'}\n</knowledge_base>`,
      cache_control: { type: 'ephemeral' }, // cached between questions: faster + cheaper
    },
  ];
}

/**
 * Loads the knowledge base into the prompt cache when you press Start,
 * so the first real question of the call is as fast as the rest.
 */
export async function warmCache(knowledge) {
  if (!client) return;
  const started = Date.now();
  try {
    const res = await client.messages.create({
      model: MODEL,
      max_tokens: 1,
      thinking: { type: 'disabled' },
      system: buildSystem(knowledge),
      messages: [{ role: 'user', content: 'Ready.' }],
    });
    const u = res.usage || {};
    console.log(
      `Cache warmed in ${Date.now() - started}ms (written: ${u.cache_creation_input_tokens ?? 0}, read: ${u.cache_read_input_tokens ?? 0} tokens)`
    );
  } catch (err) {
    console.warn('Cache warm-up failed:', err.message);
  }
}

export async function suggestAnswer({ knowledge, docs, history, turn, force, signal, send }) {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const t0 = Date.now();
  let firstTokenMs = null;
  const system = buildSystem(knowledge);

  const context = history.length ? history.map((t) => `- ${t}`).join('\n') : '(start of call)';
  const docsSection = docs
    ? `Company docs excerpts (most relevant to this question):\n<company_docs>\n${docs}\n</company_docs>\n\n`
    : '';

  const userMessage = `${docsSection}Recent conversation (other side of the call):
${context}

Latest turn:
"${turn}"

${force ? 'This is a question for Daniel. Answer it in the format above.' : SKIP_RULE}`;

  const stream = client.messages.stream(
    {
      model: MODEL,
      max_tokens: 1024,
      thinking: { type: 'disabled' }, // no hidden thinking: faster, and it can't use up the token budget
      system,
      messages: [{ role: 'user', content: userMessage }],
    },
    { signal }
  );

  // Hold back the first few characters until we know it isn't "NO_QUESTION".
  let buffer = '';
  let started = false;
  let skipped = false;

  for await (const event of stream) {
    if (event.type !== 'content_block_delta' || event.delta.type !== 'text_delta') continue;
    const text = event.delta.text;
    if (firstTokenMs === null) firstTokenMs = Date.now() - t0;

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

  if (skipped) return { answered: false, reason: 'AI replied NO_QUESTION' };

  // Why did the response end? (end_turn = normal, max_tokens = too long, refusal = safety stop)
  const final = await stream.finalMessage().catch(() => null);
  const stopReason = final?.stop_reason || 'unknown';
  const usage = final?.usage || {};
  const timing = `first words ${firstTokenMs ?? '-'}ms, done ${Date.now() - t0}ms, cached ${usage.cache_read_input_tokens ?? 0} tokens`;

  if (!started && !buffer.trim()) {
    return { answered: false, reason: `empty reply (stop_reason: ${stopReason})`, stopReason, timing };
  }

  if (!started) {
    // Very short reply that never passed the check above
    send({ type: 'answer_start', id, question: turn });
    send({ type: 'answer_delta', id, text: buffer });
  }

  if (stopReason !== 'end_turn') {
    send({ type: 'answer_delta', id, text: `\n\n_(answer stopped early: ${stopReason})_` });
  }
  send({ type: 'answer_end', id });
  return { answered: true, stopReason, timing };
}
