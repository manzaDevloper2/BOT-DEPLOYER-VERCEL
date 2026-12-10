<div align="center">

<img src="assets/banner.svg" alt="M4NZ4DEV" width="100%"/>

<a href="https://github.com/manzaDevloper2/REPO-NAME">
  <img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=20&duration=3000&pause=900&color=00E5A0&center=true&vCenter=true&width=640&lines=Deploy+Vercel+langsung+dari+Telegram+%F0%9F%A4%96;Kirim+zip+%E2%86%92+live+dalam+hitungan+detik+%E2%9A%A1;Batch+deploy+sampai+50+project+%F0%9F%9A%80;Pause+%C2%B7+Resume+%C2%B7+Stop+kapan+aja+%F0%9F%8E%9B%EF%B8%8F" alt="Typing animation"/>
</a>

# 🤖 Mann Project Deployer

**Telegram bot untuk deploy & kelola project Vercel langsung dari chat.**
*Deploy to Vercel from Telegram: upload an archive, go live in seconds, and manage every project without leaving the chat.*

<p>
  <img src="https://img.shields.io/badge/node-%3E%3D18-3c873a?style=for-the-badge&logo=node.js&logoColor=white" alt="Node"/>
  <img src="https://img.shields.io/badge/version-2.0.0-3978ff?style=for-the-badge" alt="Version"/>
  <img src="https://img.shields.io/badge/Vercel-API-000000?style=for-the-badge&logo=vercel&logoColor=white" alt="Vercel"/>
  <img src="https://img.shields.io/badge/Telegram-Bot-26A5E4?style=for-the-badge&logo=telegram&logoColor=white" alt="Telegram"/>
  <img src="https://img.shields.io/badge/runs%20on-VPS%20%7C%20Termux-1f2937?style=for-the-badge&logo=linux&logoColor=white" alt="Platform"/>
</p>

<p>
  <a href="https://manzabioku.vercel.app"><img src="https://img.shields.io/badge/Bio-manzabioku-000000?style=flat-square&logo=vercel&logoColor=white" alt="Bio"/></a>
  <a href="https://github.com/manzaDevloper2"><img src="https://img.shields.io/badge/GitHub-manzaDevloper2-181717?style=flat-square&logo=github&logoColor=white" alt="GitHub"/></a>
  <a href="https://t.me/MANZADEVVIP"><img src="https://img.shields.io/badge/Telegram-MANZADEVVIP-26A5E4?style=flat-square&logo=telegram&logoColor=white" alt="Telegram"/></a>
  <a href="https://www.tiktok.com/@its_manzadev"><img src="https://img.shields.io/badge/TikTok-its__manzadev-000000?style=flat-square&logo=tiktok&logoColor=white" alt="TikTok"/></a>
  <a href="https://www.instagram.com/komang_pradny"><img src="https://img.shields.io/badge/Instagram-komang__pradny-E4405F?style=flat-square&logo=instagram&logoColor=white" alt="Instagram"/></a>
</p>

</div>

---

## ✨ Fitur / Features

**🚀 Deploy**
- Deploy dari file **ZIP** atau **repo GitHub** / Deploy from a ZIP upload or a GitHub repo
- **Batch deploy** 1–50 project sekaligus / up to 50 projects in one run
- Animasi progress, **pause / resume / stop** di tengah jalan / live progress with pause, resume and stop
- Link langsung setelah deploy / instant links when done

**🏷️ Naming**
- Nomor urut otomatis (`prefix-01`, `prefix-02`, …) / sequential
- Nama acak kata (`quantum-falcon-4821`) / random words
- Nama acak alfanumerik / random alphanumeric
- Nama manual untuk 1 project / manual name
- Prefix, padding, dan start number bisa diatur per user / per-user naming settings

**🗂️ Manajemen Project / Project Management**
- List dengan pagination, pencarian, pilih satu / pilih semua / list, search, multi-select
- Build logs, daftar deployment, redeploy, duplicate, rename
- Env vars & domains per project
- Salin semua link, hapus massal / copy all links, bulk delete

**🔐 Akses & Keamanan / Access & Security**
- Mode **owner** + **multi-user** dengan sistem approve / blokir / owner mode with an approval flow
- **Token Manager**: banyak token Vercel, ganti kapan saja / multiple Vercel tokens, switch anytime
- Rate limit, session timeout, history & dashboard, info akun & limit

---

## 🧱 Blueprint

```
botdeploy/
├── bot.js          # inti bot: config, handler, deploy engine, UI menu
├── index.js        # entry point (require ./bot.js)
├── run.sh          # runner dengan auto-restart (VPS / Termux)
├── package.json    # dependency & script
├── .gitignore
│
│   # dibuat otomatis saat bot jalan (sudah di-ignore git)
├── data.json       # database lokal: user, token, setting, history
├── audit.log       # catatan aktivitas
├── backups/        # backup data
└── export-*.json, links-*.txt, names-*.txt, project-*.txt   # hasil export
```

