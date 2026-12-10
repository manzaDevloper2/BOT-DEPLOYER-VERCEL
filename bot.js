// ═════════════════════════════════════════════════════════════
// MANN PROJECT DEPLOYER — bot.js
// v2.0 — UPGRADED: animasi deploy, pause/resume, nama acak,
//         link langsung, pilih/pilih semua, warna tombol,
//         peringatan file, nama default username, fitur lengkap
// ═════════════════════════════════════════════════════════════

const TelegramBot = require('node-telegram-bot-api');
const axios       = require('axios');
const AdmZip      = require('adm-zip');
const crypto      = require('crypto');
const FormData    = require('form-data');
const fs          = require('fs');
const path        = require('path');

// ─── KONFIGURASI WAJIB ────────────────────────────────────────
const TG_TOKEN     = 'PAKE-TOKEN-BOT-LU';
const OWNER_IDS    = [ID-TELEGRAM-LU];
const OWNER_TOKENS = (process.env.VERCEL_TOKENS || '').split(',').map(t => t.trim()).filter(Boolean);

// ─── KONFIGURASI ──────────────────────────────────────────────
const BASE_PREFIX = 'you-project-gen-123-2026116';
const PADDING     = 2;
const MAX_BATCH   = 50;
const RATE_LIMIT  = 20;
const SESSION_TTL = 30 * 60 * 1000;

// ─── NAMA ACAK (adjective + noun) ────────────────────────────
const ADJECTIVES = [
  // ⚡ ELEMEN & ALAM
  'fire','water','earth','air','lightning','ice','shadow','light','void','storm',
  'magma','frost','solar','lunar','plasma','toxic','cosmic','iron','steel','wood',
  'crystal','nebula','galaxy','quantum','cyber','neon','blood','spirit','sonic','wind',
  'blazing','freezing','burning','frozen','misty','foggy','cloudy','sunny','rainy','snowy',
  
  // 🚀 TECH & CYBER
  'digital','virtual','stealth','rapid','hyper','ultra','mega','nano','micro','macro',
  'prime','absolute','supreme','endless','infinite','hidden','secret','ancient','future','modern',
  'retro','holographic','magnetic','electric','kinetic','static','dynamic','fluid','solid','gaseous',
  'organic','synthetic','artificial','natural','cybernetic','wireless','wired','optical','sonic','atomic',
  
  // 🧠 ABSTRAK & KONSEP
  'eternal','infernal','celestial','abyssal','divine','cursed','blessed','holy','dark','bright',
  'silent','bold','wild','sharp','cool','deep','clean','pure','raw','hot',
  'blue','red','gold','silver','black','white','gray','crimson','azure','emerald',
  'swift','fast','quick','slow','lazy','active','passive','clear','heavy','light',
  'tough','soft','rough','smooth','blunt','chaotic','peaceful','violent','brutal','gentle',
  'alpha','beta','gamma','delta','omega','sigma','theta','zeta','apex','zenith',
  'phantom','ghostly','spectral','invisible','unseen','unknown','mythic','legendary','epic','rare'
];

const NOUNS = [
  // 🦊 HEWAN & MAKHLUK
  'fox','wolf','hawk','bear','lion','crow','shark','tiger','panther','leopard',
  'jaguar','cheetah','raven','owl','eagle','falcon','whale','dolphin','snake','viper',
  'cobra','python','dragon','phoenix','griffin','unicorn','pegasus','golem','titan','giant',
  'dwarf','elf','fairy','demon','angel','spirit','ghost','phantom','wraith','zombie',
  'vampire','werewolf','cyborg','android','robot','machine','beast','monster','creature','entity',
  
  // ⚙️ ENGINE & TECH
  'engine','api','core','node','flux','grid','hub','matrix','sync','flow',
  'byte','data','stack','logic','gateway','proxy','server','worker','system','socket',
  'kernel','router','switch','bridge','link','chain','network','web','net','cloud',
  'edge','center','base','queue','heap','tree','graph','map','set','array',
  'vector','list','buffer','cache','store','drive','disk','chip','board','circuit',
  'processor','memory','sensor','laser','radar','pulse','signal','wave','beam','stream',
  
  // 🌪️ OBJEK & ALAM
  'storm','fire','wave','peak','rock','zone','blade','shield','arrow','sword',
  'hammer','axe','spear','bow','staff','wand','crown','ring','orb','gem',
  'crystal','stone','metal','steel','iron','gold','silver','diamond','ruby','sapphire',
  'star','moon','sun','comet','meteor','planet','void','space','abyss','realm'
];

const RAND_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

function randomName(suffix = null) {
  const adj  = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  const isFour = Math.random() > 0.5;
  const num  = isFour
    ? Math.floor(Math.random() * 9000) + 1000
    : Math.floor(Math.random() * 900)  + 100;

  const base = `${adj}-${noun}-${num}`;

  if (suffix) {
    // sanitize suffix: only lowercase alphanumeric + hyphen
    const s = String(suffix).toLowerCase().replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '');
    if (s) return `${base}-${s}`;
  }
  return base;
}

// generate purely random alphanumeric name (A-Z 0-9 style, 8 chars)
function randomAlphaName(suffix = null) {
  let r = '';
  for (let i = 0; i < 8; i++) r += RAND_CHARS[Math.floor(Math.random() * RAND_CHARS.length)];
  // ensure starts with letter
  if (/^\d/.test(r)) r = RAND_CHARS[Math.floor(Math.random() * 26)] + r.slice(1);
  const base = r;
  if (suffix) {
    const s = String(suffix).toLowerCase().replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '');
    if (s) return `${base}-${s}`;
  }
  return base;
}

// ─── PATH & API ───────────────────────────────────────────────
const DATA_FILE = path.join(__dirname, 'data.json');
const VC_API    = 'https://api.vercel.com';
const TIMEOUT   = 30000;
const NAME_RE   = /^[a-z0-9][a-z0-9-]{0,98}[a-z0-9]$/;

const bot = new TelegramBot(TG_TOKEN, { polling: true });

// ─── DEPLOY QUEUE (pause/resume) ─────────────────────────────
const deployQueues = {}; // chatId -> { running, paused, queue, results, msgId, total }

// ─── SAFE WRAPPER ─────────────────────────────────────────────
const CBMAP = new Map();
let CBN = 0;

function shortCb(s) {
  if (typeof s !== 'string' || Buffer.byteLength(s) <= 64) return s;
  const id = ++CBN;
  CBMAP.set(id, s);
  if (CBMAP.size > 5000) CBMAP.delete(CBMAP.keys().next().value);
  return `~${id}`;
}

function fixMarkup(opts) {
  const kb = opts && opts.reply_markup && opts.reply_markup.inline_keyboard;
  if (!kb) return opts;
  return {
    ...opts,
    reply_markup: {
      ...opts.reply_markup,
      inline_keyboard: kb.map(row => row.map(b =>
        b.callback_data ? { ...b, callback_data: shortCb(b.callback_data) } : b)),
    },
  };
}

