'use strict';
const $app = document.getElementById('app');
const $drawer = document.getElementById('drawer');
const $backdrop = document.getElementById('drawer-backdrop');
const $menuToggle = document.getElementById('menu-toggle');
const $toast = document.getElementById('toast');
const state = { user: null, plan: 0, library: { favorites: [], progress: {} }, drawerOpen: false, settingsOpen: false, currentRoute: 'home' };
const THEME_KEY = 'ghost-theme';
const NAV_SIDE_KEY = 'ghost_nav_side';
const NAV_ANIM_KEY = 'ghost_nav_anim';
const NAV_ANIMS = [
  ['overlay', 'Overlay (เลื่อนทับ)'],
  ['push', 'Push (ดันหน้าหลบ)'],
  ['reveal', 'Reveal (หน้าถอยหลบ)'],
  ['floating', 'Floating (แผงลอยขอบมน)']
];

function applyTheme(value) { const theme = value === 'light' ? 'light' : 'dark'; document.documentElement.dataset.theme = theme; try { localStorage.setItem(THEME_KEY, theme); } catch (_) {} }
function applyNavSide(value) { const side = value === 'right' ? 'right' : 'left'; document.documentElement.dataset.navSide = side; try { localStorage.setItem(NAV_SIDE_KEY, side); } catch (_) {} }
function applyNavAnim(value) { const ok = NAV_ANIMS.some(([k]) => k === value); const anim = ok ? value : 'overlay'; document.documentElement.dataset.navAnim = anim; try { localStorage.setItem(NAV_ANIM_KEY, anim); } catch (_) {} }

function toggleTheme() {
  applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
  renderNav(state.currentRoute);
}
try {
  applyTheme(localStorage.getItem(THEME_KEY));
  applyNavSide(localStorage.getItem(NAV_SIDE_KEY) || 'left');
  applyNavAnim(localStorage.getItem(NAV_ANIM_KEY) || 'overlay');
} catch (_) {
  applyTheme('dark'); applyNavSide('left'); applyNavAnim('overlay');
}

function setDrawerOpen(open) {
  state.drawerOpen = !!open;
  document.body.classList.toggle('drawer-open', state.drawerOpen);
  if ($drawer) $drawer.setAttribute('aria-hidden', String(!state.drawerOpen));
  if ($menuToggle) $menuToggle.setAttribute('aria-expanded', String(state.drawerOpen));
  if ($backdrop) $backdrop.hidden = !state.drawerOpen;
}
if ($menuToggle) $menuToggle.addEventListener('click', () => setDrawerOpen(!state.drawerOpen));
if ($backdrop) $backdrop.addEventListener('click', () => setDrawerOpen(false));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.drawerOpen) setDrawerOpen(false); });

// ---------- ตัวช่วย ----------
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
  return el;
}
let toastTimer;
function toast(msg) {
  $toast.textContent = msg; $toast.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $toast.classList.remove('show'), 2400);
}
async function api(path, opts = {}) {
  const res = await fetch('/api' + path, {
    method: opts.method || 'GET',
    headers: opts.body ? { 'Content-Type': 'application/json' } : {},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: 'same-origin',
    keepalive: !!opts.keepalive
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'เกิดข้อผิดพลาด'), { status: res.status });
  return data;
}
const offlineMsg = 'ตอนนี้ไม่มีอินเทอร์เน็ต ต้องต่ออินเทอร์เน็ตจึงจะดูคลิปได้';
const isOffline = (e) => e instanceof TypeError;

async function loadSession() {
  try {
    state.user = (await api('/me')).user;
    state.library = state.user ? await api('/me/library') : { favorites: [], progress: {} }; state.plan = state.user ? (state.user.plan||0) : 0;
  } catch (_) { /* ออฟไลน์: ใช้โหมดผู้เยี่ยมชม */ }
}

// ---------- เมนูด้านข้าง (Side Navigation) ----------
function renderNav(route) {
  state.currentRoute = route;
  let linkIdx = 0;
  const link = (href, icon, text, key) => h('a', {
    class: 'drawer-link',
    style: `--i:${linkIdx++}`,
    href,
    'aria-current': route === key ? 'page' : null,
    onclick: () => setDrawerOpen(false)
  }, h('span', { class: 'drawer-ico', 'aria-hidden': 'true' }, icon), h('span', { class: 'drawer-txt' }, text));

  const links = [
    link('#/', '👻', 'เรื่องผีทั้งหมด', 'home'),
    link('#/plans', '✨', 'แพ็กเกจ', 'plans')
  ];
  if (state.user) {
    links.push(
      link('#/upload', '🎬', '+ ลงคลิป', 'upload'),
      link('#/profile', '👤', 'โปรไฟล์', 'profile'),
      state.user.is_admin ? link('#/admin', '🛡️', 'แอดมิน', 'admin') : null
    );
  } else {
    links.push(link('#/login', '🔑', 'เข้าสู่ระบบ', 'login'));
  }

  const curSide = document.documentElement.dataset.navSide || 'left';
  const curAnim = document.documentElement.dataset.navAnim || 'overlay';
  const isLight = document.documentElement.dataset.theme === 'light';

  const settingsBody = h('div', { class: `drawer-settings-wrap ${state.settingsOpen ? 'open' : ''}` },
    h('div', { class: 'drawer-settings-body' },
    h('div', { class: 'setting-group', style: '--si:0' },
      h('span', { class: 'setting-label' }, 'ตำแหน่งเมนู'),
      h('div', { class: 'setting-pills' },
        h('button', { class: `pill-btn ${curSide === 'left' ? 'active' : ''}`, style: '--pi:0', type: 'button', onclick: () => { applyNavSide('left'); renderNav(route); } }, '◀ มุมซ้าย'),
        h('button', { class: `pill-btn ${curSide === 'right' ? 'active' : ''}`, style: '--pi:1', type: 'button', onclick: () => { applyNavSide('right'); renderNav(route); } }, 'มุมขวา ▶')
      )
    ),
    h('div', { class: 'setting-group', style: '--si:1' },
      h('span', { class: 'setting-label' }, 'แอนิเมชันเมนู'),
      h('div', { class: 'setting-pills col' },
        ...NAV_ANIMS.map(([key, label], i) => h('button', {
          class: `pill-btn ${curAnim === key ? 'active' : ''}`,
          style: `--pi:${i + 2}`,
          type: 'button',
          onclick: () => { applyNavAnim(key); renderNav(route); }
        }, label))
      )
    ),
    h('div', { class: 'setting-group', style: '--si:2' },
      h('span', { class: 'setting-label' }, 'ธีมสี'),
      h('button', { id: 'theme-toggle', class: 'pill-btn full', style: '--pi:6', type: 'button', onclick: toggleTheme, 'aria-pressed': String(isLight) }, isLight ? '☀️ โหมดสว่าง' : '🌙 โหมดมืด')
    )
  ));

  const settingsToggle = h('button', {
    class: 'drawer-link drawer-acc-btn',
    type: 'button',
    'aria-expanded': String(state.settingsOpen),
    onclick: () => { state.settingsOpen = !state.settingsOpen; renderNav(route); }
  },
    h('span', { class: 'drawer-ico', 'aria-hidden': 'true' }, '⚙️'),
    h('span', {}, 'ตั้งค่า'),
    h('span', { class: `drawer-caret ${state.settingsOpen ? 'open' : ''}`, 'aria-hidden': 'true' }, '▸')
  );

  const footer = state.user
    ? h('div', { class: 'drawer-footer' },
        h('div', { class: 'drawer-user' },
          h('span', { class: 'drawer-avatar', 'aria-hidden': 'true' },
            state.user.avatar ? h('img', { src: `/images/avatars/${state.user.avatar}`, alt: '' }) : (Array.from((state.user.display_name || state.user.email || state.user.username).trim())[0]?.toUpperCase() || 'ผ')),
          h('div', { class: 'drawer-user-info' },
            h('strong', {}, state.user.display_name || state.user.username),
            h('span', { title: state.user.email || state.user.username }, state.user.email || state.user.username)
          )
        ),
        h('button', { class: 'btn alt drawer-logout', type: 'button', onclick: () => { setDrawerOpen(false); logout(); } }, 'ออกจากระบบ')
      )
    : h('div', { class: 'drawer-footer' },
        h('a', { class: 'btn drawer-logout', href: '#/login', onclick: () => setDrawerOpen(false) }, 'เข้าสู่ระบบ / สมัครสมาชิก')
      );

  $drawer.replaceChildren(
    h('div', { class: 'drawer-head' },
      h('a', { class: 'brand', href: '#/', onclick: () => setDrawerOpen(false) }, '👻 ห้อง', h('b', {}, 'เล่าผี')),
      h('button', { class: 'drawer-close', type: 'button', 'aria-label': 'ปิดเมนู', onclick: () => setDrawerOpen(false) }, '✕')
    ),
    h('nav', { class: 'drawer-nav', 'aria-label': 'เมนูหลัก' }, ...links.filter(Boolean)),
    h('div', { class: 'drawer-settings' }, settingsToggle, settingsBody),
    footer
  );
}
async function logout() {
  try { await api('/logout', { method: 'POST' }); } catch (_) {}
  state.user = null; state.library = { favorites: [], progress: {} };
  toast('ออกจากระบบแล้ว'); location.hash = '#/';
  route();
}

