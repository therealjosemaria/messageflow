'use strict';

const form = document.querySelector('#message-form');
const input = document.querySelector('#message-input');
const send = document.querySelector('#send-button');
const chat = document.querySelector('#chat-log');
const stageList = document.querySelector('#stages');
const state = document.querySelector('#trace-state');
const statusMessage = document.querySelector('#status-message');
const prompts = [...document.querySelectorAll('[data-prompt]')];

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
}

const initialStages = [
  ['Message received', 'Simulated messaging transport'],
  ['Request prepared', 'Message validated and sample context selected'],
  ['Assistant response', 'Scripted by default; no model call'],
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
  document.querySelector('#transport-value').textContent = 'Simulated';
  document.querySelector('#model-value').textContent = 'Scripted by default';
  document.querySelector('#request-value').textContent = '—';
}

function renderTrace(data) {
  const stages = Array.isArray(data.stages) ? data.stages : [];
  if (stages.length) stageList.replaceChildren(...stages.map((stage, index) => {
    const stageStatus = ['complete', 'simulated', 'error'].includes(stage.status) ? stage.status : 'complete';
    const duration = Number.isFinite(stage.duration_ms) ? ` · +${Math.round(stage.duration_ms)} ms` : '';
    return stageElement(index, String(stage.name || 'Processing'), String(stage.detail || ''), stageStatus, `${stageStatus.toUpperCase()}${duration}`);
  }));
  document.querySelector('#transport-value').textContent = String(data.transport || 'Simulated');
  document.querySelector('#model-value').textContent = String(data.model || 'Not specified');
  document.querySelector('#request-value').textContent = String(data.request_id || '—');
  setTraceState(stages.some(stage => stage.status === 'error') ? 'FALLBACK' : 'COMPLETE');
}

function setBusy(busy) {
  input.disabled = busy;
  send.disabled = busy;
  document.querySelector('#scenario-select').disabled = busy;
  prompts.forEach(button => { button.disabled = busy; });
  send.setAttribute('aria-busy', String(busy));
}

prompts.forEach(button => button.addEventListener('click', () => {
  input.value = button.dataset.prompt;
  input.focus();
}));

form.addEventListener('submit', async event => {
  event.preventDefault();
  const message = input.value.trim();
  if (!message) return;
  const scenario = document.querySelector('#scenario-select').value;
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
    addMessage(data.reply, 'incoming');
  } catch (error) {
    stageList.firstElementChild.className = 'stage error';
    stageList.firstElementChild.querySelector('.stage-indicator').textContent = 'ERROR';
    setTraceState('UNAVAILABLE');
    statusMessage.textContent = error.name === 'AbortError' ? 'The request timed out. Please try again.' : error.message || 'The service is unavailable. Please try again.';
    addMessage('The sandbox could not complete that request. Please try again.', 'incoming');
  } finally {
    setBusy(false);
    input.focus();
  }
});
