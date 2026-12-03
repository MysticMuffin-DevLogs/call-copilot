// Loads your knowledge base: every .md and .txt file in the knowledge folder
// (accomplishments.md, your resume, etc.). Re-read each time you start
// listening, so edits take effect without restarting the server.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const KNOWLEDGE_DIR = path.resolve(here, process.env.KNOWLEDGE_DIR || '../knowledge');

export function loadKnowledge() {
  if (!fs.existsSync(KNOWLEDGE_DIR)) {
    console.warn(`Knowledge folder not found: ${KNOWLEDGE_DIR}`);
    return { text: '', files: [] };
  }

  const files = fs
    .readdirSync(KNOWLEDGE_DIR)
    .filter((name) => /\.(md|txt)$/i.test(name))
    .sort();

  const text = files
    .map((name) => {
      const content = fs.readFileSync(path.join(KNOWLEDGE_DIR, name), 'utf8');
      return `<document name="${name}">\n${content}\n</document>`;
    })
    .join('\n\n');

  console.log(`Loaded knowledge: ${files.join(', ') || '(no files)'}`);
  return { text, files };
}