// ---------- หน้ารายการ ----------
const fmtTime = (sec) => { sec = Math.max(0, Math.floor(Number(sec) || 0)); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; };
function storyCard(s) {
  const pr = state.library.progress[s.id];
  return h('a', { class: 'card', href: `#/story/${s.id}`, style: `--tint:${s.color}` },
    h('div', { class: 'cover', 'aria-hidden': 'true' },
      s.poster ? h('img', { src: `/images/posters/${s.poster}`, alt: '', loading: 'lazy' }) : null,
      h('span', { class: 'cover-emoji' }, s.emoji),
      h('span', { class: 'cover-label' }, `VIDEO  ·  ${s.episodes} ตอน`)),
    h('div', { class: 'body' },
      h('h2', {}, s.title),
      h('p', {}, s.summary),
      h('div', { class: 'meta' },
        s.author_name ? h('span', { class: 'chip author-chip' }, `👤 ${s.author_name}${s.author_is_admin ? ' · แอดมิน' : ''}`) : null,
        s.locked ? h('span', { class: 'chip' }, `🔒 ดูฟรีใน ${s.releaseDays} วัน · ดูแพ็กเกจ`) : null, h('span', { class: 'chip' }, `${s.episodes} ตอน`),
        pr ? h('span', { class: 'chip go' }, `ดูถึงตอนที่ ${pr.episode} · ${fmtTime(pr.position)}`) : null,
        state.library.favorites.includes(s.id) ? h('span', { class: 'fav-mark' }, '♥ เรื่องโปรด') : null)));
}

// ---------- สุ่มเรื่องแบบ Card Swipe ----------
function openCardSwipe(stories) {
  const deck = [...stories].sort(() => Math.random() - 0.5);
  let idx = 0;

  const overlay = h('div', { class: 'swipe-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'สุ่มเรื่องผี' });
  const stage = h('div', { class: 'swipe-stage' });
  const hint = h('p', { class: 'swipe-hint' }, 'ลากการ์ดไปทางขวาเพื่อดูเรื่องนี้ · ลากซ้ายเพื่อข้าม');

  const close = () => {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowLeft') triggerSwipe(-1);
    else if (e.key === 'ArrowRight') triggerSwipe(1);
  };
  document.addEventListener('keydown', onKey);

  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

  const skipBtn = h('button', { class: 'btn alt swipe-act', type: 'button', onclick: () => triggerSwipe(-1) }, '✕ ข้ามเรื่องนี้');
  const watchBtn = h('button', { class: 'btn swipe-act', type: 'button', onclick: () => triggerSwipe(1) }, '▶ ดูเรื่องนี้');
  const closeBtn = h('button', { class: 'swipe-close', type: 'button', 'aria-label': 'ปิดหน้าต่าง', onclick: close }, '✕');

  let activeCard = null;
  let busy = false;

  function buildCard(s, isBack) {
    const likeStamp = h('span', { class: 'swipe-stamp like' }, 'LIKE · ดูเลย');
    const nopeStamp = h('span', { class: 'swipe-stamp nope' }, 'ข้าม');
    const card = h('article', { class: `swipe-card ${isBack ? 'back' : 'front'}`, style: `--tint:${s.color}` },
      h('div', { class: 'swipe-cover' },
        s.poster ? h('img', { src: `/images/posters/${s.poster}`, alt: '', draggable: 'false' }) : null,
        h('span', { class: 'swipe-emoji' }, s.emoji),
        likeStamp,
        nopeStamp
      ),
      h('div', { class: 'swipe-body' },
        h('h3', {}, s.title),
        h('p', {}, s.summary),
        h('div', { class: 'meta' },
          s.author_name ? h('span', { class: 'chip author-chip' }, `👤 ${s.author_name}`) : null,
          h('span', { class: 'chip' }, `${s.episodes} ตอน`)
        )
      )
    );
    card._likeStamp = likeStamp;
    card._nopeStamp = nopeStamp;
    card._story = s;
    return card;
  }

  function triggerSwipe(dir) {
    if (busy || !activeCard) return;
    busy = true;
    const card = activeCard;
    const s = card._story;
    card.style.transition = 'transform .36s cubic-bezier(.22,1,.36,1), opacity .32s ease';
    if (dir > 0) {
      card._likeStamp.style.opacity = '1';
      card._nopeStamp.style.opacity = '0';
      card.style.transform = `translate3d(${window.innerWidth * 0.65}px, -24px, 0) rotate(18deg)`;
      card.style.opacity = '0';
      setTimeout(() => { close(); location.hash = `#/story/${s.id}`; }, 280);
    } else {
      card._nopeStamp.style.opacity = '1';
      card._likeStamp.style.opacity = '0';
      card.style.transform = `translate3d(-${window.innerWidth * 0.65}px, 18px, 0) rotate(-18deg)`;
      card.style.opacity = '0';
      const back = stage.querySelector('.swipe-card.back');
      if (back) back.classList.add('promote');
      setTimeout(() => { idx = (idx + 1) % deck.length; busy = false; renderDeck(); }, 280);
    }
  }

  function attachDrag(card) {
    let startX = 0, startY = 0, dx = 0, dy = 0, dragging = false;
    card.addEventListener('pointerdown', (e) => {
      if (busy) return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      dx = 0; dy = 0;
      card.style.transition = 'none';
      card.setPointerCapture(e.pointerId);
    });
    card.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      dx = e.clientX - startX;
      dy = (e.clientY - startY) * 0.25;
      const rot = Math.max(-20, Math.min(20, dx * 0.06));
      card.style.transform = `translate3d(${dx}px, ${dy}px, 0) rotate(${rot}deg)`;
      const strength = Math.min(1, Math.abs(dx) / 95);
      card._likeStamp.style.opacity = dx > 12 ? String(strength) : '0';
      card._nopeStamp.style.opacity = dx < -12 ? String(strength) : '0';
    });
    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      if (dx > 95) triggerSwipe(1);
      else if (dx < -95) triggerSwipe(-1);
      else {
        card.style.transition = 'transform .32s cubic-bezier(.22,1,.36,1)';
        card.style.transform = 'translate3d(0,0,0) rotate(0deg)';
        card._likeStamp.style.opacity = '0';
        card._nopeStamp.style.opacity = '0';
      }
    };
    card.addEventListener('pointerup', endDrag);
    card.addEventListener('pointercancel', endDrag);
  }

  function renderDeck() {
    const cur = deck[idx];
    const next = deck.length > 1 ? deck[(idx + 1) % deck.length] : null;
    const cards = [];
    if (next) cards.push(buildCard(next, true));
    const front = buildCard(cur, false);
    attachDrag(front);
    activeCard = front;
    cards.push(front);
    stage.replaceChildren(...cards);
  }

  overlay.append(
    h('div', { class: 'swipe-modal' },
      h('div', { class: 'swipe-head' }, h('strong', {}, '🎲 สุ่มเรื่องผีให้ฉัน'), closeBtn),
      stage,
      hint,
      h('div', { class: 'swipe-actions' }, skipBtn, watchBtn)
    )
  );
  renderDeck();
  document.body.append(overlay);
}

