#!/usr/bin/env node
// LEGACY: merged the first research batch (research/questions.json). The current bank is built by tools/build-bank.py; do not re-run this on app/data/questions.json.
// Usage: node app/tools/merge-data.mjs [path/to/extra-questions.json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataFile = path.join(here, '..', 'data', 'questions.json');
const extraFile = process.argv[2] || path.join(here, '..', '..', 'research', 'questions.json');
const LANGS = ['ja', 'en', 'id'];

function valid(q) {
  const errs = [];
  if (!q || typeof q !== 'object') return ['not an object'];
  if (!q.id || typeof q.id !== 'string') errs.push('id');
  if (!q.topic) errs.push('topic');
  if (typeof q.answer !== 'boolean') errs.push('answer must be boolean');
  for (const f of ['text', 'explanation'])
    for (const l of LANGS) if (!q[f] || typeof q[f][l] !== 'string' || !q[f][l].trim()) errs.push(`${f}.${l}`);
  return errs;
}

const base = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
if (!fs.existsSync(extraFile)) { console.error('No extra file at', extraFile); process.exit(1); }
const extra = JSON.parse(fs.readFileSync(extraFile, 'utf8'));
const byId = new Map(base.map((q) => [q.id, q]));
let added = 0, rejected = 0;
for (const q of extra) {
  const e = valid(q);
  if (e.length) { rejected++; console.warn(`reject ${q?.id ?? '?'}: ${e.join(', ')}`); continue; }
  if (!byId.has(q.id)) added++;
  byId.set(q.id, q);
}
fs.writeFileSync(dataFile, JSON.stringify([...byId.values()], null, 1) + '\n');
console.log(`merged: +${added} new, ${rejected} rejected, total ${byId.size}`);

// Guide: copy only if it matches the shape the app renders ({sections:[{title:{..},items:{ja:[],en:[],id:[]}}]}).
const guideSrc = path.join(path.dirname(extraFile), 'exam-guide.json');
if (fs.existsSync(guideSrc)) {
  try {
    const g = JSON.parse(fs.readFileSync(guideSrc, 'utf8'));
    const ok = Array.isArray(g.sections) && g.sections.every((s) => s.title && (s.body || s.items));
    if (ok) { fs.writeFileSync(path.join(here, '..', 'data', 'exam-guide.json'), JSON.stringify(g, null, 1) + '\n'); console.log('guide copied'); }
    else console.warn('exam-guide.json does not match the app shape; skipped');
  } catch (e) { console.warn('guide skipped:', e.message); }
}
