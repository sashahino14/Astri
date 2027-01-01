import { streamChat } from './modules/chat.js';
import { renderMarkdown } from './modules/markdown.js';
import { store, loadHistory, saveHistory, getLastUserMessage } from './modules/history.js';
import { createVoiceController } from './modules/voice.js';
import { getSkillLabel, isValidSkill } from './modules/skills.js';

const $ = (s) => document.querySelector(s);
const app = $('.app');
const input = $('#input');
const messages = $('#messages');
const thread = $('#thread');

const MODELS = { fast: 'Rapide', reasoning: 'Raisonnement' };

let history = loadHistory();
let model = store.get('model', 'fast');
let skill = null;
let attachment = null;
let controller = null;

const icons = () => window.lucide && lucide.createIcons();

const voice = createVoiceController({
  voiceRoot: $('#voice'),
  statusEl: $('#status'),
  clockEl: $('#clock'),
  transcriptEl: $('#transcript'),
});

const show = (view) => {
  if (view !== 'voice') voice.stopListening();
  app.dataset.view = view;
};

function setTheme(t) {
  document.documentElement.dataset.theme = t;
  store.set('theme', t);
}

function setModel(m) {
  model = m in MODELS ? m : 'fast';
  store.set('model', model);
  $('#modelName').textContent = 'DeepSeek · ' + MODELS[model];
  document
    .querySelectorAll('[data-model]')
    .forEach((b) => b.setAttribute('aria-checked', b.dataset.model === model));
}

function bubble(role, text) {
  const el = document.createElement('div');
  el.className = 'msg ' + (role === 'user' ? 'user' : 'bot');

  const body = document.createElement('div');
  renderMarkdown(body, text);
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
  const last = getLastUserMessage(history);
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
  if (skill) add(getSkillLabel(skill), () => (skill = null));
  if (attachment) add(attachment.name, () => (attachment = null));
  icons();
}

function busy(on) {
  const sendBtn = $('#send');
  sendBtn.setAttribute('aria-label', on ? 'Arrêter' : 'Envoyer');
  sendBtn.textContent = '';
  const icon = document.createElement('i');
  icon.dataset.lucide = on ? 'square' : 'arrow-up';
  sendBtn.append(icon);
  icons();
}

async function send(text) {
  const attached = attachment;
  const content = attached
    ? `${text}\n\nFichier ${attached.name} :\n\`\`\`\n${attached.text}\n\`\`\``
    : text;

  history.push({ role: 'user', content });
  bubble('user', attached ? `${text}\n[${attached.name}]` : text);
  attachment = null;
  chips();
  refresh();
  saveHistory(history);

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
        renderMarkdown(out.body, answer || '…');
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
        renderMarkdown(out.body, msg);
        out.el.classList.add('error');
      }
    } else if (!lastAnswer) {
      out.el.remove();
    }
  }

  if (ctl !== controller) return;
  if (lastAnswer) history.push({ role: 'assistant', content: lastAnswer });
  saveHistory(history);
  controller = null;
  busy(false);
}

function newChat() {
  controller?.abort();
  controller = null;
  busy(false);
  history = [];
  skill = null;
  attachment = null;
  messages.textContent = '';
  input.value = '';
  saveHistory(history);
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
    voice.reset();
    show('voice');
  },
  toggleModel: () => setModel(model === 'fast' ? 'reasoning' : 'fast'),
  attach: () => $('#file').click(),
  listen: () => voice.toggleListen(),
  cancel: () => {
    voice.reset();
    show('chat');
  },
  confirm: () => {
    const text = voice.getTranscript().trim();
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
  if (b.dataset.action && actions[b.dataset.action]) actions[b.dataset.action]();
  if (b.dataset.model) setModel(b.dataset.model);
  if (b.dataset.skill && isValidSkill(b.dataset.skill)) {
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
setModel(model);
history.forEach((m) => bubble(m.role, m.content));
refresh();
icons();