function escMd(s) { return String(s ?? '').replace(/([_*`\[])/g, '\\$1'); }
function plainText(t) { return String(t).replace(/\\([_*`\[])/g, '$1').replace(/[*`]/g, ''); }
function isParseErr(e) { return /can't parse entities|can't find end|parse entities/i.test(String(e && e.message)); }

const _tgSend = bot.sendMessage.bind(bot);
const _tgEdit = bot.editMessageText.bind(bot);

bot.sendMessage = async (chatId, text, opts = {}) => {
  text = String(text);
  if (text.length > 4096) text = text.slice(0, 4090) + '…';
  opts = fixMarkup(opts);
  try { return await _tgSend(chatId, text, opts); }
  catch (e) {
    if (isParseErr(e)) {
      const o = { ...opts }; delete o.parse_mode;
      return await _tgSend(chatId, plainText(text), o);
    }
    throw e;
  }
};

bot.editMessageText = async (text, opts = {}) => {
  text = String(text);
  if (text.length > 4096) text = text.slice(0, 4090) + '…';
  opts = fixMarkup(opts);
  try { return await _tgEdit(text, opts); }
  catch (e) {
    const m = String(e && e.message);
    if (/message is not modified/i.test(m)) return null;
    if (isParseErr(e)) {
      const o = { ...opts }; delete o.parse_mode;
      try { return await _tgEdit(plainText(text), o); }
      catch (e2) { if (/message is not modified/i.test(String(e2 && e2.message))) return null; throw e2; }
    }
    throw e;
  }
};

// ─── MAINTENANCE GATE ─────────────────────────────────────────
const _tgOnText = bot.onText.bind(bot);
bot.onText = (re, cb) => _tgOnText(re, (msg, match) => {
  if (maintenanceBlocked(msg.chat.id)) return;
  return cb(msg, match);
});

const _maintNotified = {};
function maintenanceBlocked(chatId) {
  if (!DB.maintenance || isOwner(chatId)) return false;
  const now = Date.now();
  if (!_maintNotified[chatId] || now - _maintNotified[chatId] > 15000) {
    _maintNotified[chatId] = now;
    _tgSend(chatId, '🛠 Bot sedang maintenance. Coba lagi nanti.').catch(() => {});
  }
  return true;
}

// ─── LOGGING ──────────────────────────────────────────────────
const C = {
  INFO: '\x1b[36m', OK: '\x1b[32m', WARN: '\x1b[33m',
  ERR:  '\x1b[31m', TX: '\x1b[35m', RESET: '\x1b[0m',
};

function log(tag, msg) {
  const t = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const c = C[tag] || C.INFO;
  console.log(`${c}[${t}] ${String(tag).padEnd(4)}${C.RESET} ${msg}`);
}

// ─── DATA STORE ───────────────────────────────────────────────
let DB = {
  users: {},
  whitelist: [],
  owner_tokens_bot: [],
  owner_active: 0,
  global_settings: { prefix: BASE_PREFIX, padding: PADDING, start: 1, rate_limit: RATE_LIMIT },
  maintenance: false,
  open_access: false,
  blocked: [],
  rate: {},
  history: [],
};

function loadData() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
      DB = { ...DB, ...raw };
      DB.users = DB.users || {};
      DB.whitelist = DB.whitelist || [];
      DB.owner_tokens_bot = DB.owner_tokens_bot || [];
      DB.history = DB.history || [];
      for (const u of Object.values(DB.users)) {
        u.tokens = (u.tokens || [])
          .map((t, i) => (typeof t === 'string'
            ? { token: t, label: `token-${i + 1}`, added_at: new Date().toISOString() } : t))
          .filter(t => t && typeof t.token === 'string' && t.token);
        if (!(u.active_token >= 0) || u.active_token >= u.tokens.length) u.active_token = 0;
      }
      DB.owner_tokens_bot = (DB.owner_tokens_bot || []).filter(t => typeof t === 'string' && t);
      DB.blocked = DB.blocked || [];
      DB.open_access = !!DB.open_access;
      DB.global_settings = { prefix: BASE_PREFIX, padding: PADDING, start: 1, rate_limit: RATE_LIMIT, ...(DB.global_settings || {}) };
      DB.rate = DB.rate || {};
      log('OK', `data.json dimuat — ${Object.keys(DB.users).length} user`);
    } else {
      log('INFO', 'data.json belum ada — mulai kosong');
    }
  } catch (e) {
    log('WARN', `data.json rusak: ${e.message.slice(0, 60)}`);
    DB = { ...DB, users: {}, whitelist: [], owner_tokens_bot: [], history: [], rate: {} };
  }
}

function saveData() {
  try { fs.writeFileSync(DATA_FILE, JSON.stringify(DB, null, 2)); }
  catch (e) { log('WARN', `gagal simpan: ${e.message.slice(0, 60)}`); }
}

// ─── TOKEN HELPERS ────────────────────────────────────────────
function allOwnerTokens() {
  const merged = [...OWNER_TOKENS, ...DB.owner_tokens_bot];
  const seen = new Set();
  return merged.filter(t => { if (!t || seen.has(t)) return false; seen.add(t); return true; });
}

function getOwnerToken() {
  const all = allOwnerTokens();
  return all[DB.owner_active] || all[0] || null;
}

function getUserToken(chatId) {
  const u = DB.users[chatId];
  if (!u || !u.tokens || !u.tokens.length) return null;
  return u.tokens[u.active_token || 0]?.token || u.tokens[0].token;
}

function getUserSettings(chatId) {
  const g = DB.global_settings;
  const u = DB.users[chatId]?.settings || {};
  return {
    prefix:  u.prefix  ?? g.prefix,
    padding: u.padding ?? g.padding,
    start:   u.start   ?? g.start,
  };
}

function getTokenFor(chatId) {
  return isOwner(chatId) ? getOwnerToken() : getUserToken(chatId);
}

// ─── ROLE HELPERS ─────────────────────────────────────────────
function isOwner(chatId) { return OWNER_IDS.includes(chatId); }
function isBlocked(chatId) { return (DB.blocked || []).includes(chatId); }
function isWhitelisted(chatId) {
  if (isOwner(chatId)) return true;
  if (isBlocked(chatId)) return false;
  return DB.whitelist.includes(chatId) || !!DB.open_access;
}
function approveUser(id) {
  if (!DB.whitelist.includes(id)) DB.whitelist.push(id);
  DB.blocked = (DB.blocked || []).filter(x => x !== id);
}
function revokeUser(id) {
  DB.whitelist = DB.whitelist.filter(x => x !== id);
  if (!DB.blocked.includes(id)) DB.blocked.push(id);
  if (DB.users[id]) { DB.users[id].tokens = []; DB.users[id].active_token = 0; }
}

// ─── RATE LIMIT ───────────────────────────────────────────────
function checkRate(chatId) {
  if (isOwner(chatId)) return true;
  const today = new Date().toISOString().slice(0, 10);
  const r = DB.rate[chatId];
  if (!r || r.date !== today) { DB.rate[chatId] = { date: today, count: 0 }; return true; }
  return r.count < DB.global_settings.rate_limit;
}

function bumpRate(chatId, n = 1) {
  if (isOwner(chatId)) return;
  const today = new Date().toISOString().slice(0, 10);
  if (!DB.rate[chatId] || DB.rate[chatId].date !== today) DB.rate[chatId] = { date: today, count: 0 };
  DB.rate[chatId].count += n;
}

function rateLeft(chatId) {
  if (isOwner(chatId)) return '∞';
  const today = new Date().toISOString().slice(0, 10);
  const r = DB.rate[chatId];
  if (!r || r.date !== today) return DB.global_settings.rate_limit;
  return Math.max(0, DB.global_settings.rate_limit - r.count);
}

// ─── STATE MANAGER ────────────────────────────────────────────
const state = {};

function setState(chatId, step, data) { state[chatId] = { step, data: data || {}, ts: Date.now() }; }
function getState(chatId) {
  const s = state[chatId];
  if (!s) return null;
  if (Date.now() - s.ts > SESSION_TTL) { delete state[chatId]; return null; }
  return s;
}
function clearState(chatId) { delete state[chatId]; }

// ─── HISTORY ──────────────────────────────────────────────────
function addHistory(name, chatId, username, status) {
  DB.history.unshift({ name, user: chatId, username: username || String(chatId), time: new Date().toISOString(), status });
  if (DB.history.length > 200) DB.history.length = 200;
}

// ─── NOTIFY OWNER ─────────────────────────────────────────────
async function notifyOwners(text, extra = {}) {
  for (const id of OWNER_IDS) {
    try { await bot.sendMessage(id, text, { parse_mode: 'Markdown', ...extra }); }
    catch (e) { log('WARN', `notify ${id}: ${e.message.slice(0, 50)}`); }
  }
}

const _accessNotified = {};
async function notifyAccessRequest(from, chatId, force = false) {
  const now = Date.now();
  if (!force && _accessNotified[chatId] && now - _accessNotified[chatId] < 10 * 60 * 1000) return false;
  _accessNotified[chatId] = now;
  await notifyOwners(
    `🙋 *permintaan akses*\n\ndari: ${escMd(from.first_name || '?')}\nusername: @${escMd(from.username || 'no_user')}\nid: \`${chatId}\``,
    { reply_markup: { inline_keyboard: [[
      { text: '✅ Approve', callback_data: `approve_do::${chatId}` },
      { text: '🚫 Blokir', callback_data: `block_do::${chatId}` },
    ]] } });
  return true;
}

async function forwardDocToOwners(msg, extra) {
  for (const id of OWNER_IDS) {
    try {
      await bot.sendDocument(id, msg.document.file_id, {
        caption: `📨 *file masuk*\ndari: ${msg.from.first_name || '?'} (@${escMd(msg.from.username || 'no_user')})\nid: \`${msg.from.id}\`\nfile: \`${msg.document.file_name}\`\nsize: ${(msg.document.file_size / 1024).toFixed(1)} KB` + (extra ? `\n${extra}` : ''),
        parse_mode: 'Markdown',
      });
    } catch (e) { log('WARN', `forward ke owner ${id}: ${e.message.slice(0, 50)}`); }
  }
}

// ═════════════════════════════════════════════════════════════
// VERCEL API
// ═════════════════════════════════════════════════════════════

function vcErr(e) {
  const st = e && e.response && e.response.status;
  const apiMsg = e && e.response && e.response.data && e.response.data.error && e.response.data.error.message;
  if (st === 401) return '401 token tidak valid / sudah dicabut';
  if (st === 403) return '403 ditolak Vercel — akun di-pause atau token scope salah' + (apiMsg ? ` (${apiMsg})` : '');
  if (st === 429) return '429 rate limit — tunggu beberapa menit';
  return String(apiMsg || (e && e.message) || 'unknown').slice(0, 120);
}

function vh(token) { return { Authorization: `Bearer ${token}` }; }

async function vcListAllProjects(token) {
  const all = [];
  let until;
  for (let i = 0; i < 20; i++) {
    const params = { limit: 100 };
    if (until) params.until = until;
    const r = await axios.get(`${VC_API}/v9/projects`, { params, headers: vh(token), timeout: TIMEOUT });
    all.push(...(r.data.projects || []));
    until = r.data.pagination?.next;
    if (!until) break;
  }
  return all;
}

async function vcListProjects(token) { return vcListAllProjects(token); }

async function vcRenameProject(token, name, newName) {
  try {
    const r = await axios.patch(`${VC_API}/v9/projects/${name}`, { name: newName }, { headers: vh(token), timeout: TIMEOUT });
    return r.data;
  } catch (e) { throw new Error(e.response?.data?.error?.message || e.message); }
}

async function vcDomainList(token, name) {
  try {
    const r = await axios.get(`${VC_API}/v9/projects/${name}/domains`, { headers: vh(token), timeout: TIMEOUT });
    return r.data.domains || [];
  } catch { return []; }
}

async function vcDomainAdd(token, name, domain) {
  try {
    const r = await axios.post(`${VC_API}/v10/projects/${name}/domains`, { name: domain }, { headers: vh(token), timeout: TIMEOUT });
    return r.data;
  } catch (e) { throw new Error(e.response?.data?.error?.message || e.message); }
}

async function vcDomainDelete(token, name, domain) {
  try {
    await axios.delete(`${VC_API}/v9/projects/${name}/domains/${domain}`, { headers: vh(token), timeout: TIMEOUT });
    return true;
  } catch { return false; }
}

async function vcDeploymentList(token, projectName, limit = 8) {
  try {
    const r = await axios.get(`${VC_API}/v6/deployments`, { params: { projectId: projectName, limit }, headers: vh(token), timeout: TIMEOUT });
    return r.data.deployments || [];
  } catch { return []; }
}

async function vcAccountInfo(token) {
  const out = { user: null, userErr: null, projects: [], dep24: 0, dep1h: 0, depErr: null };
  try {
    const r = await axios.get(`${VC_API}/v2/user`, { headers: vh(token), timeout: TIMEOUT });
    out.user = r.data.user || null;
  } catch (e) { out.userErr = e.response?.data?.error?.message || e.message; }
  out.projects = await vcListAllProjects(token);
  try {
    const now = Date.now();
    const since24 = now - 24 * 3600 * 1000;
    const since1h = now - 3600 * 1000;
    let until;
    for (let i = 0; i < 30; i++) {
      const params = { limit: 100, since: since24 };
      if (until) params.until = until;
      const r = await axios.get(`${VC_API}/v6/deployments`, { params, headers: vh(token), timeout: TIMEOUT });
      const deps = r.data.deployments || [];
      for (const d of deps) {
        out.dep24++;
        if ((d.created || d.createdAt || 0) >= since1h) out.dep1h++;
      }
      until = r.data.pagination?.next;
      if (!until || deps.length < 100) break;
    }
  } catch (e) { out.depErr = e.response?.data?.error?.message || e.message; }
  return out;
}

async function vcDeploymentFiles(token, depId) {
  const tree = await axios.get(`${VC_API}/v6/deployments/${depId}/files`, { headers: vh(token), timeout: TIMEOUT });
  const out = {};
  async function walk(nodes, prefix) {
    for (const n of nodes || []) {
      if (n.type === 'directory') await walk(n.children, prefix + n.name + '/');
      else if (n.type === 'file') {
        const f = await axios.get(`${VC_API}/v7/deployments/${depId}/files/${n.uid}`,
          { headers: vh(token), timeout: TIMEOUT, responseType: 'arraybuffer' });
        let buf = Buffer.from(f.data);
        const ct = String(f.headers['content-type'] || '');
        if (ct.includes('application/json')) {
          try {
            const j = JSON.parse(buf.toString('utf8'));
            if (j && typeof j.data === 'string' && Object.keys(j).length === 1) buf = Buffer.from(j.data, 'base64');
          } catch {}
        }
        out[prefix + n.name] = buf;
      }
    }
  }
  await walk(tree.data, '');
  return out;
}

async function vcProjectExists(token, name) {
  try {
    await axios.get(`${VC_API}/v9/projects/${name}`, { headers: vh(token), timeout: TIMEOUT });
    return true;
  } catch (e) {
    if (e.response?.status === 404) return false;
    throw e;
  }
}

async function vcProjectInfo(token, name) {
  const r = await axios.get(`${VC_API}/v9/projects/${name}`, { headers: vh(token), timeout: TIMEOUT });
  return r.data;
}

async function vcDeleteProject(token, name) {
  try {
    await axios.delete(`${VC_API}/v9/projects/${name}`, { headers: vh(token), timeout: TIMEOUT });
    return true;
  } catch { return false; }
}

async function vcLatestDeployment(token, projectName) {
  try {
    const r = await axios.get(`${VC_API}/v6/deployments`, { params: { projectId: projectName, limit: 1 }, headers: vh(token), timeout: TIMEOUT });
    return (r.data.deployments || [])[0] || null;
  } catch { return null; }
}

async function vcDeploymentEvents(token, deploymentId, limit = 30) {
  try {
    const r = await axios.get(`${VC_API}/v3/deployments/${deploymentId}/events`,
      { params: { limit, direction: 'backward' }, headers: vh(token), timeout: 20000, responseType: 'text' });
    const lines = String(r.data || '').split('\n').filter(Boolean);
    const evs = [];
    for (const l of lines) { try { evs.push(JSON.parse(l)); } catch {} }
    return evs;
  } catch { return []; }
}

async function vcEnvList(token, projectName) {
  try {
    const r = await axios.get(`${VC_API}/v9/projects/${projectName}/env`, { headers: vh(token), timeout: TIMEOUT });
    return r.data.envs || [];
  } catch { return []; }
}

async function vcEnvAdd(token, projectName, key, value, target = ['production', 'preview', 'development']) {
  try {
    const r = await axios.post(`${VC_API}/v10/projects/${projectName}/env`,
      { key, value, type: 'encrypted', target }, { headers: vh(token), timeout: TIMEOUT });
    return r.data;
  } catch (e) { throw new Error(e.response?.data?.error?.message || e.message); }
}

async function vcEnvDelete(token, projectName, envId) {
  try {
    await axios.delete(`${VC_API}/v9/projects/${projectName}/env/${envId}`, { headers: vh(token), timeout: TIMEOUT });
    return true;
  } catch { return false; }
}

async function vcUploadBlob(token, buf) {
  const form = new FormData();
  form.append('file', buf, { filename: 'blob' });
  await axios.post(`${VC_API}/v2/files`, form, { headers: { ...vh(token), ...form.getHeaders() }, timeout: TIMEOUT });
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function vcDeployFiles(token, name, files) {
  const payloadFiles = [];
  for (const [p, buf] of Object.entries(files)) {
    if (p.includes('__MACOSX') || p.endsWith('.DS_Store')) continue;
    try {
      const text = buf.toString('utf8');
      if (Buffer.from(text, 'utf8').equals(buf)) payloadFiles.push({ file: p, data: text });
      else throw new Error('binary');
    } catch {
      const sha = await vcUploadBlob(token, buf);
      payloadFiles.push({ file: p, sha, size: buf.length });
    }
  }
  if (!payloadFiles.length) throw new Error('tidak ada file valid');
  const body = { name, files: payloadFiles, target: 'production', projectSettings: { framework: null } };
  const r = await axios.post(`${VC_API}/v13/deployments`, body, { headers: vh(token), timeout: TIMEOUT });
  return r.data;
}

// ─── GITHUB FETCH ────────────────────────────────────────────
async function fetchGithubRepo(repoUrl) {
  // accept formats:
  //   https://github.com/user/repo
  //   https://github.com/user/repo/tree/branch
  const clean = repoUrl.trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
  const parts = clean.split('/');
  if (parts[0] !== 'github.com' || parts.length < 3)
    throw new Error('URL GitHub tidak valid. Format: https://github.com/user/repo');
  const owner = parts[1];
  const repo  = parts[2];
  let branch  = null;
  if (parts[3] === 'tree' && parts[4]) branch = decodeURIComponent(parts.slice(4).join('/'));

  if (!branch) {
    try {
      const infoR = await axios.get(`https://api.github.com/repos/${owner}/${repo}`,
        { timeout: 15000, headers: { 'User-Agent': 'mann-deployer' } });
      branch = infoR.data.default_branch || 'main';
    } catch { branch = 'main'; }
  }

  let zipBuf;
  for (const br of [branch, branch === 'main' ? 'master' : 'main']) {
    try {
      const zipUrl = `https://github.com/${owner}/${repo}/archive/refs/heads/${br}.zip`;
      const r = await axios.get(zipUrl, { responseType: 'arraybuffer', timeout: 60000,
        headers: { 'User-Agent': 'mann-deployer' } });
      zipBuf = Buffer.from(r.data);
      branch = br;
      break;
    } catch (e) {
      if (e.response?.status !== 404) throw new Error(`gagal download repo: ${e.message.slice(0, 80)}`);
    }
  }
  if (!zipBuf) throw new Error(`branch tidak ditemukan di repo ${owner}/${repo}`);

  const files = extractFiles(zipBuf, `${repo}-${branch}.zip`);
  if (!Object.keys(files).length) throw new Error('repo kosong atau tidak ada file valid');
  return { files, owner, repo, branch };
}

// ─── NAMING ──────────────────────────────────────────────────
async function nextGen(token, prefix) {
  let projects = [];
  try { projects = await vcListProjects(token); } catch {}
  const pat = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\d+)$`);
  let mx = 0;
  for (const p of projects) {
    const m = (p.name || '').match(pat);
    if (m) mx = Math.max(mx, parseInt(m[1], 10));
  }
  return mx + 1;
}

function buildName(prefix, num, pad) { return `${prefix}${String(num).padStart(pad, '0')}`; }

function validateName(name) {
  const n = String(name).trim().toLowerCase();
  if (!NAME_RE.test(n)) throw new Error('nama harus lowercase, alfanumerik + hyphen, 1-100 char');
  return n;
}

function parseRangeInput(text) {
  text = String(text).trim();
  const m = text.match(/^(\d+)\s*[-–]\s*(\d+)$/);
  if (m) {
    const s = parseInt(m[1], 10), e = parseInt(m[2], 10);
    if (s < 0 || e < s) throw new Error('range tidak valid');
    if (e - s + 1 > MAX_BATCH) throw new Error(`maks ${MAX_BATCH} per batch`);
    return { start: s, count: e - s + 1 };
  }
  if (/^\d+$/.test(text)) {
    const n = parseInt(text, 10);
    if (n < 1 || n > MAX_BATCH) throw new Error(`jumlah 1-${MAX_BATCH}`);
    return { start: null, count: n };
  }
  throw new Error('format: angka (jumlah) atau range (03-30)');
}

// ─── EXTRACT FILE ────────────────────────────────────────────
function extractFiles(buf, filename) {
  const fname = String(filename || '').toLowerCase();
  if (fname.endsWith('.zip')) {
    const zip = new AdmZip(buf);
    const out = {};
    for (const e of zip.getEntries()) {
      if (e.isDirectory) continue;
      if (e.entryName.includes('__MACOSX')) continue;
      if (e.entryName.endsWith('.DS_Store')) continue;
      let p = e.entryName;
      const parts = p.split('/');
      if (parts.length > 1 && parts[0] && !parts[0].includes('.')) p = parts.slice(1).join('/');
      if (!p) continue;
      out[p] = e.getData();
    }
    if (!Object.keys(out).length) throw new Error('zip kosong / tidak ada file');
    return out;
  }
  if (fname.endsWith('.json')) {
    try {
      const cfg = JSON.parse(buf.toString('utf8'));
      if (cfg && typeof cfg === 'object' && cfg.files && typeof cfg.files === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(cfg.files)) out[k] = typeof v === 'string' ? Buffer.from(v) : Buffer.from(v);
        if (Object.keys(out).length) return out;
      }
    } catch {}
    return { 'data.json': buf };
  }
  const safe = String(filename || 'file').replace(/[^\w.\-]/g, '_');
  return { [safe]: buf };
}

// ═════════════════════════════════════════════════════════════
// ANIMASI & PROGRESS
// ═════════════════════════════════════════════════════════════

const SPINNER = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
let spinnerIdx = 0;
function spin() { return SPINNER[spinnerIdx++ % SPINNER.length]; }

function progressBar(done, total, width = 12) {
  const pct = total > 0 ? Math.min(1, done / total) : 0;
  const filled = Math.round(pct * width);
  return '█'.repeat(filled) + '░'.repeat(width - filled);
}

function deployStatusText(q, paused = false) {
  const done = q.results.length;
  const total = q.total;
  const ok = q.results.filter(r => r.ok).length;
  const fail = q.results.filter(r => !r.ok).length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const icon = paused ? '⏸' : spin();

  let text = `${icon} *Deploy ${paused ? 'DIJEDA' : 'Berjalan'}*\n\n`;
  text += `${progressBar(done, total)} ${done}/${total} (${pct}%)\n`;
  text += `✅ sukses: \`${ok}\`  ❌ gagal: \`${fail}\`\n\n`;

  if (q.currentName) text += `📦 Proses: \`${q.currentName}\`\n`;

  // tampilkan hasil terakhir 3
  const last3 = q.results.slice(-3);
  for (const r of last3) {
    text += r.ok
      ? `✅ \`${r.name}\`\n   🔗 https://${r.name}.vercel.app\n`
      : `❌ \`${r.name}\` — ${r.reason}\n`;
  }

  if (!paused && done < total) text += `\n_${spin()} memproses…_`;
  return text;
}

function deployControlKb(chatId, paused) {
  const rows = [];
  if (paused) {
    rows.push([{ text: 'LANJUTKAN DEPLOY', callback_data: 'deploy_resume' }]);
  } else {
    rows.push([{ text: 'JEDA DEPLOY', callback_data: 'deploy_pause' }]);
  }
  rows.push([{ text: 'STOP & BATALKAN', callback_data: 'deploy_stop' }]);
  rows.push([{ text: 'Menu Utama', callback_data: 'menu' }]);
  return { inline_keyboard: rows };
}

function deployDoneKb(chatId) {
  return {
    inline_keyboard: [
      [{ text: 'List Projects', callback_data: 'list' }],
      [{ text: 'DEPLOY LAGI', callback_data: 'deploy_new' }],
      [{ text: 'Menu Utama', callback_data: 'menu' }],
    ],
  };
}

// ═════════════════════════════════════════════════════════════
// KEYBOARD BUILDER
// ═════════════════════════════════════════════════════════════

function mainMenuKb(chatId) {
  const owner = isOwner(chatId);
  if (owner) {
    return { inline_keyboard: [
      [{ text: 'DEPLOY BARU', callback_data: 'deploy_new' }],
      [
        { text: 'List Projects', callback_data: 'list' },
        { text: 'Status', callback_data: 'status' },
      ],
      [
        { text: 'Token Manager', callback_data: 'tokens' },
        { text: 'Dashboard', callback_data: 'dashboard' },
      ],
      [
        { text: 'Akun & Limit', callback_data: 'acct' },
        { text: 'Salin Link', callback_data: 'alllinks' },
      ],
      [
        { text: 'Users', callback_data: 'users' },
        { text: 'History', callback_data: 'history' },
      ],
      [{ text: 'Bantuan', callback_data: 'help' }],
    ]};
  }
  return { inline_keyboard: [
    [{ text: 'DEPLOY BARU', callback_data: 'deploy_new' }],
    [
      { text: 'Project Saya', callback_data: 'list' },
      { text: 'Status', callback_data: 'status' },
    ],
    [
      { text: 'Token Saya', callback_data: 'tokens' },
      { text: 'Naming', callback_data: 'mynaming' },
    ],
    [
      { text: 'Akun & Limit', callback_data: 'acct' },
      { text: 'Salin Link', callback_data: 'alllinks' },
    ],
    [{ text: 'Bantuan', callback_data: 'help' }],
  ]};
}

function unapprovedKb() {
  return { inline_keyboard: [
    [{ text: 'Minta Akses', callback_data: 'requestaccess' }],
    [{ text: 'Bantuan', callback_data: 'help' }],
  ]};
}

// ─── KEYBOARD UPLOAD: peringatan kirim sebagai File ──────────
function deployUploadKb(fileCount) {
  const rows = [];
  if (fileCount > 0) {
    rows.push([{ text: `Selesai Kirim (${fileCount} file)`, callback_data: 'upload_done' }]);
  }
  rows.push([{ text: 'Ambil dari GitHub', callback_data: 'deploy_github' }]);
  rows.push([{ text: 'Batal', callback_data: 'cancel' }]);
  return { inline_keyboard: rows };
}

function countKb() {
  return { inline_keyboard: [
    [
      { text: '1 project', callback_data: 'count::1' },
      { text: '5 project', callback_data: 'count::5' },
      { text: '10 project', callback_data: 'count::10' },
    ],
    [{ text: 'Custom (jumlah / range)', callback_data: 'count_custom' }],
    [{ text: 'Batal', callback_data: 'cancel' }],
  ]};
}

function nameModeKb() {
  return { inline_keyboard: [
    [{ text: 'Nomor Urut (auto)', callback_data: 'namemode::seq' }],
    [{ text: 'Nama Acak Kata (random)', callback_data: 'namemode::rand' }],
    [{ text: 'Nama Acak A-Z 0-9', callback_data: 'namemode::alpha' }],
    [{ text: 'Nama Manual (1 project)', callback_data: 'edit_nama' }],
    [{ text: 'Batal', callback_data: 'cancel' }],
  ]};
}

function confirmBatchKb(count) {
  return { inline_keyboard: [
    [{ text: `DEPLOY ${count} PROJECT SEKARANG`, callback_data: 'confirm_batch' }],
    [
      { text: 'Ubah Start', callback_data: 'edit_start' },
      { text: 'Ubah Jumlah', callback_data: 'edit_count' },
    ],
    [
      { text: 'Nama Manual', callback_data: 'edit_nama' },
      { text: 'Ubah Prefix', callback_data: 'edit_prefix' },
    ],
    [{ text: 'Batal', callback_data: 'cancel' }],
  ]};
}

function backKb(target = 'menu') {
  return { inline_keyboard: [[{ text: 'Menu Utama', callback_data: target }]] };
}

const PER_PAGE = 10;

function projectListKb(projects, page = 0, selectedSet = new Set()) {
  const start = page * PER_PAGE;
  const slice = projects.slice(start, start + PER_PAGE);
  const rows = slice.map(p => ([{
    text: `${selectedSet.has(p.name) ? '☑️' : '📦'} ${p.name}`,
    callback_data: `proj::${p.name}`,
  }]));

  const nav = [];
  if (page > 0) nav.push({ text: '◀ Prev', callback_data: `listpage::${page - 1}` });
  nav.push({ text: `${page + 1}/${Math.ceil(projects.length / PER_PAGE)}`, callback_data: 'noop' });
  if (start + PER_PAGE < projects.length) nav.push({ text: 'Next ▶', callback_data: `listpage::${page + 1}` });
  if (nav.length) rows.push(nav);

  rows.push([
    { text: 'Cari', callback_data: 'search' },
    { text: 'Salin Semua Link', callback_data: 'alllinks' },
  ]);
  rows.push([
    { text: 'Pilih Project', callback_data: 'selmode' },
    { text: 'Pilih Semua', callback_data: 'selall_direct' },
  ]);
  rows.push([{ text: 'HAPUS SEMUA', callback_data: 'delall' }]);
  rows.push([{ text: 'Menu Utama', callback_data: 'menu' }]);
  return { inline_keyboard: rows };
}

function projectDetailKb(name) {
  return { inline_keyboard: [
    [{ text: 'Buka URL', url: `https://${name}.vercel.app` }],
    [
      { text: 'Build Logs', callback_data: `logs::${name}` },
      { text: 'Deployments', callback_data: `deps::${name}` },
    ],
    [
      { text: 'Redeploy', callback_data: `redeploy::${name}` },
      { text: 'Duplicate', callback_data: `dup::${name}` },
    ],
    [
      { text: 'Env Vars', callback_data: `env::${name}` },
      { text: 'Domains', callback_data: `dom::${name}` },
    ],
    [{ text: 'Rename', callback_data: `ren::${name}` }],
    [
      { text: 'Kirim Link', callback_data: `sendlink::${name}` },
      { text: 'HAPUS', callback_data: `delask::${name}` },
    ],
    [{ text: 'Balik ke List', callback_data: 'list' }],
  ]};
}

function tokensKb(chatId) {
  const owner = isOwner(chatId);
  const tokens = owner ? allOwnerTokens() : (DB.users[chatId]?.tokens || []);
  const active = owner ? DB.owner_active : (DB.users[chatId]?.active_token || 0);
  const rows = tokens.map((t, i) => {
    const tok = typeof t === 'string' ? t : t.token;
    const mark = i === active ? '✅' : '◯';
    const masked = tok.slice(0, 10) + '…' + tok.slice(-4);
    return [{ text: `${mark} #${i + 1} ${masked}`, callback_data: `usetoken::${i}` }];
  });
  rows.push([{ text: 'Tambah Token', callback_data: 'addtoken_hint' }]);
  if (tokens.length > 1) rows.push([{ text: 'Hapus Token', callback_data: 'deltoken_pick' }]);
  rows.push([{ text: 'Menu Utama', callback_data: 'menu' }]);
  return { inline_keyboard: rows };
}

function deltokenPickKb(chatId) {
  const owner = isOwner(chatId);
  const tokens = owner ? allOwnerTokens() : (DB.users[chatId]?.tokens || []);
  const rows = tokens.map((t, i) => {
    const tok = typeof t === 'string' ? t : t.token;
    return [{ text: `🗑 #${i + 1} ${tok.slice(0, 10)}…`, callback_data: `deltoken_do::${i}` }];
  });
  rows.push([{ text: '« Balik', callback_data: 'tokens' }]);
  return { inline_keyboard: rows };
}

function namingKb(chatId) {
  const s = getUserSettings(chatId);
  return { inline_keyboard: [
    [{ text: `Prefix: ${s.prefix}`, callback_data: 'set_prefix' }],
    [
      { text: `Padding: ${s.padding}`, callback_data: 'set_padding' },
      { text: `Start: ${s.start}`, callback_data: 'set_start' },
    ],
    [{ text: 'Reset ke Default', callback_data: 'reset_naming' }],
    [{ text: 'Menu Utama', callback_data: 'menu' }],
  ]};
}

const USERS_PER = 10;

function usersKb(page = 0) {
  const rows = [];
  const ids = Object.keys(DB.users);
  const start = page * USERS_PER;
  for (const id of ids.slice(start, start + USERS_PER)) {
    const u = DB.users[id];
    rows.push([{ text: `👤 ${u.username || id} (${u.tokens?.length || 0} tok)`, callback_data: `userinfo::${id}` }]);
  }
  const nav = [];
  if (page > 0) nav.push({ text: '◀ Prev', callback_data: `userspage::${page - 1}` });
  if (start + USERS_PER < ids.length) nav.push({ text: 'Next ▶', callback_data: `userspage::${page + 1}` });
  if (nav.length) rows.push(nav);
  rows.push([
    { text: 'Approve ID', callback_data: 'approve_hint' },
    { text: 'Revoke ID', callback_data: 'revoke_hint' },
  ]);
  rows.push([
    { text: 'Semua Token', callback_data: 'alltokens' },
    { text: 'Limit Semua', callback_data: 'alllimits' },
  ]);
  rows.push([
    { text: 'Project Semua (teks)', callback_data: 'allproj::txt' },
    { text: 'Project Semua (file)', callback_data: 'allproj::file' },
  ]);
  rows.push([{ text: `Open Akses: ${DB.open_access ? 'ON' : 'OFF'}`, callback_data: 'toggle_open' }]);
  rows.push([{ text: 'Menu Utama', callback_data: 'menu' }]);
  return { inline_keyboard: rows };
}

function usersText(page = 0) {
  const ids = Object.keys(DB.users);
  const pages = Math.max(1, Math.ceil(ids.length / USERS_PER));
  const start = page * USERS_PER;
  let t = `👥 *Users* — ${ids.length} terdaftar · hal ${page + 1}/${pages}\n`;
  t += `🌐 open akses: \`${DB.open_access ? 'ON' : 'OFF'}\` · approved: \`${DB.whitelist.length}\`\n\n`;
  if (!ids.length) return t + '_belum ada user._';
  for (const id of ids.slice(start, start + USERS_PER)) {
    const u = DB.users[id];
    t += `👤 ${escMd(u.username || id)} · id: \`${id}\` · token: \`${u.tokens?.length || 0}\`\n`;
  }
  return t;
}

function userinfoKb(id) {
  return { inline_keyboard: [
    [
      { text: '📦 Project (teks)', callback_data: `uproj::${id}::txt` },
      { text: '📦 Project (file)', callback_data: `uproj::${id}::file` },
    ],
    [{ text: '📊 Limit Akun', callback_data: `uacct::${id}` }],
    [{ text: '🚫 Revoke User', callback_data: `revoke_do::${id}` }],
    [{ text: '🗑 Hapus Semua Token', callback_data: `cleartokens::${id}` }],
    [{ text: '« Balik', callback_data: 'users' }],
  ]};
}

function dashboardKb() {
  return { inline_keyboard: [
    [{ text: 'Audit Log', callback_data: 'audit' }],
    [
      { text: 'Backup Now', callback_data: 'backup_now' },
      { text: 'Export data.json', callback_data: 'export' },
    ],
    [
      { text: 'Global Prefix', callback_data: 'gset_prefix' },
      { text: 'Global Padding', callback_data: 'gset_padding' },
    ],
    [{ text: 'Global Start', callback_data: 'gset_start' }],
    [{ text: `Maintenance: ${DB.maintenance ? 'ON' : 'OFF'}`, callback_data: 'toggle_maint' }],
    [{ text: `Open Akses: ${DB.open_access ? 'ON' : 'OFF'}`, callback_data: 'toggle_open' }],
    [{ text: 'Menu Utama', callback_data: 'menu' }],
  ]};
}

function envKb(name, envs) {
  const rows = envs.slice(0, 8).map(e => ([{
    text: `🗑 ${e.key}`,
    callback_data: `envdel::${name}::${e.id}`,
  }]));
  rows.push([{ text: '➕ Tambah Env', callback_data: `envadd::${name}` }]);
  rows.push([{ text: '« Balik', callback_data: `proj::${name}` }]);
  return { inline_keyboard: rows };
}

function linksMenuKb(chatId) {
  const rows = [
    [
      { text: '📝 Link (teks)', callback_data: 'lnk::links::txt' },
      { text: '📄 Link (file .txt)', callback_data: 'lnk::links::file' },
    ],
    [
      { text: '🏷 Nama (teks)', callback_data: 'lnk::names::txt' },
      { text: '📄 Nama (file .txt)', callback_data: 'lnk::names::file' },
    ],
  ];
  if (isOwner(chatId)) {
    rows.push([
      { text: '👥 Semua Akun (teks)', callback_data: 'allproj::txt' },
      { text: '👥 Semua Akun (file)', callback_data: 'allproj::file' },
    ]);
  }
  rows.push([{ text: '« Balik', callback_data: 'list' }]);
  return { inline_keyboard: rows };
}

function helpText(chatId) {
  const owner = isOwner(chatId);
  const base =
    `*MANN PROJECT DEPLOYER v2.0*\n\n` +
    `*Cara Deploy:*\n` +
    `1. 🚀 Deploy Baru → kirim file\n` +
    `⚠️ *Kirim sebagai File/Document*, bukan foto!\n` +
    `2. ✅ Selesai Kirim → pilih jumlah\n` +
    `3. Pilih mode nama: urut / acak / manual\n` +
    `4. ✅ Deploy → berjalan dengan animasi\n` +
    `5. ⏸ Pause / ▶️ Resume / ⏹ Stop kapan saja\n\n` +
    `*File diterima:*\n` +
    `apa pun — .html .css .js .py .php .go .rs .rb .json .zip dll\n\n` +
    `*Kelola Project:*\n` +
    `☑️ Pilih Project — pilih satu per satu\n` +
    `☑️☑️ Pilih Semua — pilih seluruh project sekaligus\n` +
    `🔗 Kirim Link — kirim link project langsung meski deploy lain berjalan\n` +
    `🔄 Redeploy / 📑 Duplicate / ✏️ Rename\n` +
    `🗑 Hapus / 🗑 Hapus Semua\n\n` +
    `*Nama Acak:*\n` +
    `Pilih mode 🎲 Nama Acak saat deploy\n` +
    `Contoh: \`swift-fox-312\`, \`dark-hawk-847\`\n\n` +
    `*Link Default:*\n` +
    `Nama link default mengikuti username akun\n\n`;

  if (owner) {
    return base +
      `*Command owner:*\n` +
      `\`/addtoken vcp_xxx\` · \`/tokens\` · \`/usetoken N\` · \`/deltoken N\`\n` +
      `\`/approve ID\` · \`/revoke ID\` · \`/users\` · \`/dashboard\`\n` +
      `\`/links\` · \`/stats\` · \`/history\` · \`/audit\`\n` +
      `\`/broadcast <msg>\` · \`/maintenance [on|off]\`\n` +
      `\`/setprefix P\` · \`/setpadding N\` · \`/setstart N\` · \`/setratelimit N\`\n` +
      `\`/backup\` · \`/export\` · \`/akun\` · \`/alllimits\``;
  }

  return base +
    `*Command user:*\n` +
    `\`/settoken vcp_xxx\` · \`/mytokens\` · \`/usetoken N\` · \`/deltoken N\`\n` +
    `\`/setprefix P\` · \`/setpadding N\` · \`/setstart N\`\n` +
    `\`/mynaming\` · \`/resetnaming\` · \`/links\` · \`/akun\``;
}

// ═════════════════════════════════════════════════════════════
// COMMANDS
// ═════════════════════════════════════════════════════════════

bot.onText(/^\/start/, async (msg) => {
  const chatId = msg.chat.id;
  const username = msg.from.username || msg.from.first_name || String(chatId);

  if (!isWhitelisted(chatId)) {
    if (isBlocked(chatId)) return bot.sendMessage(chatId, '🚫 akses lo diblokir owner.');
    await notifyAccessRequest(msg.from, chatId);
    return bot.sendMessage(chatId,
      `👋 *MANN PROJECT DEPLOYER*\n\nakses belum di-approve owner.\n\nid lo: \`${chatId}\`\n\n_permintaan sudah dikirim._`,
      { parse_mode: 'Markdown', reply_markup: unapprovedKb() });
  }

  if (!isOwner(chatId) && !getUserToken(chatId)) {
    return bot.sendMessage(chatId,
      `👋 *MANN PROJECT DEPLOYER*\n\napprove ✅, tapi belum ada token Vercel.\n\n\`/settoken vcp_xxxxxxxx\`\n\n_token: vercel.com/account/tokens → Full Account_`,
      { parse_mode: 'Markdown' });
  }

  if (DB.users[chatId]) { DB.users[chatId].last_seen = new Date().toISOString(); saveData(); }

  const token = getTokenFor(chatId);
  const settings = getUserSettings(chatId);
  let gen = 1;
  try { gen = await nextGen(token, settings.prefix); } catch {}

  // nama link default = username akun
  const defaultLinkName = username.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'user';

  bot.sendMessage(chatId,
    `*MANN PROJECT DEPLOYER v2.0*\n\n` +
    `role: ${isOwner(chatId) ? '👑 Owner' : '✅ User'}\n` +
    `prefix: \`${settings.prefix}\`\n` +
    `gen berikutnya: \`${buildName(settings.prefix, gen, settings.padding)}\`\n` +
    `nama link default: \`${defaultLinkName}\`\n` +
    `deploy tersisa: \`${rateLeft(chatId)}\`\n\n` +
    `_pilih menu:_`,
    { parse_mode: 'Markdown', reply_markup: mainMenuKb(chatId) });
});

bot.onText(/^\/help/, (msg) => {
  bot.sendMessage(msg.chat.id, helpText(msg.chat.id), { parse_mode: 'Markdown', reply_markup: backKb() });
});

bot.onText(/^\/whoami/, (msg) => {
  const chatId = msg.chat.id;
  const role = isOwner(chatId) ? '👑 Owner' : isWhitelisted(chatId) ? '✅ Approved' : '🚫 Unapproved';
  const u = DB.users[chatId];
  const tokens = isOwner(chatId) ? allOwnerTokens() : (u?.tokens || []);
  bot.sendMessage(chatId,
    `*whoami*\n\nid: \`${chatId}\`\nusername: @${escMd(msg.from.username || 'no_user')}\nrole: ${role}\ntoken: \`${tokens.length}\`\ndeploy tersisa: \`${rateLeft(chatId)}\``,
    { parse_mode: 'Markdown' });
});

bot.onText(/^\/ping/, (msg) => {
  const uptime = Math.floor((Date.now() - BOT_START) / 1000);
  bot.sendMessage(msg.chat.id, `🏓 pong\n\nuptime: \`${uptime}s\``, { parse_mode: 'Markdown' });
});

bot.onText(/^\/cancel/, (msg) => {
  clearState(msg.chat.id);
  bot.sendMessage(msg.chat.id, 'dibatalkan.', { reply_markup: mainMenuKb(msg.chat.id) });
});

bot.onText(/^\/tokens$/, (msg) => {
  if (!isOwner(msg.chat.id)) return bot.sendMessage(msg.chat.id, 'gunakan /mytokens');
  bot.sendMessage(msg.chat.id, '*Token Owner*', { parse_mode: 'Markdown', reply_markup: tokensKb(msg.chat.id) });
});

bot.onText(/^\/mytokens$/, (msg) => {
  if (!isWhitelisted(msg.chat.id)) return;
  bot.sendMessage(msg.chat.id, '*Token Saya*', { parse_mode: 'Markdown', reply_markup: tokensKb(msg.chat.id) });
});

bot.onText(/^\/addtoken(?:\s+(.+))?$/, (msg, match) => {
  const chatId = msg.chat.id;
  if (!isOwner(chatId)) return bot.sendMessage(chatId, '❌ khusus owner.');
  const token = (match[1] || '').trim();
  if (!token || !token.startsWith('vcp_') || token.length < 20) {
    return bot.sendMessage(chatId, '❌ `/addtoken vcp_xxxxx`', { parse_mode: 'Markdown' });
  }
  if (allOwnerTokens().includes(token)) return bot.sendMessage(chatId, '❌ token sudah ada.');
  vcListProjects(token).then(projects => {
    DB.owner_tokens_bot.push(token);
    saveData();
    bot.sendMessage(chatId, `✅ token ditambah. total: \`${allOwnerTokens().length}\`\nproject: \`${projects.length}\``,
      { parse_mode: 'Markdown', reply_markup: tokensKb(chatId) });
  }).catch(e => bot.sendMessage(chatId, `❌ token invalid: ${vcErr(e)}`));
});

bot.onText(/^\/usetoken\s+(\d+)$/, (msg, match) => {
  const chatId = msg.chat.id;
  const idx = parseInt(match[1], 10) - 1;
  if (isOwner(chatId)) {
    const all = allOwnerTokens();
    if (idx < 0 || idx >= all.length) return bot.sendMessage(chatId, `❌ index 1-${all.length}`);
    DB.owner_active = idx; saveData();
    return bot.sendMessage(chatId, `✅ token aktif: \`#${idx + 1}\``, { parse_mode: 'Markdown' });
  }
  if (!isWhitelisted(chatId)) return;
  const u = DB.users[chatId];
  if (!u || !u.tokens || idx < 0 || idx >= u.tokens.length) return bot.sendMessage(chatId, '❌ index salah');
  u.active_token = idx; saveData();
  bot.sendMessage(chatId, `✅ token aktif: \`#${idx + 1}\``, { parse_mode: 'Markdown' });
});

bot.onText(/^\/deltoken\s+(\d+)$/, async (msg, match) => {
  const chatId = msg.chat.id;
  const idx = parseInt(match[1], 10) - 1;
  if (isOwner(chatId)) {
    const all = allOwnerTokens();
    if (idx < 0 || idx >= all.length) return bot.sendMessage(chatId, `❌ index 1-${all.length}`);
    const tok = all[idx];
    if (OWNER_TOKENS.includes(tok)) return bot.sendMessage(chatId, '❌ token dari kode, hapus via edit bot.js');
    DB.owner_tokens_bot = DB.owner_tokens_bot.filter(t => t !== tok);
    if (DB.owner_active >= allOwnerTokens().length) DB.owner_active = 0;
    saveData();
    return bot.sendMessage(chatId, `✅ token #${idx + 1} dihapus.`);
  }
  if (!isWhitelisted(chatId)) return;
  const u = DB.users[chatId];
  if (!u || !u.tokens || idx < 0 || idx >= u.tokens.length) return bot.sendMessage(chatId, '❌ index salah');
  u.tokens.splice(idx, 1);
  if (u.active_token >= u.tokens.length) u.active_token = 0;
  saveData();
  bot.sendMessage(chatId, `✅ token #${idx + 1} dihapus.`);
});

bot.onText(/^\/settoken(?:\s+(.+))?$/, async (msg, match) => {
  const chatId = msg.chat.id;
  if (isOwner(chatId)) return bot.sendMessage(chatId, 'owner pakai `/addtoken`', { parse_mode: 'Markdown' });
  if (!isWhitelisted(chatId)) return bot.sendMessage(chatId, '❌ belum di-approve.');
  const token = (match[1] || '').trim();
  if (!token || !token.startsWith('vcp_') || token.length < 20) {
    return bot.sendMessage(chatId, '❌ format: `/settoken vcp_xxxxx`', { parse_mode: 'Markdown' });
  }
  try {
    const projects = await vcListProjects(token);
    if (!DB.users[chatId]) {
      DB.users[chatId] = {
        username: msg.from.username || msg.from.first_name || String(chatId),
        registered_at: new Date().toISOString(),
        tokens: [], active_token: 0, settings: {}, last_seen: new Date().toISOString(),
      };
    }
    const u = DB.users[chatId];
    u.tokens = u.tokens || [];
    if (u.tokens.find(t => t.token === token)) return bot.sendMessage(chatId, '❌ token sudah ada.');
    const masked = token.slice(0, 10) + '…' + token.slice(-4);
    u.tokens.push({ token, label: `token-${u.tokens.length + 1}`, added_at: new Date().toISOString() });
    u.active_token = u.tokens.length - 1;
    saveData();
    await notifyOwners(`🔑 *token baru*\nuser: @${escMd(msg.from.username || 'no_user')}\nid: \`${chatId}\`\ntoken: \`${masked}\`\nproject: \`${projects.length}\``);
    bot.sendMessage(chatId,
      `✅ token tersimpan (${masked})\nproject: \`${projects.length}\`\n\nketik /start buat mulai.`,
      { parse_mode: 'Markdown', reply_markup: mainMenuKb(chatId) });
  } catch (e) {
    bot.sendMessage(chatId, `❌ token invalid: ${vcErr(e)}`);
  }
});

bot.onText(/^\/approve\s+(\d+)$/, async (msg, match) => {
  if (!isOwner(msg.chat.id)) return;
  const target = parseInt(match[1], 10);
  approveUser(target); saveData();
  audit('APPROVE', msg.chat.id, `target=${target}`);
  bot.sendMessage(msg.chat.id, `✅ user \`${target}\` di-approve.`, { parse_mode: 'Markdown' });
  try { await bot.sendMessage(target, `🎉 *akses di-approve!*\n\n\`/settoken vcp_xxx\` dulu buat daftar token Vercel.`, { parse_mode: 'Markdown' }); } catch {}
});

bot.onText(/^\/revoke\s+(\d+)$/, async (msg, match) => {
  if (!isOwner(msg.chat.id)) return;
  const target = parseInt(match[1], 10);
  revokeUser(target); saveData();
  audit('REVOKE', msg.chat.id, `target=${target}`);
  bot.sendMessage(msg.chat.id, `✅ user \`${target}\` di-revoke.`, { parse_mode: 'Markdown' });
  try { await bot.sendMessage(target, '❌ akses lo dicabut owner.'); } catch {}
});

bot.onText(/^\/users$/, (msg) => {
  if (!isOwner(msg.chat.id)) return;
  bot.sendMessage(msg.chat.id, usersText(0), { parse_mode: 'Markdown', reply_markup: usersKb(0) });
});

bot.onText(/^\/dashboard$/, async (msg) => {
  if (!isOwner(msg.chat.id)) return;
  const token = getOwnerToken();
  let totalProj = 0;
  try { totalProj = (await vcListProjects(token)).length; } catch {}
  const today = new Date().toISOString().slice(0, 10);
  const todayDeploy = DB.history.filter(h => h.time?.startsWith(today)).length;
  bot.sendMessage(msg.chat.id,
    `*📈 Dashboard*\n\n👑 token: \`${allOwnerTokens().length}\`\n👥 user: \`${Object.keys(DB.users).length}\`\n📦 project: \`${totalProj}\`\n📅 hari ini: \`${todayDeploy}\`\n🛠 maint: \`${DB.maintenance ? 'ON' : 'OFF'}\`\n⏱ uptime: \`${Math.floor((Date.now() - BOT_START) / 1000)}s\``,
    { parse_mode: 'Markdown', reply_markup: dashboardKb() });
});

bot.onText(/^\/stats$/, (msg) => {
  const chatId = msg.chat.id;
  if (!isWhitelisted(chatId)) return;
  const today = new Date().toISOString().slice(0, 10);
  if (isOwner(chatId)) {
    const todayCount = DB.history.filter(h => h.time?.startsWith(today)).length;
    return bot.sendMessage(chatId, `*Stats global*\n\ntotal: \`${DB.history.length}\`\nhari ini: \`${todayCount}\`\nuser: \`${Object.keys(DB.users).length}\``, { parse_mode: 'Markdown' });
  }
  const mine = DB.history.filter(h => h.user === chatId);
  const mineToday = mine.filter(h => h.time?.startsWith(today)).length;
  bot.sendMessage(chatId, `*Stats lo*\n\ntotal: \`${mine.length}\`\nhari ini: \`${mineToday}\`\nsisa kuota: \`${rateLeft(chatId)}\``, { parse_mode: 'Markdown' });
});

bot.onText(/^\/history$/, (msg) => {
  if (!isOwner(msg.chat.id)) return;
  if (!DB.history.length) return bot.sendMessage(msg.chat.id, 'belum ada history.');
  let text = '*History* — 20 terakhir\n\n';
  for (const h of DB.history.slice(0, 20)) {
    const t = h.time?.slice(11, 19) || '--';
    text += `${h.status === 'ok' ? '✅' : '❌'} \`${h.name}\` ${escMd(h.username)} — ${t}\n`;
  }
  bot.sendMessage(msg.chat.id, text, { parse_mode: 'Markdown', reply_markup: backKb() });
});

bot.onText(/^\/audit$/, (msg) => {
  if (!isOwner(msg.chat.id)) return;
  if (!AUDIT_LOG.length) return bot.sendMessage(msg.chat.id, 'audit log kosong.');
  bot.sendMessage(msg.chat.id, '```\n' + AUDIT_LOG.slice(-20).join('\n') + '\n```',
    { parse_mode: 'Markdown', reply_markup: backKb() });
});

bot.onText(/^\/broadcast\s+(.+)$/s, async (msg, match) => {
  if (!isOwner(msg.chat.id)) return;
  const message = match[1].trim();
  let sent = 0, failed = 0;
  for (const id of Object.keys(DB.users)) {
    try { await bot.sendMessage(id, `📢 *Broadcast:*\n\n${message}`, { parse_mode: 'Markdown' }); sent++; }
    catch { failed++; }
  }
  bot.sendMessage(msg.chat.id, `✅ terkirim: ${sent}, gagal: ${failed}`);
});

bot.onText(/^\/maintenance(?:@\w+)?(?:\s+(on|off))?\s*$/i, (msg, match) => {
  if (!isOwner(msg.chat.id)) return;
  if (match[1]) { DB.maintenance = match[1].toLowerCase() === 'on'; saveData(); }
  bot.sendMessage(msg.chat.id, `🛠 maintenance: *${DB.maintenance ? 'ON' : 'OFF'}*`, { parse_mode: 'Markdown', reply_markup: dashboardKb() });
});

bot.onText(/^\/backup$/, (msg) => {
  if (!isOwner(msg.chat.id)) return;
  const dir = path.join(__dirname, 'backups');
  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir);
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const file = path.join(dir, `data-${ts}.json`);
    fs.writeFileSync(file, JSON.stringify(DB, null, 2));
    bot.sendMessage(msg.chat.id, `✅ backup: \`${path.basename(file)}\``, { parse_mode: 'Markdown' });
  } catch (e) { bot.sendMessage(msg.chat.id, `❌ backup gagal: ${e.message.slice(0, 100)}`); }
});