async function viewHome() {
  const rnd = h('button', { class: 'btn', type: 'button', disabled: true }, '🎲 สุ่มเรื่องให้ฉัน');
  const hero = h('section', { class: 'hero' },
      h('div', { class: 'moon', 'aria-hidden': 'true' }),
      h('p', { class: 'eyebrow' }, 'เรื่องเล่ายามค่ำคืน'),
      h('h1', {}, 'ห้องเล่าผี'),
      h('p', { class: 'lead' }, 'ดับไฟ ห่มผ้า แล้วเลือกเรื่องที่กล้าดู… คลิปเรื่องผีแนวตั้ง ดูต่อเนื่องทีละตอน'), rnd);
  $app.replaceChildren(hero, h('h2', { class: 'section' }, 'เลือกเรื่องที่จะดู'));


  try {
    const stories = await api('/stories');
    const available = stories.filter(s => !s.locked);
    const locked = stories.filter(s => s.locked);
    rnd.disabled = !available.length;
    rnd.onclick = () => { if (!available.length) return; openCardSwipe(available); };
    let category = 'available';
    const grid = h('div', { class: 'grid' });
    const empty = h('div', { class: 'empty' });
    const showCategory = () => {
      const items = category === 'available' ? available : locked;
      grid.replaceChildren(...items.map(storyCard));
      scheduleScrollFx();
      empty.textContent = category === 'available' ? 'ตอนนี้ยังไม่มีเรื่องที่ดูได้' : 'ไม่มีเรื่องที่รอปลดล็อก';
      empty.hidden = items.length > 0;
      grid.hidden = items.length === 0;
    };
    const availableTab = h('button', { class: 'story-tab active', type: 'button', role: 'tab', 'aria-selected': 'true', onclick: () => select('available') }, `ดูได้ตอนนี้ (${available.length})`);
    const lockedTab = h('button', { class: 'story-tab', type: 'button', role: 'tab', 'aria-selected': 'false', onclick: () => select('locked') }, `รอปลดล็อก (${locked.length})`);
    function select(next) {
      category = next;
      availableTab.classList.toggle('active', next === 'available');
      lockedTab.classList.toggle('active', next === 'locked');
      availableTab.setAttribute('aria-selected', String(next === 'available'));
      lockedTab.setAttribute('aria-selected', String(next === 'locked'));
      showCategory();
    }
    $app.append(h('div', { class: 'story-tabs', role: 'tablist', 'aria-label': 'หมวดหมู่เรื่อง' }, availableTab, lockedTab), grid, empty);
    showCategory();
  } catch (e) {
    $app.append(h('div', { class: 'empty' }, isOffline(e) ? offlineMsg : e.message));
  }
  $app.append(h('p', { class: 'warn' }, 'คลิปเรื่องผีอาจทำให้ขนลุก ดูคนเดียวตอนดึกด้วยความรับผิดชอบนะ'));
}
async function viewProfile() {
  if (!state.user) { location.hash = '#/login'; return; }
  const identity = state.user.email || state.user.username;
  const shownName = state.user.display_name || state.user.username;
  const initial = Array.from((state.user.display_name || identity).trim())[0]?.toUpperCase() || 'ผ';
  const myStoriesSection = h('section', { class: 'profile-section' });
  const favoriteSection = h('section', { class: 'profile-section' });
  const historySection = h('section', { class: 'profile-section' });

  let editing = false;
  let pickedFile = null;
  let removeAvatar = false;
  let previewUrl = null;
  onLeave = () => { if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; } };

  const avatarEl = h('span', { class: 'profile-avatar', 'aria-hidden': 'true' },
    state.user.avatar ? h('img', { src: `/images/avatars/${state.user.avatar}`, alt: '' }) : initial);
  const editWrap = h('div', { class: 'profile-edit-wrap', hidden: true });
  const editBtn = h('button', { class: 'btn alt profile-edit-btn', type: 'button' }, '✏️ แก้ไขโปรไฟล์');

  function paintEditForm() {
    editWrap.hidden = !editing;
    editBtn.hidden = editing;
    if (!editing) return;
    const nameIn = h('input', { type: 'text', maxlength: 60, value: state.user.display_name || '', placeholder: 'ตั้งชื่อที่อยากให้แสดง (เช่น นักเล่าผี)' });
    const previewBox = h('span', { class: 'profile-avatar lg', 'aria-hidden': 'true' },
      state.user.avatar && !removeAvatar ? h('img', { src: `/images/avatars/${state.user.avatar}`, alt: '' }) : initial);
    const fileIn = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' });
    const clearPicBtn = h('button', {
      class: 'btn alt manage-btn',
      type: 'button',
      hidden: !(state.user.avatar || pickedFile),
      onclick: () => {
        pickedFile = null;
        removeAvatar = true;
        fileIn.value = '';
        if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
        previewBox.replaceChildren(initial);
        clearPicBtn.hidden = true;
      }
    }, 'ลบรูปโปรไฟล์');
    fileIn.onchange = () => {
      const f = fileIn.files && fileIn.files[0];
      if (!f) return;
      pickedFile = f;
      removeAvatar = false;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = URL.createObjectURL(f);
      previewBox.replaceChildren(h('img', { src: previewUrl, alt: '' }));
      clearPicBtn.hidden = false;
    };
    const err = h('p', { class: 'err', role: 'alert' });
    const saveBtn = h('button', { class: 'btn', type: 'submit' }, 'บันทึกโปรไฟล์');
    const cancelBtn = h('button', {
      class: 'btn alt',
      type: 'button',
      onclick: () => { editing = false; pickedFile = null; removeAvatar = false; paintEditForm(); }
    }, 'ยกเลิก');

    const form = h('form', {
      class: 'form profile-edit-card',
      onsubmit: async (ev) => {
        ev.preventDefault();
        err.textContent = '';
        saveBtn.disabled = true;
        try {
          let nextAvatar = removeAvatar ? null : undefined;
          if (pickedFile) {
            const up = await uploadBinary('/api/uploads/avatar', pickedFile);
            nextAvatar = up.file;
          }
          const payload = { display_name: nameIn.value.trim() };
          if (nextAvatar !== undefined) payload.avatar = nextAvatar;
          const res = await api('/me/profile', { method: 'PUT', body: payload });
          state.user.display_name = res.profile.display_name;
          state.user.avatar = res.profile.avatar;
          renderNav('profile');
          toast('บันทึกโปรไฟล์เรียบร้อยแล้ว');
          await viewProfile();
        } catch (e) {
          err.textContent = isOffline(e) ? offlineMsg : e.message;
        } finally {
          saveBtn.disabled = false;
        }
      }
    },
      h('h2', {}, 'แก้ไขโปรไฟล์'),
      h('div', { class: 'profile-edit-pic' },
        previewBox,
        h('div', { class: 'profile-edit-pic-ctrl' },
          h('label', {}, 'รูปโปรไฟล์ (.jpg, .png, .webp สูงสุด 5 MB)', fileIn),
          clearPicBtn
        )
      ),
      h('label', {}, 'ชื่อที่แสดง (จะโชว์บนคลิปและเมนูด้วย)', nameIn),
      err,
      h('div', { class: 'profile-edit-actions' }, saveBtn, cancelBtn)
    );
    editWrap.replaceChildren(form);
  }
  editBtn.onclick = () => { editing = true; paintEditForm(); };

  $app.replaceChildren(
    h('div', { class: 'profile-heading' }, h('p', { class: 'eyebrow' }, 'บัญชีของฉัน'), h('h1', {}, 'โปรไฟล์'), h('p', { class: 'lead' }, 'ปรับแต่งชื่อและรูปโปรไฟล์ ลงคลิปเรื่องผี และดูเรื่องที่ชอบไว้ในที่เดียว')),
    h('section', { class: 'profile-summary' },
      avatarEl,
      h('div', {},
        h('strong', {}, shownName),
        h('span', {}, state.user.display_name ? `${identity} · @${state.user.username}` : identity)),
      h('div', { class: 'profile-summary-actions' },
        editBtn,
        h('a', { class: 'btn profile-upload-btn', href: '#/upload' }, '+ ลงคลิปเรื่องผี'))),
    editWrap,
    myStoriesSection,
    favoriteSection,
    historySection
  );
  try {
    const stories = await api('/stories');
    const myStories = stories.filter((s) => s.author_id === state.user.id);
    const favorites = stories.filter((s) => state.library.favorites.includes(s.id));
    const history = stories.filter((s) => state.library.progress[s.id]);
    myStoriesSection.append(h('div', { class: 'profile-section-heading' }, h('h2', {}, 'คลิปที่คุณลงไว้'), h('span', {}, `${myStories.length} เรื่อง`)));
    myStoriesSection.append(myStories.length ? h('div', { class: 'grid' }, myStories.map(storyCard))
      : h('div', { class: 'profile-empty' }, 'คุณยังไม่ได้ลงคลิป กดปุ่ม "+ ลงคลิปเรื่องผี" ด้านบนเพื่อเผยแพร่ไปที่หน้าแรกได้เลย'));
    favoriteSection.append(h('div', { class: 'profile-section-heading' }, h('h2', {}, 'เรื่องที่ชอบ'), h('span', {}, `${favorites.length} เรื่อง`)));
    favoriteSection.append(favorites.length ? h('div', { class: 'grid' }, favorites.map(storyCard))
      : h('div', { class: 'profile-empty' }, 'ยังไม่มีเรื่องโปรด กดหัวใจบนหน้าเล่นคลิปเพื่อเก็บเรื่องไว้ที่นี่'));
    historySection.append(h('div', { class: 'profile-section-heading' }, h('h2', {}, 'ประวัติการดู'), h('span', {}, `${history.length} เรื่อง`)));
    historySection.append(history.length ? h('div', { class: 'grid' }, history.map(storyCard))
      : h('div', { class: 'profile-empty' }, 'เรื่องที่คุณเริ่มดูจะปรากฏในส่วนนี้'));
  } catch (e) {
    $app.append(h('div', { class: 'empty' }, isOffline(e) ? offlineMsg : e.message));
  }
}

