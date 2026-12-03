'use strict';
const express = require('express');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = process.env.PORT || 3000;
const PROD = process.env.NODE_ENV === 'production';
const DATA_DIR = path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const GOOGLE_CLIENT_ID_FILE = path.join(DATA_DIR, '.google-client-id');
const GOOGLE_CLIENT_ID = String(process.env.GOOGLE_CLIENT_ID ||
  (fs.existsSync(GOOGLE_CLIENT_ID_FILE) ? fs.readFileSync(GOOGLE_CLIENT_ID_FILE, 'utf8') : '')).trim();
const ADMIN_EMAIL_FILE = path.join(DATA_DIR, '.admin-email');
const ADMIN_EMAIL = String(process.env.ADMIN_EMAIL ||
  (fs.existsSync(ADMIN_EMAIL_FILE) ? fs.readFileSync(ADMIN_EMAIL_FILE, 'utf8') : '')).trim().toLowerCase();

// ---------- ความลับสำหรับเซ็น token ----------
let SECRET = process.env.JWT_SECRET;
if (!SECRET) {
  const f = path.join(DATA_DIR, '.secret');
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  SECRET = fs.readFileSync(f, 'utf8');
}

// ---------- ฐานข้อมูล ----------
const db = new Database(path.join(DATA_DIR, 'stories.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
// ย้ายจากแอปอ่านเรื่อง (story_pages) เป็นแอปดูคลิป (episodes): ลบเรื่องเดิมทั้งหมด
// รายการโปรด/ประวัติของเรื่องเดิมจะถูกลบตามไปด้วย แล้วสร้างตาราง progress ใหม่ (เก็บวินาทีที่ดูค้าง)
if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='story_pages'").get()) {
  db.transaction(() => {
    db.exec('DELETE FROM stories; DROP TABLE story_pages; DROP TABLE IF EXISTS progress;');
  })();
}
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  plan INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS stories (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  emoji TEXT NOT NULL,
  age TEXT NOT NULL,
  color TEXT NOT NULL,
  poster TEXT,
  published_at TEXT NOT NULL DEFAULT (datetime('now')),
  release_days INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS episodes (
  story_id INTEGER NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  ep_no INTEGER NOT NULL,
  title TEXT NOT NULL,
  video_file TEXT NOT NULL,
  duration INTEGER NOT NULL,
  PRIMARY KEY (story_id, ep_no)
);
CREATE TABLE IF NOT EXISTS favorites (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  story_id INTEGER NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, story_id)
);
CREATE TABLE IF NOT EXISTS progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  story_id INTEGER NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  episode INTEGER NOT NULL DEFAULT 1,
  position REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, story_id)
);
CREATE TABLE IF NOT EXISTS user_profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name TEXT,
  phone TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS demo_orders (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan INTEGER NOT NULL CHECK (plan IN (1,2)),
  amount INTEGER NOT NULL CHECK (amount IN (20,50)),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','expired')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  confirmed_at TEXT
);
`);

// เพิ่มข้อมูลอีเมล/Google แบบไม่ลบบัญชีเดิมในฐานข้อมูลที่มีอยู่แล้ว
const userColumns = new Set(db.pragma('table_info(users)').map((column) => column.name));
if (!userColumns.has('email')) db.exec('ALTER TABLE users ADD COLUMN email TEXT');
if (!userColumns.has('google_sub')) db.exec('ALTER TABLE users ADD COLUMN google_sub TEXT');
if (!userColumns.has('plan')) db.exec('ALTER TABLE users ADD COLUMN plan INTEGER NOT NULL DEFAULT 0');
const storyColumns = new Set(db.pragma('table_info(stories)').map((column) => column.name));
if (!storyColumns.has('published_at')) db.exec("ALTER TABLE stories ADD COLUMN published_at TEXT NOT NULL DEFAULT (datetime('now'))");
if (!storyColumns.has('poster')) db.exec('ALTER TABLE stories ADD COLUMN poster TEXT');
if (!storyColumns.has('release_days')) db.exec('ALTER TABLE stories ADD COLUMN release_days INTEGER NOT NULL DEFAULT 0');
if (!storyColumns.has('author_id')) db.exec('ALTER TABLE stories ADD COLUMN author_id INTEGER REFERENCES users(id) ON DELETE SET NULL');
const profileColumns = new Set(db.pragma('table_info(user_profiles)').map((c) => c.name));
if (!profileColumns.has('avatar')) db.exec('ALTER TABLE user_profiles ADD COLUMN avatar TEXT');
db.exec(`
  CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users(email COLLATE NOCASE) WHERE email IS NOT NULL;
  CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub_unique ON users(google_sub) WHERE google_sub IS NOT NULL;
