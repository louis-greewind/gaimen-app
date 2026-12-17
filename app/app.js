import { T, LANGS } from './i18n.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('gk_' + k)) ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem('gk_' + k, JSON.stringify(v)); }
};
const browserLang = () => { const l = (navigator.language || 'en').slice(0, 2); return ['ja', 'en', 'id'].includes(l) ? l : 'en'; };

let Q = [], GUIDE = null, SRC = [];
const S = Object.assign({ ui: browserLang(), lang: 'ja', count: 50, minutes: 30, pass: 90, theme: 'auto' }, store.get('settings', {}));
let hist = store.get('history', []);
let marks = store.get('marks', []);
let wrong = store.get('wrong', []);
let run = null; // current test session
let timerId = null;

const t = () => T[S.ui];
const saveS = () => { store.set('settings', S); document.documentElement.dataset.theme = S.theme === 'auto' ? '' : S.theme; document.documentElement.lang = S.ui; };
const byId = (id) => Q.find((q) => q.id === id);
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (obj, lang) => (obj && (obj[lang] || obj.en || obj.ja)) || '';
// Mock exam: proportional per topic (so every topic appears), remainder filled at random.
function examPick(n) {
  n = Math.min(n, Q.length);
  const by = {}; Q.forEach((q) => (by[q.topic] ??= []).push(q.id));
  const out = [], rest = [];
  for (const k in by) { const a = shuffle(by[k]), take = Math.floor((a.length / Q.length) * n); out.push(...a.slice(0, take)); rest.push(...a.slice(take)); }
  out.push(...shuffle(rest).slice(0, n - out.length));
  return shuffle(out);
}
const pageRef = (q) => {
  const r = q.ref;
  if (!r) return q.page ? `<div class="mut" style="font-size:.8rem">${esc(t().book)} p.${q.page}</div>` : '';
  return `<blockquote class="bq"><span lang="en">“${esc(r.quote)}”</span><cite>${esc(t().book)} · ${esc(r.section)} · p.${r.page}</cite></blockquote>`;
};
const topics = () => [...new Set(Q.map((q) => q.topic))];
const topicName = (k) => t().topics[k] || k;

async function load() {
  const j = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u); return r.json(); });
  Q = await j('data/questions.json');
  GUIDE = await j('data/exam-guide.json').catch(() => null);
  SRC = await j('data/sources.json').catch(() => []);
}

/* ---------- shared UI ---------- */
function langSwitch(cur, attr) {
  return `<div class="lang" role="group" aria-label="${esc(t().qLang)}">${LANGS.map(([c, n]) =>
    `<button type="button" ${attr}="${c}" aria-pressed="${c === cur}" lang="${c}">${n}</button>`).join('')}</div>`;
}
function header(title, back = true) {
  return `<div class="row sp">${back ? `<button class="btn" data-go="home" aria-label="${esc(t().home)}">←</button>` : '<span></span>'}
    <h1>${esc(title)}</h1><span></span></div>`;
}
let player = null;
const stopAudio = () => { if (player) { player.pause(); player = null; document.querySelectorAll('[data-play].playing').forEach((b) => b.classList.remove('playing')); } };
const playBtn = (q, k) => (S.lang === 'en' ? `<button class="btn spk" data-play="${q.id}_${k}" aria-label="Listen">🔊</button>` : '');
const render = (html) => { stopAudio(); $('#app').innerHTML = html; window.scrollTo(0, 0); };

/* ---------- screens ---------- */
function home() {
  const p = t();
  const wc = wrong.filter(byId).length, mc = marks.filter(byId).length;
  render(`
    <div class="row sp"><div><h1>${esc(p.title)}</h1><div class="mut">${esc(p.sub)}</div></div>
      <div class="lang" role="group" aria-label="${esc(p.uiLang)}">${LANGS.map(([c, n]) => `<button data-ui="${c}" aria-pressed="${c === S.ui}">${c.toUpperCase()}</button>`).join('')}</div></div>
    <div class="card">
      <button class="btn pri block" data-act="exam">${esc(p.exam)}<small>${esc(p.examD(Math.min(S.count, Q.length), S.minutes, S.pass))}</small></button>
      <button class="btn block" data-go="topics">${esc(p.practice)}<small>${esc(p.practiceD)}</small></button>
      <button class="btn block" data-act="review" ${wc ? '' : 'disabled'}>${esc(p.review)}<small>${esc(p.reviewD(wc))}</small></button>
      <button class="btn block" data-act="marks" ${mc ? '' : 'disabled'}>${esc(p.marks)}<small>${esc(p.marksD(mc))}</small></button>
      <button class="btn block" data-go="guide">${esc(p.guide)}<small>${esc(p.guideD)}</small></button>
    </div>
    <div class="row"><button class="btn" data-go="history">${esc(p.history)}</button>
      <button class="btn" data-go="settings">${esc(p.settings)}</button>
      <button class="btn" data-go="about">${esc(p.about)}</button></div>
    <p class="mut" style="font-size:.85rem">${Q.length} Q</p>`);
}

