import { streamChat } from './modules/chat.js';

const $ = (s) => document.querySelector(s);
const app = $('.app');
const input = $('#input');
const messages = $('#messages');
const thread = $('#thread');

const MODELS = { fast: 'Rapide', reasoning: 'Raisonnement' };
const SKILLS = {
  'paper-math': 'Paper Math',
  'world-timezones': 'World Timezones',
  'chart-plotter': 'Chart Plotter',
};

const store = {
  get(k, d) {
    try {
      return JSON.parse(localStorage.getItem('astria.' + k)) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('astria.' + k, JSON.stringify(v));
    } catch {
      /* stockage indisponible */
    }
  },
};

let history = store.get('history', []);
let model = store.get('model', 'fast');
let skill = null;
let attachment = null;
let controller = null;

const icons = () => window.lucide && lucide.createIcons();
const show = (view) => {
  if (view !== 'voice') stopListening();
  app.dataset.view = view;
};

function setTheme(t) {
  document.documentElement.dataset.theme = t;
  store.set('theme', t);
}

function setModel(m) {
  model = m;
  store.set('model', m);
  $('#modelName').textContent = 'DeepSeek · ' + MODELS[m];
  document
    .querySelectorAll('[data-model]')
    .forEach((b) => b.setAttribute('aria-checked', b.dataset.model === m));
}

/* Rendu sûr : aucun innerHTML, les blocs ``` deviennent des <pre> */
function renderContent(container, text) {
  container.textContent = '';
  text.split('```').forEach((part, i) => {
    if (!part) return;
    if (i % 2) {
      const pre = document.createElement('pre');
      pre.textContent = part.replace(/^[\w+-]*\n/, '');
      container.append(pre);
    } else {
      container.append(part);
    }
  });
}

function bubble(role, text) {
  const el = document.createElement('div');
  el.className = 'msg ' + (role === 'user' ? 'user' : 'bot');

  const body = document.createElement('div');
  renderContent(body, text);
  el.append(body);

  messages.append(el);
  thread.scrollTop = thread.scrollHeight;
  return { el, body, details: null, thinkingBody: null };
}

function ensureThinkingBlock(msgObj) {
  if (msgObj.details) return msgObj.thinkingBody;
  const det = document.createElement('details');
  const sum = document.createElement('summary');
  sum.textContent = 'Raisonnement';
  const content = document.createElement('div');
  det.append(sum, content);
  msgObj.el.prepend(det);
  msgObj.details = det;
  msgObj.thinkingBody = content;
  return content;
}

function refresh() {
  $('#start').hidden = history.length > 0;
  const last = [...history].reverse().find((m) => m.role === 'user');
  $('#histText').textContent = last ? last.content : 'Aucune conversation pour le moment';
  $('#resumeLabel').textContent = last ? 'Reprendre' : 'Commencer';
}

function chips() {
  const box = $('#chips');
  box.textContent = '';
  const add = (label, clear) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.setAttribute('aria-label', 'Retirer ' + label);
    const x = document.createElement('i');
    x.dataset.lucide = 'x';
    b.append(label, x);
    b.onclick = () => {
      clear();
      chips();
    };
    box.append(b);
  };
  if (skill) add(SKILLS[skill], () => (skill = null));
  if (attachment) add(attachment.name, () => (attachment = null));
  icons();
}

function busy(on) {
  $('#send').setAttribute('aria-label', on ? 'Arrêter' : 'Envoyer');
  $('#send').innerHTML = `<i data-lucide="${on ? 'square' : 'arrow-up'}"></i>`;
  icons();
}

async function send(text) {
  const content = attachment
    ? `${text}\n\nFichier ${attachment.name} :\n\`\`\`\n${attachment.text}\n\`\`\``
    : text;

  history.push({ role: 'user', content });
  bubble('user', attachment ? `${text}\n[${attachment.name}]` : text);
  attachment = null;
  chips();
  refresh();
  store.set('history', history);

  const out = bubble('assistant', '…');
  let lastAnswer = '';
  const ctl = (controller = new AbortController());
  busy(true);

  try {
    const result = await streamChat({
      messages: history,
      model,
      skill,
      signal: ctl.signal,
      onThinking: (thinking) => {
        const block = ensureThinkingBlock(out);
        block.textContent = thinking;
        thread.scrollTop = thread.scrollHeight;
      },
      onDelta: (answer) => {
        lastAnswer = answer;
        renderContent(out.body, answer || '…');
        thread.scrollTop = thread.scrollHeight;
      },
    });
    lastAnswer = result.answer;
  } catch (e) {
    if (e.name !== 'AbortError') {
      const msg = 'Astria est injoignable (' + e.message + '). Vérifie que le backend est lancé.';
      if (lastAnswer) {
        bubble('assistant', msg).el.classList.add('error');
      } else {
        renderContent(out.body, msg);
        out.el.classList.add('error');
      }
    } else if (!lastAnswer) {
      out.el.remove();
    }
  }

  if (ctl !== controller) return; /* discussion réinitialisée entre-temps */
  if (lastAnswer) history.push({ role: 'assistant', content: lastAnswer });
  store.set('history', history);
  controller = null;
  busy(false);
}

