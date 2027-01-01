'use strict';
const $ = (s) => document.querySelector(s);
const app = $('.app'), input = $('#input'), messages = $('#messages'), thread = $('#thread');
const MODELS = { fast: 'Rapide', reasoning: 'Raisonnement' };
const SKILLS = { 'paper-math': 'Paper Math', 'world-timezones': 'World Timezones', 'chart-plotter': 'Chart Plotter' };
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('astria.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('astria.' + k, JSON.stringify(v)); } catch { /* stockage indisponible */ } }
};
let history = store.get('history', []);
let model = store.get('model', 'fast');
let skill = null, attachment = null, controller = null;

const icons = () => window.lucide && lucide.createIcons();
const show = (view) => { if (view !== 'voice') stopListening(); app.dataset.view = view; };

function setTheme(t) { document.documentElement.dataset.theme = t; store.set('theme', t); }
function setModel(m) {
  model = m; store.set('model', m);
  $('#modelName').textContent = 'DeepSeek · ' + MODELS[m];
  document.querySelectorAll('[data-model]').forEach((b) => b.setAttribute('aria-checked', b.dataset.model === m));
}

/* Rendu sûr : aucun innerHTML, les blocs ``` deviennent des <pre> */
function render(el, text) {
  el.textContent = '';
  text.split('```').forEach((part, i) => {
    if (!part) return;
    if (i % 2) {
      const pre = document.createElement('pre');
      pre.textContent = part.replace(/^[\w+-]*\n/, '');
      el.append(pre);
    } else el.append(part);
  });
}
function bubble(role, text) {
  const el = document.createElement('div');
  el.className = 'msg ' + (role === 'user' ? 'user' : 'bot');
  render(el, text);
  messages.append(el);
  thread.scrollTop = thread.scrollHeight;
  return el;
}
function refresh() {
  $('#start').hidden = history.length > 0;
  const last = [...history].reverse().find((m) => m.role === 'user');
  $('#histText').textContent = last ? last.content : 'Aucune conversation pour le moment';
  $('#resumeLabel').textContent = last ? 'Reprendre' : 'Commencer';
}
function chips() {
  const box = $('#chips'); box.textContent = '';
  const add = (label, clear) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.setAttribute('aria-label', 'Retirer ' + label);
    const x = document.createElement('i'); x.dataset.lucide = 'x';
    b.append(label, x); b.onclick = () => { clear(); chips(); }; box.append(b);
  };
  if (skill) add(SKILLS[skill], () => { skill = null; });
  if (attachment) add(attachment.name, () => { attachment = null; });
  icons();
}
function busy(on) {
  $('#send').setAttribute('aria-label', on ? 'Arrêter' : 'Envoyer');
  $('#send').innerHTML = `<i data-lucide="${on ? 'square' : 'arrow-up'}"></i>`;
  icons();
}

/* Contrat attendu : POST /api/chat/stream -> SSE « data: {"delta":"..."} » puis « data: [DONE] ».
   Les champs OpenAI/DeepSeek (choices[0].delta) sont aussi acceptés. */
async function send(text) {
  const content = attachment ? `${text}\n\nFichier ${attachment.name} :\n\`\`\`\n${attachment.text}\n\`\`\`` : text;
  history.push({ role: 'user', content });
  bubble('user', attachment ? `${text}\n[${attachment.name}]` : text);
  attachment = null; chips(); refresh(); store.set('history', history);

  const out = bubble('assistant', '…');
  let answer = '', thinking = '';
  const ctl = controller = new AbortController();
  busy(true);
  try {
    const res = await fetch('/api/chat/stream', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal,
      body: JSON.stringify({ messages: history, model, skill })
    });
    if (!res.ok) throw new Error('Erreur serveur ' + res.status);
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n'); buf = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const raw = line.slice(5).trim();
        if (!raw || raw === '[DONE]') continue;
        const data = JSON.parse(raw);
        if (data.error) throw new Error(data.error);
        const d = data.choices?.[0]?.delta ?? data;
        thinking += d.reasoning_content || d.reasoning || '';
        answer += d.delta || d.content || '';
        render(out, answer || '…');
        if (thinking) {
          const det = document.createElement('details'), sum = document.createElement('summary');
          sum.textContent = 'Raisonnement'; det.append(sum, thinking); out.prepend(det);
        }
        thread.scrollTop = thread.scrollHeight;
      }
    }
    if (!answer) throw new Error('Réponse vide du serveur');
  } catch (e) {
    if (e.name !== 'AbortError') {
      const msg = 'Astria est injoignable (' + e.message + '). Vérifie que le backend est lancé.';
      if (answer) bubble('assistant', msg).classList.add('error');
      else { render(out, msg); out.classList.add('error'); }
    } else if (!answer) out.remove();
  }
  if (ctl !== controller) return; /* discussion réinitialisée entre-temps */
  if (answer) history.push({ role: 'assistant', content: answer });
  store.set('history', history); controller = null; busy(false);
}

