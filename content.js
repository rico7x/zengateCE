// ═══════════════════════════════════════════════════════════════
//  ZenGate Exam Browser — Content Script
//  Injected into ALL pages — applies security restrictions
// ═══════════════════════════════════════════════════════════════

(function () {
  'use strict';

  // Avoid double injection
  if (window.__zenGateInjected) return;
  window.__zenGateInjected = true;

  let isExamActive = false;
  let warningShown = false;
  let fullscreenWatcherStarted = false;

  // ── Disable klik kanan hanya saat ujian aktif ────────────────
  // Listener dipasang sekali saat injeksi, tapi cek isExamActive
  // agar berhenti bekerja ketika mode ujian dinonaktifkan
  document.addEventListener('contextmenu', (e) => {
    if (!isExamActive) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);

  // ── Check if exam is active ──────────────────────────────────
  chrome.storage.local.get(['examState'], (result) => {
    const state = result.examState;
    if (state && state.active) {
      isExamActive = true;
      applySecurityMeasures();
      // Fullscreen ditangani oleh background.js via chrome.windows.update
    }
  });

  // Listen for state changes from background
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'STATE_UPDATE') {
      const wasActive = isExamActive;
      isExamActive = msg.state?.active ?? false;
      if (isExamActive && !wasActive) {
        applySecurityMeasures();
        // Fullscreen ditangani oleh background.js via chrome.windows.update
      }
    }
  });

  // ── Helper: report violation ─────────────────────────────────
  function reportViolation(reason) {
    if (!isExamActive) return;
    chrome.runtime.sendMessage({ type: 'VIOLATION', reason }).catch(() => {});
    showWarningBanner(reason);
  }

  // ── Warning banner ───────────────────────────────────────────
  function showWarningBanner(message) {
    if (warningShown) return;
    warningShown = true;

    const banner = document.createElement('div');
    banner.id = '__zg_warning_banner__';
    banner.style.cssText = `
      position: fixed !important;
      top: 0 !important; left: 0 !important;
      width: 100vw !important; height: 100vh !important;
      background: rgba(15, 27, 53, 0.97) !important;
      z-index: 2147483647 !important;
      display: flex !important;
      flex-direction: column !important;
      align-items: center !important;
      justify-content: center !important;
      font-family: 'Inter', 'Segoe UI', sans-serif !important;
      color: white !important;
      pointer-events: all !important;
    `;
    banner.innerHTML = `
      <div style="
        background: linear-gradient(135deg, #1a0a0a, #2d0f0f);
        border: 2px solid #ff4444;
        border-radius: 20px;
        padding: 48px 56px;
        max-width: 480px;
        width: 90%;
        text-align: center;
        box-shadow: 0 0 60px rgba(255,68,68,0.3), 0 20px 60px rgba(0,0,0,0.6);
        animation: zgShake 0.4s ease;
      ">
        <div style="font-size: 64px; margin-bottom: 16px; animation: zgPulse 1s infinite;">🚨</div>
        <h2 style="font-size: 22px; font-weight: 700; color: #ff4444; margin-bottom: 12px; letter-spacing: -0.5px;">
          PELANGGARAN TERDETEKSI
        </h2>
        <p style="font-size: 15px; color: #ffcccc; line-height: 1.6; margin-bottom: 8px;">
          ${escapeHtml(message)}
        </p>
        <p style="font-size: 13px; color: #ff9999; margin-top: 16px; opacity: 0.8;">
          Tindakan ini telah dicatat. Harap kembali ke halaman ujian.
        </p>
        <button id="__zg_back_btn__" style="
          margin-top: 28px;
          padding: 14px 36px;
          background: linear-gradient(135deg, #1A3A6B, #0d5ca8);
          color: white;
          border: none;
          border-radius: 12px;
          font-size: 15px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.2s;
          box-shadow: 0 4px 20px rgba(26,58,107,0.5);
        ">
          ← Kembali ke Ujian
        </button>
      </div>
      <style>
        @keyframes zgShake {
          0%,100% { transform: translateX(0); }
          20% { transform: translateX(-10px); }
          40% { transform: translateX(10px); }
          60% { transform: translateX(-8px); }
          80% { transform: translateX(8px); }
        }
        @keyframes zgPulse {
          0%,100% { transform: scale(1); }
          50% { transform: scale(1.1); }
        }
        #__zg_back_btn__:hover {
          transform: translateY(-2px);
          box-shadow: 0 8px 24px rgba(26,58,107,0.6) !important;
        }
      </style>
    `;

    document.body?.appendChild(banner);

    const btn = document.getElementById('__zg_back_btn__');
    if (btn) {
      btn.addEventListener('click', () => {
        banner.remove();
        warningShown = false;
        window.history.back();
      });
    }

    // Auto-dismiss after 6 seconds
    setTimeout(() => {
      banner.remove();
      warningShown = false;
    }, 6000);
  }

  function escapeHtml(str) {
    const d = document.createElement('div');
    d.appendChild(document.createTextNode(str));
    return d.innerHTML;
  }

  // ── Apply all security measures ──────────────────────────────
  function applySecurityMeasures() {
    // blockContextMenu sudah dipanggil saat injeksi — skip agar tidak double-bind
    blockCopyPaste();
    blockKeyboardShortcuts();
    blockPrint();
    blockTextSelection();
    monitorVisibility();
    disableDevTools();
    clearClipboardPeriodically();
    injectSecurityStyles();
    injectDatePickerBridge();
    watchFullscreen();           // Pantau jika user keluar fullscreen
  }

  // ── [REMOVED] requestFullscreenSafe ───────────────────────────
  // Fullscreen sekarang ditangani sepenuhnya oleh background.js
  // via chrome.windows.update({ state: 'fullscreen' }) yang tidak
  // memerlukan user gesture — berbeda dengan DOM requestFullscreen().
  function requestFullscreenSafe() { /* no-op, handled by background */ }

  // ── Watcher: deteksi jika user tekan Escape keluar fullscreen ──
  // Re-fullscreen dihandle oleh background via handleViolation
  function watchFullscreen() {
    if (fullscreenWatcherStarted) return;
    fullscreenWatcherStarted = true;

    document.addEventListener('fullscreenchange', () => {
      if (!isExamActive) return;
      if (!document.fullscreenElement) {
        // Catat pelanggaran — background akan re-apply fullscreen via handleViolation
        reportViolation('Keluar dari fullscreen (Escape) terdeteksi!');
      }
    });
  }

  // ── 1. Block right-click context menu (already bound at top) ─
  // Fungsi ini dipertahankan agar tidak breaking jika dipanggil
  function blockContextMenu() {
    // Already bound globally at injection time — no-op
  }

  // ── 2. Block copy / cut / paste ──────────────────────────────
  function blockCopyPaste() {
    ['copy', 'cut', 'paste'].forEach(evt => {
      document.addEventListener(evt, (e) => {
        if (!isExamActive) return;
        e.preventDefault();
        e.stopPropagation();
        if (evt === 'copy' || evt === 'cut') {
          reportViolation(`Percobaan ${evt === 'copy' ? 'menyalin' : 'memotong'} teks terdeteksi!`);
        }
        if (evt === 'paste') {
          reportViolation('Percobaan paste dari clipboard terdeteksi!');
        }
      }, true);
    });
  }

  // ── 3. Block dangerous keyboard shortcuts ────────────────────
  const BLOCKED_SHORTCUTS = [
    // DevTools
    { key: 'F12' },
    { key: 'I', ctrl: true, shift: true },  // Ctrl+Shift+I
    { key: 'J', ctrl: true, shift: true },  // Ctrl+Shift+J
    { key: 'C', ctrl: true, shift: true },  // Ctrl+Shift+C (inspect element)
    { key: 'U', ctrl: true },               // Ctrl+U (view source)
    // Print
    { key: 'P', ctrl: true },               // Ctrl+P
    // Save
    { key: 'S', ctrl: true },               // Ctrl+S
    // Find (allows seeing source hints)
    { key: 'F', ctrl: true },               // Ctrl+F
    // New tab / window
    { key: 'T', ctrl: true },               // Ctrl+T
    { key: 'N', ctrl: true },               // Ctrl+N
    // History
    { key: 'H', ctrl: true },               // Ctrl+H
    // Refresh (prevent accidental data loss)
    { key: 'F5' },
    { key: 'R', ctrl: true },               // Ctrl+R
    // Zoom (prevent text extraction tricks)
    { key: '+', ctrl: true },
    { key: '-', ctrl: true },
    { key: '0', ctrl: true },
    // Screenshot via browser (some OS combos)
    { key: 'PrintScreen' },
    // Fullscreen (prevent leaving kiosk accidentally)
    { key: 'F11' },
  ];

  function blockKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
      if (!isExamActive) return;

      for (const shortcut of BLOCKED_SHORTCUTS) {
        const keyMatch = e.key === shortcut.key || e.code === shortcut.key;
        const ctrlMatch = shortcut.ctrl ? (e.ctrlKey || e.metaKey) : true;
        const shiftMatch = shortcut.shift ? e.shiftKey : !e.shiftKey || shortcut.ctrl;

        if (keyMatch && ctrlMatch && (shortcut.shift ? shiftMatch : true)) {
          // Special case: allow ctrl+shift combos only when shift is required
          if (shortcut.shift && !e.shiftKey) continue;
          if (!shortcut.ctrl && (e.ctrlKey || e.metaKey)) continue;

          e.preventDefault();
          e.stopPropagation();

          // Only report notable shortcuts, not all
          if (['F12', 'F5', 'U', 'I', 'J', 'C', 'PrintScreen'].includes(shortcut.key)) {
            reportViolation(`Shortcut terlarang ditekan: ${formatShortcut(shortcut)}`);
          }
          return;
        }
      }
    }, true);
  }

  function formatShortcut(s) {
    let parts = [];
    if (s.ctrl) parts.push('Ctrl');
    if (s.shift) parts.push('Shift');
    parts.push(s.key);
    return parts.join('+');
  }

  // ── 4. Block print ───────────────────────────────────────────
  function blockPrint() {
    window.addEventListener('beforeprint', (e) => {
      if (!isExamActive) return;
      e.preventDefault();
      reportViolation('Percobaan print halaman terdeteksi!');
      // Immediately close print dialog by overriding
      window.onbeforeprint = () => {
        window.stop?.();
      };
    });

    // Also override print function
    const originalPrint = window.print;
    window.print = function () {
      if (isExamActive) {
        reportViolation('Percobaan print via JavaScript terdeteksi!');
        return;
      }
      return originalPrint.apply(this, arguments);
    };
  }

  // ── 5. Block text selection ──────────────────────────────────
  function blockTextSelection() {
    document.addEventListener('selectstart', (e) => {
      if (!isExamActive) return;
      // Allow in input fields
      if (['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
      e.preventDefault();
    }, true);

    document.addEventListener('dragstart', (e) => {
      if (!isExamActive) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
  }

  // ── 6. Monitor page visibility (Alt+Tab, minimize) ──────────
  function monitorVisibility() {
    document.addEventListener('visibilitychange', () => {
      if (!isExamActive) return;
      if (document.visibilityState === 'hidden') {
        reportViolation('Halaman ditinggalkan / tab disembunyikan!');
      }
    });

    window.addEventListener('blur', () => {
      if (!isExamActive) return;
      // Small delay to avoid false positives from popups
      setTimeout(() => {
        if (!document.hasFocus() && isExamActive) {
          reportViolation('Browser kehilangan fokus!');
        }
      }, 1500);
    });
  }

  // ── 7. Anti DevTools detection ────────────────────────────────
  function disableDevTools() {
    // Detect devtools open via resize trick
    const threshold = 160;
    let devtoolsOpen = false;

    const checkDevTools = () => {
      if (!isExamActive) return;
      const widthDiff = window.outerWidth - window.innerWidth;
      const heightDiff = window.outerHeight - window.innerHeight;

      if ((widthDiff > threshold || heightDiff > threshold) && !devtoolsOpen) {
        devtoolsOpen = true;
        reportViolation('DevTools / Inspect Element kemungkinan dibuka!');
      } else if (widthDiff <= threshold && heightDiff <= threshold) {
        devtoolsOpen = false;
      }
    };

    setInterval(checkDevTools, 1000);

    // Also override console to detect access
    const originalConsoleLog = console.log;
    let consoleAccessed = false;
    Object.defineProperty(console, '_zenGateCheck', {
      get: function () {
        if (isExamActive && !consoleAccessed) {
          consoleAccessed = true;
          reportViolation('Console/DevTools diakses!');
        }
        return undefined;
      }
    });
  }

  // ── 8. Clear clipboard periodically ──────────────────────────
  function clearClipboardPeriodically() {
    const clearClipboard = async () => {
      if (!isExamActive) return;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText('');
        }
      } catch (e) {
        // Clipboard API requires user gesture in some contexts — ignore
      }
    };

    setInterval(clearClipboard, 5000);
  }

  // ── 9. Inject security CSS ────────────────────────────────────
  function injectSecurityStyles() {
    const style = document.createElement('style');
    style.id = '__zengate_security_styles__';
    style.textContent = `
      /* Block text selection on non-input elements */
      *:not(input):not(textarea):not([contenteditable="true"]) {
        -webkit-user-select: none !important;
        -moz-user-select: none !important;
        user-select: none !important;
      }
      /* Block image dragging */
      img, a {
        -webkit-user-drag: none !important;
        user-drag: none !important;
        pointer-events: auto;
      }
    `;
    if (document.head) {
      document.head.appendChild(style);
    } else {
      document.addEventListener('DOMContentLoaded', () => {
        document.head?.appendChild(style);
      });
    }
  }

  // ── 10. Date picker bridge (prevent false positive on input) ─
  function injectDatePickerBridge() {
    document.addEventListener('DOMContentLoaded', () => {
      const bindPicker = (input) => {
        if (input.dataset.zgBound) return;
        input.dataset.zgBound = '1';
        // Date/time inputs cause blur events — flag them
        input.addEventListener('focus', () => { window.__zgPickerOpen = true; });
        input.addEventListener('blur', () => {
          setTimeout(() => { window.__zgPickerOpen = false; }, 1000);
        });
      };

      document.querySelectorAll('input[type="date"], input[type="time"], input[type="datetime-local"]')
        .forEach(bindPicker);

      const observer = new MutationObserver(() => {
        document.querySelectorAll(
          'input[type="date"]:not([data-zg-bound]),' +
          'input[type="time"]:not([data-zg-bound]),' +
          'input[type="datetime-local"]:not([data-zg-bound])'
        ).forEach(bindPicker);
      });
      observer.observe(document.documentElement, { childList: true, subtree: true });
    });
  }

  console.log('[ZenGate] Content script loaded — exam security active');
})();