// ---------- ผู้ดูแล ----------
async function renderAdminReleaseDays(panel) {
  panel.replaceChildren(h('p',{class:'lead'},'กำหนดจำนวนวันหลังลงเรื่อง ก่อนเปิดให้ดูฟรี ใส่ 0 เพื่อเปิดดูฟรีได้ทันที'));
  try {
    const rows=await api('/admin/stories');
    panel.append(...rows.map(story=>{
      const days=h('input',{type:'number',min:'0',max:'3650',step:'1',value:String(story.release_days),'aria-label':`จำนวนวันของเรื่อง ${story.title}`});
      const status=h('span',{class:'hint'},'');
      return h('section',{class:'form admin-story'},h('h2',{},story.title),h('p',{class:'hint'},`ลงเรื่อง: ${new Date(story.published_at+'Z').toLocaleDateString('th-TH')}${story.author_name?` · โดย ${story.author_name}`:' · เรื่องระบบ'}`),h('label',{},'ปล่อยฟรีหลัง (วัน)'),days,h('button',{class:'btn',type:'button',onclick:async()=>{try{const result=await api(`/admin/stories/${story.id}/release-days`,{method:'PUT',body:{releaseDays:Number(days.value)}});story.release_days=result.releaseDays;status.textContent='บันทึกแล้ว';toast('อัปเดตวันปล่อยฟรีแล้ว');}catch(e){status.textContent=e.message;}}},'บันทึก'),status);
    }));
  } catch(e){panel.append(h('div',{class:'empty'},e.message));}
}
const ADMIN_DB_CONFIG={
  users:{label:'สมาชิก',fields:[['username','ชื่อผู้ใช้','text'],['email','อีเมล','email'],['plan','แพ็ก (0–2)','number']]},
  stories:{label:'คลิปเรื่องเล่า',fields:[['title','ชื่อเรื่อง','text'],['summary','เรื่องย่อ','textarea'],['releaseDays','ปล่อยฟรีหลัง (วัน)','number'],['author_id','รหัสสมาชิกผู้ลง (ว่าง = เรื่องระบบ)','number']]},
  episodes:{label:'ตอนคลิป',fields:[['title','ชื่อตอน','text'],['duration','ความยาว (วินาที)','number']]},
  favorites:{label:'เรื่องโปรด',fields:[['user_id','รหัสสมาชิก','number'],['story_id','รหัสเรื่อง','number']]},
  progress:{label:'ประวัติดู',fields:[['user_id','รหัสสมาชิก','number'],['story_id','รหัสเรื่อง','number'],['episode','ตอนที่','number'],['position','วินาทีที่ดูค้าง','number']]}
};
async function renderAdminDatabase(panel,table='users') {
  panel.replaceChildren(h('p',{class:'lead'},'ดูและจัดการข้อมูลในฐานข้อมูลปัจจุบัน แก้ไขหรือลบแล้วมีผลกับข้อมูลสมาชิกทันที'));
  const status=h('p',{class:'db-status','aria-live':'polite'},'');
  const tables=h('div',{class:'db-tabs',role:'tablist','aria-label':'ตารางฐานข้อมูล'});
  const records=h('div',{class:'db-records'});
  for(const [key,config] of Object.entries(ADMIN_DB_CONFIG)) tables.append(h('button',{class:`story-tab ${key===table?'active':''}`,type:'button',role:'tab','aria-selected':String(key===table),onclick:()=>renderAdminDatabase(panel,key)},config.label));
  panel.append(tables,status,records);
  try {
    const data=await api(`/admin/database/${table}`);
    const config=ADMIN_DB_CONFIG[table];
    if(!data.rows.length){records.append(h('div',{class:'empty'},'ตารางนี้ยังไม่มีข้อมูล'));return;}
    records.append(...data.rows.map(row=>{
      const identity=table==='users'?`สมาชิก #${row.id}${row.is_admin?' · แอดมิน':''} · ${row.username}`
        :table==='stories'?`เรื่อง #${row.id} · ${row.title}`
        :table==='episodes'?`เรื่อง #${row.story_id} ตอนที่ ${row.ep_no} · ${row.title}`
        :`สมาชิก #${row.user_id} · ${row.story_title}`;
      let facts=[];
      if(table==='users') facts=[`อีเมล: ${row.email||'—'}`,`แพ็ก: ${row.plan}`,`สมัครเมื่อ: ${row.created_at}`,`ลงไว้ ${row.story_count} เรื่อง · เรื่องโปรด ${row.favorite_count} · ประวัติดู ${row.progress_count}`];
      if(table==='stories') facts=[row.summary,`ผู้ลง: ${row.author_name?`${row.author_name} (#${row.author_id})`:'เรื่องระบบ'} · ปล่อยฟรีหลัง ${row.releaseDays} วัน · ${row.episode_count} ตอน`, `เรื่องโปรด ${row.favorite_count} · ประวัติดู ${row.progress_count}`];
      if(table==='episodes') facts=[`เรื่อง: ${row.story_title}${row.author_name?` · โดย ${row.author_name}`:''}`,`ไฟล์คลิป: ${row.video_file} · ยาว ${fmtTime(row.duration)} (${row.duration} วินาที)`];
      if(table==='favorites') facts=[`${row.username}${row.email?` (${row.email})`:''}`,row.story_title];
      if(table==='progress') facts=[`${row.username}${row.email?` (${row.email})`:''}`,row.story_title,`ดูถึงตอนที่ ${row.episode}/${row.episode_count} · ${fmtTime(row.position)} · อัปเดต ${row.updated_at}`];
      const inputs={};
      const editor=h('div',{class:'db-editor',hidden:true});
      for(const [key,label,type] of config.fields){
        let control;
        if(type==='textarea') control=h('textarea',{rows:'4',maxlength:'2000'},String(row[key]??''));
        else if(key==='plan') control=h('select',{},[0,1,2].map(n=>h('option',{value:String(n),selected:Number(row[key])===n},`${n}${n===0?' · ไม่มีแพ็ก':n===1?' · ดูล่วงหน้า':' · ดูล่วงหน้า + ภาพเคลื่อนไหว'}`)));
        else control=h('input',{type,min:key==='episode'||key==='duration'||key==='author_id'?'1':type==='number'?'0':null,step:key==='position'?'0.1':type==='number'?'1':null,value:String(row[key]??''),disabled:key==='email'&&!!row.is_admin});
        inputs[key]=control;
        editor.append(h('label',{},label,control));
      }
      const edit=h('button',{class:'btn alt',type:'button',onclick:()=>{editor.hidden=false;edit.hidden=true;save.hidden=false;cancel.hidden=false;}},'แก้ไข');
      const cancel=h('button',{class:'btn alt',type:'button',hidden:true,onclick:()=>{editor.hidden=true;edit.hidden=false;save.hidden=true;cancel.hidden=true;}},'ยกเลิก');
      const save=h('button',{class:'btn',type:'button',hidden:true,onclick:async()=>{
        try {
          const body={}; for(const [key] of config.fields) body[key]=inputs[key].value;
          if(table==='users') body.plan=Number(body.plan);
          if(table==='stories'){body.releaseDays=Number(body.releaseDays);body.author_id=String(body.author_id).trim()===''?null:Number(body.author_id);}
          if(table==='episodes'){body.duration=Number(body.duration);}
          if(table==='favorites'||table==='progress'){body.userId=Number(body.user_id);body.storyId=Number(body.story_id);delete body.user_id;delete body.story_id;}
          if(table==='progress'){body.episode=Number(body.episode);body.position=Number(body.position);}
          const endpoint=table==='episodes'?`/admin/database/episodes/${row.story_id}/${row.ep_no}`:(table==='favorites'||table==='progress'?`/admin/database/${table}/${row.user_id}/${row.story_id}`:`/admin/database/${table}/${row.id}`);
          await api(endpoint,{method:'PUT',body});toast('บันทึกข้อมูลแล้ว');renderAdminDatabase(panel,table);
        } catch(e){status.textContent=e.message;}
      }},'บันทึก');
      const cannotDeleteAdmin=table==='users'&&(row.is_admin||row.id===state.user.id);
      const cannotDeleteLastEp=table==='episodes'&&row.episode_count<=1;
      const remove=h('button',{class:'btn danger',type:'button',disabled:cannotDeleteAdmin||(table==='stories'&&data.rows.length<=1)||cannotDeleteLastEp,title:cannotDeleteAdmin?'ป้องกันการลบบัญชีแอดมิน':cannotDeleteLastEp?'ต้องเหลืออย่างน้อย 1 ตอน (ลบทั้งเรื่องได้ที่ตารางเรื่องเล่า)':null,onclick:async()=>{
        const detail=table==='users'?'ข้อมูลโปรดและประวัติการดูของสมาชิกจะถูกลบตามไปด้วย (เรื่องที่ลงไว้จะเปลี่ยนเป็นเรื่องระบบ)':table==='stories'?'ตอนของเรื่อง รายการโปรด ประวัติการดู และไฟล์คลิป/ปกที่สมาชิกอัปโหลดจะถูกลบตามไปด้วย':table==='episodes'?'ตอนนี้และไฟล์คลิปที่สมาชิกอัปโหลดจะถูกลบถาวร':'รายการนี้จะถูกลบถาวร';
        if(!confirm(`ยืนยันลบ ${identity} ใช่ไหม? ${detail}`)) return;
        try { const endpoint=table==='episodes'?`/admin/database/episodes/${row.story_id}/${row.ep_no}`:(table==='favorites'||table==='progress'?`/admin/database/${table}/${row.user_id}/${row.story_id}`:`/admin/database/${table}/${row.id}`); await api(endpoint,{method:'DELETE'});toast('ลบข้อมูลแล้ว');renderAdminDatabase(panel,table); }
        catch(e){status.textContent=e.message;}
      }},'ลบ');
      return h('section',{class:'form db-record'},h('div',{class:'db-record-head'},h('h2',{},identity),h('div',{class:'db-actions'},edit,cancel,save,remove)),h('div',{class:'db-facts'},facts.map(value=>h('p',{},value))),editor);
    }));
  } catch(e){status.textContent=e.message;records.append(h('div',{class:'empty'},e.message));}
}
async function viewAdmin() {
  if(!state.user?.is_admin){$app.replaceChildren(h('div',{class:'empty'},'บัญชีนี้ไม่มีสิทธิ์ผู้ดูแล'));return;}
  const panel=h('div',{class:'admin-panel'});
  const releaseTab=h('button',{class:'story-tab active',type:'button',role:'tab','aria-selected':'true'},'วันปล่อยฟรี');
  const databaseTab=h('button',{class:'story-tab',type:'button',role:'tab','aria-selected':'false'},'ฐานข้อมูล');
  const tabs=h('div',{class:'admin-tabs',role:'tablist','aria-label':'เครื่องมือแอดมิน'},releaseTab,databaseTab);
  const activate=(active)=>{releaseTab.classList.toggle('active',active==='release');databaseTab.classList.toggle('active',active==='database');releaseTab.setAttribute('aria-selected',String(active==='release'));databaseTab.setAttribute('aria-selected',String(active==='database'));};
  releaseTab.addEventListener('click',()=>{activate('release');renderAdminReleaseDays(panel);});
  databaseTab.addEventListener('click',()=>{activate('database');renderAdminDatabase(panel);});
  $app.replaceChildren(h('h1',{},'แอดมิน'),tabs,panel);
  await renderAdminReleaseDays(panel);
}
async function viewPlans() {
 if(!state.user){$app.replaceChildren(h('h1',{},'แพ็กเกจดูล่วงหน้า'),h('p',{},'เข้าสู่ระบบก่อนเลือกแพ็ก'),h('a',{class:'btn',href:'#/login'},'เข้าสู่ระบบ'));return;}
 let data; try { data=await api('/plans'); } catch(e){$app.replaceChildren(h('p',{},e.message));return;}
 const currentName=data.plan===2?'ดูล่วงหน้า + ภาพเคลื่อนไหว':data.plan===1?'ดูล่วงหน้า':'ยังไม่มีแพ็ก';
 const status=h('div',{class:'plan-current'},h('span',{},'แพ็กปัจจุบัน'),h('strong',{},currentName));
 const cancel=data.plan?h('button',{class:'btn alt cancel-plan',type:'button',onclick:async()=>{if(!confirm('ยกเลิกแพ็กปัจจุบันใช่ไหม? สิทธิ์ดูล่วงหน้าและภาพเคลื่อนไหวจะถูกปิดทันที'))return;try{await api('/plans/cancel',{method:'POST'});state.plan=0;toast('ยกเลิกแพ็กแล้ว');viewPlans();}catch(e){toast(e.message)}}},'ยกเลิกแพ็ก'):null;
 const cards=data.plans.map(p=>{
   const premium=p.id===2, active=data.plan===p.id;
   const benefits=premium?['ดูเรื่องใหม่ได้ก่อนกำหนด','ใช้ได้กับทุกเรื่องที่เพิ่มในอนาคต','สิทธิ์เพิ่มเติมของแพ็กนี้ (กำลังกำหนดรายละเอียด)']:['ดูเรื่องใหม่ได้ก่อนกำหนด','ใช้ได้กับทุกเรื่องที่เพิ่มในอนาคต'];
   const buy=h('button',{class:`btn plan-cta ${premium?'featured':''}`,type:'button',disabled:active,onclick:async()=>{try{const order=await api('/demo-orders',{method:'POST',body:{plan:p.id}});location.hash=`#/demo-payment/${order.token}`;}catch(e){toast(e.message)}}},active?'ใช้งานอยู่':'สั่งซื้อแพ็ก');
   return h('section',{class:`plan-card ${premium?'premium':''} ${active?'selected':''}`},premium?h('span',{class:'plan-badge'},'สิทธิ์ครบกว่า'):null,h('p',{class:'plan-kicker'},`แพ็ก ${p.id}`),h('h2',{},p.title),h('div',{class:'plan-price'},h('strong',{},`฿${p.price}`),h('span',{},'ยอดจำลอง · ไม่มีการตัดเงินจริง')),h('ul',{class:'plan-benefits'},benefits.map(text=>h('li',{},h('span',{class:'check'},'✓'),text))),buy);
 });
 $app.replaceChildren(h('section',{class:'plans-heading'},h('p',{class:'eyebrow'},'เลือกสิทธิ์ที่เหมาะกับคุณ'),h('h1',{},'แพ็กเกจพิเศษ'),h('p',{class:'lead'},'ดูเรื่องใหม่ก่อนใคร และเลือกแพ็กที่ได้สิทธิ์มากกว่าได้')),status,...(cancel?[cancel]:[]),h('div',{class:'plans-grid'},cards),h('p',{class:'plans-note'},'ระบบซื้อในเวอร์ชันนี้เป็นการทดลอง ยังไม่มีการตัดเงินจริง'));
}
async function viewDemoPayment(token) {
  const phoneView=window.matchMedia('(max-width: 650px)').matches;
  const shell=h('section',{class:'demo-payment'},h('a',{class:'payment-back',href:'#/plans'},'‹ กลับไปแพ็กเกจ'),h('p',{class:'eyebrow'},'หน้าชำระเงินจำลอง'),h('h1',{},'สแกน QR เพื่อยืนยันคำสั่งซื้อ'),h('p',{class:'payment-disclosure'},'เดโมเท่านั้น · ไม่มีการรับเงินจริง ไม่มีบัญชีธนาคารหรือ PromptPay เชื่อมต่อ'));
  if(phoneView)shell.classList.add('phone-view');
  const content=h('div',{class:'payment-content'},h('p',{class:'lead'},'กำลังตรวจสอบคำสั่งซื้อ…'));
  shell.append(content); $app.replaceChildren(shell);
  let finished=false;
  if(paymentPollTimer){clearInterval(paymentPollTimer);paymentPollTimer=null;}
  async function refresh() {
    try {
      const order=await api(`/demo-orders/${encodeURIComponent(token)}`);
      if(order.status==='paid') {
        finished=true;if(paymentPollTimer){clearInterval(paymentPollTimer);paymentPollTimer=null;} if(state.user) state.plan=Math.max(state.plan||0,order.plan);
        content.replaceChildren(h('div',{class:'payment-result success'},h('span',{class:'payment-result-icon','aria-hidden':'true'},'✓'),h('h2',{},'ยืนยันการจ่ายจำลองแล้ว'),h('p',{},`เปิดใช้แพ็ก “${order.planTitle}” เรียบร้อย · ไม่มีการตัดเงินจริง`),h('a',{class:'btn',href:'#/plans'},'กลับไปดูแพ็กของฉัน')));
        return;
      }
      if(order.status==='expired') {
        finished=true;if(paymentPollTimer){clearInterval(paymentPollTimer);paymentPollTimer=null;} content.replaceChildren(h('div',{class:'payment-result'},h('h2',{},'QR จำลองหมดอายุแล้ว'),h('p',{},'กรุณากลับไปหน้าแพ็กเกจแล้วสั่งซื้อใหม่'),h('a',{class:'btn',href:'#/plans'},'กลับไปแพ็กเกจ')));return;
      }
      const qrBox=h('div',{class:'payment-qr','aria-label':'QR สำหรับเปิดหน้ายืนยันจำลอง'});
      if(!phoneView&&typeof qrcode==='function') { const qr=qrcode(0,'M');qr.addData(order.paymentUrl);qr.make();qrBox.innerHTML=qr.createSvgTag({cellSize:6,margin:4,scalable:true}); }
      else if(!phoneView) qrBox.append(h('p',{},'สร้าง QR ไม่สำเร็จ กรุณารีโหลดหน้า'));
      const networkNote=/localhost|127\.0\.0\.1/.test(new URL(order.paymentUrl).hostname)?'เปิดเว็บนี้จากเครื่องที่ใช้แอปก่อน แล้วค่อยสแกนจากมือถือบน Wi-Fi เดียวกัน':'สแกนด้วยมือถือที่เชื่อมต่อเครือข่ายเดียวกับเครื่องที่เปิดแอป';
      const confirm=h('button',{class:'btn payment-confirm',type:'button',onclick:async()=>{confirm.disabled=true;try{await api(`/demo-orders/${encodeURIComponent(token)}/confirm`,{method:'POST'});await refresh();}catch(e){confirm.disabled=false;toast(e.message);}}},'ยืนยันจ่ายเงินจำลอง');
      const created=new Date(order.createdAt).toLocaleString('th-TH');
      content.replaceChildren(h('div',{class:'payment-order'},h('p',{class:'plan-kicker'},`คำสั่งซื้อจำลอง ${order.token.slice(0,8).toUpperCase()}`),h('h2',{},order.planTitle),h('div',{class:'payment-amount'},`฿${order.amount}`),h('p',{},`สร้างเมื่อ ${created}`),h('p',{class:'payment-expiry'},'QR ใช้ได้ 15 นาที'),h('span',{class:'demo-stamp'},'DEMO · ไม่ใช่การชำระเงินจริง')),
        h('div',{class:'payment-scan'},qrBox,h('p',{},phoneView?'คุณเปิดหน้ายืนยันจาก QR บนมือถือแล้ว':'สแกน QR ด้วยมือถือเพื่อเปิดหน้าเว็บยืนยัน'),h('p',{class:'payment-network-note'},phoneView?'ตรวจสอบว่าเป็นคำสั่งซื้อจำลองที่ต้องการยืนยัน':networkNote)),
        h('div',{class:'payment-action'},confirm,h('p',{},'หรือกดยืนยันบนเครื่องนี้เพื่อทดสอบระบบ')));
    } catch(e) {
      finished=true;if(paymentPollTimer){clearInterval(paymentPollTimer);paymentPollTimer=null;}content.replaceChildren(h('div',{class:'payment-result'},h('h2',{},'เปิดคำสั่งซื้อไม่ได้'),h('p',{},e.message),h('a',{class:'btn',href:'#/plans'},'กลับไปแพ็กเกจ')));
    }
  }
  await refresh();
  if(!finished)paymentPollTimer=setInterval(refresh,4000);
}
async function viewStory(id) {
  $app.replaceChildren(h('p', { class: 'lead' }, 'กำลังเปิดเรื่อง…'));
  const back = h('p', { class: 'switch' }, h('a', { href: '#/' }, 'กลับหน้าเรื่องผีทั้งหมด'));
  let s;
  try { s = await api(`/stories/${id}`); }
  catch (e) { $app.replaceChildren(h('div', { class: 'empty' }, isOffline(e) ? offlineMsg : e.message), back); return; }
  const eps = s.episodes;
  if (!eps.length) { $app.replaceChildren(h('div', { class: 'empty' }, 'เรื่องนี้ยังไม่มีคลิป'), back); return; }

  const saved = state.library.progress[s.id];
  let cur = saved && eps.some((e) => e.ep_no === saved.episode) ? saved.episode : eps[0].ep_no;
  let resumeAt = saved && saved.episode === cur ? saved.position : 0;
  let lastSave = 0, dirty = false;
  const epTitle = (e) => e.title || `ตอนที่ ${e.ep_no}`;
  const idxOf = (n) => eps.findIndex((e) => e.ep_no === n);

  const favBtn = h('button', { class: 'fav', type: 'button', onclick: toggleFav });
  const paintFav = () => {
    const on = state.library.favorites.includes(s.id);
    favBtn.setAttribute('aria-pressed', String(on));
    favBtn.textContent = on ? '♥ เรื่องโปรด' : '♡ เก็บไว้';
  };
  async function toggleFav() {
    if (!state.user) { toast('เข้าสู่ระบบก่อนจึงจะเก็บเรื่องโปรดได้'); return; }
    const on = !state.library.favorites.includes(s.id);
    try {
      await api(`/stories/${s.id}/favorite`, { method: 'PUT', body: { on } });
      state.library.favorites = on ? [...state.library.favorites, s.id] : state.library.favorites.filter((x) => x !== s.id);
      paintFav();
    } catch (e) { toast(isOffline(e) ? offlineMsg : e.message); }
  }

  const video = h('video', { class: 'player-video', controls: true, playsinline: true, preload: 'metadata', poster: s.poster ? `/images/posters/${s.poster}` : null });
  const errEl = h('p', { class: 'err', role: 'alert' });
  const now = h('div', { class: 'now' });
  const list = h('div', { class: 'eps', role: 'list' });
  const prev = h('button', { class: 'btn alt', type: 'button', onclick: () => play(eps[idxOf(cur) - 1].ep_no, 0, true) }, '‹ ตอนก่อนหน้า');
  const next = h('button', { class: 'btn', type: 'button', onclick: () => play(eps[idxOf(cur) + 1].ep_no, 0, true) }, 'ตอนถัดไป ›');

  // บันทึกตอน + วินาทีที่ดูค้าง (เฉพาะสมาชิก)
  function save(position, episode = cur) {
    if (!state.user) return;
    const pos = Math.max(0, Number(position) || 0);
    state.library.progress[s.id] = { episode, position: pos };
    api(`/stories/${s.id}/progress`, { method: 'PUT', body: { episode, position: Math.round(pos * 10) / 10 }, keepalive: true }).catch(() => {});
  }
  function flush() { if (dirty && video.currentTime > 0 && !video.ended) save(video.currentTime); dirty = false; }

  async function deleteEpisode(e) {
    if (!confirm(`ต้องการลบ "${epTitle(e)}" ใช่ไหม?`)) return;
    try {
      await api(`/stories/${s.id}/episodes/${e.ep_no}`, { method: 'DELETE' });
      toast('ลบตอนเรียบร้อยแล้ว');
      await viewStory(s.id);
    } catch (err) { toast(isOffline(err) ? offlineMsg : err.message); }
  }
  async function deleteStory() {
    if (!confirm(`ต้องการลบเรื่อง "${s.title}" และคลิปทุกตอนในเรื่องนี้ใช่ไหม?`)) return;
    try {
      await api(`/stories/${s.id}`, { method: 'DELETE' });
      toast('ลบเรื่องเรียบร้อยแล้ว');
      location.hash = '#/';
    } catch (err) { toast(isOffline(err) ? offlineMsg : err.message); }
  }

  function paintList() {
    list.replaceChildren(...eps.map((e) => {
      const btn = h('button', { class: `ep ${e.ep_no === cur ? 'on' : ''}`, type: 'button', 'aria-current': e.ep_no === cur ? 'true' : null, onclick: () => play(e.ep_no, 0, true) },
        h('b', {}, epTitle(e)), h('span', {}, fmtTime(e.duration)));
      if (!s.can_manage || eps.length <= 1) return btn;
      return h('div', { class: 'ep-row' },
        btn,
        h('button', { class: 'btn danger ep-del', type: 'button', title: 'ลบตอนนี้', onclick: () => deleteEpisode(e) }, 'ลบ'));
    }));
    const i = idxOf(cur);
    now.textContent = `${epTitle(eps[i])} · ตอน ${i + 1} จาก ${eps.length}`;
    prev.disabled = i === 0; next.disabled = i === eps.length - 1;
  }
  function play(n, at, auto) {
    flush(); errEl.textContent = '';
    cur = n; resumeAt = at; lastSave = 0;
    video.src = `/api/stories/${s.id}/episodes/${n}/video`;
    video.load();
    paintList();
    if (auto) { save(0, n); video.play().catch(() => {}); }
  }

  video.addEventListener('loadedmetadata', () => {
    if (resumeAt > 0 && resumeAt < video.duration - 1) video.currentTime = resumeAt;
    resumeAt = 0;
  });
  video.addEventListener('timeupdate', () => {
    if (!state.user || video.seeking) return;
    dirty = true;
    const t0 = Date.now();
    if (t0 - lastSave > 5000) { lastSave = t0; dirty = false; save(video.currentTime); }
  });
  video.addEventListener('pause', flush);
  video.addEventListener('error', () => { errEl.textContent = 'เล่นคลิปไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่'; });
  video.addEventListener('ended', () => {
    dirty = false;
    const i = idxOf(cur);
    if (i < eps.length - 1) play(eps[i + 1].ep_no, 0, true);
    else { save(0, eps[0].ep_no); toast('จบเรื่องแล้ว… ขอให้หลับสบายนะ 👻'); }
  });
  const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
  document.addEventListener('visibilitychange', onHide);
  onLeave = () => {
    flush();
    document.removeEventListener('visibilitychange', onHide);
    video.pause(); video.removeAttribute('src'); video.load();
  };

  const authorBar = (s.author_name || s.can_manage) ? h('div', { class: 'story-meta-bar' },
    s.author_name ? h('span', { class: 'author-pill' }, `👤 ลงคลิปโดย ${s.author_name}${s.author_is_admin ? ' (แอดมิน)' : ''}`) : h('span', { class: 'author-pill' }, '👻 เรื่องผีจากห้องเล่าผี'),
    s.can_manage ? h('div', { class: 'manage-actions' },
      h('a', { class: 'btn alt manage-btn', href: `#/upload/${s.id}` }, '+ เพิ่มตอน'),
      h('button', { class: 'btn danger manage-btn', type: 'button', onclick: deleteStory }, 'ลบเรื่องนี้')
    ) : null
  ) : null;

  $app.replaceChildren(
    h('div', { class: 'reader-bar' }, h('a', { href: '#/' }, '‹ กลับ'), h('strong', {}, s.title), favBtn),
    authorBar,
    h('section', { class: 'player', style: `--tint:${s.color}`, 'aria-label': s.title }, video),
    errEl, now,
    h('div', { class: 'pager' }, prev, next),
    h('h2', { class: 'section' }, 'เลือกตอน'), list,
    h('p', { class: 'tip' }, state.user ? 'ระบบจำตำแหน่งที่ดูค้างไว้ให้ เปิดใหม่แล้วเล่นต่อได้เลย' : 'เข้าสู่ระบบเพื่อให้ระบบจำตำแหน่งที่ดูค้างไว้'));
  paintFav();
  play(cur, resumeAt, false);
}
let keyHandler = null;
let onLeave = null;
let paymentPollTimer = null;
document.addEventListener('keydown', (e) => keyHandler && keyHandler(e));

// ---------- สมัคร / เข้าสู่ระบบ ----------
function viewAuth(mode) {
  const isReg = mode === 'register';
  const err = h('p', { class: 'err', role: 'alert' });
  const user = h('input', { id: 'u', name: 'username', autocomplete: 'username', required: true, maxlength: 30 });
  const pass = h('input', { id: 'p', name: 'password', type: 'password', required: true,
    autocomplete: isReg ? 'new-password' : 'current-password', minlength: isReg ? 8 : null, maxlength: 128 });
  const btn = h('button', { class: 'btn', type: 'submit' }, isReg ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ');
  const googleArea = h('div', { class: 'google-button-area' });
  const googleStatus = h('p', { class: 'google-status', role: 'status', 'aria-live': 'polite' });
  const form = h('form', { class: 'form', onsubmit: async (ev) => {
    ev.preventDefault(); err.textContent = ''; btn.disabled = true;
    try {
      const r = await api(isReg ? '/register' : '/login', { method: 'POST', body: { username: user.value.trim(), password: pass.value } });
      state.user = r.user; state.library = await api('/me/library');
      toast(isReg ? 'สมัครสมาชิกเรียบร้อย' : `ยินดีต้อนรับกลับ ${r.user.username}`);
      location.hash = '#/';
    } catch (e) { err.textContent = isOffline(e) ? offlineMsg : e.message; }
    btn.disabled = false;
  } },
    h('h1', {}, isReg ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ'),
    h('p', { class: 'auth-intro' }, isReg ? 'สร้างบัญชีเพื่อเก็บเรื่องโปรดและดูต่อจากตำแหน่งที่ค้างไว้' : 'กลับมาดูเรื่องโปรดและต่อจากตำแหน่งที่ดูค้างไว้'),
    h('label', { for: 'u' }, 'ชื่อผู้ใช้'), user,
    isReg ? h('p', { class: 'hint' }, '3-30 ตัว ใช้ตัวอักษร ตัวเลข _ . - ได้') : null,
    h('label', { for: 'p' }, 'รหัสผ่าน'), pass,
    isReg ? h('p', { class: 'hint' }, 'อย่างน้อย 8 ตัวอักษร') : null,
    err, btn,
    h('div', { class: 'auth-divider' }, h('span', {}, 'หรือใช้บัญชี Google')),
    googleArea, googleStatus,
    h('p', { class: 'switch' }, isReg ? 'มีบัญชีแล้ว? ' : 'ยังไม่มีบัญชี? ',
      h('a', { href: isReg ? '#/login' : '#/register' }, isReg ? 'เข้าสู่ระบบ' : 'สมัครสมาชิก')));
  $app.replaceChildren(form);
  setupGoogleAuth(googleArea, googleStatus);
  user.focus();
}

async function setupGoogleAuth(container, status) {
  try {
    const { googleClientId } = await api('/auth/config');
    if (!googleClientId) {
      container.append(h('button', { class: 'google-disabled', type: 'button', disabled: true },
        h('span', { class: 'google-g', 'aria-hidden': 'true' }, 'G'), ' ดำเนินการต่อด้วย Google'));
      status.textContent = 'ยังใช้ Google ไม่ได้ เพราะแอปยังไม่มี Google OAuth Client ID โปรดตั้งค่าตาม README แล้วปิดและเปิดแอปใหม่';
      return;
    }
    const deadline = Date.now() + 8000;
    while (!window.google?.accounts?.id && Date.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, 100));
    if (!window.google?.accounts?.id) throw new Error('โหลดบริการ Google ไม่สำเร็จ');
    const { nonce } = await api('/auth/nonce');
    window.google.accounts.id.initialize({
      client_id: googleClientId,
      nonce,
      callback: async (response) => {
        status.textContent = 'กำลังตรวจสอบบัญชี Google…';
        try {
          const result = await api('/auth/google', { method: 'POST', body: { credential: response.credential } });
          state.user = result.user;
          state.library = await api('/me/library');
          toast('เข้าสู่ระบบด้วย Google แล้ว');
          location.hash = '#/';
        } catch (e) { status.textContent = isOffline(e) ? offlineMsg : e.message; }
      }
    });
    window.google.accounts.id.renderButton(container, {
      type: 'standard', theme: 'filled_black', size: 'large', shape: 'pill',
      text: 'continue_with', width: Math.min(340, Math.max(250, Math.floor(container.clientWidth)))
    });
  } catch (e) {
    status.textContent = isOffline(e) ? offlineMsg : e.message;
  }
}

// ---------- ลงคลิป / เพิ่มตอน ----------
function uploadBinary(url, file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText || '{}'); } catch (_) {}
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new Error(data.error || 'อัปโหลดไฟล์ไม่สำเร็จ'));
    };
    xhr.onerror = () => reject(new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้'));
    xhr.send(file);
  });
}

