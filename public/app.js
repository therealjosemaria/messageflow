'use strict';

// Queue analytics calls until Vercel's same-origin script has loaded.
window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };

const form = document.querySelector('#message-form');
const input = document.querySelector('#message-input');
const send = document.querySelector('#send-button');
const chat = document.querySelector('#chat-log');
const stageList = document.querySelector('#stages');
const state = document.querySelector('#trace-state');
const statusMessage = document.querySelector('#status-message');
const prompts = [...document.querySelectorAll('[data-prompt]')];
const scenario = document.querySelector('.scenario');
const mobileLayout = window.matchMedia('(max-width: 800px)');
const coarsePointer = window.matchMedia('(pointer: coarse)');

// Keep the same control and selection when switching viewport sizes. On a
// phone the scenario belongs beside the input, not below the whole trace.
function placeScenario() {
  if (mobileLayout.matches) form.before(scenario);
  else statusMessage.before(scenario);
}
placeScenario();
mobileLayout.addEventListener('change', placeScenario);

function focusInputForKeyboard() {
  if (!coarsePointer.matches) input.focus();
}

function addMessage(text, direction) {
  const container = document.createElement('div');
  container.className = `message ${direction} message-new`;
  const label = document.createElement('span');
  label.className = 'message-label';
  label.textContent = direction === 'outgoing' ? 'YOU' : 'ASSISTANT';
  const body = document.createElement('p');
  body.textContent = text;
  const time = document.createElement('span');
  time.className = 'time';
  time.textContent = 'Just now';
  container.append(label, body, time);
  chat.append(container);
  chat.scrollTop = chat.scrollHeight;
  return container;
}

// If the composer is still on screen, keep a new reply visible on touch
// devices without focusing the input or pulling the reader away from the trace.
function revealMobileReply(message) {
  if (!mobileLayout.matches || !coarsePointer.matches) return;
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0;
  const bottom = top + (viewport?.height ?? window.innerHeight);
  const composer = form.getBoundingClientRect();
  if (composer.bottom <= top || composer.top >= bottom) return;
  const reply = message.getBoundingClientRect();
  if (reply.top < top || reply.bottom > bottom) {
    message.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  }
}

const initialStages = [
  ['Message received', 'Simulated channel'],
  ['Request prepared', 'Message validated and sample context selected'],
  ['Assistant response', 'Scripted response'],
  ['Reply returned', 'Response returned to this conversation'],
];

function setTraceState(value) {
  state.textContent = value;
  state.dataset.state = value.toLowerCase();
}

function stageElement(index, name, description, stageStatus = '', indicator = 'WAITING') {
  const node = document.createElement('li');
  node.className = stageStatus ? `stage ${stageStatus}` : 'stage';
  const marker = document.createElement('div');
  marker.className = 'stage-marker';
  const number = document.createElement('span');
  number.textContent = String(index + 1).padStart(2, '0');
  marker.append(number);
  const body = document.createElement('div');
  body.className = 'stage-body';
  const title = document.createElement('h3');
  title.textContent = name;
  const detail = document.createElement('p');
  detail.textContent = description;
  body.append(title, detail);
  const status = document.createElement('span');
  status.className = 'stage-indicator';
  status.textContent = indicator;
  node.append(marker, body, status);
  return node;
}

function resetTrace() {
  stageList.replaceChildren(...initialStages.map(([name, description], index) => stageElement(index, name, description)));
  document.querySelector('#request-value').textContent = '—';
}

function renderTrace(data) {
  const stages = Array.isArray(data.stages) ? data.stages : [];
  if (stages.length) stageList.replaceChildren(...stages.map((stage, index) => {
    const stageStatus = ['complete', 'simulated', 'error'].includes(stage.status) ? stage.status : 'complete';
    const duration = Number.isFinite(stage.duration_ms) ? ` · +${Math.round(stage.duration_ms)} ms` : '';
    const name = stage.name === 'Model response' ? 'Assistant response' : String(stage.name || 'Processing');
    return stageElement(index, name, String(stage.detail || ''), stageStatus, `${stageStatus.toUpperCase()}${duration}`);
  }));
  document.querySelector('#request-value').textContent = String(data.request_id || '—');
  setTraceState(stages.some(stage => stage.status === 'error') ? 'FALLBACK' : 'COMPLETE');
}

function setBusy(busy) {
  input.disabled = busy;
  send.disabled = busy;
  document.querySelectorAll('input[name="scenario"]').forEach(option => { option.disabled = busy; });
  prompts.forEach(button => { button.disabled = busy; });
  send.setAttribute('aria-busy', String(busy));
}

prompts.forEach(button => button.addEventListener('click', () => {
  input.value = button.dataset.prompt;
  focusInputForKeyboard();
}));

form.addEventListener('submit', async event => {
  event.preventDefault();
  const message = input.value.trim();
  if (!message) return;
  const scenario = document.querySelector('input[name="scenario"]:checked').value;
  addMessage(message, 'outgoing');
  input.value = '';
  statusMessage.textContent = '';
  resetTrace();
  setBusy(true);
  setTraceState('PROCESSING');
  stageList.firstElementChild.classList.add('active');
  stageList.firstElementChild.querySelector('.stage-indicator').textContent = 'PROCESSING';
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let response;
    try {
      response = await fetch('/api/message', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, scenario }), signal: controller.signal,
      });
    } finally { clearTimeout(timer); }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : `Request failed (${response.status}).`);
    if (typeof data.reply !== 'string') throw new Error('The service returned an incomplete response.');
    renderTrace(data);
    revealMobileReply(addMessage(data.reply, 'incoming'));
  } catch (error) {
    stageList.firstElementChild.className = 'stage error';
    stageList.firstElementChild.querySelector('.stage-indicator').textContent = 'ERROR';
    setTraceState('UNAVAILABLE');
    statusMessage.textContent = error.name === 'AbortError' ? 'The request timed out. Please try again.' : error.message || 'The service is unavailable. Please try again.';
    revealMobileReply(addMessage('The sandbox could not complete that request. Please try again.', 'incoming'));
  } finally {
    setBusy(false);
    focusInputForKeyboard();
  }
});