/* Voix : reconnaissance du navigateur (DeepSeek ne traite que le texte) */
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, timer = null, heard = '';
function stopListening() {
  clearInterval(timer);
  if (rec) { rec.onresult = rec.onend = rec.onerror = null; rec.abort(); rec = null; }
  $('#voice').classList.remove('listening');
}
function resetVoice(status = 'Touche le micro') {
  stopListening(); heard = '';
  $('#status').textContent = status; $('#clock').textContent = '00:00';
  $('#transcript').innerHTML = 'Parle naturellement, Astria <b>écoute et répond</b>';
}
function listen() {
  if (rec) { rec.stop(); return; }
  if (!Recognition) { $('#status').textContent = 'Reconnaissance vocale non prise en charge par ce navigateur'; return; }
  resetVoice('Écoute en cours…');
  rec = new Recognition(); rec.lang = 'fr-FR'; rec.interimResults = true; rec.continuous = true;
  rec.onresult = (e) => { heard = [...e.results].map((r) => r[0].transcript).join(''); $('#transcript').textContent = heard; };
  rec.onerror = (e) => { stopListening(); $('#status').textContent = e.error === 'not-allowed' ? 'Micro refusé' : 'Erreur micro : ' + e.error; };
  rec.onend = () => { stopListening(); $('#status').textContent = heard ? 'Valide pour envoyer' : 'Rien entendu'; };
  rec.start(); $('#voice').classList.add('listening');
  const t0 = Date.now();
  timer = setInterval(() => {
    const s = Math.floor((Date.now() - t0) / 1000);
    $('#clock').textContent = [s / 60, s % 60].map((n) => String(Math.floor(n)).padStart(2, '0')).join(':');
  }, 500);
}

function newChat() {
  controller?.abort(); controller = null; busy(false);
  history = []; skill = attachment = null; messages.textContent = ''; input.value = '';
  store.set('history', history); chips(); refresh(); show('chat');
}

const actions = {
  theme: () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'),
  home: () => show('home'),
  chat: () => show('chat'),
  resume: () => { show('chat'); input.focus(); },
  new: newChat,
  voice: () => { resetVoice(); show('voice'); },
  toggleModel: () => setModel(model === 'fast' ? 'reasoning' : 'fast'),
  attach: () => $('#file').click(),
  listen,
  cancel: () => { resetVoice(); show('chat'); },
  confirm: () => {
    const text = heard.trim();
    if (!text) { $('#status').textContent = 'Rien à envoyer'; return; }
    show('chat'); input.value = text; input.focus();
    if (!controller) $('#composer').requestSubmit();
  }
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.action) actions[b.dataset.action]();
  if (b.dataset.model) setModel(b.dataset.model);
  if (b.dataset.skill) { skill = b.dataset.skill; chips(); show('chat'); input.focus(); }
  if (b.dataset.prompt) { input.value = b.dataset.prompt; show('chat'); input.focus(); }
});
$('#composer').addEventListener('submit', (e) => {
  e.preventDefault();
  if (controller) { controller.abort(); return; }
  const text = input.value.trim();
  if (!text) return;
  input.value = ''; input.style.height = ''; send(text);
});
input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = input.scrollHeight + 'px'; });
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer:fine)').matches) { e.preventDefault(); $('#composer').requestSubmit(); }
});
$('#file').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  if (f.size > 100000) { alert('Fichier trop lourd (100 Ko maximum).'); return; }
  attachment = { name: f.name, text: await f.text() }; chips();
});

setTheme(store.get('theme', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
setModel(model in MODELS ? model : 'fast');
history.forEach((m) => bubble(m.role, m.content));
refresh(); icons();