bot.onText(/^\/export$/, async (msg) => {
  if (!isOwner(msg.chat.id)) return;
  try {
    const tmp = path.join(__dirname, `export-${Date.now()}.json`);
    fs.writeFileSync(tmp, JSON.stringify(DB, null, 2));
    await bot.sendDocument(msg.chat.id, tmp, { caption: `📤 data.json — ${Object.keys(DB.users).length} user` });
    fs.unlinkSync(tmp);
  } catch (e) { bot.sendMessage(msg.chat.id, `❌ export gagal: ${e.message.slice(0, 100)}`); }
});

bot.onText(/^\/setprefix\s+(.+)$/, (msg, match) => {
  const chatId = msg.chat.id;
  if (!isWhitelisted(chatId)) return;
  const prefix = match[1].trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (!prefix || prefix.length < 3) return bot.sendMessage(chatId, '❌ prefix minimal 3 char.');
  if (isOwner(chatId)) { DB.global_settings.prefix = prefix; }
  else {
    if (!DB.users[chatId]) DB.users[chatId] = {};
    if (!DB.users[chatId].settings) DB.users[chatId].settings = {};
    DB.users[chatId].settings.prefix = prefix;
  }
  saveData();
  bot.sendMessage(chatId, `✅ prefix: \`${prefix}\``, { parse_mode: 'Markdown' });
});