**Alur kerja / Flow**

```
Telegram ──► bot.js ──► Vercel API (api.vercel.com)
   │            │
   │            ├── data.json   (user, token, setting)
   │            └── audit.log   (aktivitas)
   └── kirim ZIP / pilih GitHub ──► deploy ──► link live
```

**Dependency:** `node-telegram-bot-api` · `axios` · `adm-zip` · `form-data`

---

## ⚙️ Yang Wajib Diganti / What You Must Change

Buka `bot.js`, bagian **KONFIGURASI WAJIB** (baris ±17–19):

| Variabel | Ganti dengan | Wajib |
|---|---|:---:|
| `TG_TOKEN` | Token bot dari [@BotFather](https://t.me/BotFather) | ✅ |
| `OWNER_IDS` | ID Telegram kamu, contoh `[123456789]`. Cek lewat [@userinfobot](https://t.me/userinfobot) | ✅ |
| `VERCEL_TOKENS` | Token Vercel (env, pisahkan dengan koma). Bisa juga ditambah lewat menu **Token Manager** | ✅* |

\* Minimal 1 token Vercel, lewat env atau lewat menu bot.

Buat token Vercel di: **Vercel Dashboard → Settings → Tokens**.

**Opsional (bagian KONFIGURASI):**

| Variabel | Default | Fungsi |
|---|---|---|
| `BASE_PREFIX` | `you-project-gen-123-2026116` | Prefix nama project default, **ganti ke milikmu** |
| `PADDING` | `2` | Jumlah digit nomor urut (`01`, `02`) |
| `MAX_BATCH` | `50` | Batas project per sekali deploy |
| `RATE_LIMIT` | `20` | Batas request per user |
| `SESSION_TTL` | `30 menit` | Masa aktif sesi |

> 🔒 **Jangan commit token asli ke repo publik.** Lebih aman pakai environment variable:
> ```js
> const TG_TOKEN  = process.env.TG_TOKEN;
> const OWNER_IDS = (process.env.OWNER_IDS || '').split(',').map(Number).filter(Boolean);
> ```

---

## 🚀 Cara Jalanin / Quick Start

```bash
# 1. clone
git clone https://github.com/manzaDevloper2/REPO-NAME.git
cd REPO-NAME

# 2. install
npm install

# 3. isi token (lihat bagian "Yang Wajib Diganti"), lalu jalankan
npm start
```

**Dengan auto-restart (disarankan untuk VPS / Termux):**

```bash
chmod +x run.sh
./run.sh
```

**Pakai environment variable:**

```bash
export VERCEL_TOKENS="token_satu,token_dua"
npm start
```

**Cek syntax sebelum jalan:**

```bash
npm run check
```

---

## 📲 Cara Pakai / Usage

1. Kirim `/start` ke bot kamu
2. Tekan **DEPLOY BARU**
3. Kirim file ZIP, atau pilih **Ambil dari GitHub**
4. Pilih jumlah project & mode nama
5. Konfirmasi, lalu tunggu link-nya muncul

User non-owner harus menekan **Minta Akses** dulu, lalu owner menyetujui lewat tombol **Approve** / **Blokir**.

---

## 🛠️ Requirements

- Node.js **18+**
- Akun Vercel + API token
- Bot Telegram dari BotFather
- Server yang jalan terus: VPS, Termux, atau mesin lokal

---

## ⚠️ Disclaimer

Gunakan sesuai [Terms of Service Vercel](https://vercel.com/legal/terms). Kamu bertanggung jawab atas project dan akun yang kamu kelola lewat bot ini.

---

## 👤 Author

**M4NZ4DEV** · dev Indonesia 🇮🇩 · ship dulu, rapihin belakangan 🛠️

| | |
|---|---|
| 🌐 Semua link / All links | [manzabioku.vercel.app](https://manzabioku.vercel.app) |
| 💻 GitHub | [@manzaDevloper2](https://github.com/manzaDevloper2) |
| ✈️ Telegram | [@MANZADEVVIP](https://t.me/MANZADEVVIP) |
| 🎵 TikTok | [@its_manzadev](https://www.tiktok.com/@its_manzadev) |
| 📸 Instagram | [@komang_pradny](https://www.instagram.com/komang_pradny) |
| 💬 Grup WhatsApp | [Join komunitas](https://chat.whatsapp.com/EXfAJxG9j17DWf7nWXmFmH) |

## 💸 Support

Suka project ini? Dukung biar makin banyak update / Enjoy the project? Support future updates:

<a href="https://manzabioku.vercel.app/bayar.html?b=1"><img src="https://img.shields.io/badge/Support%20via%20QRIS-00e5a0?style=for-the-badge&logo=ko-fi&logoColor=black" alt="Support"/></a>

⭐ Kasih star kalau kepake / Star the repo if it helped you.

<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=gradient&customColorList=12,20,24&height=120&section=footer" width="100%" alt="footer"/>

</div>