function topicPicker() {
  const p = t();
  render(`${header(p.practice)}<div class="card">
    <button class="btn pri block" data-act="practice" data-topic="">${esc(p.all)} <small>${Q.length}</small></button>
    ${topics().map((k) => `<button class="btn block" data-act="practice" data-topic="${esc(k)}">${esc(topicName(k))}<small>${Q.filter((q) => q.topic === k).length}</small></button>`).join('')}</div>`);
}

function startRun(mode, list) {
  if (!list.length) return;
  run = { mode, list, i: 0, ans: {}, start: Date.now(), deadline: mode === 'exam' ? Date.now() + S.minutes * 60000 : null };
  question();
  clearInterval(timerId);
  if (run.deadline) timerId = setInterval(tick, 1000);
}

function tick() {
  if (!run || !run.deadline) { clearInterval(timerId); return; }
  const left = Math.max(0, run.deadline - Date.now());
  const el = $('#timer');
  if (el) { el.textContent = fmt(left); el.classList.toggle('low', left < 60000); }
  if (left <= 0) { clearInterval(timerId); alert(t().timeUp); finish(); }
}
const fmt = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function question() {
  const p = t(), q = byId(run.list[run.i]), a = run.ans[q.id];
  const instant = run.mode !== 'exam', shown = instant && a !== undefined;
  const lang = S.lang;
  const cls = (v) => {
    if (shown) return v === q.answer ? 'right' : (a === v ? 'wrong' : '');
    return a === v ? 'sel' : '';
  };
  const last = run.i === run.list.length - 1;
  render(`
    <div class="qtop">
      <div class="row sp"><button class="btn" data-act="quit">${esc(p.quit)}</button>
        <span>${esc(p.question)} ${run.i + 1} ${esc(p.of)} ${run.list.length}</span>
        ${run.deadline ? `<span class="timer" id="timer">${fmt(Math.max(0, run.deadline - Date.now()))}</span>` : '<span></span>'}</div>
      <div class="bar" style="margin:8px 0"><i style="width:${(run.i / run.list.length) * 100}%"></i></div>
      <div class="row sp">${langSwitch(lang, 'data-qlang')}
        <button class="btn" data-act="mark" aria-pressed="${marks.includes(q.id)}">${marks.includes(q.id) ? '★' : '☆'} <span class="mut">${esc(marks.includes(q.id) ? p.bookmarked : p.bookmark)}</span></button></div>
      <div class="ox">
        <button class="o ${cls(true)}" data-ans="1" ${shown ? 'disabled' : ''} aria-label="○ ${esc(p.true_)}">○</button>
        <button class="x ${cls(false)}" data-ans="0" ${shown ? 'disabled' : ''} aria-label="× ${esc(p.false_)}">×</button></div>
      <div class="nav"><button class="btn" data-act="prev" ${run.i === 0 ? 'disabled' : ''}>← ${esc(p.prev)}</button>
        <button class="btn pri" data-act="${last ? 'finish' : 'next'}">${esc(last ? p.finish : p.next)} →</button></div>
    </div>
    <div class="card">
      <div class="qline"><div class="qtext" lang="${lang}">${esc(pick(q.text, lang))}</div>${playBtn(q, 'q')}</div>
      ${q.translation && q.translation[lang] === 'machine' ? `<span class="badge">${esc(p.machine)}</span>` : ''}
      ${shown ? `<div class="${a === q.answer ? 'ok' : 'ng'}"><b>${esc(a === q.answer ? p.true_ : p.false_)}</b> — ${esc(p.answerIs)}: ${q.answer ? '○' : '×'}</div>
        <div class="expl" lang="${lang}"><b>${esc(p.explanation)}</b> ${playBtn(q, 'e')}<br>${esc(pick(q.explanation, lang))}${pageRef(q)}</div>` : ''}
    </div>`);
}