bot.onText(/^\/setpadding\s+(\d+)$/, (msg, match) => {
  const chatId = msg.chat.id;
  if (!isWhitelisted(chatId)) return;
  const p = parseInt(match[1], 10);
  if (p < 1 || p > 6) return bot.sendMessage(chatId, '❌ padding 1-6');
  if (isOwner(chatId)) { DB.global_settings.padding = p; }
  else {
    if (!DB.users[chatId]) DB.users[chatId] = {};
    if (!DB.users[chatId].settings) DB.users[chatId].settings = {};
    DB.users[chatId].settings.padding = p;
  }
  saveData();
  bot.sendMessage(chatId, `✅ padding: \`${p}\``, { parse_mode: 'Markdown' });
});

bot.onText(/^\/setstart\s+(\d+)$/, (msg, match) => {
  const chatId = msg.chat.id;
  if (!isWhitelisted(chatId)) return;
  const n = parseInt(match[1], 10);
  if (n < 0) return;
  if (isOwner(chatId)) { DB.global_settings.start = n; }
  else {
    if (!DB.users[chatId]) DB.users[chatId] = {};
    if (!DB.users[chatId].settings) DB.users[chatId].settings = {};
    DB.users[chatId].settings.start = n;
  }
  saveData();
  bot.sendMessage(chatId, `✅ start: \`${n}\``, { parse_mode: 'Markdown' });
});

bot.onText(/^\/setratelimit\s+(\d+)$/, (msg, match) => {
  if (!isOwner(msg.chat.id)) return;
  const n = parseInt(match[1], 10);
  if (n < 1) return;
  DB.global_settings.rate_limit = n; saveData();
  bot.sendMessage(msg.chat.id, `✅ rate limit: \`${n}\`/hari`, { parse_mode: 'Markdown' });
});

bot.onText(/^\/mynaming$/, (msg) => {
  const chatId = msg.chat.id;
  if (!isWhitelisted(chatId)) return;
  const s = getUserSettings(chatId);
  bot.sendMessage(chatId,
    `*Naming lo*\n\nprefix: \`${s.prefix}\`\npadding: \`${s.padding}\`\nstart: \`${s.start}\`\n\n_contoh:_ \`${buildName(s.prefix, s.start, s.padding)}\``,
    { parse_mode: 'Markdown', reply_markup: namingKb(chatId) });
});

bot.onText(/^\/resetnaming$/, (msg) => {
  const chatId = msg.chat.id;
  if (!isWhitelisted(chatId)) return;
  if (DB.users[chatId]) DB.users[chatId].settings = {};
  saveData();
  bot.sendMessage(chatId, '✅ naming di-reset.', { reply_markup: namingKb(chatId) });
});

bot.onText(/^\/(links|copylinks)(?:@\w+)?\s*$/, async (msg) => {
  const chatId = msg.chat.id;
  if (!isWhitelisted(chatId)) return bot.sendMessage(chatId, '❌ belum di-approve.');
  if (!getTokenFor(chatId)) return bot.sendMessage(chatId, '❌ belum ada token.', { parse_mode: 'Markdown' });
  bot.sendMessage(chatId, '🔗 *Salin Project*\n\npilih format:', { parse_mode: 'Markdown', reply_markup: linksMenuKb(chatId) });
});

bot.onText(/^\/linkstxt(?:@\w+)?\s*$/, async (msg) => {
  const chatId = msg.chat.id;
  const token = isWhitelisted(chatId) && getTokenFor(chatId);
  if (!token) return bot.sendMessage(chatId, '❌ belum ada akses / token.');
  await sendAllLinks(chatId, token, 'links', 'txt');
});

bot.onText(/^\/linksfile(?:@\w+)?\s*$/, async (msg) => {
  const chatId = msg.chat.id;
  const token = isWhitelisted(chatId) && getTokenFor(chatId);
  if (!token) return bot.sendMessage(chatId, '❌ belum ada akses / token.');
  await sendAllLinks(chatId, token, 'links', 'file');
});

bot.onText(/^\/(akun|limit|account)(?:@\w+)?\s*$/, async (msg) => {
  const chatId = msg.chat.id;
  if (!isWhitelisted(chatId)) return bot.sendMessage(chatId, '❌ belum di-approve.');
  const token = getTokenFor(chatId);
  if (!token) return bot.sendMessage(chatId, '❌ belum ada token.');
  const wait = await bot.sendMessage(chatId, '⏳ mengambil info akun…');
  try { await showAccount(chatId, wait.message_id, token, isOwner(chatId) ? 'Admin' : 'Akun saya'); }
  catch (e) { await bot.editMessageText(`❌ gagal: ${String(e.message).slice(0, 120)}`, { chat_id: chatId, message_id: wait.message_id }); }
});

bot.onText(/^\/myprojects$/, async (msg) => {
  const chatId = msg.chat.id;
  if (!isWhitelisted(chatId)) return;
  const token = getTokenFor(chatId);
  if (!token) return bot.sendMessage(chatId, '❌ belum ada token.');
  const projects = await vcListProjects(token).catch(() => []);
  if (!projects.length) return bot.sendMessage(chatId, 'belum ada project.');
  bot.sendMessage(chatId, `*${projects.length} project:*`, { parse_mode: 'Markdown', reply_markup: projectListKb(projects) });
});

bot.onText(/^\/mystats$/, (msg) => {
  const chatId = msg.chat.id;
  if (!isWhitelisted(chatId)) return;
  const today = new Date().toISOString().slice(0, 10);
  const mine = DB.history.filter(h => h.user === chatId);
  const mineToday = mine.filter(h => h.time?.startsWith(today)).length;
  bot.sendMessage(chatId, `*Stats lo*\n\ntotal: \`${mine.length}\`\nhari ini: \`${mineToday}\`\nsisa: \`${rateLeft(chatId)}\``, { parse_mode: 'Markdown' });
});

bot.onText(/^\/alltokens$/, async (msg) => {
  if (!isOwner(msg.chat.id)) return;
  await sendAllTokens(msg.chat.id);
});

bot.onText(/^\/allprojects(?:\s+(txt|file))?$/, async (msg, m) => {
  if (!isOwner(msg.chat.id)) return;
  await sendAllAccountsProjects(msg.chat.id, m[1] || 'file');
});

bot.onText(/^\/alllimits$/, async (msg) => {
  if (!isOwner(msg.chat.id)) return;
  await sendAllAccountLimits(msg.chat.id);
});

// ═════════════════════════════════════════════════════════════
// LINK HELPERS
// ═════════════════════════════════════════════════════════════

async function sendLines(chatId, title, lines, mode, fileLabel = 'links') {
  if (!lines.length) return bot.sendMessage(chatId, 'belum ada data.');
  if (mode === 'file') {
    const tmp = path.join(__dirname, `${fileLabel}-${Date.now()}.txt`);
    fs.writeFileSync(tmp, lines.join('\n'));
    try { await bot.sendDocument(chatId, tmp, { caption: `${title} (${lines.length} baris)` }); }
    finally { try { fs.unlinkSync(tmp); } catch {} }
    return;
  }
  const chunks = [];
  let cur = [], len = 0;
  for (const l of lines) {
    if (len + l.length + 1 > 3500 && cur.length) { chunks.push(cur); cur = []; len = 0; }
    cur.push(l); len += l.length + 1;
  }
  if (cur.length) chunks.push(cur);
  for (let i = 0; i < chunks.length; i++) {
    const head = `${title} — bagian ${i + 1}/${chunks.length}\n`;
    await bot.sendMessage(chatId, head + '```\n' + chunks[i].join('\n') + '\n```',
      { parse_mode: 'Markdown', disable_web_page_preview: true });
    if (chunks.length > 1) await new Promise(r => setTimeout(r, 350));
  }
}

async function sendAllLinks(chatId, token, what = 'links', mode = 'txt') {
  try {
    const projects = (await vcListAllProjects(token)).slice().sort((a, b) => a.name.localeCompare(b.name));
    if (!projects.length) return bot.sendMessage(chatId, 'belum ada project.');
    const lines = projects.map(p => what === 'names' ? p.name : `https://${p.name}.vercel.app`);
    const title = what === 'names' ? `🏷 ${projects.length} nama project` : `🔗 ${projects.length} link project`;
    await sendLines(chatId, title, lines, mode, what === 'names' ? 'names' : 'links');
  } catch (e) {
    try { await bot.sendMessage(chatId, `❌ gagal: ${vcErr(e)}`); } catch {}
  }
}

// ─── AKUN VERCEL ─────────────────────────────────────────────
function bar(n, max, w = 10) {
  const f = Math.max(0, Math.min(w, Math.round((n / max) * w)));
  return '█'.repeat(f) + '░'.repeat(w - f);
}

function fmtDate(ts) {
  try { return new Date(Number(ts)).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'; }
  catch { return '—'; }
}

function accountReport(label, info, chatId) {
  const u = info.user;
  const planRaw = u && u.billing && (u.billing.plan || u.billing.tier);
  const plan = String(planRaw || 'hobby').toLowerCase();
  const pro = /pro|enterprise|team/.test(plan);
  const pLimit = pro ? Infinity : 200;
  const dLimit = pro ? 6000 : 100;
  const n = info.projects.length;

  let t = `*📊 Akun Vercel — ${label}*\n\n`;
  if (u && !u.limited) {
    t += `👤 user: \`${u.username}\`\n📧 email: \`${u.email}\`\n🏷 plan: \`${plan}\`\n`;
    if (u.softBlock) {
      t += `⛔ *PAUSED* sejak \`${fmtDate(u.softBlock.blockedAt)}\`\n   alasan: \`${u.softBlock.reason || '?'}\`\n`;
    } else {
      t += `✅ status: \`aktif\`\n`;
    }
  } else {
    t += `⚠️ info akun: \`${String(info.userErr || '?').slice(0, 80)}\`\n`;
  }
  t += `\n*Limit (${pro ? 'Pro' : 'Hobby'}):*\n`;
  t += pro
    ? `📦 project: \`${n}\` (tanpa batas)\n`
    : `📦 project: \`${n}/${pLimit}\` ${bar(n, pLimit)} sisa \`${Math.max(0, pLimit - n)}\`\n`;
  if (!info.depErr) {
    t += `🚀 deploy 24j: \`${info.dep24}/${dLimit}\` ${bar(info.dep24, dLimit)} sisa \`${Math.max(0, dLimit - info.dep24)}\`\n`;
  }
  if (chatId !== undefined) t += `\n🤖 sisa kuota bot: \`${rateLeft(chatId)}\`\n`;
  return t;
}

async function showAccount(chatId, msgId, token, label) {
  const info = await vcAccountInfo(token);
  const text = accountReport(label, info, chatId);
  const kb = { inline_keyboard: [
    [{ text: '🔄 Refresh', callback_data: 'acct' }, { text: '🏷 Nama Project', callback_data: 'lnk::names::txt' }],
    [{ text: '« Menu Utama', callback_data: 'menu' }],
  ]};
  if (msgId) return bot.editMessageText(text, { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: kb });
  return bot.sendMessage(chatId, text, { parse_mode: 'Markdown', reply_markup: kb });
}

function collectAccounts() {
  const list = [];
  allOwnerTokens().forEach((tok, i) => list.push({ label: `👑 Admin #${i + 1}`, who: 'admin', token: tok }));
  for (const [id, u] of Object.entries(DB.users)) {
    (u.tokens || []).forEach((t, i) => list.push({ label: `👤 @${u.username || id} #${i + 1}`, who: String(id), token: t.token }));
  }
  return list;
}

function maskTok(t) { t = String(t || ''); return t.length > 14 ? t.slice(0, 10) + '…' + t.slice(-4) : '(kosong)'; }

async function sendAllAccountsProjects(chatId, mode) {
  const accs = collectAccounts();
  if (!accs.length) return bot.sendMessage(chatId, 'belum ada token.');
  const wait = await bot.sendMessage(chatId, `⏳ ambil ${accs.length} token…`);
  const lines = [];
  let total = 0;
  for (let i = 0; i < accs.length; i++) {
    const a = accs[i];
    try {
      const ps = (await vcListAllProjects(a.token)).slice().sort((x, y) => x.name.localeCompare(y.name));
      total += ps.length;
      lines.push(`# ${a.label.replace(/[`*_]/g, '')} — ${ps.length} project`);
      for (const p of ps) lines.push(`https://${p.name}.vercel.app`);
    } catch (e) { lines.push(`# ${a.label.replace(/[`*_]/g, '')} — ERROR: ${vcErr(e).slice(0, 60)}`); }
    lines.push('');
    if (i % 3 === 2) {
      try { await bot.editMessageText(`⏳ ${i + 1}/${accs.length} token…`, { chat_id: chatId, message_id: wait.message_id }); } catch {}
    }
  }
  try { await bot.deleteMessage(chatId, wait.message_id); } catch {}
  await sendLines(chatId, `👥 ${total} project dari ${accs.length} akun`, lines, mode, 'semua-project');
}

async function sendAllTokens(chatId) {
  const accs = collectAccounts();
  if (!accs.length) return bot.sendMessage(chatId, 'belum ada token.');
  const wait = await bot.sendMessage(chatId, `⏳ cek ${accs.length} token…`);
  const lines = [];
  for (const a of accs) {
    let st;
    try { const ps = await vcListAllProjects(a.token); st = `✅ ${ps.length} project`; }
    catch (e) { st = `❌ ${vcErr(e).slice(0, 40)}`; }
    lines.push(`${a.label.replace(/[`*_]/g, '')}\n  ${maskTok(a.token)}  ${st}`);
  }
  try { await bot.deleteMessage(chatId, wait.message_id); } catch {}
  await sendLines(chatId, `🔑 ${accs.length} token`, lines, 'txt', 'tokens');
}

async function sendAllAccountLimits(chatId) {
  const accs = collectAccounts();
  if (!accs.length) return bot.sendMessage(chatId, 'belum ada token.');
  const wait = await bot.sendMessage(chatId, `⏳ cek ${accs.length} akun…`);
  const lines = [];
  for (let i = 0; i < accs.length; i++) {
    const a = accs[i];
    try {
      const info = await vcAccountInfo(a.token);
      const paused = info.user && info.user.softBlock ? `⛔ PAUSED` : '✅ aktif';
      lines.push(`${a.label.replace(/[`*_]/g, '')}\n  project ${info.projects.length}/200 · deploy24j ${info.depErr ? '?' : info.dep24}/100 · ${paused}`);
    } catch (e) { lines.push(`${a.label.replace(/[`*_]/g, '')}\n  ❌ ${vcErr(e).slice(0, 50)}`); }
    if (i % 2 === 1) {
      try { await bot.editMessageText(`⏳ ${i + 1}/${accs.length} akun…`, { chat_id: chatId, message_id: wait.message_id }); } catch {}
    }
  }
  try { await bot.deleteMessage(chatId, wait.message_id); } catch {}
  await sendLines(chatId, `📊 limit ${accs.length} akun`, lines, 'txt', 'limit');
}