function readVideoDuration(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.onloadedmetadata = () => {
      const d = Number.isFinite(v.duration) && v.duration > 0 ? Math.round(v.duration) : 60;
      URL.revokeObjectURL(url);
      resolve(d);
    };
    v.onerror = () => { URL.revokeObjectURL(url); resolve(60); };
    v.src = url;
  });
}

async function viewUpload(preselectStoryId) {
  if (!state.user) {
    toast('เข้าสู่ระบบก่อนจึงจะลงคลิปได้');
    location.hash = '#/login';
    return;
  }
  const who = state.user.display_name || state.user.email || state.user.username;
  $app.replaceChildren(h('p', { class: 'lead' }, 'กำลังเปิดหน้าลงคลิป…'));

  let stories = [];
  try { stories = await api('/stories'); }
  catch (e) { $app.replaceChildren(h('div', { class: 'empty' }, isOffline(e) ? offlineMsg : e.message)); return; }

  const manageable = stories.filter((s) => s.can_manage);
  let tab = preselectStoryId && manageable.some((s) => String(s.id) === String(preselectStoryId)) ? 'episode' : 'new';
  let previewUrls = [];
  onLeave = () => { previewUrls.forEach((u) => URL.revokeObjectURL(u)); previewUrls = []; };

  const content = h('div', { class: 'upload-body' });
  const newTabBtn = h('button', { class: 'story-tab', type: 'button', onclick: () => setTab('new') }, '✨ สร้างเรื่องผีใหม่');
  const epTabBtn = h('button', { class: 'story-tab', type: 'button', onclick: () => setTab('episode') }, `➕ เพิ่มตอน / จัดการเรื่อง (${manageable.length})`);

  function makeProgress() {
    const bar = h('i');
    const txt = h('span', {}, '0%');
    const wrap = h('div', { class: 'upload-progress', hidden: true }, h('div', { class: 'upload-progress-track' }, bar), txt);
    return {
      el: wrap,
      set(pct, label) {
        wrap.hidden = false;
        bar.style.width = `${Math.min(100, Math.max(0, pct))}%`;
        txt.textContent = label || `${pct}%`;
      },
      hide() { wrap.hidden = true; bar.style.width = '0%'; }
    };
  }

  function renderNewStoryForm() {
    let selectedVideo = null, selectedPoster = null, detectedDur = 60;
    const titleIn = h('input', { name: 'title', required: true, maxlength: 120, placeholder: 'เช่น บ้านร้างท้ายซอย' });
    const summaryIn = h('textarea', { name: 'summary', rows: 3, maxlength: 400, placeholder: 'เล่าเกริ่นสั้นๆ ให้น่าติดตาม… (ไม่ใส่ก็ได้)' });
    const epTitleIn = h('input', { name: 'epTitle', maxlength: 120, value: 'ตอนที่ 1', placeholder: 'ตอนที่ 1' });
    const colorIn = h('input', { type: 'color', value: '#3a1d2e', class: 'color-pick' });
    const videoPreview = h('video', { class: 'upload-video-preview', controls: true, playsinline: true, hidden: true });
    const videoInfo = h('p', { class: 'hint' }, 'รองรับ .mp4, .webm, .mov (สูงสุด 100 MB)');
    const posterPreview = h('img', { class: 'upload-poster-preview', alt: 'ตัวอย่างรูปปก', hidden: true });
    const err = h('p', { class: 'err', role: 'alert' });
    const prog = makeProgress();
    const submitBtn = h('button', { class: 'btn', type: 'submit' }, 'เผยแพร่เรื่องผี');

    const videoIn = h('input', { type: 'file', accept: 'video/mp4,video/webm,video/quicktime', required: true });
    videoIn.onchange = async () => {
      const f = videoIn.files && videoIn.files[0];
      selectedVideo = f || null;
      if (!f) { videoPreview.hidden = true; return; }
      const u = URL.createObjectURL(f);
      previewUrls.push(u);
      videoPreview.src = u;
      videoPreview.hidden = false;
      detectedDur = await readVideoDuration(f);
      videoInfo.textContent = `${f.name} · ${(f.size / 1024 / 1024).toFixed(1)} MB · ยาว ${fmtTime(detectedDur)}`;
    };

    const posterIn = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' });
    posterIn.onchange = () => {
      const f = posterIn.files && posterIn.files[0];
      selectedPoster = f || null;
      if (!f) { posterPreview.hidden = true; return; }
      const u = URL.createObjectURL(f);
      previewUrls.push(u);
      posterPreview.src = u;
      posterPreview.hidden = false;
    };

    const form = h('form', {
      class: 'form upload-card',
      onsubmit: async (ev) => {
        ev.preventDefault();
        err.textContent = '';
        if (!selectedVideo) { err.textContent = 'กรุณาเลือกไฟล์วิดีโอ'; return; }
        submitBtn.disabled = true;
        try {
          let posterFile = null;
          if (selectedPoster) {
            prog.set(10, 'กำลังอัปโหลดรูปปก…');
            const pRes = await uploadBinary('/api/uploads/poster', selectedPoster);
            posterFile = pRes.file;
          }
          prog.set(0, 'กำลังอัปโหลดวิดีโอ 0%');
          const vRes = await uploadBinary('/api/uploads/video', selectedVideo, (pct) => {
            prog.set(pct, pct < 100 ? `กำลังอัปโหลดวิดีโอ ${pct}%` : 'กำลังบันทึกเรื่อง…');
          });
          const created = await api('/stories', {
            method: 'POST',
            body: {
              title: titleIn.value.trim(),
              summary: summaryIn.value.trim(),
              color: colorIn.value,
              poster: posterFile,
              epTitle: epTitleIn.value.trim() || 'ตอนที่ 1',
              videoFile: vRes.file,
              duration: detectedDur
            }
          });
          toast('ลงคลิปเรื่องใหม่เรียบร้อยแล้ว! แสดงบนหน้าฟีดหน้าแรกแล้ว');
          location.hash = '#/';
        } catch (e) {
          prog.hide();
          err.textContent = isOffline(e) ? offlineMsg : e.message;
        } finally {
          submitBtn.disabled = false;
        }
      }
    },
      h('label', {}, 'ชื่อเรื่องผี *', titleIn),
      h('label', {}, 'คำอธิบายสั้นๆ', summaryIn),
      h('div', { class: 'upload-row' },
        h('label', {}, 'ชื่อตอนแรก', epTitleIn),
        h('label', {}, 'สีพื้นหลังการ์ด', colorIn)),
      h('label', {}, 'ไฟล์วิดีโอตอนที่ 1 *', videoIn, videoInfo, videoPreview),
      h('label', {}, 'รูปปกเรื่อง (ไม่ใส่ก็ได้)', posterIn, h('p', { class: 'hint' }, 'รองรับ .jpg, .png, .webp สูงสุด 5 MB'), posterPreview),
      prog.el, err, submitBtn);
    content.replaceChildren(form);
  }

  function renderAddEpisodeForm() {
    if (!manageable.length) {
      content.replaceChildren(h('div', { class: 'empty' }, 'คุณยังไม่มีเรื่องที่สร้างไว้ กดแท็บ "สร้างเรื่องผีใหม่" เพื่อเริ่มลงคลิปแรกได้เลย'));
      return;
    }
    let selectedVideo = null, detectedDur = 60;
    const select = h('select', { class: 'upload-select' },
      ...manageable.map((s) => h('option', { value: String(s.id) }, `${s.title} (${s.episodes} ตอน)`)));
    if (preselectStoryId && manageable.some((s) => String(s.id) === String(preselectStoryId))) {
      select.value = String(preselectStoryId);
    }
    const epTitleIn = h('input', { maxlength: 120 });
    const syncNextTitle = () => {
      const st = manageable.find((s) => String(s.id) === select.value);
      epTitleIn.value = `ตอนที่ ${(st ? st.episodes : 0) + 1}`;
    };
    syncNextTitle();
    select.onchange = syncNextTitle;

    const videoPreview = h('video', { class: 'upload-video-preview', controls: true, playsinline: true, hidden: true });
    const videoInfo = h('p', { class: 'hint' }, 'รองรับ .mp4, .webm, .mov (สูงสุด 100 MB)');
    const err = h('p', { class: 'err', role: 'alert' });
    const prog = makeProgress();
    const submitBtn = h('button', { class: 'btn', type: 'submit' }, '+ เพิ่มตอนนี้');

    const videoIn = h('input', { type: 'file', accept: 'video/mp4,video/webm,video/quicktime', required: true });
    videoIn.onchange = async () => {
      const f = videoIn.files && videoIn.files[0];
      selectedVideo = f || null;
      if (!f) { videoPreview.hidden = true; return; }
      const u = URL.createObjectURL(f);
      previewUrls.push(u);
      videoPreview.src = u;
      videoPreview.hidden = false;
      detectedDur = await readVideoDuration(f);
      videoInfo.textContent = `${f.name} · ${(f.size / 1024 / 1024).toFixed(1)} MB · ยาว ${fmtTime(detectedDur)}`;
    };

    const form = h('form', {
      class: 'form upload-card',
      onsubmit: async (ev) => {
        ev.preventDefault();
        err.textContent = '';
        if (!selectedVideo) { err.textContent = 'กรุณาเลือกไฟล์วิดีโอ'; return; }
        submitBtn.disabled = true;
        try {
          prog.set(0, 'กำลังอัปโหลดวิดีโอ 0%');
          const vRes = await uploadBinary('/api/uploads/video', selectedVideo, (pct) => {
            prog.set(pct, pct < 100 ? `กำลังอัปโหลดวิดีโอ ${pct}%` : 'กำลังบันทึกตอนใหม่…');
          });
          await api(`/stories/${select.value}/episodes`, {
            method: 'POST',
            body: {
              title: epTitleIn.value.trim(),
              videoFile: vRes.file,
              duration: detectedDur
            }
          });
          toast('เพิ่มตอนใหม่เรียบร้อยแล้ว!');
          location.hash = `#/story/${select.value}`;
        } catch (e) {
          prog.hide();
          err.textContent = isOffline(e) ? offlineMsg : e.message;
        } finally {
          submitBtn.disabled = false;
        }
      }
    },
      h('label', {}, 'เลือกเรื่องที่จะเพิ่มตอน', select),
      h('label', {}, 'ชื่อตอน', epTitleIn),
      h('label', {}, 'ไฟล์วิดีโอ *', videoIn, videoInfo, videoPreview),
      prog.el, err, submitBtn);

    const manageList = h('section', { class: 'profile-section' },
      h('div', { class: 'profile-section-heading' },
        h('h2', {}, state.user.is_admin ? 'เรื่องทั้งหมดที่จัดการได้ (แอดมิน)' : 'เรื่องที่คุณลงไว้'),
        h('span', {}, `${manageable.length} เรื่อง`)),
      h('div', { class: 'db-records' }, ...manageable.map((s) => h('article', { class: 'form db-record' },
        h('div', { class: 'db-record-head' },
          h('div', {},
            h('h2', {}, s.title),
            h('p', { class: 'hint' }, `${s.episodes} ตอน${s.author_name ? ` · โดย ${s.author_name}` : ''}`)),
          h('div', { class: 'db-actions' },
            h('a', { class: 'btn alt', href: `#/story/${s.id}` }, 'เปิดดู'),
            h('button', {
              class: 'btn danger',
              type: 'button',
              onclick: async () => {
                if (!confirm(`ต้องการลบเรื่อง "${s.title}" ใช่ไหม?`)) return;
                try {
                  await api(`/stories/${s.id}`, { method: 'DELETE' });
                  toast('ลบเรื่องเรียบร้อยแล้ว');
                  await viewUpload();
                } catch (e) { toast(isOffline(e) ? offlineMsg : e.message); }
              }
            }, 'ลบ')))))));

    content.replaceChildren(form, manageList);
  }

  function setTab(next) {
    tab = next;
    newTabBtn.classList.toggle('active', next === 'new');
    epTabBtn.classList.toggle('active', next === 'episode');
    if (next === 'new') renderNewStoryForm();
    else renderAddEpisodeForm();
  }

  $app.replaceChildren(
    h('section', { class: 'profile-heading' },
      h('p', { class: 'eyebrow' }, state.user.is_admin ? 'สตูดิโอแอดมิน' : 'สตูดิโอครีเอเตอร์'),
      h('h1', {}, 'ลงคลิปเรื่องผี'),
      h('p', { class: 'lead' }, `จะแสดงชื่อบัญชีผู้ลงเป็น: ${who}`)),
    h('div', { class: 'story-tabs upload-tabs', role: 'tablist' }, newTabBtn, epTabBtn),
    content);
  setTab(tab);
}

