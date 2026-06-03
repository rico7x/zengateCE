# ZenGate Exam Browser — Chrome Extension

Versi 1.0.0 | Chrome 112+

---

## 🛡️ Fitur Keamanan

| # | Fitur | Status |
|---|-------|--------|
| 1 | Blokir klik kanan (context menu) | ✅ |
| 2 | Blokir copy / cut / paste | ✅ |
| 3 | Blokir DevTools (F12, Ctrl+Shift+I/J/C) | ✅ |
| 4 | Blokir View Source (Ctrl+U) | ✅ |
| 5 | Blokir Print (Ctrl+P) | ✅ |
| 6 | Blokir tab baru (Ctrl+T, Ctrl+N) | ✅ |
| 7 | Blokir navigasi ke luar domain ujian | ✅ |
| 8 | Deteksi & lapor pindah tab | ✅ |
| 9 | Deteksi & lapor browser kehilangan fokus | ✅ |
| 10 | Deteksi DevTools via window resize | ✅ |
| 11 | Auto-clear clipboard setiap 5 detik | ✅ |
| 12 | Blokir text selection (non-input) | ✅ |
| 13 | Blokir drag & drop | ✅ |
| 14 | Blokir keyboard refresh (F5, Ctrl+R) | ✅ |
| 15 | Warning banner saat pelanggaran | ✅ |
| 16 | Log pelanggaran real-time di popup | ✅ |
| 17 | Timer durasi ujian | ✅ |
| 18 | Notifikasi Chrome saat pelanggaran | ✅ |

---

## 📦 Cara Install (Developer Mode)

1. Buka Chrome → ketik di address bar: `chrome://extensions`
2. Aktifkan **Developer Mode** (pojok kanan atas)
3. Klik **"Load unpacked"**
4. Pilih folder ini: `chrome-extension/`
5. Extension **ZenGate Exam Browser** akan muncul di toolbar

---

## 🚀 Cara Penggunaan

1. Klik icon ZenGate di toolbar Chrome
2. Masukkan **URL ujian** (contoh: `https://cbt.sekolah.sch.id/exam/123`)
3. Klik **"Mulai Ujian Aman"**
4. Extension akan:
   - Membuka URL tersebut
   - Mengaktifkan semua proteksi keamanan
   - Memblokir akses ke tab/situs lain
5. Saat ujian selesai, klik icon ZenGate → **"Akhiri Ujian"**

---

## ⚠️ Keterbatasan (dibanding Native App)

Chrome Extension **tidak bisa** melakukan:
- ❌ Blokir screenshot OS (Win+PrintScreen)
- ❌ Blokir Alt+Tab ke aplikasi lain (hanya bisa mendeteksi & catat)
- ❌ Blokir screen recording software
- ❌ Kiosk mode penuh (gunakan `--kiosk` flag Chrome untuk ini)
- ❌ Blokir notifikasi OS

Untuk keamanan maksimal, jalankan Chrome dengan mode kiosk:
```batch
"C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk --disable-features=ChromeWhatsNewUI https://cbt.sekolah.sch.id
```

---

## 📁 Struktur File

```
chrome-extension/
├── manifest.json       # Konfigurasi extension (Manifest V3)
├── background.js       # Service worker — monitor tab & navigasi
├── content.js          # Injeksi keamanan ke halaman
├── popup.html          # UI popup extension
├── popup.css           # Styling popup
├── popup.js            # Logic popup
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```