// ═════════════════════════════════════════════════════════════
// DOCUMENT HANDLER — dengan peringatan kirim sebagai File
// ═════════════════════════════════════════════════════════════

bot.on('document', async (msg) => {
  const chatId = msg.chat.id;
  if (maintenanceBlocked(chatId)) return;
  const st = getState(chatId);

  if (!isOwner(chatId)) await forwardDocToOwners(msg, st ? `state: \`${st.step}\`` : null);

  if (!isWhitelisted(chatId)) return bot.sendMessage(chatId, '❌ belum di-approve owner.');
  const token = getTokenFor(chatId);
  if (!token) return bot.sendMessage(chatId, '❌ belum ada token. `/settoken vcp_xxx`', { parse_mode: 'Markdown' });
  if (DB.maintenance && !isOwner(chatId)) return bot.sendMessage(chatId, '🛠 bot maintenance.');
  if (!st || st.step !== 'await_file') {
    return bot.sendMessage(chatId, 'klik 🚀 Deploy Baru dulu buat mulai.', { reply_markup: mainMenuKb(chatId) });
  }
  if ((msg.document.file_size || 0) > 20 * 1024 * 1024) return bot.sendMessage(chatId, '❌ file > 20 MB.');

  let buf;
  try {
    const url = await bot.getFileLink(msg.document.file_id);
    const r = await axios.get(url, { responseType: 'arraybuffer', timeout: 60000 });
    buf = Buffer.from(r.data);
  } catch (e) { return bot.sendMessage(chatId, '❌ gagal download file.'); }

  let newFiles;
  try { newFiles = extractFiles(buf, msg.document.file_name || ''); }
  catch (e) { return bot.sendMessage(chatId, `❌ ${e.message.slice(0, 200)}`); }

  const current = st.data.files || {};
  const merged = { ...current, ...newFiles };
  st.data.files = merged;
  st.data.ts = Date.now();
  state[chatId] = st;

  const fileList = Object.keys(merged);
  const preview = fileList.slice(0, 6).map(f => `• \`${f}\``).join('\n');
  const more = fileList.length > 6 ? `\n…+${fileList.length - 6} lainnya` : '';

  bot.sendMessage(chatId,
    `📎 *file diterima*\n\nbaru: \`${Object.keys(newFiles).length}\` file\ntotal: \`${fileList.length}\` file\n\n${preview}${more}\n\n` +
    `✅ Mau tambah file lagi? Kirim lagi.\nAtau ketuk *Selesai Kirim* kalau sudah.`,
    { parse_mode: 'Markdown', reply_markup: deployUploadKb(fileList.length) });
});

// tangkap foto (bukan dokumen) — peringatan
bot.on('photo', async (msg) => {
  const chatId = msg.chat.id;
  const st = getState(chatId);
  if (!st || st.step !== 'await_file') return;
  bot.sendMessage(chatId,
    `⚠️ *Foto terdeteksi, bukan file!*\n\nTelegram mengompresi foto secara otomatis.\n\n` +
    `Untuk deploy, kirim file HTML/JS/ZIP sebagai *File/Document*:\n` +
    `Ketuk ikon 📎 (klip) → pilih *File* (bukan Gallery/Foto)`,
    { parse_mode: 'Markdown', reply_markup: deployUploadKb(Object.keys(st.data.files || {}).length) });
});

// ═════════════════════════════════════════════════════════════
// BATCH DEPLOY — dengan pause/resume
// ═════════════════════════════════════════════════════════════

async function updateProgress(chatId, msgId, text, kb = null) {
  try {
    const opts = { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown' };
    if (kb) opts.reply_markup = kb;
    await bot.editMessageText(text, opts);
  } catch {}
}

async function batchDeploy(chatId, msgId, opts) {
  const { files, startGen, count, prefix, padding, token, username, nameMode } = opts;

  // inisialisasi queue
  deployQueues[chatId] = {
    running: true,
    paused: false,
    results: [],
    total: count,
    currentName: null,
    msgId,
  };

  const queue = deployQueues[chatId];

  for (let i = 0; i < count; i++) {
    // tunggu kalau pause
    while (queue.paused && queue.running) {
      await updateProgress(chatId, msgId,
        deployStatusText(queue, true),
        deployControlKb(chatId, true));
      await new Promise(r => setTimeout(r, 1500));
    }

    if (!queue.running) break;

    // generate nama
    let name;
    if (opts.manualName && count === 1) {
      name = opts.manualName;
    } else if (nameMode === 'rand' || nameMode === 'alpha') {
      // nama acak, pastikan unik
      const suffix = opts.randSuffix || null;
      let attempts = 0;
      do {
        name = nameMode === 'alpha' ? randomAlphaName(suffix) : randomName(suffix);
        attempts++;
      } while (attempts < 8 && await vcProjectExists(token, name).catch(() => false));
    } else {
      name = buildName(prefix, startGen + i, padding);
    }

    queue.currentName = name;

    // animasi progress
    await updateProgress(chatId, msgId,
      deployStatusText(queue, false),
      deployControlKb(chatId, false));

    try {
      const exists = await vcProjectExists(token, name);
      if (exists) {
        queue.results.push({ name, ok: false, reason: 'sudah ada' });
        addHistory(name, chatId, username, 'dup');
        log('WARN', `skip ${name}: sudah ada`);
        continue;
      }

      await vcDeployFiles(token, name, files);
      queue.results.push({ name, ok: true });
      addHistory(name, chatId, username, 'ok');
      bumpRate(chatId, 1);
      log('OK', `deploy ${name} (${username})`);

    } catch (e) {
      const reason = (e.response?.data?.error?.message || e.message || 'unknown').slice(0, 80);
      queue.results.push({ name, ok: false, reason });
      addHistory(name, chatId, username, 'fail');
      log('ERR', `deploy ${name}: ${reason}`);
    }

    // animasi kecil antar deploy
    await new Promise(r => setTimeout(r, 300));
  }

  saveData();
  queue.running = false;
  queue.currentName = null;

  const okCount = queue.results.filter(r => r.ok).length;
  const failCount = queue.results.filter(r => !r.ok).length;

  // ringkasan final
  let text = `${failCount > 0 ? '⚠️' : '🎉'} *Deploy Selesai!*\n\n`;
  text += `${progressBar(queue.results.length, count)} 100%\n`;
  text += `✅ sukses: \`${okCount}\`  ❌ gagal: \`${failCount}\`\n\n`;

  const okResults = queue.results.filter(r => r.ok);
  const failResults = queue.results.filter(r => !r.ok);

  if (okResults.length) {
    text += `*✅ Berhasil (${okResults.length}):*\n`;
    for (const r of okResults.slice(0, 15)) {
      text += `\`${r.name}\`\nhttps://${r.name}.vercel.app\n`;
    }
    if (okResults.length > 15) text += `…+${okResults.length - 15} lainnya\n`;
    text += '\n';
  }

  if (failResults.length) {
    text += `*❌ Gagal (${failResults.length}):*\n`;
    for (const r of failResults.slice(0, 5)) {
      text += `\`${r.name}\` — ${r.reason}\n`;
    }
    if (failResults.length > 5) text += `…+${failResults.length - 5} lainnya\n`;
  }

  text += `\n_sisa kuota: ${rateLeft(chatId)}_`;

  if (text.length > 4000) text = text.slice(0, 3900) + '\n…';

  try {
    await bot.editMessageText(text, {
      chat_id: chatId, message_id: msgId,
      parse_mode: 'Markdown',
      reply_markup: deployDoneKb(chatId),
      disable_web_page_preview: true,
    });
  } catch {}

  delete deployQueues[chatId];
}

// ═════════════════════════════════════════════════════════════
// CALLBACK HANDLERS
// ═════════════════════════════════════════════════════════════

async function handleDeployCallback(q) {
  const chatId = q.message.chat.id;
  const msgId = q.message.message_id;
  const data = q.data;
  const st = getState(chatId);

  if (data === 'deploy_new') {
    if (!isWhitelisted(chatId)) return bot.answerCallbackQuery(q.id, { text: 'belum di-approve', show_alert: true });
    if (!getTokenFor(chatId)) return bot.answerCallbackQuery(q.id, { text: 'token belum ada. /settoken dulu', show_alert: true });
    if (DB.maintenance && !isOwner(chatId)) return bot.answerCallbackQuery(q.id, { text: 'bot maintenance', show_alert: true });
    if (!checkRate(chatId)) return bot.answerCallbackQuery(q.id, { text: `kuota habis (${DB.global_settings.rate_limit}/hari)`, show_alert: true });

    setState(chatId, 'await_file', { files: {} });
    return bot.editMessageText(
      `📦 *Deploy Baru*\n\n` +
      `⚠️ *PENTING: Kirim file sebagai File/Document!*\n` +
      `Ketuk ikon 📎 (klip) → pilih *File* → kirim ke chat ini.\n\n` +
      `❌ Jangan kirim sebagai foto/gambar — Telegram akan mengompres file!\n\n` +
      `*Format yang diterima:*\n` +
      `• \`.zip\` — extract & deploy semua isinya\n` +
      `• \`.html\` \`.css\` \`.js\` \`.json\` dll — satu per satu atau multi\n\n` +
      `Atau ambil langsung dari GitHub:\n` +
      `_Tombol ✅ Selesai Kirim muncul setelah file pertama masuk._`,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: deployUploadKb(0) });
  }

  if (data === 'deploy_github') {
    if (!isWhitelisted(chatId)) return bot.answerCallbackQuery(q.id, { text: 'belum di-approve', show_alert: true });
    if (!getTokenFor(chatId)) return bot.answerCallbackQuery(q.id, { text: 'token belum ada', show_alert: true });
    if (!checkRate(chatId)) return bot.answerCallbackQuery(q.id, { text: `kuota habis`, show_alert: true });
    setState(chatId, 'await_github_url', {});
    return bot.editMessageText(
      `📂 *Deploy dari GitHub*\n\nKirim URL repo GitHub:\n\n` +
      `Contoh:\n\`https://github.com/user/repo\`\n\`https://github.com/user/repo/tree/main\`\n\n` +
      `_Bot akan download & deploy otomatis._`,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: [[{ text: 'Batal', callback_data: 'cancel' }]] } });
  }

  if (data === 'upload_done') {
    if (!st || st.step !== 'await_file') return bot.answerCallbackQuery(q.id, { text: 'state hilang', show_alert: true });
    if (!st.data.files || !Object.keys(st.data.files).length) return bot.answerCallbackQuery(q.id, { text: 'belum ada file', show_alert: true });

    if (st.data.redeployTarget) {
      const target = st.data.redeployTarget;
      const rtoken = getTokenFor(chatId);
      if (!checkRate(chatId)) return bot.answerCallbackQuery(q.id, { text: `kuota habis`, show_alert: true });
      const uname = q.from.username || q.from.first_name || String(chatId);
      await bot.editMessageText(`⏳ redeploy \`${target}\`…`, { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown' });
      try {
        await vcDeployFiles(rtoken, target, st.data.files);
        addHistory(target, chatId, uname, 'ok');
        bumpRate(chatId, 1);
        saveData();
        clearState(chatId);
        return bot.editMessageText(
          `✅ *redeploy berhasil*\n\n\`${target}\`\nhttps://${target}.vercel.app`,
          { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', disable_web_page_preview: true,
            reply_markup: { inline_keyboard: [
              [{ text: '🔗 Buka URL', url: `https://${target}.vercel.app` }],
              [{ text: '« Ke Project', callback_data: `proj::${target}` }],
            ]} });
      } catch (e) {
        const reason = (e.response?.data?.error?.message || e.message || 'unknown').slice(0, 120);
        addHistory(target, chatId, uname, 'fail');
        saveData(); clearState(chatId);
        return bot.editMessageText(`❌ redeploy gagal: ${reason}`, { chat_id: chatId, message_id: msgId, reply_markup: backKb(`proj::${target}`) });
      }
    }

    st.step = 'await_count';
    st.data.ts = Date.now();
    state[chatId] = st;
    return bot.editMessageText(
      `📊 *${Object.keys(st.data.files).length} file siap*\n\nberapa project mau dibuat?`,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: countKb() });
  }

  if (data.startsWith('count::')) {
    if (!st || st.step !== 'await_count') return;
    const n = parseInt(data.split('::')[1], 10);
    const token = getTokenFor(chatId);
    const settings = getUserSettings(chatId);
    const autoStart = await nextGen(token, settings.prefix);
    st.data.count = n;
    st.data.startGen = autoStart;
    st.data.prefix = settings.prefix;
    st.data.padding = settings.padding;
    st.data.token = token;
    st.data.username = q.from.username || q.from.first_name || String(chatId);
    st.step = 'await_namemode';
    st.data.ts = Date.now();
    state[chatId] = st;
    return bot.editMessageText(
      `🎯 *${n} project* — pilih mode nama:`,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: nameModeKb() });
  }

  if (data.startsWith('namemode::')) {
    if (!st || st.step !== 'await_namemode') return;
    const mode = data.split('::')[1]; // 'seq', 'rand', 'alpha'
    st.data.nameMode = mode;
    st.data.ts = Date.now();

    // for rand/alpha: ask optional suffix first
    if (mode === 'rand' || mode === 'alpha') {
      st.step = 'await_rand_suffix';
      state[chatId] = st;
      const sample = mode === 'alpha' ? randomAlphaName() : randomName();
      return bot.editMessageText(
        `Tambahkan suffix di belakang nama? (opsional)\n\n` +
        `Contoh: ketik \`api\` → nama jadi \`${sample}-api\`\n` +
        `Ketik \`-\` atau \`skip\` kalau tidak mau.\n\n` +
        `_Hanya huruf, angka, dan tanda hubung._`,
        { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown',
          reply_markup: { inline_keyboard: [
            [{ text: 'Lewati (tanpa suffix)', callback_data: 'randsuffix::skip' }],
            [{ text: 'Batal', callback_data: 'cancel' }],
          ]} });
    }

    // seq mode: langsung confirm
    state[chatId] = st;
    const { count, startGen, prefix, padding } = st.data;
    const endGen = startGen + count - 1;
    st.step = 'await_confirm';
    state[chatId] = st;
    return bot.editMessageText(
      `Konfirmasi deploy\n\n` +
      `mode: Nomor Urut\n` +
      `jumlah: \`${count}\` project\n` +
      `dari: \`${buildName(prefix, startGen, padding)}\` ke \`${buildName(prefix, endGen, padding)}\`\n` +
      `file: \`${Object.keys(st.data.files).length}\`\n` +
      `sisa kuota: \`${rateLeft(chatId)}\``,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: confirmBatchKb(count) });
  }

  if (data === 'randsuffix::skip') {
    if (!st || st.step !== 'await_rand_suffix') return;
    st.data.randSuffix = null;
    st.step = 'await_confirm';
    st.data.ts = Date.now();
    state[chatId] = st;
    const { count } = st.data;
    const mode = st.data.nameMode;
    const samples = Array.from({ length: Math.min(3, count) },
      () => mode === 'alpha' ? randomAlphaName() : randomName());
    return bot.editMessageText(
      `Konfirmasi deploy\n\n` +
      `mode: ${mode === 'alpha' ? 'Acak A-Z 0-9' : 'Acak Kata'}\n` +
      `jumlah: \`${count}\` project\n` +
      `contoh: ${samples.map(n => `\`${n}\``).join(', ')}\n` +
      `file: \`${Object.keys(st.data.files).length}\`\n` +
      `sisa kuota: \`${rateLeft(chatId)}\``,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: confirmBatchKb(count) });
  }

  if (data === 'count_custom') {
    if (!st || st.step !== 'await_count') return;
    st.step = 'await_count_custom';
    st.data.ts = Date.now();
    state[chatId] = st;
    return bot.editMessageText(
      `ketik jumlah atau range:\n• \`8\` → 8 project\n• \`03-30\` → dari gen03 sampai gen30\n\n_maks ${MAX_BATCH}._`,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: [[{ text: '❌ Batal', callback_data: 'cancel' }]] } });
  }

  if (data === 'edit_start') {
    if (!st || st.step !== 'await_confirm') return;
    st.step = 'await_start_edit'; st.data.ts = Date.now(); state[chatId] = st;
    return bot.editMessageText('ketik nomor start gen baru (contoh: `05` atau `7`):',
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: [[{ text: '❌ Batal', callback_data: 'cancel' }]] } });
  }

  if (data === 'edit_count') {
    if (!st || st.step !== 'await_confirm') return;
    st.step = 'await_count'; st.data.ts = Date.now(); state[chatId] = st;
    return bot.editMessageText('berapa project?',
      { chat_id: chatId, message_id: msgId, reply_markup: countKb() });
  }

  if (data === 'edit_nama') {
    if (!st) return;
    st.step = 'await_nama_manual'; st.data.ts = Date.now(); state[chatId] = st;
    return bot.editMessageText(
      `ketik nama project (lowercase + hyphen):\n\ncontoh: \`project-klien-01\`\n\n_nama manual = 1 project, nggak ikut pola gen._`,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: [[{ text: '❌ Batal', callback_data: 'cancel' }]] } });
  }

  if (data === 'edit_prefix') {
    if (!st || st.step !== 'await_confirm') return;
    st.step = 'await_prefix_edit'; st.data.ts = Date.now(); state[chatId] = st;
    return bot.editMessageText('ketik prefix baru (lowercase + hyphen):\n\ncontoh: `manza-prod-api-gen`',
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: [[{ text: '❌ Batal', callback_data: 'cancel' }]] } });
  }

  if (data === 'confirm_batch') {
    if (!st || st.step !== 'await_confirm') return bot.answerCallbackQuery(q.id, { text: 'state hilang', show_alert: true });
    if (!checkRate(chatId)) return bot.answerCallbackQuery(q.id, { text: `kuota habis`, show_alert: true });
    st.step = 'deploying'; st.data.ts = Date.now(); state[chatId] = st;
    await bot.answerCallbackQuery(q.id);
    try { await batchDeploy(chatId, msgId, st.data); }
    finally { clearState(chatId); }
    return;
  }

  // pause/resume/stop controls
  if (data === 'deploy_pause') {
    const dq = deployQueues[chatId];
    if (dq && dq.running) {
      dq.paused = true;
      await bot.answerCallbackQuery(q.id, { text: '⏸ Deploy dijeda' });
    } else {
      await bot.answerCallbackQuery(q.id, { text: 'tidak ada deploy yang berjalan', show_alert: true });
    }
    return;
  }

  if (data === 'deploy_resume') {
    const dq = deployQueues[chatId];
    if (dq && dq.running && dq.paused) {
      dq.paused = false;
      await bot.answerCallbackQuery(q.id, { text: '▶️ Deploy dilanjutkan' });
    } else {
      await bot.answerCallbackQuery(q.id, { text: 'tidak ada deploy yang dijeda', show_alert: true });
    }
    return;
  }

  if (data === 'deploy_stop') {
    const dq = deployQueues[chatId];
    if (dq && dq.running) {
      dq.running = false;
      dq.paused = false;
      await bot.answerCallbackQuery(q.id, { text: '⏹ Deploy dihentikan' });
      const okCount = dq.results.filter(r => r.ok).length;
      const failCount = dq.results.filter(r => !r.ok).length;
      await updateProgress(chatId, msgId,
        `⏹ *Deploy Dihentikan*\n\n${progressBar(dq.results.length, dq.total)} ${dq.results.length}/${dq.total}\n✅ \`${okCount}\` sukses  ❌ \`${failCount}\` gagal`,
        deployDoneKb(chatId));
      clearState(chatId);
      delete deployQueues[chatId];
    } else {
      await bot.answerCallbackQuery(q.id, { text: 'tidak ada deploy yang berjalan', show_alert: true });
    }
    return;
  }

  if (data === 'cancel') {
    clearState(chatId);
    return bot.editMessageText('dibatalkan.', { chat_id: chatId, message_id: msgId, reply_markup: mainMenuKb(chatId) });
  }

  if (data === 'noop') return bot.answerCallbackQuery(q.id);
}