`);

// เพิ่มเรื่อง/ตอนจาก catalog.js (ข้ามเรื่องที่มีชื่อซ้ำอยู่แล้ว)
const VIDEO_DIR = path.join(__dirname, 'videos');
const POSTER_DIR = path.join(__dirname, 'public', 'images', 'posters');
const AVATAR_DIR = path.join(__dirname, 'public', 'images', 'avatars');
fs.mkdirSync(VIDEO_DIR, { recursive: true });
fs.mkdirSync(POSTER_DIR, { recursive: true });
fs.mkdirSync(AVATAR_DIR, { recursive: true });
const addStory = db.prepare('INSERT INTO stories (title,summary,emoji,age,color,poster,release_days) VALUES (?,?,?,?,?,?,?)');
const addEpisode = db.prepare('INSERT INTO episodes (story_id,ep_no,title,video_file,duration) VALUES (?,?,?,?,?)');
db.transaction(() => {
  for (const story of require('./catalog')) {
    if (db.prepare('SELECT 1 FROM stories WHERE title=?').get(story.title)) continue;
    const id = addStory.run(story.title, story.summary, story.emoji, story.age, story.color, story.poster, story.releaseDays || 0).lastInsertRowid;
    story.episodes.forEach((e, i) => addEpisode.run(id, i + 1, e.title, e.file, e.duration));
  }
})();

// ---------- ตัวช่วย ----------
// เข้ารหัสผ่านด้วย sha256 ก่อน bcrypt เพื่อไม่ติดข้อจำกัด 72 ไบต์ของ bcrypt
const pre = (pw) => crypto.createHash('sha256').update(pw).digest('base64');
const DUMMY_HASH = bcrypt.hashSync('dummy', 10);

function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

function auth(req, _res, next) {
  const token = parseCookies(req).token;
  if (token) {
    try {
      const { uid } = jwt.verify(token, SECRET);
      const u = db.prepare(`SELECT u.id, u.username, u.email, u.plan, p.display_name, p.avatar
        FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.id = ?`).get(uid);
      if (u) req.user = { ...u, is_admin: isAdminEmail(u.email) };
    } catch (_) { /* token ไม่ถูกต้อง/หมดอายุ = ถือว่ายังไม่ล็อกอิน */ }
  }
  next();
}
const need = (req, res, next) => (req.user ? next() : res.status(401).json({ error: 'กรุณาเข้าสู่ระบบก่อน' }));
const isAdminEmail = (email) => !!ADMIN_EMAIL && String(email || '').toLowerCase() === ADMIN_EMAIL;
const needAdmin = (req,res,next) => !req.user ? res.status(401).json({error:'กรุณาเข้าสู่ระบบก่อน'}) : req.user.is_admin ? next() : res.status(403).json({error:'บัญชีนี้ไม่มีสิทธิ์ผู้ดูแล'});

function setSession(res, uid) {
  const token = jwt.sign({ uid }, SECRET, { expiresIn: '30d' });
  res.cookie('token', token, { httpOnly: true, sameSite: 'lax', secure: PROD, maxAge: 30 * 24 * 3600 * 1000, path: '/' });
}

// จำกัดจำนวนครั้งที่ลองล็อกอิน/สมัคร ต่อ IP (ในหน่วยความจำ)
const hits = new Map();
function limiter(req, res, next) {
  const now = Date.now(), key = req.ip, WINDOW = 15 * 60 * 1000, MAX = 20;
  const arr = (hits.get(key) || []).filter((t) => now - t < WINDOW);
  if (arr.length >= MAX) return res.status(429).json({ error: 'ลองหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่' });
  arr.push(now); hits.set(key, arr);
  next();
}

// ---------- แอป ----------
const app = express();
app.disable('x-powered-by');
if (PROD) app.set('trust proxy', 1);
app.use(express.json({ limit: '10kb' }));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer-when-downgrade');
  next();
});
app.use(auth);

const USER_RE = /^[\w.\u0E00-\u0E7F-]{3,30}$/;

app.get('/api/auth/config', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ googleClientId: GOOGLE_CLIENT_ID });
});

app.get('/api/auth/nonce', (req, res) => {
  if (!GOOGLE_CLIENT_ID) return res.status(503).json({ error: 'ยังไม่ได้ตั้งค่า Google Sign-In' });
  const nonce = crypto.randomBytes(24).toString('hex');
  res.cookie('google_nonce', nonce, { httpOnly: true, sameSite: 'strict', secure: PROD, maxAge: 5 * 60 * 1000, path: '/' });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ nonce });
});

app.post('/api/auth/google', async (req, res) => {
  const clientId = GOOGLE_CLIENT_ID;
  if (!clientId) return res.status(503).json({ error: 'ยังไม่ได้ตั้งค่า Google Sign-In' });
  const credential = req.body && req.body.credential;
  const nonce = parseCookies(req).google_nonce;
  res.clearCookie('google_nonce', { path: '/' });
  if (typeof credential !== 'string' || !nonce)
    return res.status(400).json({ error: 'คำขอเข้าสู่ระบบ Google ไม่ถูกต้อง กรุณาลองใหม่' });
  try {
    const { OAuth2Client } = require('google-auth-library');
    const ticket = await new OAuth2Client(clientId).verifyIdToken({ idToken: credential, audience: clientId });
    const profile = ticket.getPayload();
    if (!profile || !profile.sub || profile.nonce !== nonce || !profile.email || profile.email_verified !== true)
      return res.status(401).json({ error: 'ยืนยันบัญชี Google ไม่สำเร็จ กรุณาลองใหม่' });

    const email = profile.email.toLowerCase();
    let user = db.prepare('SELECT id, username, google_sub FROM users WHERE google_sub = ?').get(profile.sub);
    if (!user) {
      user = db.prepare('SELECT id, username, google_sub FROM users WHERE email = ? COLLATE NOCASE').get(email);
      if (user) {
        if (user.google_sub && user.google_sub !== profile.sub)
          return res.status(409).json({ error: 'อีเมลนี้ผูกกับบัญชี Google อื่นแล้ว' });
        db.prepare('UPDATE users SET google_sub = ?, email = ? WHERE id = ?').run(profile.sub, email, user.id);
      } else {
        const stem = `google_${crypto.createHash('sha256').update(profile.sub).digest('hex').slice(0, 18)}`;
        let username = stem, suffix = 1;
        while (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) username = `${stem.slice(0, 27)}${suffix++}`;
        const randomPassword = crypto.randomBytes(32).toString('hex');
        const id = db.prepare('INSERT INTO users (username, password_hash, email, google_sub) VALUES (?,?,?,?)')
          .run(username, bcrypt.hashSync(pre(randomPassword), 12), email, profile.sub).lastInsertRowid;
        user = { id, username };
      }
    }
    setSession(res, user.id);
    res.json({ user: { id: user.id, username: user.username, email, is_admin: isAdminEmail(email) } });
  } catch (_) {
    res.status(401).json({ error: 'ยืนยันบัญชี Google ไม่สำเร็จ กรุณาลองใหม่' });
  }
});

app.post('/api/register', limiter, (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || !USER_RE.test(username))
    return res.status(400).json({ error: 'ชื่อผู้ใช้ต้องยาว 3-30 ตัว ใช้ได้เฉพาะตัวอักษร ตัวเลข _ . -' });
  if (typeof password !== 'string' || password.length < 8 || password.length > 128)
    return res.status(400).json({ error: 'รหัสผ่านต้องยาว 8-128 ตัวอักษร' });
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username))
    return res.status(409).json({ error: 'ชื่อผู้ใช้นี้ถูกใช้แล้ว' });
  const id = db.prepare('INSERT INTO users (username, password_hash) VALUES (?,?)')
    .run(username, bcrypt.hashSync(pre(password), 12)).lastInsertRowid;
  setSession(res, id);
  res.status(201).json({ user: { id, username, email: null, is_admin: false } });
});

app.post('/api/login', limiter, (req, res) => {
  const { username, password } = req.body || {};
  const u = typeof username === 'string' ? db.prepare('SELECT * FROM users WHERE username = ?').get(username) : null;
  const ok = bcrypt.compareSync(pre(typeof password === 'string' ? password : ''), u ? u.password_hash : DUMMY_HASH);
  if (!u || !ok) return res.status(401).json({ error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
  setSession(res, u.id);
  res.json({ user: { id: u.id, username: u.username, email: u.email || null, is_admin: isAdminEmail(u.email) } });
});

app.post('/api/logout', (_req, res) => {
  res.clearCookie('token', { path: '/' });
  res.json({ ok: true });
});

app.get('/api/me', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ user: req.user || null });
});

// โปรไฟล์สมาชิก (ความสัมพันธ์ 1:1 กับ users)
const PHONE_RE = /^[0-9+\-\s]{9,15}$/;
app.get('/api/me/profile', need, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const p = db.prepare('SELECT display_name, phone, avatar FROM user_profiles WHERE user_id = ?').get(req.user.id);
  res.json({ profile: p || { display_name: null, phone: null, avatar: null } });
});
app.put('/api/me/profile', need, (req, res) => {
  const body = req.body || {};
  const name = typeof body.display_name === 'string' ? body.display_name.trim() : '';
  const tel = typeof body.phone === 'string' ? body.phone.trim() : '';
  if (name.length > 60) return res.status(400).json({ error: 'ชื่อที่แสดงต้องไม่เกิน 60 ตัวอักษร' });
  if (tel && !PHONE_RE.test(tel)) return res.status(400).json({ error: 'เบอร์โทรไม่ถูกต้อง' });

  const cur = db.prepare('SELECT phone, avatar FROM user_profiles WHERE user_id = ?').get(req.user.id);
  const nextPhone = body.phone !== undefined ? (tel || null) : (cur ? cur.phone : null);
  let nextAvatar = cur ? cur.avatar : null;
  if (body.avatar !== undefined) {
    if (body.avatar === null || body.avatar === '') {
      nextAvatar = null;
    } else {
      const av = String(body.avatar).trim();
      if (!UPLOADED_POSTER_RE.test(av) || !fs.existsSync(path.join(AVATAR_DIR, av))) {
        return res.status(400).json({ error: 'ไฟล์รูปโปรไฟล์ไม่ถูกต้อง' });
      }
      nextAvatar = av;
    }
  }
  if (cur && cur.avatar && cur.avatar !== nextAvatar) {
    safeUnlink(AVATAR_DIR, cur.avatar, UPLOADED_POSTER_RE);
  }
  db.prepare(`INSERT INTO user_profiles (user_id, display_name, phone, avatar) VALUES (?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET display_name=excluded.display_name, phone=excluded.phone, avatar=excluded.avatar, updated_at=datetime('now')`)
    .run(req.user.id, name || null, nextPhone, nextAvatar);
  res.json({ profile: { display_name: name || null, phone: nextPhone, avatar: nextAvatar } });
});

app.get('/api/me/library', need, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const favorites = db.prepare('SELECT story_id FROM favorites WHERE user_id = ?').all(req.user.id).map(r => r.story_id);
  const progress = {};
  db.prepare('SELECT story_id, episode, position FROM progress WHERE user_id = ?').all(req.user.id)
    .forEach(r => { progress[r.story_id] = { episode: r.episode, position: r.position }; });
  res.json({ favorites, progress });
});

function storyReleaseDays(story) { return Number(story.release_days || 0); }
function storyAccess(story, user) {
  const elapsed = Math.floor((Date.now() - Date.parse(story.published_at + 'Z')) / 86400000);
  return storyReleaseDays(story) === 0 || (user && user.plan >= 1) || elapsed >= storyReleaseDays(story);
}
const UPLOADED_VIDEO_RE = /^u-\d+-\d+-[a-f0-9]+\.(mp4|webm|mov)$/;
const UPLOADED_POSTER_RE = /^u-\d+-\d+-[a-f0-9]+\.(jpg|png|webp)$/;
const canManageStory = (story, user) => !!(user && (user.is_admin || (story.author_id && story.author_id === user.id)));
const safeUnlink = (dir, name, re) => {
  if (!name || !re.test(name)) return;
  try { fs.unlinkSync(path.join(dir, path.basename(name))); } catch (_) {}
};

function streamUpload(req, res, { dir, maxBytes, mimeMap, invalidMsg }) {
  const ct = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  const ext = mimeMap[ct];
  if (!ext) return res.status(400).json({ error: invalidMsg });
  const filename = `u-${req.user.id}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const dest = path.join(dir, filename);
  const out = fs.createWriteStream(dest);
  let bytes = 0, done = false;
  const fail = (status, msg) => {
    if (done) return;
    done = true;
    out.destroy();
    try { fs.unlinkSync(dest); } catch (_) {}
    if (!res.headersSent) res.status(status).json({ error: msg });
  };
  req.on('data', (chunk) => {
    bytes += chunk.length;
    if (bytes > maxBytes) {
      req.destroy();
      fail(413, `ไฟล์ใหญ่เกินกำหนด (สูงสุด ${Math.round(maxBytes / 1024 / 1024)} MB)`);
    }
  });
  req.on('aborted', () => fail(400, 'ยกเลิกการอัปโหลด'));
  req.on('error', () => fail(400, 'รับไฟล์ไม่สำเร็จ'));
  out.on('error', () => fail(500, 'บันทึกไฟล์ไม่สำเร็จ'));
  out.on('finish', () => {
    if (done) return;
    if (bytes === 0) return fail(400, 'ไม่พบข้อมูลไฟล์');
    done = true;
    res.status(201).json({ file: filename, bytes });
  });
  req.pipe(out);
}