/* Voix : reconnaissance du navigateur (DeepSeek ne traite que le texte) */
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
let timer = null;
let heard = '';

function stopListening() {
  clearInterval(timer);
  if (rec) {
    rec.onresult = rec.onend = rec.onerror = null;
    rec.abort();
    rec = null;
  }
  $('#voice').classList.remove('listening');
}

function resetVoice(status = 'Touche le micro') {
  stopListening();
  heard = '';
  $('#status').textContent = status;
  $('#clock').textContent = '00:00';
  $('#transcript').innerHTML = 'Parle naturellement, Astria <b>écoute et répond</b>';
}

function listen() {
  if (rec) {
    rec.stop();
    return;
  }
  if (!Recognition) {
    $('#status').textContent = 'Reconnaissance vocale non prise en charge par ce navigateur';
    return;
  }
  resetVoice('Écoute en cours…');
  rec = new Recognition();
  rec.lang = 'fr-FR';
  rec.interimResults = true;
  rec.continuous = true;
  rec.onresult = (e) => {
    heard = [...e.results].map((r) => r[0].transcript).join('');
    $('#transcript').textContent = heard;
  };
  rec.onerror = (e) => {
    stopListening();
    $('#status').textContent =
      e.error === 'not-allowed' ? 'Micro refusé' : 'Erreur micro : ' + e.error;
  };
  rec.onend = () => {
    stopListening();
    $('#status').textContent = heard ? 'Valide pour envoyer' : 'Rien entendu';
  };
  rec.start();
  $('#voice').classList.add('listening');
  const t0 = Date.now();
  timer = setInterval(() => {
    const s = Math.floor((Date.now() - t0) / 1000);
    $('#clock').textContent = [s / 60, s % 60]
      .map((n) => String(Math.floor(n)).padStart(2, '0'))
      .join(':');
  }, 500);
}

function newChat() {
  controller?.abort();
  controller = null;
  busy(false);
  history = [];
  skill = attachment = null;
  messages.textContent = '';
  input.value = '';
  store.set('history', history);
  chips();
  refresh();
  show('chat');
}

const actions = {
  theme: () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'),
  home: () => show('home'),
  chat: () => show('chat'),
  resume: () => {
    show('chat');
    input.focus();
  },
  new: newChat,
  voice: () => {
    resetVoice();
    show('voice');
  },
  toggleModel: () => setModel(model === 'fast' ? 'reasoning' : 'fast'),
  attach: () => $('#file').click(),
  listen,
  cancel: () => {
    resetVoice();
    show('chat');
  },
  confirm: () => {
    const text = heard.trim();
    if (!text) {
      $('#status').textContent = 'Rien à envoyer';
      return;
    }
    show('chat');
    input.value = text;
    input.focus();
    if (!controller) $('#composer').requestSubmit();
  },
};

document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.action) actions[b.dataset.action]();
  if (b.dataset.model) setModel(b.dataset.model);
  if (b.dataset.skill) {
    skill = b.dataset.skill;
    chips();
    show('chat');
    input.focus();
  }
  if (b.dataset.prompt) {
    input.value = b.dataset.prompt;
    show('chat');
    input.focus();
  }
});

$('#composer').addEventListener('submit', (e) => {
  e.preventDefault();
  if (controller) {
    controller.abort();
    return;
  }
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  input.style.height = '';
  send(text);
});

input.addEventListener('input', () => {
  input.style.height = 'auto';
  input.style.height = input.scrollHeight + 'px';
});

input.addEventListener('keydown', (e) => {
  if (
    e.key === 'Enter' &&
    !e.shiftKey &&
    !e.isComposing &&
    matchMedia('(pointer:fine)').matches
  ) {
    e.preventDefault();
    $('#composer').requestSubmit();
  }
});

$('#file').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  if (f.size > 100000) {
    alert('Fichier trop lourd (100 Ko maximum).');
    return;
  }
  attachment = { name: f.name, text: await f.text() };
  chips();
});

setTheme(
  store.get('theme', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
);
setModel(model in MODELS ? model : 'fast');
history.forEach((m) => bubble(m.role, m.content));
refresh();
icons();