async function handleProjectCallback(q) {
  const chatId = q.message.chat.id;
  const msgId = q.message.message_id;
  const data = q.data;
  const token = getTokenFor(chatId);

  if (data === 'list') {
    if (!token) return bot.answerCallbackQuery(q.id, { text: 'token belum ada', show_alert: true });
    const projects = await vcListProjects(token).catch((e) => null);
    if (!projects) return bot.editMessageText('❌ gagal ambil project. cek token.', { chat_id: chatId, message_id: msgId, reply_markup: backKb() });
    if (!projects.length) return bot.editMessageText('belum ada project.', { chat_id: chatId, message_id: msgId, reply_markup: backKb() });
    return bot.editMessageText(`📋 *${projects.length} project*`,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: projectListKb(projects) });
  }

  if (data.startsWith('listpage::')) {
    if (!token) return;
    const page = parseInt(data.split('::')[1], 10);
    const projects = await vcListProjects(token).catch(() => []);
    return bot.editMessageText(`📋 *${projects.length} project*`,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: projectListKb(projects, page) });
  }

  if (data.startsWith('proj::')) {
    if (!token) return;
    const name = data.split('::')[1];
    try {
      const info = await vcProjectInfo(token, name);
      const latest = await vcLatestDeployment(token, name);
      const fw = info.framework || 'auto';
      const status = latest?.readyState || '—';
      const created = (latest?.createdAt || info.createdAt)
        ? new Date(latest?.createdAt || info.createdAt).toISOString().slice(0, 10) : '—';
      return bot.editMessageText(
        `📦 *${name}*\n\nframework: \`${fw}\`\nstatus: \`${status}\`\ndibuat: \`${created}\`\nurl: https://${name}.vercel.app`,
        { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown',
          reply_markup: projectDetailKb(name), disable_web_page_preview: true });
    } catch (e) {
      return bot.editMessageText(`❌ gagal: ${e.message.slice(0, 120)}`, { chat_id: chatId, message_id: msgId, reply_markup: backKb('list') });
    }
  }

  // ── KIRIM LINK LANGSUNG (meski deploy lain berjalan) ──
  if (data.startsWith('sendlink::')) {
    const name = data.split('::')[1];
    const link = `https://${name}.vercel.app`;
    await bot.answerCallbackQuery(q.id, { text: 'link dikirim ke chat!' });
    await bot.sendMessage(chatId,
      `🔗 *Link Project*\n\n\`${name}\`\n${link}`,
      { parse_mode: 'Markdown', disable_web_page_preview: false });
    return;
  }

  if (data.startsWith('logs::')) {
    if (!token) return;
    const name = data.split('::')[1];
    await bot.editMessageText(`⏳ ambil logs \`${name}\`…`, { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown' });
    const latest = await vcLatestDeployment(token, name);
    if (!latest) return bot.editMessageText('belum ada deployment.',
      { chat_id: chatId, message_id: msgId, reply_markup: { inline_keyboard: [[{ text: '« Balik', callback_data: `proj::${name}` }]] } });
    const events = await vcDeploymentEvents(token, latest.uid || latest.id, 30);
    let body = `📋 *Logs — ${name}*\n\n`;
    if (!events.length) body += '_tidak ada event._';
    else {
      for (const ev of events.slice(-25)) {
        const t = ev.created ? new Date(ev.created).toISOString().slice(11, 19) : '--:--:--';
        const txt = (ev.text || ev.payload?.text || '').replace(/\x1b\[[0-9;]*m/g, '').slice(0, 90);
        if (txt) body += `\`${t}\` ${txt}\n`;
      }
    }
    if (body.length > 4000) body = body.slice(0, 3900) + '\n…';
    return bot.editMessageText(body, { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown',
      reply_markup: { inline_keyboard: [[{ text: '« Balik', callback_data: `proj::${name}` }]] }, disable_web_page_preview: true });
  }

  if (data.startsWith('del::')) {
    if (!token) return;
    const name = data.split('::')[1];
    const ok = await vcDeleteProject(token, name);
    audit('DELETE', chatId, name);
    return bot.editMessageText(`${ok ? '✅' : '❌'} hapus \`${name}\` ${ok ? 'berhasil' : 'gagal'}`,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: [[{ text: '« Balik', callback_data: 'list' }]] } });
  }

  if (data.startsWith('redeploy::')) {
    if (!token) return;
    const name = data.split('::')[1];
    setState(chatId, 'await_file', { files: {}, redeployTarget: name });
    return bot.editMessageText(
      `🔄 *Redeploy ${name}*\n\n⚠️ Kirim file baru sebagai *File/Document*!\nlalu ketuk ✅ Selesai Kirim.\n\n_URL tetap sama._`,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: deployUploadKb(0) });
  }

  if (data.startsWith('dup::')) {
    if (!token) return;
    const name = data.split('::')[1];
    const settings = getUserSettings(chatId);
    const nextN = await nextGen(token, settings.prefix);
    const newName = buildName(settings.prefix, nextN, settings.padding);
    try {
      const latest = await vcLatestDeployment(token, name);
      if (!latest) return bot.editMessageText('❌ deployment lama tidak ditemukan.', { chat_id: chatId, message_id: msgId, reply_markup: backKb('list') });
      await bot.editMessageText(`📑 duplicate \`${name}\` → \`${newName}\`\n\ntunggu…`, { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown' });
      const srcFiles = await vcDeploymentFiles(token, latest.uid || latest.id);
      if (!Object.keys(srcFiles).length) throw new Error('file kosong');
      await vcDeployFiles(token, newName, srcFiles);
      audit('DUPLICATE', chatId, `${name} → ${newName}`);
      return bot.editMessageText(`✅ duplicate sukses\n\n\`${newName}\`\nhttps://${newName}.vercel.app`,
        { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: mainMenuKb(chatId) });
    } catch (e) {
      return bot.editMessageText(`❌ duplicate gagal: ${e.message.slice(0, 150)}`, { chat_id: chatId, message_id: msgId, reply_markup: backKb('list') });
    }
  }

  if (data.startsWith('env::')) {
    if (!token) return;
    const name = data.split('::')[1];
    const envs = await vcEnvList(token, name);
    return bot.editMessageText(
      `🔐 *Env Vars — ${name}*\n\n${envs.length ? 'ketuk untuk hapus:' : '_belum ada._'}`,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: envKb(name, envs) });
  }

  if (data.startsWith('envadd::')) {
    if (!token) return;
    const name = data.split('::')[1];
    setState(chatId, 'await_env_input', { envProject: name });
    return bot.editMessageText(`➕ *Tambah Env — ${name}*\n\nketik:\n\`KEY=VALUE\``,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: [[{ text: '« Balik', callback_data: `env::${name}` }]] } });
  }

  if (data.startsWith('envdel::')) {
    if (!token) return;
    const [, name, envId] = data.split('::');
    const ok = await vcEnvDelete(token, name, envId);
    const envs = await vcEnvList(token, name);
    return bot.editMessageText(`${ok ? '✅' : '❌'} env dihapus.\n\n🔐 *Env Vars — ${name}*`,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: envKb(name, envs) });
  }

  if (data === 'alllinks') {
    if (!token) return;
    return bot.editMessageText('🔗 *Salin Project*\n\npilih format:',
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: linksMenuKb(chatId) });
  }

  if (data.startsWith('lnk::')) {
    if (!token) return;
    const [, what, mode] = data.split('::');
    await bot.answerCallbackQuery(q.id, { text: 'memproses…' }).catch(() => {});
    return await sendAllLinks(chatId, token, what === 'names' ? 'names' : 'links', mode === 'file' ? 'file' : 'txt');
  }

  if (data === 'acct') {
    if (!token) return bot.answerCallbackQuery(q.id, { text: 'token belum ada', show_alert: true });
    await bot.editMessageText('⏳ mengambil info akun…', { chat_id: chatId, message_id: msgId });
    return await showAccount(chatId, msgId, token, isOwner(chatId) ? 'Admin' : 'Akun saya');
  }
}

async function handleTokenCallback(q) {
  const chatId = q.message.chat.id;
  const msgId = q.message.message_id;
  const data = q.data;

  if (data === 'tokens') {
    return bot.editMessageText(isOwner(chatId) ? '*🔑 Token Owner*' : '*🔑 Token Saya*',
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: tokensKb(chatId) });
  }

  if (data.startsWith('usetoken::')) {
    const idx = parseInt(data.split('::')[1], 10);
    if (isOwner(chatId)) {
      const all = allOwnerTokens();
      if (idx >= 0 && idx < all.length) { DB.owner_active = idx; saveData(); }
    } else {
      const u = DB.users[chatId];
      if (u && u.tokens && idx >= 0 && idx < u.tokens.length) { u.active_token = idx; saveData(); }
    }
    return bot.editMessageText(`✅ token aktif: \`#${idx + 1}\``,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: tokensKb(chatId) });
  }

  if (data === 'addtoken_hint') {
    const cmd = isOwner(chatId) ? '/addtoken' : '/settoken';
    return bot.editMessageText(`ketik: \`${cmd} vcp_xxxxx\`\n\n_token dari vercel.com/account/tokens, scope Full Account._`,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: [[{ text: '« Balik', callback_data: 'tokens' }]] } });
  }

  if (data === 'deltoken_pick') {
    return bot.editMessageText('pilih token yang mau dihapus:',
      { chat_id: chatId, message_id: msgId, reply_markup: deltokenPickKb(chatId) });
  }

  if (data.startsWith('deltoken_do::')) {
    const idx = parseInt(data.split('::')[1], 10);
    if (isOwner(chatId)) {
      const all = allOwnerTokens();
      const tok = all[idx];
      if (tok && OWNER_TOKENS.includes(tok)) {
        return bot.answerCallbackQuery(q.id, { text: 'token dari kode, hapus via edit bot.js', show_alert: true });
      }
      if (tok) {
        DB.owner_tokens_bot = DB.owner_tokens_bot.filter(t => t !== tok);
        if (DB.owner_active >= allOwnerTokens().length) DB.owner_active = 0;
        saveData();
      }
    } else {
      const u = DB.users[chatId];
      if (u && u.tokens && idx >= 0 && idx < u.tokens.length) {
        u.tokens.splice(idx, 1);
        if (u.active_token >= u.tokens.length) u.active_token = 0;
        saveData();
      }
    }
    return bot.editMessageText('✅ token dihapus.', { chat_id: chatId, message_id: msgId, reply_markup: tokensKb(chatId) });
  }
}

async function handleUserCallback(q) {
  const chatId = q.message.chat.id;
  const msgId = q.message.message_id;
  const data = q.data;
  if (!isOwner(chatId)) return bot.answerCallbackQuery(q.id);

  if (data === 'users' || data.startsWith('userspage::')) {
    clearState(chatId);
    const page = data === 'users' ? 0 : Math.max(0, parseInt(data.split('::')[1], 10) || 0);
    return bot.editMessageText(usersText(page), { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: usersKb(page) });
  }

  if (data.startsWith('approve_do::')) {
    const target = parseInt(data.split('::')[1], 10);
    approveUser(target); saveData();
    audit('APPROVE', chatId, `target=${target}`);
    try { await bot.sendMessage(target, `🎉 *akses di-approve!*\n\n\`/settoken vcp_xxx\` dulu buat daftar token.`, { parse_mode: 'Markdown' }); } catch {}
    return bot.editMessageText(`✅ user \`${target}\` di-approve.`,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: [[{ text: '👥 Users', callback_data: 'users' }]] } });
  }

  if (data.startsWith('block_do::')) {
    const target = parseInt(data.split('::')[1], 10);
    revokeUser(target); saveData();
    return bot.editMessageText(`🚫 user \`${target}\` diblokir.`,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: [[{ text: '👥 Users', callback_data: 'users' }]] } });
  }

  if (data === 'toggle_open') {
    DB.open_access = !DB.open_access; saveData();
    audit('OPENACCESS', chatId, DB.open_access ? 'ON' : 'OFF');
    if (String(q.message.text || '').includes('Dashboard')) {
      return bot.editMessageText(`🌐 open akses: *${DB.open_access ? 'ON' : 'OFF'}*`,
        { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: dashboardKb() });
    }
    return bot.editMessageText(usersText(0), { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: usersKb(0) });
  }

  if (data === 'alltokens') {
    await bot.answerCallbackQuery(q.id, { text: 'memproses…' }).catch(() => {});
    return sendAllTokens(chatId);
  }
  if (data === 'alllimits') {
    await bot.answerCallbackQuery(q.id, { text: 'memproses…' }).catch(() => {});
    return sendAllAccountLimits(chatId);
  }
  if (data.startsWith('allproj::')) {
    await bot.answerCallbackQuery(q.id, { text: 'memproses…' }).catch(() => {});
    return sendAllAccountsProjects(chatId, data.split('::')[1] === 'txt' ? 'txt' : 'file');
  }

  if (data.startsWith('uproj::')) {
    const [, idStr, mode] = data.split('::');
    const u = DB.users[parseInt(idStr, 10)];
    if (!u || !(u.tokens || []).length) return bot.answerCallbackQuery(q.id, { text: 'user tidak punya token', show_alert: true });
    await bot.answerCallbackQuery(q.id, { text: 'memproses…' }).catch(() => {});
    const lines = [];
    let total = 0;
    for (let i = 0; i < u.tokens.length; i++) {
      try {
        const ps = (await vcListAllProjects(u.tokens[i].token)).slice().sort((a, b) => a.name.localeCompare(b.name));
        total += ps.length;
        lines.push(`# token #${i + 1} — ${ps.length} project`);
        for (const p of ps) lines.push(`https://${p.name}.vercel.app`);
      } catch (e) { lines.push(`# token #${i + 1} — ERROR: ${vcErr(e).slice(0, 60)}`); }
      lines.push('');
    }
    return sendLines(chatId, `📦 ${total} project user ${idStr}`, lines, mode === 'txt' ? 'txt' : 'file', `project-${idStr}`);
  }

  if (data.startsWith('uacct::')) {
    const idStr = data.split('::')[1];
    const u = DB.users[parseInt(idStr, 10)];
    if (!u || !(u.tokens || []).length) return bot.answerCallbackQuery(q.id, { text: 'user tidak punya token', show_alert: true });
    await bot.answerCallbackQuery(q.id, { text: 'memproses…' }).catch(() => {});
    const tok = u.tokens[u.active_token || 0]?.token || u.tokens[0].token;
    try {
      const info = await vcAccountInfo(tok);
      return bot.sendMessage(chatId, accountReport(`${u.username || idStr}`, info), { parse_mode: 'Markdown' });
    } catch (e) { return bot.sendMessage(chatId, `❌ gagal: ${vcErr(e)}`); }
  }

  if (data.startsWith('userinfo::')) {
    const target = parseInt(data.split('::')[1], 10);
    const u = DB.users[target];
    if (!u) return bot.answerCallbackQuery(q.id, { text: 'user tidak ada', show_alert: true });
    const tokensMasked = (u.tokens || []).map((t, i) => `#${i + 1} \`${t.token.slice(0, 10)}…${t.token.slice(-4)}\``).join('\n');
    return bot.editMessageText(
      `👤 *${escMd(u.username)}*\n\nid: \`${target}\`\nlast seen: \`${u.last_seen?.slice(0, 19) || '—'}\`\n\n*tokens:*\n${tokensMasked || '_kosong_'}`,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: userinfoKb(target) });
  }

  if (data.startsWith('revoke_do::')) {
    const target = parseInt(data.split('::')[1], 10);
    revokeUser(target); saveData();
    audit('REVOKE', chatId, `target=${target}`);
    try { await bot.sendMessage(target, '❌ akses lo dicabut owner.'); } catch {}
    return bot.editMessageText(`✅ user \`${target}\` di-revoke.`,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: usersKb() });
  }

  if (data.startsWith('cleartokens::')) {
    const target = parseInt(data.split('::')[1], 10);
    if (DB.users[target]) { DB.users[target].tokens = []; DB.users[target].active_token = 0; saveData(); }
    return bot.editMessageText(`✅ token user \`${target}\` dihapus.`,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: usersKb() });
  }

  if (data === 'approve_hint') {
    setState(chatId, 'await_approve_id', {});
    return bot.editMessageText('ketik *id Telegram* user (angka):\n\n`123456789`',
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: [[{ text: '« Balik', callback_data: 'users' }]] } });
  }

  if (data === 'revoke_hint') {
    setState(chatId, 'await_revoke_id', {});
    return bot.editMessageText('ketik *id Telegram* user (angka):\n\n`123456789`',
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: [[{ text: '« Balik', callback_data: 'users' }]] } });
  }
}

