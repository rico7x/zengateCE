// ═══════════════════════════════════════════════════════════════
//  ZenGate Exam Browser — Popup Script
//  Manages UI state, starts/stops exam, shows live violation log
// ═══════════════════════════════════════════════════════════════

const $ = id => document.getElementById(id);

let refreshTimer = null;

// ── Init ───────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  await loadState();
  bindEvents();
  startRefresh();
});

// ── Load current state from background ────────────────────────
async function loadState() {
  const resp = await sendMsg({ type: 'GET_STATE' });
  if (resp?.state) renderState(resp.state);
}

// ── Bind button events ─────────────────────────────────────────
function bindEvents() {
  $('btnStart').addEventListener('click', handleStart);
  $('btnStop').addEventListener('click', handleStop);

  // Enter key in URL input
  $('examUrlInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleStart();
  });

  // Real-time URL validation feedback
  $('examUrlInput').addEventListener('input', () => {
    $('hintText').textContent = '';
  });
}

// ── Handle start exam ─────────────────────────────────────────
async function handleStart() {
  const url = $('examUrlInput').value.trim();

  if (!url) {
    showHint('⚠ Masukkan URL ujian terlebih dahulu');
    $('examUrlInput').focus();
    return;
  }

  // Validate URL
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      showHint('⚠ URL harus dimulai dengan http:// atau https://');
      return;
    }
  } catch {
    showHint('⚠ Format URL tidak valid');
    return;
  }

  // Get active tab
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    showHint('⚠ Tidak dapat mendeteksi tab aktif');
    return;
  }

  // Navigate tab to exam URL first
  await chrome.tabs.update(tab.id, { url });

  // Wait briefly then start exam
  await delay(800);

  await sendMsg({ type: 'START_EXAM', url, tabId: tab.id });

  // Reload state
  await loadState();
}

// ── Handle stop exam ───────────────────────────────────────────
async function handleStop() {
  if (!confirm('Yakin ingin mengakhiri sesi ujian?')) return;

  await sendMsg({ type: 'STOP_EXAM' });
  await loadState();
}

// ── Render UI based on state ─────────────────────────────────
async function renderState(state) {
  const isActive = state.active;

  // Toggle views — use CSS class to avoid inline style CSP violation
  $('viewSetup').classList.toggle('hidden', isActive);
  $('viewActive').classList.toggle('hidden', !isActive);

  // Status badge
  const badge = $('statusBadge');
  const dot = $('statusDot');
  const statusText = $('statusText');

  if (isActive) {
    badge.classList.add('active');
    statusText.textContent = 'Aktif';
  } else {
    badge.classList.remove('active');
    statusText.textContent = 'Tidak Aktif';
  }

  if (isActive) {
    // Domain
    try {
      $('activeDomain').textContent = new URL(state.allowedOrigin).hostname;
    } catch {
      $('activeDomain').textContent = state.allowedOrigin ?? '—';
    }

    // Duration
    if (state.startTime) {
      const elapsed = Date.now() - state.startTime;
      $('statDuration').textContent = formatDuration(elapsed);
    }

    // Violations
    $('statViolations').textContent = state.violations ?? 0;

    // Violation log
    const resp = await sendMsg({ type: 'GET_VIOLATIONS' });
    const log = resp?.log ?? [];

    if (log.length > 0) {
      $('violationLogWrap').classList.remove('hidden');
      const logEl = $('violationLog');
      logEl.innerHTML = '';
      // Show last 10 violations, newest first
      [...log].reverse().slice(0, 10).forEach(entry => {
        const div = document.createElement('div');
        div.className = 'violation-entry';
        const time = new Date(entry.time).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        div.innerHTML = `
          <span class="violation-time">${time}</span>
          <span class="violation-reason">${escapeHtml(entry.reason)}</span>
        `;
        logEl.appendChild(div);
      });
    } else {
      $('violationLogWrap').classList.add('hidden');
    }
  }
}

// ── Periodic refresh ──────────────────────────────────────────
function startRefresh() {
  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer = setInterval(loadState, 2000);
}

// ── Listen for state updates from background ──────────────────
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'STATE_UPDATE' && msg.state) {
    renderState(msg.state);
  }
});

// ── Helpers ───────────────────────────────────────────────────
function sendMsg(msg) {
  return chrome.runtime.sendMessage(msg).catch(() => null);
}

function showHint(msg) {
  $('hintText').textContent = msg;
  setTimeout(() => { $('hintText').textContent = ''; }, 3500);
}

function formatDuration(ms) {
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${pad(h)}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function escapeHtml(str) {
  const d = document.createElement('div');
  d.appendChild(document.createTextNode(str || ''));
  return d.innerHTML;
}