app.post('/api/uploads/video', need, (req, res) => {
  streamUpload(req, res, {
    dir: VIDEO_DIR,
    maxBytes: 100 * 1024 * 1024,
    mimeMap: { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' },
    invalidMsg: 'รองรับเฉพาะไฟล์วิดีโอ .mp4, .webm หรือ .mov'
  });
});

app.post('/api/uploads/poster', need, (req, res) => {
  streamUpload(req, res, {
    dir: POSTER_DIR,
    maxBytes: 5 * 1024 * 1024,
    mimeMap: { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' },
    invalidMsg: 'รองรับเฉพาะรูปปก .jpg, .png หรือ .webp'
  });
});

app.post('/api/uploads/avatar', need, (req, res) => {
  streamUpload(req, res, {
    dir: AVATAR_DIR,
    maxBytes: 5 * 1024 * 1024,
    mimeMap: { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' },
    invalidMsg: 'รองรับเฉพาะรูปโปรไฟล์ .jpg, .png หรือ .webp'
  });
});

function formatStoryMeta(s, user) {
  const authorName = (s.author_display_name && String(s.author_display_name).trim()) || (s.author_email && String(s.author_username || '').startsWith('google_') ? s.author_email : s.author_username) || null;
  const authorIsAdmin = isAdminEmail(s.author_email);
  const { author_display_name, author_username, author_email, ...rest } = s;
  return {
    ...rest,
    author_name: authorName,
    author_is_admin: authorIsAdmin,
    can_manage: canManageStory(s, user),
    releaseDays: storyReleaseDays(s),
    locked: !storyAccess(s, user)
  };
}

app.get('/api/stories', (req, res) => {
  const stories = db.prepare(`SELECT s.id,s.title,s.summary,s.emoji,s.color,s.poster,s.published_at,s.release_days,s.author_id,
    u.username AS author_username, u.email AS author_email, p.display_name AS author_display_name,
    (SELECT COUNT(*) FROM episodes e WHERE e.story_id=s.id) AS episodes
    FROM stories s
    LEFT JOIN users u ON u.id=s.author_id
    LEFT JOIN user_profiles p ON p.user_id=s.author_id
    ORDER BY s.id DESC`).all();
  res.json(stories.map(s => formatStoryMeta(s, req.user)));
});
app.get('/api/stories/:id', (req, res) => {
  const s = db.prepare(`SELECT s.id,s.title,s.summary,s.emoji,s.color,s.poster,s.published_at,s.release_days,s.author_id,
    u.username AS author_username, u.email AS author_email, p.display_name AS author_display_name
    FROM stories s
    LEFT JOIN users u ON u.id=s.author_id
    LEFT JOIN user_profiles p ON p.user_id=s.author_id
    WHERE s.id=?`).get(req.params.id);
  if (!s) return res.status(404).json({error:'ไม่พบเรื่องผีเรื่องนี้'});
  if (!storyAccess(s,req.user)) return res.status(403).json({error:'เรื่องนี้ยังดูฟรีไม่ได้ ต้องซื้อแพ็กดูล่วงหน้า หรือรอให้ครบกำหนด'});
  const out = formatStoryMeta(s, req.user);
  out.episodes=db.prepare('SELECT ep_no,title,duration FROM episodes WHERE story_id=? ORDER BY ep_no').all(s.id);
  res.json(out);
});

app.post('/api/stories', need, (req, res) => {
  const b = req.body || {};
  const title = String(b.title || '').trim();
  const summary = String(b.summary || '').trim() || 'คลิปเรื่องผีจากสมาชิก';
  const emoji = String(b.emoji || '👻').trim().slice(0, 8) || '👻';
  const color = /^#[0-9a-fA-F]{6}$/.test(String(b.color || '')) ? String(b.color) : '#3a1d2e';
  const poster = b.poster ? String(b.poster).trim() : null;
  const epTitle = String(b.epTitle || '').trim() || 'ตอนที่ 1';
  const videoFile = String(b.videoFile || '').trim();
  const duration = Math.max(1, Math.min(7200, Math.round(Number(b.duration) || 60)));

  if (!title || title.length > 120) return res.status(400).json({ error: 'กรุณากรอกชื่อเรื่อง (1–120 ตัวอักษร)' });
  if (summary.length > 400) return res.status(400).json({ error: 'คำอธิบายต้องไม่เกิน 400 ตัวอักษร' });
  if (epTitle.length > 120) return res.status(400).json({ error: 'ชื่อตอนต้องไม่เกิน 120 ตัวอักษร' });
  if (!UPLOADED_VIDEO_RE.test(videoFile) || !fs.existsSync(path.join(VIDEO_DIR, videoFile))) {
    return res.status(400).json({ error: 'กรุณาอัปโหลดไฟล์วิดีโอก่อน' });
  }
  if (poster && (!UPLOADED_POSTER_RE.test(poster) || !fs.existsSync(path.join(POSTER_DIR, poster)))) {
    return res.status(400).json({ error: 'ไฟล์รูปปกไม่ถูกต้อง' });
  }

  let storyId;
  db.transaction(() => {
    storyId = db.prepare('INSERT INTO stories (title,summary,emoji,age,color,poster,release_days,author_id) VALUES (?,?,?,?,?,?,0,?)')
      .run(title, summary, emoji, '', color, poster, req.user.id).lastInsertRowid;
    db.prepare('INSERT INTO episodes (story_id,ep_no,title,video_file,duration) VALUES (?,1,?,?,?)')
      .run(storyId, epTitle, videoFile, duration);
  })();
  res.status(201).json({ id: Number(storyId) });
});

app.post('/api/stories/:id/episodes', need, (req, res) => {
  const storyId = Number(req.params.id);
  const s = db.prepare('SELECT id,author_id FROM stories WHERE id=?').get(storyId);
  if (!s) return res.status(404).json({ error: 'ไม่พบเรื่องผีเรื่องนี้' });
  if (!canManageStory(s, req.user)) return res.status(403).json({ error: 'คุณไม่มีสิทธิ์เพิ่มตอนในเรื่องนี้' });

  const b = req.body || {};
  const videoFile = String(b.videoFile || '').trim();
  const duration = Math.max(1, Math.min(7200, Math.round(Number(b.duration) || 60)));
  if (!UPLOADED_VIDEO_RE.test(videoFile) || !fs.existsSync(path.join(VIDEO_DIR, videoFile))) {
    return res.status(400).json({ error: 'กรุณาอัปโหลดไฟล์วิดีโอก่อน' });
  }
  const nextNo = (db.prepare('SELECT MAX(ep_no) AS m FROM episodes WHERE story_id=?').get(storyId)?.m || 0) + 1;
  const epTitle = String(b.title || '').trim() || `ตอนที่ ${nextNo}`;
  if (epTitle.length > 120) return res.status(400).json({ error: 'ชื่อตอนต้องไม่เกิน 120 ตัวอักษร' });

  db.prepare('INSERT INTO episodes (story_id,ep_no,title,video_file,duration) VALUES (?,?,?,?,?)')
    .run(storyId, nextNo, epTitle, videoFile, duration);
  res.status(201).json({ story_id: storyId, ep_no: nextNo, title: epTitle, duration });
});

app.delete('/api/stories/:id', need, (req, res) => {
  const storyId = Number(req.params.id);
  const s = db.prepare('SELECT id,author_id,poster FROM stories WHERE id=?').get(storyId);
  if (!s) return res.status(404).json({ error: 'ไม่พบเรื่องผีเรื่องนี้' });
  if (!canManageStory(s, req.user)) return res.status(403).json({ error: 'คุณไม่มีสิทธิ์ลบเรื่องนี้' });

  const eps = db.prepare('SELECT video_file FROM episodes WHERE story_id=?').all(storyId);
  db.prepare('DELETE FROM stories WHERE id=?').run(storyId);
  eps.forEach((e) => safeUnlink(VIDEO_DIR, e.video_file, UPLOADED_VIDEO_RE));
  safeUnlink(POSTER_DIR, s.poster, UPLOADED_POSTER_RE);
  res.json({ ok: true });
});

app.delete('/api/stories/:id/episodes/:ep', need, (req, res) => {
  const storyId = Number(req.params.id);
  const epNo = Number(req.params.ep);
  const s = db.prepare('SELECT id,author_id FROM stories WHERE id=?').get(storyId);
  if (!s) return res.status(404).json({ error: 'ไม่พบเรื่องผีเรื่องนี้' });
  if (!canManageStory(s, req.user)) return res.status(403).json({ error: 'คุณไม่มีสิทธิ์ลบตอนนี้' });

  const count = db.prepare('SELECT COUNT(*) AS c FROM episodes WHERE story_id=?').get(storyId).c;
  if (count <= 1) return res.status(400).json({ error: 'เรื่องนี้เหลือตอนเดียว หากต้องการลบให้กดลบทั้งเรื่องแทน' });
  const ep = db.prepare('SELECT video_file FROM episodes WHERE story_id=? AND ep_no=?').get(storyId, epNo);
  if (!ep) return res.status(404).json({ error: 'ไม่พบตอนนี้' });

  db.prepare('DELETE FROM episodes WHERE story_id=? AND ep_no=?').run(storyId, epNo);
  safeUnlink(VIDEO_DIR, ep.video_file, UPLOADED_VIDEO_RE);
  res.json({ ok: true });
});
// ส่งไฟล์คลิป (รองรับ Range เพื่อกรอ/เล่นต่อ) และตรวจสิทธิ์เหมือนหน้ารายละเอียดเรื่อง
app.get('/api/stories/:id/episodes/:ep/video', (req, res) => {
  const s = db.prepare('SELECT id,published_at,release_days FROM stories WHERE id=?').get(req.params.id);
  if (!s) return res.status(404).json({ error: 'ไม่พบเรื่องผีเรื่องนี้' });
  if (!storyAccess(s, req.user)) return res.status(403).json({ error: 'เรื่องนี้ยังดูฟรีไม่ได้ ต้องซื้อแพ็กดูล่วงหน้า หรือรอให้ครบกำหนด' });
  const e = db.prepare('SELECT video_file FROM episodes WHERE story_id=? AND ep_no=?').get(s.id, Number(req.params.ep));
  if (!e) return res.status(404).json({ error: 'ไม่พบตอนนี้' });
  const file = path.join(VIDEO_DIR, path.basename(e.video_file));
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'ไม่พบไฟล์คลิป' });
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.sendFile(file);
});
app.get('/api/plans', need, (req,res)=>res.json({plan:req.user.plan||0,plans:[{id:1,price:20,title:'ดูล่วงหน้า'},{id:2,price:50,title:'ดูล่วงหน้า + ภาพเคลื่อนไหว'}]}));
function demoPaymentOrigin(req) {
  const host=String(req.get('host')||'localhost');
  if(!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) return `${req.protocol}://${host}`;
  const interfaces=os.networkInterfaces();
  const candidates=Object.entries(interfaces).flatMap(([name,items])=>(items||[])
    .filter(item=>item.family==='IPv4'&&!item.internal&&!item.address.startsWith('169.254.'))
    .map(item=>({name,address:item.address})));
  const preferred=candidates.find(item=>/wi-?fi|wlan|wireless|ethernet/i.test(item.name))||candidates[0];
  return preferred?`${req.protocol}://${preferred.address}:${PORT}`:`${req.protocol}://${host}`;
}
app.post('/api/demo-orders', need, (req,res)=>{
  const plan=Number(req.body&&req.body.plan);
  if(![1,2].includes(plan)) return res.status(400).json({error:'เลือกแพ็กไม่ถูกต้อง'});
  const token=crypto.randomBytes(24).toString('hex');
  const amount=plan===1?20:50;
  db.prepare("DELETE FROM demo_orders WHERE created_at<datetime('now','-30 days')").run();
  db.prepare('INSERT INTO demo_orders(token,user_id,plan,amount) VALUES(?,?,?,?)').run(token,req.user.id,plan,amount);
  const expiresAt=new Date(Date.now()+15*60*1000).toISOString();
  const paymentUrl=`${demoPaymentOrigin(req)}/#/demo-payment/${token}`;
  res.status(201).json({token,plan,amount,status:'pending',paymentUrl,expiresAt,simulated:true});
});
app.get('/api/demo-orders/:token', (req,res)=>{
  res.setHeader('Cache-Control','no-store');
  const order=db.prepare('SELECT token,plan,amount,status,created_at FROM demo_orders WHERE token=?').get(req.params.token);
  if(!order) return res.status(404).json({error:'ไม่พบคำสั่งซื้อจำลองนี้'});
  const createdAt=new Date(`${order.created_at.replace(' ','T')}Z`);
  const expiresAt=new Date(createdAt.getTime()+15*60*1000);
  let status=order.status;
  if(status==='pending'&&Date.now()>expiresAt.getTime()) {
    db.prepare("UPDATE demo_orders SET status='expired' WHERE token=? AND status='pending'").run(order.token);
    status='expired';
  }
  res.json({token:order.token,plan:order.plan,amount:order.amount,status,createdAt:createdAt.toISOString(),expiresAt:expiresAt.toISOString(),planTitle:order.plan===1?'ดูล่วงหน้า':'ดูล่วงหน้า + ภาพเคลื่อนไหว',paymentUrl:`${demoPaymentOrigin(req)}/#/demo-payment/${order.token}`,simulated:true});
});
app.post('/api/demo-orders/:token/confirm', (req,res)=>{
  const order=db.prepare('SELECT token,user_id,plan,amount,status,created_at FROM demo_orders WHERE token=?').get(req.params.token);
  if(!order) return res.status(404).json({error:'ไม่พบคำสั่งซื้อจำลองนี้'});
  if(order.status==='paid') return res.json({status:'paid',plan:order.plan,simulated:true});
  if(order.status==='expired') return res.status(410).json({error:'QR จำลองหมดอายุแล้ว กรุณาสั่งซื้อใหม่',status:'expired'});
  const expiresAt=Date.parse(`${order.created_at.replace(' ','T')}Z`)+15*60*1000;
  if(Date.now()>expiresAt) {
    db.prepare("UPDATE demo_orders SET status='expired' WHERE token=? AND status='pending'").run(order.token);
    return res.status(410).json({error:'QR จำลองหมดอายุแล้ว กรุณาสั่งซื้อใหม่',status:'expired'});
  }
  const confirm=db.transaction(()=>{
    const changed=db.prepare("UPDATE demo_orders SET status='paid',confirmed_at=datetime('now') WHERE token=? AND status='pending'").run(order.token);
    if(changed.changes) db.prepare('UPDATE users SET plan=MAX(plan,?) WHERE id=?').run(order.plan,order.user_id);
    return db.prepare('SELECT status FROM demo_orders WHERE token=?').get(order.token).status;
  })();
  if(confirm!=='paid') return res.status(409).json({error:'คำสั่งซื้อนี้ถูกเปลี่ยนสถานะแล้ว'});
  res.json({status:'paid',plan:order.plan,simulated:true});
});
app.get('/api/admin/stories', needAdmin, (req,res)=>{
 res.setHeader('Cache-Control','no-store');
 const rows = db.prepare(`SELECT s.id,s.title,s.published_at,s.release_days,s.author_id,
   u.username AS author_username,u.email AS author_email,p.display_name AS author_display_name
   FROM stories s
   LEFT JOIN users u ON u.id=s.author_id
   LEFT JOIN user_profiles p ON p.user_id=s.author_id
   ORDER BY s.id DESC`).all();
 res.json(rows.map(r=>({
   id:r.id,title:r.title,published_at:r.published_at,release_days:r.release_days,author_id:r.author_id,
   author_name:(r.author_display_name&&String(r.author_display_name).trim())||(r.author_email&&String(r.author_username||'').startsWith('google_')?r.author_email:r.author_username)||null
 })));
});
app.put('/api/admin/stories/:id/release-days', needAdmin, (req,res)=>{
 const id=Number(req.params.id), days=Number(req.body&&req.body.releaseDays);
 if(!Number.isInteger(days)||days<0||days>3650) return res.status(400).json({error:'จำนวนวันต้องเป็นจำนวนเต็มตั้งแต่ 0 ถึง 3650'});
 const result=db.prepare('UPDATE stories SET release_days=? WHERE id=?').run(days,id);
 if(!result.changes) return res.status(404).json({error:'ไม่พบเรื่องนี้'});
 res.json({id,releaseDays:days});
});

// Admin database browser. Table names and editable columns are deliberately allowlisted.
const ADMIN_DB_TABLES = new Set(['users','stories','episodes','favorites','progress']);
app.get('/api/admin/database/:table', needAdmin, (req,res)=>{
  res.setHeader('Cache-Control','no-store');
  const table=req.params.table;
  if(!ADMIN_DB_TABLES.has(table)) return res.status(404).json({error:'ไม่พบตารางนี้'});
  let rows;
  if(table==='users') rows=db.prepare(`SELECT id,username,email,plan,created_at,
    CASE WHEN email IS NOT NULL AND lower(email)=? THEN 1 ELSE 0 END AS is_admin,
    (SELECT COUNT(*) FROM stories s WHERE s.author_id=users.id) AS story_count,
    (SELECT COUNT(*) FROM favorites f WHERE f.user_id=users.id) AS favorite_count,
    (SELECT COUNT(*) FROM progress p WHERE p.user_id=users.id) AS progress_count
    FROM users ORDER BY id DESC LIMIT 500`).all(ADMIN_EMAIL);
  else if(table==='stories') rows=db.prepare(`SELECT s.id,s.title,s.summary,s.release_days AS releaseDays,s.published_at,s.author_id,
    u.username AS author_username,u.email AS author_email,up.display_name AS author_display_name,
    (SELECT COUNT(*) FROM episodes e WHERE e.story_id=s.id) AS episode_count,
    (SELECT COUNT(*) FROM favorites f WHERE f.story_id=s.id) AS favorite_count,
    (SELECT COUNT(*) FROM progress p WHERE p.story_id=s.id) AS progress_count
    FROM stories s
    LEFT JOIN users u ON u.id=s.author_id
    LEFT JOIN user_profiles up ON up.user_id=s.author_id
    ORDER BY s.id DESC LIMIT 500`).all().map(r=>({
      ...r,
      author_name:(r.author_display_name&&String(r.author_display_name).trim())||(r.author_email&&String(r.author_username||'').startsWith('google_')?r.author_email:r.author_username)||null
    }));
  else if(table==='episodes') rows=db.prepare(`SELECT e.story_id,e.ep_no,e.title,e.video_file,e.duration,
    s.title AS story_title,s.author_id,u.username AS author_username,u.email AS author_email,up.display_name AS author_display_name,
    (SELECT COUNT(*) FROM episodes ep WHERE ep.story_id=e.story_id) AS episode_count
    FROM episodes e
    JOIN stories s ON s.id=e.story_id
    LEFT JOIN users u ON u.id=s.author_id
    LEFT JOIN user_profiles up ON up.user_id=s.author_id
    ORDER BY e.story_id DESC, e.ep_no ASC LIMIT 1000`).all().map(r=>({
      ...r,
      author_name:(r.author_display_name&&String(r.author_display_name).trim())||(r.author_email&&String(r.author_username||'').startsWith('google_')?r.author_email:r.author_username)||null
    }));
  else if(table==='favorites') rows=db.prepare(`SELECT f.user_id,f.story_id,u.username,u.email,s.title AS story_title
    FROM favorites f JOIN users u ON u.id=f.user_id JOIN stories s ON s.id=f.story_id
    ORDER BY f.user_id,f.story_id LIMIT 1000`).all();
  else rows=db.prepare(`SELECT p.user_id,p.story_id,u.username,u.email,s.title AS story_title,p.episode,p.position,
    (SELECT COUNT(*) FROM episodes ep WHERE ep.story_id=p.story_id) AS episode_count,p.updated_at
    FROM progress p JOIN users u ON u.id=p.user_id JOIN stories s ON s.id=p.story_id
    ORDER BY p.updated_at DESC LIMIT 1000`).all();
  res.json({table,rows});
});
app.put('/api/admin/database/users/:id', needAdmin, (req,res)=>{
  const id=Number(req.params.id), body=req.body||{};
  if(!Number.isInteger(id)||id<1) return res.status(400).json({error:'รหัสสมาชิกไม่ถูกต้อง'});
  const current=db.prepare('SELECT id,email FROM users WHERE id=?').get(id);
  if(!current) return res.status(404).json({error:'ไม่พบสมาชิก'});
  const username=typeof body.username==='string'?body.username.trim():'';
  const email=typeof body.email==='string'?body.email.trim().toLowerCase()||null:null;
  const plan=Number(body.plan);
  if(!USER_RE.test(username)) return res.status(400).json({error:'ชื่อผู้ใช้ต้องยาว 3–30 ตัวอักษร'});
  if(email && (email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return res.status(400).json({error:'รูปแบบอีเมลไม่ถูกต้อง'});
  if(!Number.isInteger(plan)||plan<0||plan>2) return res.status(400).json({error:'ระดับแพ็กต้องเป็น 0, 1 หรือ 2'});
  if(isAdminEmail(current.email)&&email!==current.email) return res.status(400).json({error:'เปลี่ยนอีเมลบัญชีแอดมินจากหน้าฐานข้อมูลไม่ได้'});
  try { db.prepare('UPDATE users SET username=?,email=?,plan=? WHERE id=?').run(username,email,plan,id); }
  catch(e) { if(String(e.code||'').startsWith('SQLITE_CONSTRAINT')) return res.status(409).json({error:'ชื่อผู้ใช้หรืออีเมลนี้ถูกใช้แล้ว'}); throw e; }
  res.json({ok:true});
});
app.put('/api/admin/database/stories/:id', needAdmin, (req,res)=>{
  const id=Number(req.params.id), body=req.body||{};
  const title=typeof body.title==='string'?body.title.trim():'';
  const summary=typeof body.summary==='string'?body.summary.trim():'';
  const releaseDays=Number(body.releaseDays);
  const rawAuthor=body.author_id===undefined||body.author_id===null||String(body.author_id).trim()===''?null:Number(body.author_id);
  if(!Number.isInteger(id)||id<1) return res.status(400).json({error:'รหัสเรื่องไม่ถูกต้อง'});
  if(!title||title.length>160) return res.status(400).json({error:'ชื่อเรื่องต้องมี 1–160 ตัวอักษร'});
  if(!summary||summary.length>2000) return res.status(400).json({error:'เรื่องย่อต้องมี 1–2,000 ตัวอักษร'});
  if(!Number.isInteger(releaseDays)||releaseDays<0||releaseDays>3650) return res.status(400).json({error:'จำนวนวันปล่อยฟรีต้องเป็น 0–3650'});
  if(rawAuthor!==null&&(!Number.isInteger(rawAuthor)||rawAuthor<1||!db.prepare('SELECT 1 FROM users WHERE id=?').get(rawAuthor)))
    return res.status(400).json({error:'ไม่พบรหัสสมาชิกผู้ลงคลิปนี้'});
  const result=db.prepare('UPDATE stories SET title=?,summary=?,release_days=?,author_id=? WHERE id=?').run(title,summary,releaseDays,rawAuthor,id);
  if(!result.changes) return res.status(404).json({error:'ไม่พบเรื่องนี้'});
  res.json({ok:true});
});
app.put('/api/admin/database/episodes/:storyId/:epNo', needAdmin, (req,res)=>{
  const storyId=Number(req.params.storyId), epNo=Number(req.params.epNo), body=req.body||{};
  const title=typeof body.title==='string'?body.title.trim():'';
  const duration=Number(body.duration);
  if(!Number.isInteger(storyId)||storyId<1||!Number.isInteger(epNo)||epNo<1) return res.status(400).json({error:'รหัสเรื่องหรือตอนไม่ถูกต้อง'});
  if(!title||title.length>120) return res.status(400).json({error:'ชื่อตอนต้องมี 1–120 ตัวอักษร'});
  if(!Number.isInteger(duration)||duration<1||duration>7200) return res.status(400).json({error:'ความยาวต้องเป็น 1–7200 วินาที'});
  const result=db.prepare('UPDATE episodes SET title=?,duration=? WHERE story_id=? AND ep_no=?').run(title,duration,storyId,epNo);
  if(!result.changes) return res.status(404).json({error:'ไม่พบตอนนี้'});
  res.json({ok:true});
});
app.put('/api/admin/database/favorites/:userId/:storyId', needAdmin, (req,res)=>{
  const oldUser=Number(req.params.userId), oldStory=Number(req.params.storyId), body=req.body||{};
  const userId=Number(body.userId), storyId=Number(body.storyId);
  if(![oldUser,oldStory,userId,storyId].every(n=>Number.isInteger(n)&&n>0)) return res.status(400).json({error:'รหัสสมาชิกหรือเรื่องไม่ถูกต้อง'});
  if(!db.prepare('SELECT 1 FROM users WHERE id=?').get(userId)||!db.prepare('SELECT 1 FROM stories WHERE id=?').get(storyId)) return res.status(400).json({error:'ไม่พบสมาชิกหรือเรื่องที่เลือก'});
  try { const result=db.prepare('UPDATE favorites SET user_id=?,story_id=? WHERE user_id=? AND story_id=?').run(userId,storyId,oldUser,oldStory); if(!result.changes) return res.status(404).json({error:'ไม่พบรายการโปรด'}); }
  catch(e) { if(String(e.code||'').startsWith('SQLITE_CONSTRAINT')) return res.status(409).json({error:'รายการโปรดนี้มีอยู่แล้ว'}); throw e; }
  res.json({ok:true});
});
app.put('/api/admin/database/progress/:userId/:storyId', needAdmin, (req,res)=>{
  const oldUser=Number(req.params.userId), oldStory=Number(req.params.storyId), body=req.body||{};
  const userId=Number(body.userId), storyId=Number(body.storyId), episode=Number(body.episode), position=Number(body.position);
  if(![oldUser,oldStory,userId,storyId].every(n=>Number.isInteger(n)&&n>0)) return res.status(400).json({error:'รหัสสมาชิกหรือเรื่องไม่ถูกต้อง'});
  const ep=db.prepare('SELECT duration FROM episodes WHERE story_id=? AND ep_no=?').get(storyId,episode);
  if(!db.prepare('SELECT 1 FROM users WHERE id=?').get(userId)||!ep) return res.status(400).json({error:'ไม่พบสมาชิก เรื่อง หรือตอนที่เลือก'});
  if(!Number.isFinite(position)||position<0||position>ep.duration) return res.status(400).json({error:`ตำแหน่งที่ดูต้องอยู่ระหว่าง 0 ถึง ${ep.duration} วินาที`});
  try { const result=db.prepare(`UPDATE progress SET user_id=?,story_id=?,episode=?,position=?,updated_at=datetime('now') WHERE user_id=? AND story_id=?`).run(userId,storyId,episode,position,oldUser,oldStory); if(!result.changes) return res.status(404).json({error:'ไม่พบประวัติการดู'}); }
  catch(e) { if(String(e.code||'').startsWith('SQLITE_CONSTRAINT')) return res.status(409).json({error:'ประวัติการดูนี้มีอยู่แล้ว'}); throw e; }
  res.json({ok:true});
});
app.delete('/api/admin/database/:table/:key/:subkey?', needAdmin, (req,res)=>{
  const {table,key,subkey}=req.params;
  if(!ADMIN_DB_TABLES.has(table)) return res.status(404).json({error:'ไม่พบตารางนี้'});
  const id=Number(key);
  if(table==='users') {
    if(!Number.isInteger(id)||id<1) return res.status(400).json({error:'รหัสสมาชิกไม่ถูกต้อง'});
    const target=db.prepare('SELECT id,email FROM users WHERE id=?').get(id);
    if(!target) return res.status(404).json({error:'ไม่พบสมาชิก'});
    if(id===req.user.id||isAdminEmail(target.email)) return res.status(400).json({error:'ลบบัญชีแอดมินที่ใช้งานอยู่ไม่ได้'});
    db.prepare('DELETE FROM users WHERE id=?').run(id);
  } else if(table==='stories') {
    if(!Number.isInteger(id)||id<1) return res.status(400).json({error:'รหัสเรื่องไม่ถูกต้อง'});
    if(db.prepare('SELECT COUNT(*) AS n FROM stories').get().n<=1) return res.status(400).json({error:'ต้องเหลือเรื่องไว้อย่างน้อย 1 เรื่อง'});
    const target=db.prepare('SELECT poster FROM stories WHERE id=?').get(id);
    if(!target) return res.status(404).json({error:'ไม่พบเรื่องนี้'});
    const eps=db.prepare('SELECT video_file FROM episodes WHERE story_id=?').all(id);
    db.prepare('DELETE FROM stories WHERE id=?').run(id);
    eps.forEach(e=>safeUnlink(VIDEO_DIR,e.video_file,UPLOADED_VIDEO_RE));
    safeUnlink(POSTER_DIR,target.poster,UPLOADED_POSTER_RE);
  } else if(table==='episodes') {
    const epNo=Number(subkey);
    if(!Number.isInteger(id)||id<1||!Number.isInteger(epNo)||epNo<1) return res.status(400).json({error:'รหัสเรื่องหรือตอนไม่ถูกต้อง'});
    const count=db.prepare('SELECT COUNT(*) AS n FROM episodes WHERE story_id=?').get(id).n;
    if(count<=1) return res.status(400).json({error:'เรื่องนี้เหลือตอนเดียว หากต้องการลบให้ลบจากตารางเรื่องเล่าแทน'});
    const ep=db.prepare('SELECT video_file FROM episodes WHERE story_id=? AND ep_no=?').get(id,epNo);
    if(!ep) return res.status(404).json({error:'ไม่พบตอนนี้'});
    db.prepare('DELETE FROM episodes WHERE story_id=? AND ep_no=?').run(id,epNo);
    safeUnlink(VIDEO_DIR,ep.video_file,UPLOADED_VIDEO_RE);
  } else {
    const storyId=Number(subkey);
    if(!Number.isInteger(id)||id<1||!Number.isInteger(storyId)||storyId<1) return res.status(400).json({error:'รหัสรายการไม่ถูกต้อง'});
    const result=db.prepare(`DELETE FROM ${table} WHERE user_id=? AND story_id=?`).run(id,storyId);
    if(!result.changes) return res.status(404).json({error:'ไม่พบรายการนี้'});
  }
  res.json({ok:true});
});
app.post('/api/plans/cancel', need, (req,res)=>{
 db.prepare('UPDATE users SET plan=0 WHERE id=?').run(req.user.id);
 res.json({plan:0,cancelled:true,simulated:true});
});
app.put('/api/stories/:id/favorite', need, (req, res) => {
  const id = Number(req.params.id);
  if (!db.prepare('SELECT 1 FROM stories WHERE id = ?').get(id)) return res.status(404).json({ error: 'ไม่พบเรื่องผีเรื่องนี้' });
  const on = !!(req.body && req.body.on);
  if (on) db.prepare('INSERT OR IGNORE INTO favorites (user_id, story_id) VALUES (?,?)').run(req.user.id, id);
  else db.prepare('DELETE FROM favorites WHERE user_id = ? AND story_id = ?').run(req.user.id, id);
  res.json({ favorite: on });
});

// บันทึกตอนและวินาทีที่ดูค้าง (1 แถวต่อสมาชิกต่อเรื่อง)
app.put('/api/stories/:id/progress', need, (req, res) => {
  const id = Number(req.params.id), body = req.body || {};
  const episode = Number(body.episode), position = Number(body.position);
  const ep = db.prepare('SELECT duration FROM episodes WHERE story_id = ? AND ep_no = ?').get(id, episode);
  if (!ep) return res.status(404).json({ error: 'ไม่พบตอนนี้' });
  if (!Number.isFinite(position) || position < 0 || position > ep.duration + 5) return res.status(400).json({ error: 'ตำแหน่งวิดีโอไม่ถูกต้อง' });
  const pos = Math.min(Math.round(position * 10) / 10, ep.duration);
  db.prepare(`INSERT INTO progress (user_id, story_id, episode, position) VALUES (?,?,?,?)
              ON CONFLICT(user_id, story_id) DO UPDATE SET episode = excluded.episode, position = excluded.position, updated_at = datetime('now')`)
    .run(req.user.id, id, episode, pos);
  res.json({ episode, position: pos });
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'ไม่พบเส้นทางนี้' }));

app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders(res, file) { if (file.endsWith('sw.js')) res.setHeader('Cache-Control', 'no-cache'); }
}));

app.listen(PORT, () => console.log(`ห้องเล่าผีพร้อมแล้วที่ http://localhost:${PORT}`));