function finish() {
  clearInterval(timerId);
  if (!run) return;
  const r = run; run = null;
  const per = {}; let correct = 0; const bad = [];
  for (const id of r.list) {
    const q = byId(id), a = r.ans[id], ok = a === q.answer;
    (per[q.topic] ??= { c: 0, n: 0 }).n++;
    if (ok) { per[q.topic].c++; correct++; wrong = wrong.filter((x) => x !== id); }
    else { bad.push(id); if (!wrong.includes(id)) wrong.push(id); }
  }
  store.set('wrong', wrong);
  const pct = Math.round((correct / r.list.length) * 100);
  const passed = pct >= S.pass;
  if (r.mode === 'exam') {
    hist.unshift({ t: Date.now(), mode: r.mode, n: r.list.length, c: correct, pct, passed });
    hist = hist.slice(0, 100); store.set('history', hist);
  }
  result({ r, per, correct, pct, passed, bad });
}

function result(o) {
  const p = t(), lang = S.lang;
  render(`${header(p.result)}
    <div class="card" style="text-align:center">
      <div class="score ${o.passed ? 'ok' : 'ng'}">${o.pct}%</div>
      <div>${o.correct} / ${o.r.list.length} · ${esc(o.r.mode === 'exam' ? (o.passed ? p.passed : p.failed) : '')}</div></div>
    <div class="card"><h2>${esc(p.byTopic)}</h2><table>${Object.entries(o.per).map(([k, v]) =>
      `<tr><td>${esc(topicName(k))}</td><td>${v.c}/${v.n}</td></tr>`).join('')}</table></div>
    <div class="card"><div class="row sp"><h2>${esc(p.mistakes)} (${o.bad.length})</h2>${langSwitch(lang, 'data-rlang')}</div>
      ${o.bad.map((id) => { const q = byId(id), a = o.r.ans[id]; return `<div style="margin:12px 0"><div lang="${lang}">${esc(pick(q.text, lang))}</div>
        <div class="ng">${esc(p.yours)}: ${a === undefined ? esc(p.unanswered) : (a ? '○' : '×')} · ${esc(p.answerIs)}: ${q.answer ? '○' : '×'}</div>
        <div class="expl" lang="${lang}">${esc(pick(q.explanation, lang))}${pageRef(q)}</div></div>`; }).join('') || `<p class="mut">${esc(p.noItems)}</p>`}</div>
    <div class="row"><button class="btn pri" data-act="${o.r.mode}-again" data-topic="">${esc(p.again)}</button><button class="btn" data-go="home">${esc(p.home)}</button></div>`);
  window._last = o;
}

function guide() {
  const p = t(), lang = S.ui;
  if (!GUIDE) { render(`${header(p.guide)}<div class="card mut">${esc(p.noItems)}</div>`); return; }
  const sec = GUIDE.sections || GUIDE;
  const body = Array.isArray(sec) ? sec.map((s) => `<div class="card"><h2>${esc(pick(s.title, lang))}</h2>${
    Array.isArray(s.items?.[lang] || s.items) ? `<ul>${(s.items[lang] || s.items).map((x) => `<li>${esc(typeof x === 'string' ? x : pick(x, lang))}</li>`).join('')}</ul>` : `<p>${esc(pick(s.body, lang))}</p>`}</div>`).join('')
    : `<div class="card"><pre style="white-space:pre-wrap">${esc(JSON.stringify(sec, null, 2))}</pre></div>`;
  render(`${header(p.guide)}${body}<p class="mut">${esc(p.disclaimer)}</p>`);
}

function historyView() {
  const p = t();
  render(`${header(p.history)}<div class="card">${hist.length ? `<table><tr><th>${esc(p.date)}</th><th>${esc(p.score)}</th><th></th></tr>${hist.map((h) =>
    `<tr><td>${new Date(h.t).toLocaleString()}</td><td>${h.c}/${h.n} (${h.pct}%)</td><td class="${h.passed ? 'ok' : 'ng'}">${esc(h.passed ? p.passed : p.failed)}</td></tr>`).join('')}</table>` : `<p class="mut">${esc(p.noHistory)}</p>`}</div>`);
}