// ---------- แอนิเมชันเลื่อนลงค่อยๆ หาย เลื่อนขึ้นค่อยๆ โผล่ (ใช้กับทุกหน้า) ----------
const SCROLL_FX_SELECTOR = '#app .hero, #app .card, #app .section, #app .story-tabs, #app .admin-tabs, #app .db-tabs, #app .profile-heading, #app .profile-summary, #app .profile-section-heading, #app .profile-empty, #app .plans-heading, #app .plan-current, #app .plan-card, #app .form, #app .player, #app .eps, #app .pager, #app .story-meta-bar, #app .reader-bar, #app .warn, #app .tip, #app .empty';
let scrollFxRaf = 0;
function updateAllScrollFx() {
  scrollFxRaf = 0;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const vh = window.innerHeight || 800;
  const topEdge = 76;
  document.querySelectorAll(SCROLL_FX_SELECTOR).forEach((el) => {
    el.classList.add('scroll-fx');
    const r = el.getBoundingClientRect();
    if (r.height === 0 && r.width === 0) return;
    let vis = 1;
    let shift = 0;
    let scale = 1;
    if (r.top < topEdge) {
      const span = Math.max(150, Math.min(340, r.height * 0.9));
      const out = Math.min(1, (topEdge - r.top) / span);
      vis = Math.max(0.05, 1 - out * 0.95);
      shift = out * 26;
      scale = 1 - out * 0.045;
    } else if (r.top > vh - 32) {
      const enter = Math.min(1, (r.top - (vh - 32)) / 150);
      vis = Math.max(0.12, 1 - enter * 0.88);
      shift = enter * 24;
      scale = 1 - enter * 0.03;
    }
    el.style.opacity = vis.toFixed(3);
    el.style.setProperty('--scroll-y', `${shift.toFixed(1)}px`);
    el.style.setProperty('--scroll-s', scale.toFixed(4));
  });
}
function scheduleScrollFx() {
  if (!scrollFxRaf) scrollFxRaf = requestAnimationFrame(updateAllScrollFx);
}
window.addEventListener('scroll', scheduleScrollFx, { passive: true });
window.addEventListener('resize', scheduleScrollFx, { passive: true });
if (typeof MutationObserver !== 'undefined' && $app) {
  new MutationObserver(() => scheduleScrollFx()).observe($app, { childList: true, subtree: true });
}