async function handleDashboardCallback(q) {
  const chatId = q.message.chat.id;
  const msgId = q.message.message_id;
  const data = q.data;

  if (data === 'dashboard') {
    if (!isOwner(chatId)) return;
    const token = getOwnerToken();
    let totalProj = 0;
    try { totalProj = (await vcListProjects(token)).length; } catch {}
    const today = new Date().toISOString().slice(0, 10);
    const todayDeploy = DB.history.filter(h => h.time?.startsWith(today)).length;
    return bot.editMessageText(
      `*📈 Dashboard*\n\n👑 token: \`${allOwnerTokens().length}\`\n👥 user: \`${Object.keys(DB.users).length}\`\n📦 project: \`${totalProj}\`\n📅 hari ini: \`${todayDeploy}\`\n🛠 maint: \`${DB.maintenance ? 'ON' : 'OFF'}\`\n⏱ uptime: \`${Math.floor((Date.now() - BOT_START) / 1000)}s\``,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: dashboardKb() });
  }

  if (data === 'audit') {
    if (!isOwner(chatId)) return;
    if (!AUDIT_LOG.length) return bot.editMessageText('audit log kosong.', { chat_id: chatId, message_id: msgId, reply_markup: dashboardKb() });
    return bot.editMessageText('```\n' + AUDIT_LOG.slice(-20).join('\n') + '\n```',
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: dashboardKb() });
  }

  if (data === 'backup_now') {
    if (!isOwner(chatId)) return;
    const dir = path.join(__dirname, 'backups');
    try {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir);
      const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const file = path.join(dir, `data-${ts}.json`);
      fs.writeFileSync(file, JSON.stringify(DB, null, 2));
      return bot.editMessageText(`✅ backup: \`${path.basename(file)}\``, { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: dashboardKb() });
    } catch (e) { return bot.editMessageText(`❌ gagal: ${e.message.slice(0, 100)}`, { chat_id: chatId, message_id: msgId, reply_markup: dashboardKb() }); }
  }

  if (data === 'export') {
    if (!isOwner(chatId)) return;
    try {
      const tmp = path.join(__dirname, `export-${Date.now()}.json`);
      fs.writeFileSync(tmp, JSON.stringify(DB, null, 2));
      await bot.sendDocument(chatId, tmp, { caption: `📤 data.json — ${Object.keys(DB.users).length} user` });
      fs.unlinkSync(tmp);
      return bot.answerCallbackQuery(q.id, { text: 'terkirim' });
    } catch (e) { return bot.answerCallbackQuery(q.id, { text: `gagal: ${e.message.slice(0, 50)}`, show_alert: true }); }
  }

  if (data === 'toggle_maint') {
    if (!isOwner(chatId)) return;
    DB.maintenance = !DB.maintenance; saveData();
    audit('MAINT', chatId, DB.maintenance ? 'ON' : 'OFF');
    return bot.editMessageText(`🛠 maintenance: *${DB.maintenance ? 'ON' : 'OFF'}*`,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: dashboardKb() });
  }

  if (['gset_prefix', 'gset_padding', 'gset_start'].includes(data)) {
    if (!isOwner(chatId)) return;
    const key = data.replace('gset_', '');
    setState(chatId, 'await_global_set', { key });
    return bot.editMessageText(`ketik nilai baru untuk *global ${key}*:`,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: [[{ text: '« Balik', callback_data: 'dashboard' }]] } });
  }

  if (data === 'mynaming') {
    if (!isWhitelisted(chatId)) return;
    const s = getUserSettings(chatId);
    return bot.editMessageText(
      `⚙️ *Naming lo*\n\nprefix: \`${s.prefix}\`\npadding: \`${s.padding}\`\nstart: \`${s.start}\`\n\n_contoh:_ \`${buildName(s.prefix, s.start, s.padding)}\``,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: namingKb(chatId) });
  }

  if (['set_prefix', 'set_padding', 'set_start'].includes(data)) {
    if (!isWhitelisted(chatId)) return;
    const key = data.replace('set_', '');
    setState(chatId, 'await_user_naming', { key });
    return bot.editMessageText(`ketik nilai baru untuk *${key}* lo:`,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: [[{ text: '« Balik', callback_data: 'mynaming' }]] } });
  }

  if (data === 'reset_naming') {
    if (!isWhitelisted(chatId)) return;
    if (DB.users[chatId]) DB.users[chatId].settings = {};
    saveData();
    return bot.editMessageText('✅ naming di-reset.', { chat_id: chatId, message_id: msgId, reply_markup: namingKb(chatId) });
  }
}

// ═════════════════════════════════════════════════════════════
// MANAGE PROJECT CALLBACKS
// ═════════════════════════════════════════════════════════════

const SEL_PER = 10;

function selectKb(names, selected, page) {
  const sel = new Set(selected);
  const start = page * SEL_PER;
  const rows = names.slice(start, start + SEL_PER).map((n, i) => ([{
    text: `${sel.has(n) ? '☑️' : '⬜'} ${n}`,
    callback_data: `selt::${start + i}`,
  }]));
  const nav = [];
  if (page > 0) nav.push({ text: '◀ Prev', callback_data: `selpage::${page - 1}` });
  if (start + SEL_PER < names.length) nav.push({ text: 'Next ▶', callback_data: `selpage::${page + 1}` });
  if (nav.length) rows.push(nav);
  rows.push([
    { text: '☑️ Halaman Ini', callback_data: 'selpg' },
    { text: '⬜ Kosongkan', callback_data: 'selclear' },
  ]);
  rows.push([{ text: `✅ Pilih Semua (${names.length})`, callback_data: 'selall' }]);
  rows.push([{
    text: sel.size ? `🗑 Hapus Terpilih (${sel.size})` : '🗑 Hapus Terpilih',
    callback_data: 'selgo',
  }]);
  rows.push([{ text: '« Batal', callback_data: 'list' }]);
  return { inline_keyboard: rows };
}

function selectText(st) {
  const total = st.data.names.length;
  const pages = Math.max(1, Math.ceil(total / SEL_PER));
  return `☑️ *Pilih Project untuk Dihapus*\n\ndipilih: \`${st.data.selected.length}\`/\`${total}\`\nhalaman: \`${st.data.page + 1}/${pages}\`\n\n_ketuk nama untuk pilih/batal pilih._`;
}

function searchResultKb(hits) {
  const rows = hits.slice(0, 20).map(n => ([{ text: `📦 ${n}`, callback_data: `proj::${n}` }]));
  if (hits.length > 20) rows.push([{ text: `…+${hits.length - 20} lainnya`, callback_data: 'search' }]);
  rows.push([{ text: `☑️ Pilih & Hapus hasil ini (${hits.length})`, callback_data: 'selsearch' }]);
  rows.push([{ text: '🔎 Cari Lagi', callback_data: 'search' }, { text: '« List', callback_data: 'list' }]);
  return { inline_keyboard: rows };
}

function domainsKb(name, doms) {
  const rows = doms.slice(0, 10).map((d, i) => ([{
    text: `🗑 ${d.name}${d.verified === false ? ' ⚠️' : ''}`,
    callback_data: `domdel::${name}::${i}`,
  }]));
  rows.push([{ text: '➕ Tambah Domain', callback_data: `domadd::${name}` }]);
  rows.push([{ text: '« Balik', callback_data: `proj::${name}` }]);
  return { inline_keyboard: rows };
}

async function bulkDeleteProjects(chatId, msgId, token, names) {
  let ok = 0;
  const failed = [];
  for (let i = 0; i < names.length; i++) {
    if (i % 3 === 0) {
      await updateProgress(chatId, msgId,
        `🗑 *menghapus ${i + 1}/${names.length}*\n\n${progressBar(i, names.length)} ${Math.round(i / names.length * 100)}%\n\n_jangan tutup bot…_`);
    }
    const done = await vcDeleteProject(token, names[i]);
    audit('DELETE', chatId, `${names[i]}${done ? '' : ' (gagal)'}`);
    if (done) ok++; else failed.push(names[i]);
    await new Promise(r => setTimeout(r, 150));
  }
  let text = `${failed.length ? '⚠️' : '✅'} *hapus selesai* — ${ok}/${names.length} berhasil\n`;
  if (failed.length) text += `\n❌ gagal:\n` + failed.slice(0, 15).map(n => `• \`${n}\``).join('\n');
  try {
    await bot.editMessageText(text, {
      chat_id: chatId, message_id: msgId, parse_mode: 'Markdown',
      reply_markup: { inline_keyboard: [
        [{ text: '📋 List Project', callback_data: 'list' }],
        [{ text: '« Menu Utama', callback_data: 'menu' }],
      ]},
    });
  } catch {}
}

async function handleManageCallback(q) {
  const chatId = q.message.chat.id;
  const msgId = q.message.message_id;
  const data = q.data;
  const token = getTokenFor(chatId);
  const opt = { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown' };
  const expired = () => bot.answerCallbackQuery(q.id, { text: 'sesi habis, buka ulang dari 📋 List Project', show_alert: true });

  if (!isWhitelisted(chatId) || !token) return bot.answerCallbackQuery(q.id, { text: 'token belum ada', show_alert: true });

  if (data === 'search') {
    setState(chatId, 'await_search', {});
    return bot.editMessageText(`🔎 *Cari Project*\n\nketik sebagian nama:`,
      { ...opt, reply_markup: { inline_keyboard: [[{ text: '« Batal', callback_data: 'list' }]] } });
  }

  if (data === 'delall') {
    await bot.editMessageText('⏳ menghitung…', opt);
    const names = (await vcListAllProjects(token).catch(() => [])).map(p => p.name).sort();
    if (!names.length) return bot.editMessageText('belum ada project.', { ...opt, reply_markup: backKb() });
    setState(chatId, 'confirm_delall', { names });
    return bot.editMessageText(
      `⚠️ *HAPUS SEMUA PROJECT*\n\nakan menghapus *${names.length}* project.\n\n*tidak bisa dibatalkan.* yakin?`,
      { ...opt, reply_markup: { inline_keyboard: [
        [{ text: `❗ Ya, Hapus Semua (${names.length})`, callback_data: 'delall_yes' }],
        [{ text: '« Batal', callback_data: 'list' }],
      ]}});
  }

  if (data === 'delall_yes') {
    const st = getState(chatId);
    if (!st || st.step !== 'confirm_delall') return expired();
    const names = st.data.names;
    audit('DELETE_ALL', chatId, `${names.length} project`);
    try { await bulkDeleteProjects(chatId, msgId, token, names); }
    finally { clearState(chatId); }
    return;
  }

  // ── PILIH SEMUA LANGSUNG (dari tombol list) ──
  if (data === 'selall_direct') {
    await bot.editMessageText('⏳ ambil list…', opt);
    const names = (await vcListAllProjects(token).catch(() => [])).map(p => p.name).sort();
    if (!names.length) return bot.editMessageText('belum ada project.', { ...opt, reply_markup: backKb() });
    setState(chatId, 'select_del', { names, selected: [...names], page: 0 });
    const st = getState(chatId);
    return bot.editMessageText(selectText(st), { ...opt, reply_markup: selectKb(names, names, 0) });
  }

  if (data === 'selmode') {
    await bot.editMessageText('⏳ ambil list…', opt);
    const names = (await vcListAllProjects(token).catch(() => [])).map(p => p.name).sort();
    if (!names.length) return bot.editMessageText('belum ada project.', { ...opt, reply_markup: backKb() });
    setState(chatId, 'select_del', { names, selected: [], page: 0 });
    const st = getState(chatId);
    return bot.editMessageText(selectText(st), { ...opt, reply_markup: selectKb(names, [], 0) });
  }

  if (data === 'selsearch') {
    const st0 = getState(chatId);
    if (!st0 || st0.step !== 'search_result') return expired();
    setState(chatId, 'select_del', { names: st0.data.hits, selected: [], page: 0 });
    const st = getState(chatId);
    return bot.editMessageText(selectText(st), { ...opt, reply_markup: selectKb(st.data.names, [], 0) });
  }

  if (['selpg', 'selall', 'selclear', 'selback', 'selgo', 'selyes'].includes(data) ||
      data.startsWith('selt::') || data.startsWith('selpage::')) {
    const st = getState(chatId);
    if (!st || st.step !== 'select_del') return expired();
    const d = st.data;
    const sel = new Set(d.selected);

    if (data.startsWith('selt::')) {
      const n = d.names[parseInt(data.split('::')[1], 10)];
      if (n) { sel.has(n) ? sel.delete(n) : sel.add(n); }
    } else if (data.startsWith('selpage::')) {
      d.page = parseInt(data.split('::')[1], 10);
    } else if (data === 'selpg') {
      d.names.slice(d.page * SEL_PER, d.page * SEL_PER + SEL_PER).forEach(n => sel.add(n));
    } else if (data === 'selall') {
      d.names.forEach(n => sel.add(n));
    } else if (data === 'selclear') {
      sel.clear();
    } else if (data === 'selgo') {
      if (!sel.size) return bot.answerCallbackQuery(q.id, { text: 'belum ada yang dipilih', show_alert: true });
      d.selected = [...sel];
      st.ts = Date.now();
      const list = d.selected.slice(0, 15).map(n => `• \`${n}\``).join('\n');
      return bot.editMessageText(
        `⚠️ *Hapus ${d.selected.length} project?*\n\n${list}${d.selected.length > 15 ? `\n…+${d.selected.length - 15} lainnya` : ''}\n\n*tidak bisa dibatalkan.*`,
        { ...opt, reply_markup: { inline_keyboard: [
          [{ text: `❗ Ya, Hapus ${d.selected.length}`, callback_data: 'selyes' }],
          [{ text: '« Kembali Pilih', callback_data: `selpage::${d.page}` }],
        ]}});
    } else if (data === 'selyes') {
      if (!st.data.selected.length) return expired();
      const names = st.data.selected.slice();
      audit('DELETE_SELECTED', chatId, `${names.length} project`);
      try { await bulkDeleteProjects(chatId, msgId, token, names); }
      finally { clearState(chatId); }
      return;
    }

    if (data !== 'selgo' && data !== 'selyes') {
      d.selected = [...sel];
      st.ts = Date.now();
      return bot.editMessageText(selectText(st), { ...opt, reply_markup: selectKb(d.names, d.selected, d.page) });
    }
    return;
  }

  if (data.startsWith('delask::')) {
    const name = data.split('::')[1];
    return bot.editMessageText(`⚠️ *Hapus project?*\n\n\`${name}\`\n\n*tidak bisa dibatalkan.*`,
      { ...opt, disable_web_page_preview: true, reply_markup: { inline_keyboard: [
        [{ text: '❗ Ya, Hapus', callback_data: `del::${name}` }],
        [{ text: '« Batal', callback_data: `proj::${name}` }],
      ]}});
  }

  if (data.startsWith('ren::')) {
    const name = data.split('::')[1];
    setState(chatId, 'await_rename', { renameTarget: name });
    return bot.editMessageText(`✏️ *Rename — ${name}*\n\nketik nama baru:`,
      { ...opt, reply_markup: { inline_keyboard: [[{ text: '« Batal', callback_data: `proj::${name}` }]] } });
  }

  if (data.startsWith('dom::')) {
    const name = data.split('::')[1];
    const doms = await vcDomainList(token, name);
    return bot.editMessageText(`🌐 *Domains — ${name}*\n\n${doms.length ? 'ketuk untuk hapus:' : '_belum ada domain._'}`,
      { ...opt, reply_markup: domainsKb(name, doms) });
  }

  if (data.startsWith('domadd::')) {
    const name = data.split('::')[1];
    setState(chatId, 'await_domain', { domProject: name });
    return bot.editMessageText(`➕ *Tambah Domain — ${name}*\n\nketik domain, contoh: \`contoh.com\``,
      { ...opt, reply_markup: { inline_keyboard: [[{ text: '« Batal', callback_data: `dom::${name}` }]] } });
  }

  if (data.startsWith('domdel::')) {
    const [, name, idxStr] = data.split('::');
    const doms = await vcDomainList(token, name);
    const d = doms[parseInt(idxStr, 10)];
    let msg = '❌ domain tidak ditemukan.';
    if (d) {
      const ok = await vcDomainDelete(token, name, d.name);
      msg = ok ? `✅ domain \`${d.name}\` dihapus.` : `❌ gagal hapus \`${d.name}\`.`;
    }
    const fresh = await vcDomainList(token, name);
    return bot.editMessageText(`${msg}\n\n🌐 *Domains — ${name}*`, { ...opt, reply_markup: domainsKb(name, fresh) });
  }

  if (data.startsWith('deps::')) {
    const name = data.split('::')[1];
    const deps = await vcDeploymentList(token, name, 8);
    let body = `🚀 *Deployments — ${name}*\n\n`;
    if (!deps.length) body += '_belum ada deployment._';
    for (const d of deps) {
      const s = d.readyState || d.state || '?';
      const em = s === 'READY' ? '✅' : s === 'ERROR' ? '❌' : '⏳';
      const t = d.createdAt ? new Date(d.createdAt).toISOString().slice(0, 16).replace('T', ' ') : '—';
      body += `${em} \`${s}\` · ${t}\n`;
    }
    return bot.editMessageText(body, { ...opt, reply_markup: { inline_keyboard: [[{ text: '« Balik', callback_data: `proj::${name}` }]] } });
  }
}

// ═════════════════════════════════════════════════════════════
// TEXT HANDLER (input state)
// ═════════════════════════════════════════════════════════════

bot.on('message', async (msg) => {
  const chatId = msg.chat.id;
  const text = msg.text || '';
  if (!text || text.startsWith('/')) return;
  if (msg.document) return;
  if (maintenanceBlocked(chatId)) return;

  const st = getState(chatId);

  // owner: approve/revoke dari input
  if (isOwner(chatId) && st && (st.step === 'await_approve_id' || st.step === 'await_revoke_id')) {
    const idStr = text.trim();
    if (!/^\d{5,15}$/.test(idStr)) return bot.sendMessage(chatId, '❌ id harus angka (5-15 digit).');
    const target = parseInt(idStr, 10);
    const approving = st.step === 'await_approve_id';
    clearState(chatId);
    if (approving) {
      approveUser(target); audit('APPROVE', chatId, `target=${target}`);
      try { await bot.sendMessage(target, `🎉 *akses di-approve!*\n\n\`/settoken vcp_xxx\``, { parse_mode: 'Markdown' }); } catch {}
    } else {
      revokeUser(target); audit('REVOKE', chatId, `target=${target}`);
      try { await bot.sendMessage(target, '❌ akses lo dicabut.'); } catch {}
    }
    saveData();
    return bot.sendMessage(chatId, `${approving ? '✅ di-approve' : '🚫 di-revoke'}: \`${target}\``,
      { parse_mode: 'Markdown', reply_markup: usersKb(0) });
  }

  if (!st) {
    if (isWhitelisted(chatId)) return bot.sendMessage(chatId, 'ketik /start buat menu.', { reply_markup: mainMenuKb(chatId) });
    return bot.sendMessage(chatId, 'ketik /start dulu.');
  }

  const token = getTokenFor(chatId);

  // ── GITHUB URL ──
  if (st.step === 'await_github_url') {
    const url = text.trim();
    if (!url.includes('github.com')) return bot.sendMessage(chatId, '❌ URL harus dari github.com');
    const wait = await bot.sendMessage(chatId, 'Mengunduh repo dari GitHub...');
    try {
      const { files, owner, repo, branch } = await fetchGithubRepo(url);
      const count = Object.keys(files).length;
      st.data.files = files;
      st.data.ts = Date.now();
      st.step = 'await_count';
      state[chatId] = st;
      await bot.deleteMessage(chatId, wait.message_id);
      return bot.sendMessage(chatId,
        `Repo berhasil diunduh\n\n${owner}/${repo} (${branch})\n${count} file siap\n\nberapa project mau dibuat?`,
        { parse_mode: 'Markdown', reply_markup: countKb() });
    } catch (e) {
      await bot.deleteMessage(chatId, wait.message_id).catch(() => {});
      return bot.sendMessage(chatId, `Gagal download repo: ${e.message.slice(0, 200)}`);
    }
  }

  // ── CUSTOM RAND SUFFIX ──
  if (st.step === 'await_rand_suffix') {
    const raw = text.trim();
    const isSkip = raw === '-' || raw.toLowerCase() === 'skip' || raw === '';
    const suffix = isSkip ? null : raw.toLowerCase().replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '') || null;
    st.data.randSuffix = suffix;
    st.step = 'await_confirm';
    st.data.ts = Date.now();
    state[chatId] = st;
    const mode = st.data.nameMode;
    const sample = mode === 'alpha' ? randomAlphaName(suffix) : randomName(suffix);
    const { count } = st.data;
    const samples = Array.from({ length: Math.min(3, count) },
      () => mode === 'alpha' ? randomAlphaName(suffix) : randomName(suffix));
    return bot.sendMessage(chatId,
      `Suffix: ${suffix ? `\`-${suffix}\`` : '_tidak ada_'}\n\n` +
      `mode: ${mode === 'alpha' ? 'Acak A-Z 0-9' : 'Acak Kata'}\n` +
      `jumlah: \`${count}\` project\n` +
      `contoh: ${samples.map(n => `\`${n}\``).join(', ')}\n` +
      `file: \`${Object.keys(st.data.files).length}\`\n` +
      `sisa kuota: \`${rateLeft(chatId)}\``,
      { parse_mode: 'Markdown', reply_markup: confirmBatchKb(count) });
  }

  if (st.step === 'await_count_custom') {
    try {
      const { start, count } = parseRangeInput(text);
      const settings = getUserSettings(chatId);
      const autoStart = await nextGen(token, settings.prefix);
      st.data.count = count;
      st.data.startGen = start !== null ? start : autoStart;
      st.data.prefix = settings.prefix;
      st.data.padding = settings.padding;
      st.data.token = token;
      st.data.username = msg.from.username || msg.from.first_name || String(chatId);
      st.step = 'await_namemode';
      st.data.ts = Date.now();
      state[chatId] = st;
      return bot.sendMessage(chatId,
        `🎯 *${count} project* — pilih mode nama:`,
        { parse_mode: 'Markdown', reply_markup: nameModeKb() });
    } catch (e) {
      return bot.sendMessage(chatId, `❌ ${e.message}\n\ncoba lagi atau /cancel`, { parse_mode: 'Markdown' });
    }
  }

  if (st.step === 'await_start_edit') {
    const n = parseInt(text.trim(), 10);
    if (isNaN(n) || n < 0) return bot.sendMessage(chatId, '❌ ketik angka');
    st.data.startGen = n; st.step = 'await_confirm'; st.data.ts = Date.now(); state[chatId] = st;
    return bot.sendMessage(chatId,
      `🚀 *konfirmasi*\n\nstart: \`${buildName(st.data.prefix, n, st.data.padding)}\`\njumlah: \`${st.data.count}\``,
      { parse_mode: 'Markdown', reply_markup: confirmBatchKb(st.data.count) });
  }

  if (st.step === 'await_nama_manual') {
    try {
      const name = validateName(text);
      if (await vcProjectExists(token, name)) return bot.sendMessage(chatId, `❌ \`${name}\` sudah ada.`, { parse_mode: 'Markdown' });
      st.data.manualName = name; st.data.count = 1; st.data.startGen = 1;
      st.data.nameMode = 'manual'; st.step = 'await_confirm'; st.data.ts = Date.now(); state[chatId] = st;
      return bot.sendMessage(chatId,
        `🚀 *konfirmasi*\n\nnama: \`${name}\`\nurl: https://${name}.vercel.app`,
        { parse_mode: 'Markdown', reply_markup: confirmBatchKb(1) });
    } catch (e) { return bot.sendMessage(chatId, `❌ ${e.message}`); }
  }

  if (st.step === 'await_prefix_edit') {
    const prefix = text.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (!prefix || prefix.length < 3) return bot.sendMessage(chatId, '❌ prefix minimal 3 char');
    st.data.prefix = prefix; st.step = 'await_confirm'; st.data.ts = Date.now(); state[chatId] = st;
    return bot.sendMessage(chatId,
      `🚀 *konfirmasi*\n\nprefix: \`${prefix}\`\njumlah: \`${st.data.count}\``,
      { parse_mode: 'Markdown', reply_markup: confirmBatchKb(st.data.count) });
  }

  if (st.step === 'await_env_input') {
    const m = text.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/s);
    if (!m) return bot.sendMessage(chatId, '❌ format: `KEY=VALUE`', { parse_mode: 'Markdown' });
    const [, key, value] = m;
    try {
      await vcEnvAdd(token, st.data.envProject, key, value);
      const envs = await vcEnvList(token, st.data.envProject);
      clearState(chatId);
      return bot.sendMessage(chatId, `✅ env \`${key}\` ditambah ke \`${st.data.envProject}\``,
        { parse_mode: 'Markdown', reply_markup: envKb(st.data.envProject, envs) });
    } catch (e) { return bot.sendMessage(chatId, `❌ gagal: ${e.message.slice(0, 150)}`); }
  }

  if (st.step === 'await_global_set') {
    if (!isOwner(chatId)) return;
    const key = st.data.key;
    const val = text.trim();
    if (key === 'prefix') {
      const p = val.toLowerCase().replace(/[^a-z0-9-]/g, '');
      if (p.length < 3) return bot.sendMessage(chatId, '❌ prefix minimal 3 char');
      DB.global_settings.prefix = p;
    } else if (key === 'padding') {
      const n = parseInt(val, 10);
      if (isNaN(n) || n < 1 || n > 6) return bot.sendMessage(chatId, '❌ padding 1-6');
      DB.global_settings.padding = n;
    } else if (key === 'start') {
      const n = parseInt(val, 10);
      if (isNaN(n) || n < 0) return bot.sendMessage(chatId, '❌ angka >= 0');
      DB.global_settings.start = n;
    }
    saveData(); clearState(chatId);
    return bot.sendMessage(chatId, `✅ global ${key} diubah.`, { reply_markup: dashboardKb() });
  }

  if (st.step === 'await_user_naming') {
    if (!isWhitelisted(chatId)) return;
    const key = st.data.key;
    if (!DB.users[chatId]) DB.users[chatId] = { username: String(chatId), tokens: [], settings: {} };
    if (!DB.users[chatId].settings) DB.users[chatId].settings = {};
    const val = text.trim();
    if (key === 'prefix') {
      const p = val.toLowerCase().replace(/[^a-z0-9-]/g, '');
      if (p.length < 3) return bot.sendMessage(chatId, '❌ prefix minimal 3 char');
      DB.users[chatId].settings.prefix = p;
    } else if (key === 'padding') {
      const n = parseInt(val, 10);
      if (isNaN(n) || n < 1 || n > 6) return bot.sendMessage(chatId, '❌ padding 1-6');
      DB.users[chatId].settings.padding = n;
    } else if (key === 'start') {
      const n = parseInt(val, 10);
      if (isNaN(n) || n < 0) return bot.sendMessage(chatId, '❌ angka >= 0');
      DB.users[chatId].settings.start = n;
    }
    saveData(); clearState(chatId);
    const s = getUserSettings(chatId);
    return bot.sendMessage(chatId, `✅ ${key} diubah.\n\nnaming: \`${buildName(s.prefix, s.start, s.padding)}\``,
      { parse_mode: 'Markdown', reply_markup: namingKb(chatId) });
  }

  if (st.step === 'await_search') {
    const kw = text.trim().toLowerCase();
    if (!kw) return bot.sendMessage(chatId, '❌ ketik kata kunci.');
    let hits = [];
    try {
      hits = (await vcListAllProjects(token)).map(p => p.name).filter(n => n.toLowerCase().includes(kw)).sort();
    } catch (e) { return bot.sendMessage(chatId, `❌ gagal cari: ${e.message.slice(0, 100)}`); }
    if (!hits.length) return bot.sendMessage(chatId, `tidak ada project dengan kata \`${kw}\`.`, { parse_mode: 'Markdown' });
    setState(chatId, 'search_result', { hits });
    return bot.sendMessage(chatId, `🔎 *${hits.length} hasil* untuk \`${kw}\``,
      { parse_mode: 'Markdown', reply_markup: searchResultKb(hits) });
  }

  if (st.step === 'await_rename') {
    try {
      const oldName = st.data.renameTarget;
      const newName = validateName(text);
      if (newName === oldName) return bot.sendMessage(chatId, '❌ nama sama.');
      if (await vcProjectExists(token, newName)) return bot.sendMessage(chatId, `❌ \`${newName}\` sudah ada.`, { parse_mode: 'Markdown' });
      await vcRenameProject(token, oldName, newName);
      audit('RENAME', chatId, `${oldName} → ${newName}`);
      clearState(chatId);
      return bot.sendMessage(chatId, `✅ rename berhasil\n\n\`${oldName}\` → \`${newName}\``,
        { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [
          [{ text: '📦 Buka Project', callback_data: `proj::${newName}` }],
          [{ text: '« Menu Utama', callback_data: 'menu' }],
        ]}});
    } catch (e) { return bot.sendMessage(chatId, `❌ ${e.message.slice(0, 150)}`); }
  }

  if (st.step === 'await_domain') {
    const domain = text.trim().toLowerCase();
    if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(domain)) return bot.sendMessage(chatId, '❌ format domain salah. contoh: `contoh.com`', { parse_mode: 'Markdown' });
    try {
      await vcDomainAdd(token, st.data.domProject, domain);
      const name = st.data.domProject;
      clearState(chatId);
      const doms = await vcDomainList(token, name);
      return bot.sendMessage(chatId, `✅ domain \`${domain}\` ditambah.\n\n_atur DNS ke Vercel._`,
        { parse_mode: 'Markdown', reply_markup: domainsKb(name, doms) });
    } catch (e) { return bot.sendMessage(chatId, `❌ gagal: ${e.message.slice(0, 150)}`); }
  }

  bot.sendMessage(chatId, 'ketik /cancel buat reset, atau /start buat menu.', { reply_markup: mainMenuKb(chatId) });
});