function settings() {
  const p = t();
  const sel = (id, cur, opts) => `<select id="${id}">${opts.map(([v, n]) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  render(`${header(p.settings)}<div class="card">
    <label for="s-ui">${esc(p.uiLang)}</label>${sel('s-ui', S.ui, LANGS)}
    <label for="s-lang">${esc(p.qLang)}</label>${sel('s-lang', S.lang, LANGS)}
    <label for="s-count">${esc(p.count)}</label><input id="s-count" type="number" min="5" max="200" value="${S.count}">
    <label for="s-min">${esc(p.minutes)}</label><input id="s-min" type="number" min="5" max="180" value="${S.minutes}">
    <label for="s-pass">${esc(p.passMark)}</label><input id="s-pass" type="number" min="1" max="100" value="${S.pass}">
    <label for="s-theme">${esc(p.theme)}</label>${sel('s-theme', S.theme, [['auto', p.auto], ['light', p.light], ['dark', p.dark]])}
    <p><button class="btn" id="s-reset">${esc(p.reset)}</button></p></div>`);
}

function about() {
  const p = t();
  render(`${header(p.about)}<div class="card"><p>${esc(p.disclaimer)}</p></div>
    <div class="card"><h2>${esc(p.sources)}</h2>${SRC.length ? `<ul>${SRC.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title || s.url)}</a>${s.note ? ` <span class="mut">— ${esc(s.note)}</span>` : ''}</li>`).join('')}</ul>` : `<p class="mut">${esc(p.noItems)}</p>`}</div>`);
}

/* ---------- events ---------- */
document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  const d = b.dataset;
  if (d.play) {
    const was = b.classList.contains('playing'); stopAudio(); if (was) return;
    player = new Audio(`audio/en/${d.play}.mp3`); b.classList.add('playing');
    player.onended = player.onerror = () => b.classList.remove('playing'); player.play().catch(() => b.classList.remove('playing')); return;
  }
  if (d.ui) { S.ui = d.ui; saveS(); return home(); }
  if (d.qlang) { S.lang = d.qlang; saveS(); return question(); }
  if (d.rlang) { S.lang = d.rlang; saveS(); return result(window._last); }
  if (d.go) { if (run && d.go === 'home') return; return ({ home, topics: topicPicker, guide, history: historyView, settings, about }[d.go])(); }
  if (d.ans !== undefined && run) {
    const q = byId(run.list[run.i]); run.ans[q.id] = d.ans === '1';
    if (run.mode !== 'exam') {
      if (run.ans[q.id] !== q.answer) { if (!wrong.includes(q.id)) wrong.push(q.id); }
      else wrong = wrong.filter((x) => x !== q.id);
      store.set('wrong', wrong);
    }
    return question();
  }
  switch (d.act) {
    case 'exam': case 'exam-again': return startRun('exam', examPick(S.count));
    case 'practice': case 'practice-again': return startRun('practice', shuffle(Q.filter((q) => !d.topic || q.topic === d.topic).map((q) => q.id)));
    case 'review': case 'review-again': return startRun('review', shuffle(wrong.filter(byId)));
    case 'marks': return startRun('marks', shuffle(marks.filter(byId)));
    case 'mark': { const id = run.list[run.i]; marks = marks.includes(id) ? marks.filter((x) => x !== id) : [...marks, id]; store.set('marks', marks); return question(); }
    case 'next': run.i++; return question();
    case 'prev': run.i--; return question();
    case 'finish': return finish();
    case 'quit': if (confirm(t().confirmQuit)) { clearInterval(timerId); run = null; home(); } return;
  }
  if (b.id === 's-reset' && confirm(t().confirmReset)) { hist = []; marks = []; wrong = []; ['history', 'marks', 'wrong'].forEach((k) => store.set(k, k === 'history' ? [] : [])); settings(); }
});

document.addEventListener('change', (e) => {
  const id = e.target.id; if (!id || !id.startsWith('s-')) return;
  const v = e.target.value, n = Math.max(1, parseInt(v, 10) || 1);
  if (id === 's-ui') S.ui = v; else if (id === 's-lang') S.lang = v; else if (id === 's-count') S.count = n;
  else if (id === 's-min') S.minutes = n; else if (id === 's-pass') S.pass = Math.min(100, n); else if (id === 's-theme') S.theme = v;
  saveS(); if (id === 's-ui' || id === 's-theme') settings();
});

/* ---------- boot ---------- */
saveS();
load().then(home).catch(() => render(`<div class="card ng">${esc(t().loadErr)}</div>`));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