// ---------- เราท์เตอร์ ----------
async function route() {
  setDrawerOpen(false);
  if(paymentPollTimer){clearInterval(paymentPollTimer);paymentPollTimer=null;}
  keyHandler = null;
  if (onLeave) { const leave = onLeave; onLeave = null; leave(); }
  const [, name, arg] = (location.hash || '#/').slice(1).split('/');
  const key = name === 'story' ? 'story' : name === 'upload' ? 'upload' : name === 'profile' || name === 'library' ? 'profile' : name === 'login' || name === 'register' ? 'login' : name === 'admin' ? 'admin' : name === 'plans' ? 'plans' : name==='demo-payment'?'payment':'home';
  renderNav(key);
  if ((name === 'login' || name === 'register') && state.user) { location.hash = '#/'; return; }
  if (name === 'library') { location.hash = '#/profile'; return; }
  if (name === 'admin') await viewAdmin();
  else if (name === 'plans') await viewPlans();
  else if (name === 'upload') await viewUpload(/^\d+$/.test(arg || '') ? arg : null);
  else if (name === 'story' && /^\d+$/.test(arg || '')) await viewStory(arg);
  else if (name === 'profile') await viewProfile();
  else if (name === 'demo-payment' && /^[a-f0-9]{48}$/.test(arg||'')) await viewDemoPayment(arg);
  else if (name === 'login') viewAuth('login');
  else if (name === 'register') viewAuth('register');
  else await viewHome();
  window.scrollTo(0, 0);
  scheduleScrollFx();
}
window.addEventListener('hashchange', route);
(async () => { await loadSession(); route(); })();

if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
