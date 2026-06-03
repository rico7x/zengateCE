// ═══════════════════════════════════════════════════════════════
//  ZenGate Exam Browser — Background Service Worker
//  Monitors tab activity, enforces exam URL lock, manages state
// ═══════════════════════════════════════════════════════════════

let examState = {
  active: false,
  allowedOrigin: null,   // e.g. "https://cbt.sekolah.sch.id"
  examTabId: null,
  violations: 0,
  startTime: null,
  violationLog: []
};

// ── Load saved state on startup ────────────────────────────────
chrome.storage.local.get(['examState'], (result) => {
  if (result.examState) {
    examState = { ...examState, ...result.examState };
  }
});

function saveState() {
  chrome.storage.local.set({ examState });
}

// ── Broadcast state to popup ───────────────────────────────────
function broadcastState() {
  chrome.runtime.sendMessage({ type: 'STATE_UPDATE', state: examState }).catch(() => {});
}

// ── Start exam session ─────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'START_EXAM') {
    startExam(msg.url, msg.tabId);
    sendResponse({ ok: true });
  }

  if (msg.type === 'STOP_EXAM') {
    stopExam();
    sendResponse({ ok: true });
  }

  if (msg.type === 'GET_STATE') {
    sendResponse({ state: examState });
  }

  if (msg.type === 'VIOLATION') {
    handleViolation(msg.reason, sender.tab?.id);
    sendResponse({ ok: true });
  }

  if (msg.type === 'GET_VIOLATIONS') {
    sendResponse({ log: examState.violationLog });
  }

  return true; // keep channel open for async
});

// ── Start exam ─────────────────────────────────────────────────
async function startExam(url, tabId) {
  try {
    const parsed = new URL(url);
    examState.active = true;
    examState.allowedOrigin = parsed.origin;
    examState.examTabId = tabId;
    examState.violations = 0;
    examState.startTime = Date.now();
    examState.violationLog = [];
    saveState();
    broadcastState();

    // Inject content script into the exam tab immediately
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content.js']
    }).catch(() => {});

    // ── Paksa fullscreen via Window API (tidak butuh user gesture) ──
    // chrome.windows.update bekerja langsung dari background script
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (tab?.windowId) {
      examState.examWindowId = tab.windowId;
      saveState();
      await chrome.windows.update(tab.windowId, { state: 'fullscreen' });
      console.log(`[ZenGate] Window set to fullscreen (windowId: ${tab.windowId})`);
    }

    console.log(`[ZenGate] Exam started — locked to: ${examState.allowedOrigin}`);
  } catch (e) {
    console.error('[ZenGate] Failed to start exam:', e);
  }
}

// ── Stop exam ──────────────────────────────────────────────────
async function stopExam() {
  // Kembalikan window ke ukuran normal sebelum reset state
  const windowId = examState.examWindowId;
  examState.active = false;
  examState.allowedOrigin = null;
  examState.examTabId = null;
  examState.examWindowId = null;
  saveState();
  broadcastState();

  if (windowId) {
    await chrome.windows.update(windowId, { state: 'normal' }).catch(() => {});
    console.log('[ZenGate] Window restored to normal state');
  }
  console.log('[ZenGate] Exam stopped');
}

// ── Handle violation ───────────────────────────────────────────
function handleViolation(reason, tabId) {
  if (!examState.active) return;

  examState.violations++;
  examState.violationLog.push({
    reason,
    time: new Date().toISOString(),
    tabId
  });
  saveState();
  broadcastState();

  console.warn(`[ZenGate] VIOLATION #${examState.violations}: ${reason}`);

  // Show notification
  chrome.notifications.create({
    type: 'basic',
    iconUrl: 'icons/icon128.png',
    title: '⚠️ ZenGate — Pelanggaran Terdeteksi',
    message: reason,
    priority: 2,
    requireInteraction: false
  });

  // Bring exam tab back to focus + re-apply fullscreen
  if (examState.examTabId) {
    chrome.tabs.update(examState.examTabId, { active: true }).catch(() => {});
    if (examState.examWindowId) {
      chrome.windows.update(examState.examWindowId, {
        focused: true,
        state: 'fullscreen'
      }).catch(() => {});
    }
  }
}

// ── Monitor tab switching ──────────────────────────────────────
chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
  if (!examState.active || !examState.examTabId) return;
  if (tabId !== examState.examTabId) {
    handleViolation('Tab lain dibuka selama ujian!', tabId);
    // Force back to exam tab
    setTimeout(() => {
      chrome.tabs.update(examState.examTabId, { active: true }).catch(() => {});
    }, 300);
  }
});

// ── Monitor new tabs created ───────────────────────────────────
chrome.tabs.onCreated.addListener((tab) => {
  if (!examState.active) return;
  // Close any new tab that's not the exam tab
  if (tab.id !== examState.examTabId) {
    handleViolation('Tab baru dibuka selama ujian!', tab.id);
    setTimeout(() => {
      chrome.tabs.remove(tab.id).catch(() => {});
    }, 200);
  }
});

// ── Monitor navigation away from allowed origin ────────────────
chrome.webNavigation.onBeforeNavigate.addListener((details) => {
  if (!examState.active || !examState.allowedOrigin) return;
  if (details.tabId !== examState.examTabId) return;
  if (details.frameId !== 0) return; // only main frame

  const url = details.url;

  // Allow: chrome:// pages, extensions, about:blank
  if (url.startsWith('chrome://') || url.startsWith('chrome-extension://') || url === 'about:blank') return;

  try {
    const parsed = new URL(url);
    if (parsed.origin !== examState.allowedOrigin) {
      handleViolation(`Navigasi ke luar domain ujian: ${parsed.hostname}`, details.tabId);
      // Redirect back (can't cancel in MV3, but can redirect)
      setTimeout(() => {
        chrome.tabs.goBack(details.tabId).catch(() => {});
      }, 100);
    }
  } catch (e) {}
});

// ── Window focus change (detects Alt+Tab to other apps) ───────
chrome.windows.onFocusChanged.addListener((windowId) => {
  if (!examState.active) return;
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    // User switched to another app
    handleViolation('Aplikasi lain dibuka / browser kehilangan fokus!', examState.examTabId);
  }
});

// ── Periodic alarm: re-check state every 30s ──────────────────
chrome.alarms.create('zengate-heartbeat', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'zengate-heartbeat') {
    broadcastState();
  }
});