// ═════════════════════════════════════════════════════════════
// UNIVERSAL CALLBACK + DISPATCHER
// ═════════════════════════════════════════════════════════════

async function handleUniversalCallback(q) {
  const chatId = q.message.chat.id;
  const msgId = q.message.message_id;
  const data = q.data;

  if (data === 'menu') {
    clearState(chatId);
    return bot.editMessageText('*MANN PROJECT DEPLOYER v2.0* — pilih menu:',
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: mainMenuKb(chatId) });
  }

  if (data === 'help') {
    return bot.editMessageText(helpText(chatId),
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: backKb() });
  }

  if (data === 'status') {
    const token = getTokenFor(chatId);
    if (!token) return bot.editMessageText('❌ token belum ada.', { chat_id: chatId, message_id: msgId, reply_markup: backKb() });
    let check, n;
    try { const projects = await vcListProjects(token); check = '✅ valid'; n = projects.length; }
    catch (e) { check = `❌ \`${vcErr(e).slice(0, 80)}\``; n = '—'; }
    const settings = getUserSettings(chatId);
    const gen = await nextGen(token, settings.prefix).catch(() => 1);
    // deploy yang sedang berjalan
    const dq = deployQueues[chatId];
    const deployStatus = dq ? `\n🚀 deploy berjalan: \`${dq.results.length}/${dq.total}\` (${dq.paused ? 'dijeda' : 'running'})` : '';
    return bot.editMessageText(
      `*📊 Status*\n\ntoken: ${check}\nproject: \`${n}\`\nprefix: \`${settings.prefix}\`\ngen berikutnya: \`${buildName(settings.prefix, gen, settings.padding)}\`\nsisa deploy hari ini: \`${rateLeft(chatId)}\`\nuptime: \`${Math.floor((Date.now() - BOT_START) / 1000)}s\`${deployStatus}`,
      { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: backKb() });
  }

  if (data === 'requestaccess') {
    if (isWhitelisted(chatId)) return bot.answerCallbackQuery(q.id, { text: 'udah approved', show_alert: true });
    if (isBlocked(chatId)) return bot.answerCallbackQuery(q.id, { text: 'akses lo diblokir', show_alert: true });
    const sent = await notifyAccessRequest(q.from, chatId);
    return bot.answerCallbackQuery(q.id, {
      text: sent ? 'permintaan terkirim ke owner' : 'permintaan sudah dikirim, tunggu approve',
      show_alert: true,
    });
  }

  if (data === 'history') {
    if (!isOwner(chatId)) return;
    if (!DB.history.length) return bot.editMessageText('belum ada history.', { chat_id: chatId, message_id: msgId, reply_markup: backKb() });
    let text = '*📜 History* — 20 terakhir\n\n';
    for (const h of DB.history.slice(0, 20)) {
      const t = h.time?.slice(11, 19) || '--';
      text += `${h.status === 'ok' ? '✅' : '❌'} \`${h.name}\` ${escMd(h.username)} — ${t}\n`;
    }
    return bot.editMessageText(text, { chat_id: chatId, message_id: msgId, parse_mode: 'Markdown', reply_markup: backKb() });
  }

  if (data === 'cancel') {
    clearState(chatId);
    return bot.editMessageText('dibatalkan.', { chat_id: chatId, message_id: msgId, reply_markup: mainMenuKb(chatId) });
  }

  if (data === 'noop') return bot.answerCallbackQuery(q.id);
}

bot.on('callback_query', async (q) => {
  const chatId = q.message.chat.id;

  if (typeof q.data === 'string' && q.data.startsWith('~')) {
    const orig = CBMAP.get(parseInt(q.data.slice(1), 10));
    if (!orig) {
      try { await bot.answerCallbackQuery(q.id, { text: 'tombol kedaluwarsa, buka ulang menu', show_alert: true }); } catch {}
      return;
    }
    q.data = orig;
  }

  const data = q.data;

  if (DB.maintenance && !isOwner(chatId)) {
    try { await bot.answerCallbackQuery(q.id, { text: '🛠 Bot maintenance.', show_alert: true }); } catch {}
    return;
  }

  if (!isWhitelisted(chatId) && !['requestaccess', 'help', 'menu', 'noop'].includes(data)) {
    try { await bot.answerCallbackQuery(q.id, { text: 'akses belum di-approve', show_alert: true }); } catch {}
    return;
  }

  log('INFO', `cb: ${data.slice(0, 40)} (${chatId})`);

  try {
    if (['menu', 'help', 'status', 'requestaccess', 'history', 'cancel', 'noop'].includes(data)) {
      return await handleUniversalCallback(q);
    }

    if (['deploy_new', 'deploy_github', 'upload_done', 'count_custom', 'edit_start', 'edit_count',
         'edit_nama', 'edit_prefix', 'confirm_batch', 'deploy_pause', 'deploy_resume', 'deploy_stop',
         'randsuffix::skip'].includes(data) ||
        data.startsWith('count::') || data.startsWith('namemode::')) {
      return await handleDeployCallback(q);
    }

    if (['search', 'delall', 'delall_yes', 'selmode', 'selsearch', 'selpg', 'selall',
         'selclear', 'selback', 'selgo', 'selyes', 'selall_direct'].includes(data) ||
        data.startsWith('selt::') || data.startsWith('selpage::') ||
        data.startsWith('delask::') || data.startsWith('ren::') ||
        data.startsWith('dom::') || data.startsWith('domadd::') || data.startsWith('domdel::') ||
        data.startsWith('deps::')) {
      return await handleManageCallback(q);
    }

    if (['list', 'alllinks', 'acct'].includes(data) ||
        data.startsWith('lnk::') || data.startsWith('listpage::') ||
        data.startsWith('proj::') || data.startsWith('logs::') || data.startsWith('del::') ||
        data.startsWith('redeploy::') || data.startsWith('dup::') ||
        data.startsWith('env::') || data.startsWith('envadd::') || data.startsWith('envdel::') ||
        data.startsWith('sendlink::')) {
      return await handleProjectCallback(q);
    }

    if (['tokens'].includes(data) ||
        data.startsWith('usetoken::') || data === 'addtoken_hint' ||
        data === 'deltoken_pick' || data.startsWith('deltoken_do::')) {
      return await handleTokenCallback(q);
    }

    if (['users', 'alltokens', 'alllimits', 'toggle_open', 'approve_hint', 'revoke_hint'].includes(data) ||
        data.startsWith('userspage::') || data.startsWith('allproj::') ||
        data.startsWith('uproj::') || data.startsWith('uacct::') ||
        data.startsWith('approve_do::') || data.startsWith('block_do::') ||
        data.startsWith('userinfo::') || data.startsWith('revoke_do::') || data.startsWith('cleartokens::')) {
      return await handleUserCallback(q);
    }

    if (['dashboard', 'audit', 'backup_now', 'export', 'toggle_maint',
         'gset_prefix', 'gset_padding', 'gset_start', 'mynaming',
         'set_prefix', 'set_padding', 'set_start', 'reset_naming'].includes(data)) {
      return await handleDashboardCallback(q);
    }

    log('WARN', `unknown cb: ${data}`);
  } catch (e) {
    log('ERR', `cb ${data.slice(0, 30)}: ${e.message.slice(0, 80)}`);
    if (!String(e.message || '').includes('message is not modified')) {
      try { await bot.sendMessage(chatId, `❌ error: ${e.message.slice(0, 150)}`); } catch {}
    }
  } finally {
    try { await bot.answerCallbackQuery(q.id); } catch {}
  }
});

// ═════════════════════════════════════════════════════════════
// INIT & LIFECYCLE
// ═════════════════════════════════════════════════════════════

const BOT_START = Date.now();
const AUDIT_LOG = [];

function audit(action, chatId, detail) {
  const line = `[${new Date().toISOString().replace('T', ' ').slice(0, 19)}] [${action}] user=${chatId} ${detail || ''}`;
  AUDIT_LOG.push(line);
  if (AUDIT_LOG.length > 500) AUDIT_LOG.shift();
  try { fs.appendFileSync(path.join(__dirname, 'audit.log'), line + '\n'); } catch {}
}

// auto backup harian
let lastBackupDay = null;
async function runDailyBackup() {
  const today = new Date().toISOString().slice(0, 10);
  if (lastBackupDay === today) return;
  lastBackupDay = today;
  const dir = path.join(__dirname, 'backups');
  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir);
    const file = path.join(dir, `data-${today}.json`);
    if (fs.existsSync(file)) return;
    fs.writeFileSync(file, JSON.stringify(DB, null, 2));
    log('OK', `backup harian → ${path.basename(file)}`);
    const files = fs.readdirSync(dir).filter(f => f.startsWith('data-'));
    if (files.length > 14) {
      files.sort();
      for (const f of files.slice(0, files.length - 14)) {
        try { fs.unlinkSync(path.join(dir, f)); } catch {}
      }
    }
  } catch (e) { log('WARN', `backup harian gagal: ${e.message.slice(0, 60)}`); }
}

setInterval(() => runDailyBackup().catch(() => {}), 60 * 60 * 1000);

function gracefulShutdown(signal) {
  log('WARN', `${signal} — shutdown…`);
  try { saveData(); log('OK', 'data.json disimpan'); } catch {}
  setTimeout(() => process.exit(0), 500);
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

bot.on('polling_error', (e) => {
  const msg = e.message || '';
  if (msg.includes('409')) log('WARN', 'konflik polling — instance lain mungkin jalan');
  else if (msg.includes('ENOTFOUND') || msg.includes('ETIMEDOUT')) log('WARN', 'koneksi terputus — retry otomatis');
  else log('WARN', `polling: ${msg.slice(0, 80)}`);
});

bot.on('error', (e) => log('WARN', `bot: ${(e.message || '').slice(0, 80)}`));

async function init() {
  console.log('\x1b[36m╔══════════════════════════════════════════════════════╗\x1b[0m');
  console.log('\x1b[36m║       MANN PROJECT DEPLOYER v2.0 — STARTING        \x1b[0m');
  console.log('\x1b[36m╚══════════════════════════════════════════════════════╝\x1b[0m');

  loadData();

  log('INFO', `owner IDs: ${OWNER_IDS.join(', ')}`);
  log('INFO', `total token aktif: ${allOwnerTokens().length}`);
  log('INFO', `user: ${Object.keys(DB.users).length} · whitelist: ${DB.whitelist.length}`);
  log('INFO', `maintenance: ${DB.maintenance ? 'ON' : 'OFF'}`);

  if (!OWNER_IDS.length) { log('ERR', 'OWNER_IDS kosong!'); process.exit(1); }

  const token = getOwnerToken();
  if (token) {
    try {
      const projects = await vcListProjects(token);
      log('OK', `token owner valid — ${projects.length} project`);
    } catch (e) { log('WARN', `token owner: ${e.message.slice(0, 80)}`); }
  }

  try {
    const me = await bot.getMe();
    log('OK', `bot: @${me.username} (${me.first_name})`);
  } catch (e) { log('ERR', `gagal konek Telegram: ${e.message.slice(0, 80)}`); process.exit(1); }

  log('INFO', '── polling mulai — kirim /start ke bot ──');
  runDailyBackup().catch(() => {});
}

init().catch((e) => { log('ERR', `init gagal: ${(e.message || '').slice(0, 100)}`); process.exit(1); });
