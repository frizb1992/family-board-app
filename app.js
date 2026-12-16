/*
 * app.js — the Family Board parents' app (Part B).
 *
 * How it works, in short:
 *   - The first time, you open your setup link (Family Board > Show my links in the sheet).
 *     The part after "#setup=" holds the web app address, your parent token and your name.
 *     It's read here, saved on this phone, and wiped from the address bar. It never goes to GitHub.
 *   - After that, the app asks the web app for everything ("parent_load") when it opens,
 *     every minute while it's on screen, and after every change.
 *   - Every request is a POST with the token inside the body, sent as text/plain
 *     (the same way the board talks to the web app).
 *   - Text from the sheet is only ever shown with textContent, so nothing typed into
 *     a list can run as code here.
 *
 * Sections: 1. Settings  2. Helpers  3. Setup link  4. Talking to the web app
 *           5. The tabs (Add, Lists, Kids, Stats, Music)  6. Pop-ups  7. Start
 */
(function () {
  'use strict';

  // =====================================================================
  // 1. Settings you can change
  // =====================================================================

  const APP_VERSION = '1.3 (Dec 2026)';

  // Only a Google Apps Script web app address is accepted from a setup link.
  const API_PATTERN = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;

  // How often the app asks for new data while it's on screen.
  const REFRESH_SECONDS = 60;

  // Most items "add several" takes at once (the web app checks this too).
  const MAX_BULK = 40;

  // Shopping categories: color and picture. A category not listed here uses "other".
  const CATEGORY_LOOK = {
    produce: ['#3BB273', '🥦'], dairy: ['#3A86FF', '🥛'], meat: ['#EF476F', '🍗'], shelf: ['#FF9F1C', '🥫'],
    frozen: ['#4CC9F0', '🧊'], bakery: ['#C97C3D', '🍞'], other: ['#8D6CFF', '🛒']
  };

  // Sticky note colors (the same names the board uses).
  const NOTE_LOOK = { yellow: '#FFE680', pink: '#FFC2DD', blue: '#BFE3FF', green: '#C9F2C7', purple: '#E2D1FF', orange: '#FFD3A8' };

  // Icons to pick from for kid tasks and routines.
  const TASK_ICONS = ['⭐', '🏫', '🚌', '🛏️', '🪥', '👕', '🎒', '✏️', '📚', '🍽️', '🧹', '🧺', '🐟', '🐶', '🚿', '🎵', '🌙', '🗑️'];

  // The tabs along the bottom: label and color.
  const TABS = [
    { id: 'add', label: 'Add', color: '#FF4F8B', icon: 'plus' },
    { id: 'cal', label: 'Calendar', color: '#3B5BDB', icon: 'calendar' },
    { id: 'lists', label: 'Lists', color: '#14B8A6', icon: 'list' },
    { id: 'kids', label: 'Kids', color: '#9B5DE5', icon: 'star' },
    { id: 'stats', label: 'Stats', color: '#4C6FFF', icon: 'chart' },
    { id: 'music', label: 'Music', color: '#FF8A00', icon: 'music' }
  ];

  // What this phone remembers (only on this phone).
  const STORE = {
    setup: 'fbapp_setup', data: 'fbapp_data', stats: 'fbapp_stats', tab: 'fbapp_tab', kid: 'fbapp_kid', noInstall: 'fbapp_no_install'
  };


  // =====================================================================
  // 2. Small helpers
  // =====================================================================

  const $ = id => document.getElementById(id);

  /**
   * Builds an element. Text always goes in as text (never as HTML).
   * h('button', { class: 'x', onclick: fn, 'aria-label': 'Remove' }, [child, 'text'])
   */
  function h(tag, props, children) {
    const el = document.createElement(tag);
    Object.keys(props || {}).forEach(k => {
      const v = props[k];
      if (v === undefined || v === null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    (children || []).forEach(c => {
      if (c === null || c === undefined || c === false) return;
      el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return el;
  }

  // Line icons. These are fixed pictures written here, never data.
  const ICONS = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
    star: '<path d="M12 3.2l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17.2l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
    chart: '<path d="M4 20h16M7 16v-5M12 16V7M17 16v-8"/>',
    music: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21z"/><circle cx="12" cy="10" r="2.3"/>',
    swap: '<path d="M5 8h13l-3.5-3.5M19 16H6l3.5 3.5"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>'
  };
  function icon(name) {
    const t = document.createElement('template');
    t.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[name] + '</svg>';
    return t.content.firstChild;
  }

  /** A color from the sheet, only if it's a plain color code like #9B5DE5. */
  function cleanColor(value, fallback) {
    const c = String(value || '').trim();
    return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c) ? c : fallback;
  }
  /** Dark or white text, whichever reads better on a color. */
  function textOn(hex) {
    let c = hex.replace('#', '');
    if (c.length === 3) c = c.split('').map(x => x + x).join('');
    const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const L = 0.2126 * lin(parseInt(c.slice(0, 2), 16)) + 0.7152 * lin(parseInt(c.slice(2, 4), 16)) + 0.0722 * lin(parseInt(c.slice(4, 6), 16));
    return (1.05 / (L + 0.05)) >= ((L + 0.05) / (0.12 + 0.05)) ? '#FFFFFF' : '#2B2340';
  }
  function colorVars(c) { return '--c:' + c + ';--on:' + textOn(c); }
  function kidColor(k) { return cleanColor(k && k.color, '#8D6CFF'); }

  // Dates are text like '2026-12-15', the same as in the sheet.
  const DAYNAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function keyDate(k) { const p = k.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2])); }
  function addDays(k, n) { const d = keyDate(k); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function niceDate(k) { const d = keyDate(k); return DAYNAMES[d.getUTCDay()] + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate(); }
  function dayLabel(k) {
    const today = state.data ? state.data.today : '';
    if (k === today) return 'Today';
    if (k === addDays(today, 1)) return 'Tomorrow';
    return niceDate(k);
  }
  const clockFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Phoenix', hour: 'numeric', minute: '2-digit' });
  function clock(ms) { return clockFmt.format(new Date(ms)); }
  // Today's date and the time right now in Arizona, whatever time zone the phone is set to.
  const azFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Phoenix', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  function azNow() {
    const p = {};
    azFmt.formatToParts(new Date()).forEach(x => { p[x.type] = x.value; });
    return { date: p.year + '-' + p.month + '-' + p.day, hm: p.hour + ':' + p.minute };
  }
  const LONG_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function longDate(k) { const d = keyDate(k); return LONG_DAYS[d.getUTCDay()] + ', ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate(); }

  // Everyone's color from Config: Dad, Mom, the kids, and Family for events with no name.
  function people() { return (state.data && state.data.people) || []; }
  function personColor(name) {
    const p = people().find(x => x.name.toLowerCase() === String(name || '').toLowerCase());
    return cleanColor(p && p.color, '#8D6CFF');
  }
  function familyColor() { return cleanColor((people().find(x => x.kind === 'family') || {}).color, '#43AA8B'); }
  const TODO_COLOR = '#E8890C';
  /** Whose to-do it is: a parent's name as Config spells it, or '' for either of you. */
  function todoFor(r) {
    const f = String(r['for'] || '').trim().toLowerCase();
    const p = (state.data.parents || []).find(x => x.name.toLowerCase() === f);
    return p ? p.name : '';
  }

  function daysLabel(days) {
    const d = String(days || '').trim().toLowerCase();
    if (!d || d === 'all' || d === 'daily' || d === 'every day') return 'Every day';
    if (d === 'weekdays') return 'Weekdays';
    if (d === 'weekends') return 'Weekends';
    return String(days);
  }

  /**
   * Splits typed text into separate items: one per line, and for shopping and
   * to-do, at commas too. Bullets and numbers from a pasted list are dropped.
   */
  function splitItems(text, commas) {
    return String(text || '')
      .split(commas ? /[\n,;]+/ : /\n+/)
      .map(s => s.replace(/\s+/g, ' ').trim().replace(/^([-*•·]|\d+[.)])\s+/, '').trim())
      .filter(Boolean);
  }

  function saveLocal(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* full or blocked: fine */ } }
  function readLocal(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; } }
  /** '15:30' -> '3:30 PM' */
  function hm12(hm) {
    const p = String(hm || '').split(':').map(Number);
    if (p.length < 2 || isNaN(p[0])) return '';
    return ((p[0] + 11) % 12 + 1) + ':' + String(p[1]).padStart(2, '0') + (p[0] < 12 ? ' AM' : ' PM');
  }
  /** Tags for a task or routine with a timer or a reminder time. */
  function timingTags(t) {
    return [
      Number(t.minutes) > 0 ? h('span', { class: 'tag cool', text: t.minutes + ' min timer' }) : null,
      t.at ? h('span', { class: 'tag cool', text: 'Reminder ' + hm12(t.at) }) : null
    ];
  }
  /** Blank, or a whole number of minutes from 1 to 180. Says what's wrong if not. */
  function timingOk(obj) {
    const m = String(obj.minutes || '').trim();
    if (m && !(/^\d+$/.test(m) && Number(m) >= 1 && Number(m) <= 180)) { toast('A timer can be 1 to 180 minutes, or leave it blank.', { bad: true }); return false; }
    return true;
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }


  // =====================================================================
  // 3. What the app is showing, and the setup link
  // =====================================================================

  const state = {
    setup: null,           // { u: web app address, t: parent token, w: 'Dad' or 'Mom' }
    data: null,            // the last answer to parent_load
    stats: null,           // the last answer to stats
    tab: 'add',
    kid: '',
    listTab: 'shopping',
    text: '',              // the Add tab's text box
    addWhen: 'tomorrow',   // kid tasks from the Add tab: today or tomorrow
    noteColor: 'yellow',
    kidText: '', kidWhen: 'today', kidIcon: '⭐',
    kidTiming: { minutes: '', at: '' },   // timer and reminder time for tasks added on the Kids tab
    routine: { open: false, task: '', icon: '⭐', days: 'all', some: [], today: true, minutes: '', at: '' },
    routineEdit: null,     // { key, minutes, at } while a routine's timer and time are being changed
    statsRange: 'week', statsView: 'chart', statsPick: -1,
    offline: false, problem: '', loading: false, statsLoading: false, lastOk: 0, busy: false,
    installEvent: null, setupError: ''
  };

  /** Reads a setup link (#setup=...) if the page was opened with one. */
  function readSetupLink() {
    const m = location.hash.match(/^#setup=([A-Za-z0-9_\-=]+)$/);
    if (!location.hash) return;
    history.replaceState(null, '', location.pathname + location.search);   // the token leaves the address bar
    if (!m) { state.setupError = 'That link isn\'t a setup link.'; return; }
    try {
      const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
      const bytes = Uint8Array.from(atob(b64 + '==='.slice((b64.length + 3) % 4)), ch => ch.charCodeAt(0));
      const s = JSON.parse(new TextDecoder().decode(bytes));
      const u = String(s.u || ''), t = String(s.t || ''), w = String(s.w || '').replace(/\s+/g, ' ').trim().slice(0, 40);
      if (!API_PATTERN.test(u) || !/^[\w-]{32,128}$/.test(t)) throw new Error('bad link');
      const changed = !state.setup || state.setup.t !== t || state.setup.u !== u;
      state.setup = { u: u, t: t, w: w };
      saveLocal(STORE.setup, state.setup);
      if (changed) { state.data = null; state.stats = null; saveLocal(STORE.data, null); saveLocal(STORE.stats, null); }
      state.justSetUp = true;
    } catch (e) {
      state.setupError = 'That setup link didn\'t work. Copy it again from Show my links.';
    }
  }


  // =====================================================================
  // 4. Talking to the web app
  // =====================================================================

  /** Sends one request. The token goes inside the body, never in the address. */
  async function api(body) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 30000);
    try {
      const r = await fetch(state.setup.u, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(Object.assign({ t: state.setup.t }, body)),
        signal: ac.signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer'
      });
      return await r.json();
    } finally {
      clearTimeout(timer);
    }
  }

  function setData(d) {
    state.data = d;
    state.lastOk = Date.now();
    state.offline = false;
    state.problem = '';
    saveLocal(STORE.data, { data: d, at: state.lastOk });
    const kids = d.kids || [];
    if (!kids.some(k => k.name === state.kid)) state.kid = kids.length ? kids[0].name : '';
  }

  function notAllowed(j) {
    return j && j.error === 'Not allowed.';
  }
  const NOT_ALLOWED_TEXT = 'This phone\'s link doesn\'t work anymore. Open your new link from Family Board > Show my links in the sheet.';

  /** Asks for everything the app shows. If it fails, the last data stays on screen. */
  async function load() {
    if (!state.setup || state.loading) return;
    state.loading = true;
    paintTop();
    try {
      const j = await api({ action: 'parent_load' });
      if (j && j.ok) setData(j);
      else state.problem = notAllowed(j) ? NOT_ALLOWED_TEXT : ((j && j.error) || 'Something went wrong.');
    } catch (e) {
      state.offline = true;
    }
    state.loading = false;
    paintTop();
    render();
    if (state.tab === 'stats') loadStats();
  }

  async function loadStats() {
    if (!state.setup || state.statsLoading) return;
    state.statsLoading = true;
    try {
      const j = await api({ action: 'stats' });
      if (j && j.ok) { state.stats = j; saveLocal(STORE.stats, j); }
    } catch (e) { /* the last stats stay */ }
    state.statsLoading = false;
    if (state.tab === 'stats') render();
  }

  /**
   * Sends a change. The answer comes back with fresh data, so the screen updates at once.
   * Returns the answer, or null if it didn't work (a message is shown).
   */
  async function change(body) {
    state.busy = true;
    paintBusy();
    try {
      const j = await api(Object.assign({ fresh: true }, body));
      if (!j || !j.ok) {
        if (notAllowed(j)) state.problem = NOT_ALLOWED_TEXT;
        toast((j && j.error) || 'That didn\'t save. Try again.', { bad: true });
        return null;
      }
      if (j.data) setData(j.data);
      return j;
    } catch (e) {
      state.offline = true;
      toast('No connection. Try again when you have signal.', { bad: true });
      return null;
    } finally {
      state.busy = false;
      paintTop();
      render();
    }
  }

  /** Checks something off (or back on) right away, then saves it. Goes back if saving fails. */
  async function toggle(tab, row) {
    const before = row.done;
    row.done = !before;
    render();
    try {
      const j = await api({ action: 'toggle', tab: tab, id: row.id, done: row.done });
      if (!j || !j.ok) throw new Error((j && j.error) || 'That didn\'t save.');
    } catch (e) {
      row.done = before;
      render();
      toast(e.message && e.message !== 'Failed to fetch' ? e.message : 'No connection. Try again when you have signal.', { bad: true });
    }
  }


  // =====================================================================
  // 5. The screens
  // =====================================================================

  /** Draws the current tab. Waits if you're typing, so the text box doesn't jump. */
  let renderLater = false;
  function render() {
    const active = document.activeElement;
    if (active && $('main').contains(active) && /^(TEXTAREA|INPUT)$/.test(active.tagName) && active.type !== 'checkbox') {
      renderLater = true;
      return;
    }
    renderLater = false;
    const main = $('main');
    if (!state.setup) {
      $('top').classList.add('hidden');
      $('nav').classList.add('hidden');
      main.replaceChildren(setupScreen());
      return;
    }
    $('top').classList.remove('hidden');
    $('nav').classList.remove('hidden');
    paintNav();
    const parts = [];
    if (state.problem) parts.push(h('div', { class: 'card problem' }, [h('b', { text: state.problem })]));
    if (!state.data) {
      parts.push(h('div', { class: 'card empty', text: state.offline ? 'Can\'t reach the board yet. Check your signal, then tap refresh.' : 'Loading…' }));
    } else {
      const screens = { add: addScreen, cal: calScreen, lists: listsScreen, kids: kidsScreen, stats: statsScreen, music: musicScreen };
      parts.push.apply(parts, screens[state.tab]());
    }
    main.replaceChildren.apply(main, parts);
  }
  // When you leave a text box, catch up on any redraw that waited. If you left it by tapping
  // a button, that button's own action redraws, so nothing gets swapped out under your finger.
  document.addEventListener('focusout', e => {
    if (e.relatedTarget && $('main').contains(e.relatedTarget)) return;
    setTimeout(() => { if (renderLater) render(); }, 50);
  });

  function paintTop() {
    $('who').textContent = state.setup && state.setup.w ? state.setup.w : '';
    $('who').classList.toggle('hidden', !(state.setup && state.setup.w));
    const st = $('status');
    st.classList.toggle('hidden', !state.offline);
    st.classList.toggle('off', state.offline);
    st.textContent = state.offline ? 'Offline' + (state.lastOk ? ' · ' + clock(state.lastOk) : '') : '';
    $('refresh').classList.toggle('spin', state.loading);
  }
  function paintBusy() {
    document.querySelectorAll('[data-busy]').forEach(b => { b.disabled = state.busy; });
  }

  function paintNav() {
    const pending = state.data ? (state.data.pending || []).filter(p => String(p.status).toLowerCase() === 'pending').length : 0;
    $('navInner').replaceChildren.apply($('navInner'), TABS.map(t => h('button', {
      class: 'navbtn', style: colorVars(t.color), 'aria-current': state.tab === t.id ? 'page' : null,
      onclick: () => goTab(t.id)
    }, [h('span', { class: 'ic' }, [icon(t.icon)]), t.label, t.id === 'music' && pending ? h('span', { class: 'badge', text: String(pending), 'aria-label': pending + ' waiting' }) : null])));
  }

  function goTab(id) {
    state.tab = id;
    saveLocal(STORE.tab, id);
    render();
    window.scrollTo(0, 0);
    if (id === 'stats' && (!state.stats || state.stats.today !== (state.data && state.data.today) || Date.now() - (state.statsAt || 0) > 120000)) {
      state.statsAt = Date.now();
      loadStats();
    }
  }

  // ----- Setup screen (no link yet) -----

  function setupScreen() {
    return h('div', { class: 'setup' }, [
      h('img', { class: 'logo', src: 'icon-192.png', alt: '' }),
      h('h1', { text: 'Family Board' }),
      state.setupError ? h('p', { style: 'color:var(--bad)', text: state.setupError }) : null,
      h('p', { text: 'This app is for Mom and Dad. It needs your own setup link first.' }),
      h('ol', { class: 'steps card' }, [
        h('li', { text: 'Open the Family Board sheet on your computer.' }),
        h('li', { text: 'Click Family Board > Show my links.' }),
        h('li', { text: 'Send your own app link to this phone, and open it in Chrome.' })
      ]),
      h('p', { text: 'The link sets up this phone. Then Chrome offers to install the app.' })
    ]);
  }

  // ----- Add tab -----

  function addScreen() {
    const d = state.data;
    const who = state.setup.w;
    const textBox = h('textarea', {
      id: 'text', rows: '2', placeholder: 'Milk, eggs… or a task', 'aria-label': 'What to add', enterkeyhint: 'enter',
      value: state.text,
      oninput: e => { state.text = e.target.value; grow(e.target); paintHint(); }
    });
    setTimeout(() => grow(textBox), 0);

    const cats = (d.categories && d.categories.length ? d.categories : ['other']);
    const parts = [
      installCard(),
      h('div', { class: 'entry' }, [textBox, h('div', { class: 'hint', id: 'hint' })]),
      h('div', { class: 'wide-grid' }, [
      h('section', { class: 'card' }, [
        h('h2', {}, ['Shopping']),
        h('div', { class: 'grid' }, cats.map(c => {
          const look = CATEGORY_LOOK[c.toLowerCase()] || CATEGORY_LOOK.other;
          return choice(c, look[0], () => addItems('Shopping', { category: c }, c), true);
        }))
      ]),
      h('section', { class: 'card' }, [
        h('h2', {}, ['Lists']),
        h('div', { class: 'grid' }, (d.parents || []).map(p =>
          choice(p.name + '\'s to-do', personColor(p.name), () => addItems('Todo', { 'for': p.name }, p.name + '\'s to-do list')))
          .concat([
            choice('Shared to-do', TODO_COLOR, () => addItems('Todo', { 'for': '' }, 'the shared to-do list')),
            choice('Note', NOTE_LOOK[state.noteColor] || NOTE_LOOK.yellow, addNote)
          ])),
        h('div', { class: 'dots', role: 'group', 'aria-label': 'Note color' }, Object.keys(NOTE_LOOK).map(c => h('button', {
          class: 'colordot', style: '--c:' + NOTE_LOOK[c], 'aria-label': c + ' note', 'aria-pressed': String(state.noteColor === c),
          onclick: () => { state.noteColor = c; render(); }
        })))
      ]),
      h('section', { class: 'card' }, [
        h('h2', {}, ['For the kids', whenSwitch('addWhen')]),
        h('div', { class: 'grid' }, (d.kids || []).map(k =>
          choice(k.name, kidColor(k), () => addItems('Daily', { kid: k.name, date: state.addWhen }, k.name + '\'s list for ' + state.addWhen)))),
        h('p', { class: 'lead', text: who ? 'Shopping and to-dos say "added by ' + who + '".' : '' })
      ])
      ])
    ];
    setTimeout(paintHint, 0);
    return parts;
  }

  /** A plain button with a small color dot, used on the Add tab. */
  function choice(label, color, onclick, cap) {
    return h('button', { class: 'choice' + (cap ? ' cap' : ''), style: colorVars(color), 'data-busy': '', disabled: state.busy, onclick: onclick },
      [h('span', { class: 'dot' }), label]);
  }

  // Wide enough for side-by-side cards: the Fold opened up, or a tablet.
  const WIDE = window.matchMedia('(min-width: 720px)');
  function isWide() { return WIDE.matches; }

  function grow(el) { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight + 6, 260) + 'px'; }

  function paintHint() {
    const el = $('hint');
    if (!el) return;
    const n = splitItems(state.text, true).length;
    const lines = splitItems(state.text, false).length;
    if (n > 1) el.textContent = n + ' items for shopping or to-do' + (lines > 1 ? ' · ' + lines + ' tasks for a kid (one per line)' : ' · for a kid, put each task on its own line');
    else el.textContent = 'Several at once? One per line. Shopping and to-do also split at commas.';
  }

  function whenSwitch(key) {
    return h('span', { class: 'seg', role: 'group', 'aria-label': 'Which day' }, ['today', 'tomorrow'].map(w => h('button', {
      'aria-pressed': String(state[key] === w), text: w === 'today' ? 'Today' : 'Tomorrow',
      onclick: () => { state[key] = w; render(); }
    })));
  }

  /** Shopping, to-do or kid tasks from the Add tab's text box. Several at once is fine. */
  async function addItems(tab, extra, where) {
    const items = splitItems(state.text, tab !== 'Daily');
    if (!items.length) { toast('Type something first.'); focusText(); return; }
    if (items.length > MAX_BULK) { toast('That\'s more than ' + MAX_BULK + ' at once. Add them in two goes.', { bad: true }); return; }
    const body = Object.assign({ action: 'add_many', tab: tab, items: items, added_by: state.setup.w }, extra);
    const j = await change(body);
    if (!j) return;
    state.text = '';
    render();
    const skipped = j.skipped || [];
    let msg = j.added ? 'Added ' + (j.added === 1 ? '"' + items.filter(i => skipped.indexOf(i) === -1)[0] + '"' : j.added + ' items') + ' to ' + where + '.' : '';
    if (skipped.length) msg += ' ' + (skipped.length === 1 ? '"' + skipped[0] + '" was' : skipped.length + ' were') + ' already there.';
    toast(msg.trim(), j.added ? { action: 'Undo', fn: () => change({ action: 'remove_many', tab: tab, ids: j.ids }).then(r => r && toast('Taken back off.')) } : {});
  }

  async function addNote() {
    const text = String(state.text || '').trim();
    if (!text) { toast('Type the note first.'); focusText(); return; }
    const j = await change({ action: 'add', tab: 'Notes', text: text, color: state.noteColor });
    if (!j) return;
    state.text = '';
    render();
    toast('Note added.', { action: 'Undo', fn: () => change({ action: 'remove_many', tab: 'Notes', ids: [j.row.id] }) });
  }

  function focusText() { const t = $('text'); if (t) t.focus(); }

  /** "Install the app" card, until it's installed or you say not now. */
  function installCard() {
    const standalone = window.matchMedia('(display-mode: standalone)').matches;
    if (standalone || readLocal(STORE.noInstall)) return null;
    return h('section', { class: 'card', style: '--c:#FF4F8B' }, [
      h('h2', {}, [state.justSetUp ? 'This phone is set up' : 'Install the app']),
      h('p', { class: 'lead', text: state.installEvent
        ? 'Put Family Board on your home screen. It opens full screen, like any app.'
        : 'In Chrome, tap the ⋮ menu, then "Install app" (or "Add to Home screen").' }),
      h('div', { class: 'row-top' }, [
        state.installEvent ? h('button', { class: 'main-btn', text: 'Install', onclick: install }) : null,
        h('button', { class: 'soft-btn', text: 'Not now', onclick: () => { saveLocal(STORE.noInstall, true); render(); } })
      ])
    ]);
  }
  async function install() {
    const e = state.installEvent;
    if (!e) return;
    state.installEvent = null;
    e.prompt();
    try { await e.userChoice; } catch (err) { /* closed */ }
    render();
  }

  // ----- Lists tab -----

  function listsScreen() {
    const d = state.data;
    const counts = {
      shopping: (d.shopping || []).filter(r => !r.done).length,
      todo: (d.todo || []).filter(r => !r.done).length,
      notes: (d.notes || []).length
    };
    const tabs = h('div', { class: 'seg full', role: 'group', 'aria-label': 'Which list' }, [['shopping', 'Shopping'], ['todo', 'To-do'], ['notes', 'Notes']].map(x => h('button', {
      'aria-pressed': String(state.listTab === x[0]), text: x[1] + (counts[x[0]] ? ' ' + counts[x[0]] : ''),
      onclick: () => { state.listTab = x[0]; render(); }
    })));
    if (isWide()) {
      const card = (title, n, body) => h('section', { class: 'card' }, [h('h2', {}, [title, h('span', { class: 'sub', text: n ? n + ' left' : '' })])].concat(body));
      return [h('div', { class: 'wide-grid three' }, [
        card('Shopping', counts.shopping, shoppingList()),
        card('To-do', counts.todo, todoList()),
        card('Notes', 0, notesList())
      ])];
    }
    const body = state.listTab === 'shopping' ? shoppingList() : state.listTab === 'todo' ? todoList() : notesList();
    return [h('div', { class: 'card' }, [tabs].concat(body))];
  }

  function shoppingList() {
    const rows = state.data.shopping || [];
    if (!rows.length) return [h('div', { class: 'empty', text: 'The shopping list is empty.' })];
    const order = (state.data.categories || []).map(c => c.toLowerCase());
    const groups = {};
    rows.forEach(r => { const c = String(r.category || '').toLowerCase() || 'other'; (groups[c] = groups[c] || []).push(r); });
    const names = Object.keys(groups).sort((a, b) => rank(order, a) - rank(order, b));
    const out = [];
    names.forEach(c => {
      const look = CATEGORY_LOOK[c] || CATEGORY_LOOK.other;
      out.push(h('div', { class: 'group cap', style: colorVars(look[0]) }, [h('span', { class: 'dot' }), c]));
      sortDoneLast(groups[c]).forEach(r => out.push(itemRow('Shopping', r, look[0])));
    });
    out.push(clearButton('Shopping', rows));
    return out;
  }
  function rank(order, c) { const i = order.indexOf(c); return i === -1 ? (c === 'other' ? 999 : 500) : i; }
  function sortDoneLast(rows) { return rows.slice().sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0)); }

  /**
   * To-dos in groups: yours first, then the other parent's, then "Shared" (either of you can do it).
   * Each parent's group shows even when it's empty, so it's always clear whose is whose.
   */
  function todoList() {
    const rows = state.data.todo || [];
    const me = String(state.setup.w || '').toLowerCase();
    const parents = (state.data.parents || []).slice().sort((a, b) => (b.name.toLowerCase() === me) - (a.name.toLowerCase() === me));
    const groups = parents.map(p => ({ name: p.name, label: p.name.toLowerCase() === me ? p.name + ' (you)' : p.name, color: personColor(p.name), rows: [] }));
    const either = { name: '', label: 'Shared', color: TODO_COLOR, rows: [] };
    rows.forEach(r => { (groups.find(g => g.name === todoFor(r)) || either).rows.push(r); });
    if (either.rows.length || !groups.length) groups.push(either);
    const out = [];
    groups.forEach(g => {
      const left = g.rows.filter(r => !r.done).length;
      out.push(h('div', { class: 'group', style: colorVars(g.color) }, [h('span', { class: 'dot' }), g.label, h('span', { class: 'gcount', text: left ? left + ' to do' : '' })]));
      if (!g.rows.length) out.push(h('div', { class: 'empty small', text: 'Nothing for ' + g.name + '.' }));
      sortDoneLast(g.rows).forEach(r => out.push(itemRow('Todo', r, g.color)));
    });
    out.push(clearButton('Todo', rows));
    return out;
  }

  function itemRow(tab, r, color) {
    const meta = [];
    if (tab === 'Todo') {
      if (r.added_by && r.added_by !== todoFor(r)) meta.push(h('span', { text: 'Added by ' + r.added_by }));
      const next = nextTodoFor(r);
      if (next !== null) meta.push(h('button', {
        class: 'give', 'aria-label': next ? 'Give "' + r.item + '" to ' + next : 'Make "' + r.item + '" shared', onclick: () => assignTodo(r, next)
      }, [icon('swap'), next ? 'Give to ' + next : 'Make shared']));
    } else if (r.added_by) {
      meta.push(h('span', { text: r.added_by }));
    }
    return h('div', { class: 'row' + (r.done ? ' done' : ''), style: colorVars(color) }, [
      h('button', { class: 'tick', 'aria-label': (r.done ? 'Uncheck ' : 'Check off ') + r.item, onclick: () => toggle(tab, r) }, [h('span', { class: 'box' }, [icon('check')])]),
      h('div', { class: 'label' }, [h('span', { class: 'text', text: r.item }), meta.length ? h('div', { class: 'meta' }, meta) : null]),
      h('button', { class: 'x', 'aria-label': 'Remove ' + r.item, onclick: () => removeItem(tab, r) }, [icon('x')])
    ]);
  }

  /** Who a to-do goes to next when you tap its arrow: Dad, then Mom, then shared, and around again. */
  function nextTodoFor(r) {
    const order = (state.data.parents || []).map(p => p.name).concat(['']);
    if (order.length < 2) return null;
    return order[(order.indexOf(todoFor(r)) + 1) % order.length];
  }

  async function assignTodo(r, forWho) {
    const before = todoFor(r);
    const j = await change({ action: 'todo_assign', id: r.id, 'for': forWho });
    if (!j) return;
    toast('"' + r.item + '" is ' + (forWho ? forWho + '\'s now.' : 'shared now.'),
      { action: 'Undo', fn: () => change({ action: 'todo_assign', id: r.id, 'for': before }) });
  }

  async function removeItem(tab, r) {
    const j = await change({ action: 'remove_many', tab: tab, ids: [r.id] });
    if (!j) return;
    toast('Removed "' + r.item + '".', { action: 'Undo', fn: () => change(tab === 'Shopping'
      ? { action: 'add_many', tab: tab, items: [r.item], category: r.category, added_by: r.added_by }
      : { action: 'add_many', tab: tab, items: [r.item], added_by: r.added_by, 'for': todoFor(r) }) });
  }

  function clearButton(tab, rows) {
    const n = rows.filter(r => r.done).length;
    if (!n) return null;
    return h('button', { class: 'dashed', text: 'Clear ' + plural(n, 'checked item'), onclick: () => ask(
      'Clear ' + plural(n, 'checked item') + '?', 'They come off the board too.', 'Clear', () => change({ action: 'clear_done', tab: tab }), true) });
  }

  function notesList() {
    const rows = state.data.notes || [];
    if (!rows.length) return [h('div', { class: 'empty', text: 'No notes on the board.' })];
    return rows.map(r => h('div', { class: 'row' }, [
      h('span', { class: 'swatch', style: 'background:' + (NOTE_LOOK[String(r.color).toLowerCase()] || NOTE_LOOK.yellow) }),
      h('div', { class: 'label' }, [h('span', { text: r.text })]),
      h('button', { class: 'x', 'aria-label': 'Remove note', onclick: async () => {
        const j = await change({ action: 'remove_many', tab: 'Notes', ids: [r.id] });
        if (j) toast('Note removed.', { action: 'Undo', fn: () => change({ action: 'add', tab: 'Notes', text: r.text, color: r.color }) });
      } }, [icon('x')])
    ]));
  }

  // ----- Calendar tab -----
  // Times come from the web app already in Arizona time ('2026-12-15T16:00'), so
  // the app only reads the numbers. It never turns them into a Date, which is
  // what can shift a time by 7 hours on a phone set to another time zone.

  const CAL_LINK = /^https:\/\/calendar\.google\.com\//;

  function calScreen() {
    const d = state.data;
    if (!Array.isArray(d.events)) {
      return [h('div', { class: 'card empty', text: 'The calendar shows here once the Apps Script update is in (Deploy > New version).' })];
    }
    const now = azNow();
    const count = Number(d.calendar_days) || 8;
    const days = [];
    for (let i = 0; i < count; i++) {
      const k = addDays(d.today, i);
      if (k >= now.date) days.push(k);     // an old copy from yesterday starts at today
    }
    setTimeout(() => {
      const top = $('top');
      if (top) document.documentElement.style.setProperty('--toph', top.offsetHeight + 'px');
    }, 0);

    const chips = h('div', { class: 'daychips', role: 'group', 'aria-label': 'Jump to a day' }, days.map(k => {
      const n = calDay(k, d).length;
      return h('button', { class: 'daychip', 'aria-label': dayTitle(k, now) + (n ? ', ' + plural(n, 'event') : ', nothing planned'), onclick: () => {
        const el = $('day-' + k);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } }, [h('span', { class: 'dname', text: k === now.date ? 'Today' : DAYNAMES[keyDate(k).getUTCDay()] }), h('span', { class: 'dnum', text: String(keyDate(k).getUTCDate()) }), h('span', { class: 'dcount', text: n ? String(n) : '' })]);
    }));

    const parts = [chips];
    if (d.calendar_note) parts.push(h('div', { class: 'card problem' }, [h('b', { text: d.calendar_note })]));
    parts.push(h('div', { class: 'wide-grid cal' }, days.map(k => dayCard(k, d, now))));
    return parts;
  }

  function dayTitle(k, now) { return k === now.date ? 'Today' : k === addDays(now.date, 1) ? 'Tomorrow' : LONG_DAYS[keyDate(k).getUTCDay()]; }

  /** A day's events: all-day ones (and ones that last the whole day) first, then by start time. */
  function calDay(k, d) {
    return (d.events || [])
      .filter(e => e.start_date <= k && e.end_date >= k)
      .map(e => ({ e: e, whole: e.all_day || (e.start_date < k && e.end_date > k) }))
      .sort((a, b) => (b.whole - a.whole) || (dayStart(a.e, k) < dayStart(b.e, k) ? -1 : dayStart(a.e, k) > dayStart(b.e, k) ? 1 : 0));
  }
  function dayStart(e, k) { return e.all_day || e.start_date < k ? '00:00' : String(e.start).slice(11, 16); }

  function dayCard(k, d, now) {
    const list = calDay(k, d);
    const p = k.split('-');
    const dayLink = 'https://calendar.google.com/calendar/r/day/' + Number(p[0]) + '/' + Number(p[1]) + '/' + Number(p[2]);
    const dinner = d.dinners && d.dinners[k];
    return h('section', { class: 'card day', id: 'day-' + k }, [
      h('h2', {}, [dayTitle(k, now), h('span', { class: 'sub', text: k === now.date || k === addDays(now.date, 1) ? longDate(k) : MONTHS[keyDate(k).getUTCMonth()] + ' ' + keyDate(k).getUTCDate() }),
        h('a', { class: 'daylink', href: dayLink, target: '_blank', rel: 'noopener', 'aria-label': 'Open ' + longDate(k) + ' in Google Calendar', text: 'Open' })]),
      dinner ? h('div', { class: 'dinner' }, [h('span', { class: 'tag' }, ['Dinner']), h('span', { text: dinner })]) : null,
      list.length ? h('div', { class: 'evs' }, list.map(x => eventRow(x.e, k, x.whole, now))) : h('div', { class: 'empty small', text: 'Nothing planned.' })
    ]);
  }

  function eventRow(e, k, whole, now) {
    const who = (e.who || []).filter(Boolean);
    const colors = who.length ? who.map(personColor) : [familyColor()];
    const startHM = String(e.start || '').slice(11, 16), endHM = String(e.end || '').slice(11, 16);
    let when;
    if (whole) when = [h('b', { text: 'All day' })];
    else if (e.start_date < k) when = [h('span', { class: 'until', text: 'until' }), h('b', { text: hm12(endHM) })];
    else if (e.end_date > k) when = [h('b', { text: hm12(startHM) }), h('span', { class: 'until', text: 'into ' + DAYNAMES[keyDate(e.end_date).getUTCDay()] })];
    else when = [h('b', { text: hm12(startHM) }), h('span', { text: hm12(endHM) })];
    const past = k === now.date && !whole && e.end_date === k && endHM && endHM <= now.hm;
    const stripe = colors.length === 1 ? colors[0] : 'linear-gradient(' + colors.map((c, i) => c + ' ' + (i * 100 / colors.length) + '% ' + ((i + 1) * 100 / colors.length) + '%').join(', ') + ')';
    const body = [
      h('span', { class: 'evbar', style: 'background:' + stripe }),
      h('span', { class: 'evtime' }, when),
      h('span', { class: 'evbody' }, [
        h('span', { class: 'evtitle' }, who.map(n => h('span', { class: 'evwho', style: colorVars(personColor(n)) }, [h('span', { class: 'dot' }), n])).concat([h('span', { text: e.title || '(no title)' })])),
        e.location ? h('span', { class: 'evplace' }, [icon('pin'), h('span', { text: e.location })]) : null
      ])
    ];
    const label = (who.length ? who.join(' and ') + ': ' : '') + (e.title || 'event') + ', ' + (whole ? 'all day' : hm12(startHM) + ' to ' + hm12(endHM)) + (e.location ? ', at ' + e.location : '');
    return CAL_LINK.test(String(e.link || ''))
      ? h('a', { class: 'ev' + (past ? ' past' : ''), href: e.link, target: '_blank', rel: 'noopener', 'aria-label': label + '. Opens in Google Calendar.' }, body)
      : h('div', { class: 'ev' + (past ? ' past' : ''), 'aria-label': label }, body);
  }

  // ----- Kids tab -----

  function kidsScreen() {
    const d = state.data;
    const kid = (d.kids || []).find(k => k.name === state.kid);
    if (!kid) return [h('div', { class: 'card empty', text: 'No kids in Config yet.' })];
    const c = kidColor(kid);
    const today = d.today;
    const todays = (kid.tasks || []).filter(t => t.date === today);
    const later = (kid.tasks || []).filter(t => t.date > today);
    const done = todays.filter(t => t.done).length;

    const picker = h('div', { class: 'kids', role: 'group', 'aria-label': 'Which kid' }, d.kids.map(k => h('button', {
      class: 'kidbtn', style: colorVars(kidColor(k)), 'aria-pressed': String(k.name === kid.name),
      onclick: () => { state.kid = k.name; saveLocal(STORE.kid, k.name); state.routine.open = false; state.routineEdit = null; render(); }
    }, [h('span', { class: 'dot' }), k.name])));

    const todayCard = h('section', { class: 'card', style: colorVars(c) }, [
      h('h2', {}, ['Today', h('span', { class: 'sub', text: todays.length ? done + ' of ' + todays.length + ' done' : '' })]),
      todays.length ? h('div', { class: 'progress' }, [h('i', { style: 'width:' + Math.round(done / todays.length * 100) + '%' })]) : null
    ].concat(todays.length ? todays.map(t => taskRow(kid, t, c)) : [h('div', { class: 'empty', text: 'Nothing on ' + kid.name + '\'s list today.' })]));

    const laterCard = later.length ? h('section', { class: 'card', style: colorVars(c) }, [h('h2', {}, ['Coming up'])].concat(groupByDate(later).map(g =>
      [h('div', { class: 'group', text: dayLabel(g.date) })].concat(g.rows.map(t => taskRow(kid, t, c)))).reduce((a, b) => a.concat(b), []))) : null;

    const addCard = h('section', { class: 'card', style: colorVars(c) }, [
      h('h2', {}, ['Add tasks', whenSwitch('kidWhen')]),
      h('textarea', { id: 'kidText', rows: '3', placeholder: 'One task per line', 'aria-label': 'Tasks for ' + kid.name, value: state.kidText,
        oninput: e => { state.kidText = e.target.value; grow(e.target); } }),
      iconChips('kidIcon'),
      timingFields(state.kidTiming),
      h('button', { class: 'main-btn wide', 'data-busy': '', disabled: state.busy, text: 'Add to ' + kid.name + '\'s list', onclick: () => addKidTasks(kid) })
    ]);

    return [picker, h('div', { class: 'cols two' }, [h('div', {}, [todayCard, laterCard]), h('div', {}, [addCard, routinesCard(kid, c)])])];
  }

  function groupByDate(rows) {
    const out = [];
    rows.forEach(r => { const last = out[out.length - 1]; if (last && last.date === r.date) last.rows.push(r); else out.push({ date: r.date, rows: [r] }); });
    return out;
  }

  function taskRow(kid, t, c) {
    const tags = [];
    if (Number(t.carried) > 1) tags.push(h('span', { class: 'tag warm', text: t.carried + ' days in a row' }));
    else if (Number(t.carried) === 1) tags.push(h('span', { class: 'tag warm', text: 'From yesterday' }));
    if (t.source === 'music') tags.push(h('span', { class: 'tag', text: 'Music' }));
    else if (t.source === 'manual') tags.push(h('span', { class: 'tag', text: 'One-off' }));
    timingTags(t).forEach(x => { if (x) tags.push(x); });
    const isToday = t.date === state.data.today;
    return h('div', { class: 'row' + (t.done ? ' done' : ''), style: colorVars(c) }, [
      isToday ? h('button', { class: 'tick', 'aria-label': (t.done ? 'Uncheck ' : 'Check off ') + t.task, onclick: () => toggle('Daily', t) }, [h('span', { class: 'box' }, [icon('check')])]) : null,
      h('span', { class: 'ico', text: t.icon || '⭐' }),
      h('div', { class: 'label' }, [h('span', { class: 'text', text: t.task }), h('div', { class: 'meta' }, tags)]),
      h('button', { class: 'x', 'aria-label': 'Remove ' + t.task, onclick: () => removeTask(kid, t) }, [icon('x')])
    ]);
  }

  function removeTask(kid, t) {
    const routine = t.source === 'template';
    ask('Take "' + t.task + '" off ' + kid.name + '\'s list' + (t.date === state.data.today ? ' today' : ' for ' + dayLabel(t.date)) + '?',
      routine ? 'It\'s a routine, so it comes back on its next day. To stop it for good, use Routines.' : 'This is a one-off, so it won\'t come back.',
      'Take it off', async () => {
        const j = await change({ action: 'remove_many', tab: 'Daily', ids: [t.id] });
        if (j) toast('Taken off ' + kid.name + '\'s list.');
      }, true);
  }

  async function addKidTasks(kid) {
    const items = splitItems(state.kidText, false);
    if (!items.length) { toast('Type a task first. One per line for several.'); const t = $('kidText'); if (t) t.focus(); return; }
    if (items.length > MAX_BULK) { toast('That\'s more than ' + MAX_BULK + ' at once.', { bad: true }); return; }
    if (!timingOk(state.kidTiming)) return;
    const j = await change({ action: 'add_many', tab: 'Daily', kid: kid.name, date: state.kidWhen, icon: state.kidIcon, items: items,
      minutes: state.kidTiming.minutes, at: state.kidTiming.at });
    if (!j) return;
    state.kidText = '';
    state.kidTiming = { minutes: '', at: '' };
    render();
    let msg = j.added ? 'Added ' + plural(j.added, 'task') + ' for ' + state.kidWhen + '.' : '';
    if ((j.skipped || []).length) msg += ' ' + j.skipped.length + (j.skipped.length === 1 ? ' was' : ' were') + ' already there.';
    toast(msg.trim(), j.added ? { action: 'Undo', fn: () => change({ action: 'remove_many', tab: 'Daily', ids: j.ids }) } : {});
  }

  /**
   * The "Timer" and "Remind at" boxes. obj keeps what's typed (minutes, at).
   * On the board, tapping a task with a timer starts it, and it checks itself off when time's up.
   * At the reminder time the board chimes and shows "Time to start ...".
   */
  function timingFields(obj) {
    return h('div', { class: 'timing' }, [
      h('label', { class: 'field' }, [h('span', { class: 'flabel', text: 'Timer' }), h('span', { class: 'unit' }, [
        h('input', { type: 'number', inputmode: 'numeric', min: '1', max: '180', step: '1', placeholder: 'None', value: obj.minutes || '',
          'aria-label': 'Timer in minutes', oninput: e => { obj.minutes = e.target.value; } }),
        h('span', { text: 'min' })])]),
      h('label', { class: 'field' }, [h('span', { class: 'flabel', text: 'Remind at' }),
        h('input', { type: 'time', value: obj.at || '', 'aria-label': 'Reminder time', oninput: e => { obj.at = e.target.value; } })])
    ]);
  }

  function iconChips(key) {
    return h('div', { class: 'chips', role: 'group', 'aria-label': 'Icon' }, TASK_ICONS.map(e => h('button', {
      class: 'chip', text: e, 'aria-pressed': String(state[key] === e || (key === 'routineIcon' && state.routine.icon === e)),
      onclick: () => { if (key === 'routineIcon') state.routine.icon = e; else state[key] = e; render(); }
    })));
  }

  function routinesCard(kid, c) {
    const r = state.routine;
    const ed = state.routineEdit;
    const list = [];
    (kid.routines || []).forEach(rt => {
      list.push(h('div', { class: 'row', style: colorVars(c) }, [
        h('span', { class: 'ico', text: rt.icon || '⭐' }),
        h('div', { class: 'label' }, [h('span', { text: rt.task }), h('div', { class: 'meta' }, [
          h('span', { class: 'tag', text: daysLabel(rt.days) }), rt.today ? h('span', { class: 'tag', text: 'Today' }) : null].concat(timingTags(rt)))]),
        h('button', { class: 'x', 'aria-label': 'Timer and reminder for ' + rt.task, 'aria-pressed': String(!!ed && ed.key === rt.key),
          onclick: () => { state.routineEdit = ed && ed.key === rt.key ? null : { key: rt.key, minutes: rt.minutes ? String(rt.minutes) : '', at: rt.at || '' }; render(); } }, [icon('clock')]),
        h('button', { class: 'x', 'aria-label': 'Stop ' + rt.task, onclick: () => stopRoutine(kid, rt) }, [icon('x')])
      ]));
      if (ed && ed.key === rt.key) {
        list.push(h('div', { class: 'editbox' }, [
          timingFields(ed),
          h('div', { class: 'row-top' }, [
            h('button', { class: 'soft-btn', text: 'Cancel', onclick: () => { state.routineEdit = null; render(); } }),
            h('button', { class: 'main-btn', 'data-busy': '', disabled: state.busy, text: 'Save', onclick: () => saveRoutineTiming(kid, rt) })
          ])
        ]));
      }
    });
    const parts = [h('h2', {}, ['Routines', h('span', { class: 'sub', text: 'come back by themselves' })])]
      .concat(list.length ? list : [h('div', { class: 'empty', text: 'No routines yet.' })]);

    if (!r.open) {
      parts.push(h('button', { class: 'dashed', text: '+ Add a routine, like "Go to school"', onclick: () => { r.open = true; render(); setTimeout(() => { const t = $('routineTask'); if (t) t.focus(); }, 0); } }));
    } else {
      const dayWords = [['all', 'Every day'], ['weekdays', 'Weekdays'], ['weekends', 'Weekends'], ['some', 'Some days']];
      const runsToday = routineDays() && routineRunsOn(routineDays(), state.data.today);
      parts.push(
        h('div', { class: 'group', text: 'New routine for ' + kid.name }),
        h('input', { id: 'routineTask', type: 'text', placeholder: 'Go to school', 'aria-label': 'Routine task', maxlength: '60', value: r.task,
          oninput: e => { r.task = e.target.value; } }),
        iconChips('routineIcon'),
        h('div', { class: 'chips', role: 'group', 'aria-label': 'Days' }, dayWords.map(w => h('button', {
          class: 'chip text', text: w[1], 'aria-pressed': String(r.days === w[0]), onclick: () => { r.days = w[0]; render(); }
        }))),
        r.days === 'some' ? h('div', { class: 'chips', role: 'group', 'aria-label': 'Pick days' }, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(dn => h('button', {
          class: 'chip text', text: dn, 'aria-pressed': String(r.some.indexOf(dn) !== -1),
          onclick: () => { const i = r.some.indexOf(dn); if (i === -1) r.some.push(dn); else r.some.splice(i, 1); render(); }
        }))) : null,
        timingFields(r),
        runsToday ? h('label', { class: 'check-line' }, [
          h('input', { type: 'checkbox', checked: r.today, onchange: e => { r.today = e.target.checked; } }), 'Put it on today\'s list too']) : null,
        h('div', { class: 'row-top' }, [
          h('button', { class: 'soft-btn', text: 'Cancel', onclick: () => { r.open = false; render(); } }),
          h('button', { class: 'main-btn', 'data-busy': '', disabled: state.busy, text: 'Add routine', onclick: () => addRoutine(kid) })
        ])
      );
    }
    return h('section', { class: 'card', style: colorVars(c) }, parts);
  }

  /** The days picked in the routine form, as the web app wants them. Blank if none picked. */
  function routineDays() {
    const r = state.routine;
    if (r.days !== 'some') return r.days;
    return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].filter(d => r.some.indexOf(d) !== -1).join(', ');
  }
  function routineRunsOn(days, key) {
    const day = DAYNAMES[keyDate(key).getUTCDay()];
    if (days === 'all') return true;
    if (days === 'weekdays') return day !== 'Sat' && day !== 'Sun';
    if (days === 'weekends') return day === 'Sat' || day === 'Sun';
    return days.split(', ').indexOf(day) !== -1;
  }

  async function addRoutine(kid) {
    const r = state.routine;
    const task = String(r.task || '').trim();
    if (!task) { toast('Type the routine first, like "Go to school".'); const t = $('routineTask'); if (t) t.focus(); return; }
    const days = routineDays();
    if (!days) { toast('Pick at least one day.'); return; }
    if (!timingOk(r)) return;
    const j = await change({ action: 'routine_add', kid: kid.name, task: task, icon: r.icon, days: days, today: r.today, minutes: r.minutes, at: r.at });
    if (!j) return;
    state.routine = { open: false, task: '', icon: '⭐', days: 'all', some: [], today: true, minutes: '', at: '' };
    render();
    toast('"' + task + '" added for ' + kid.name + ' (' + daysLabel(days).toLowerCase() + ')' + (j.added_today ? ', starting today.' : '.'));
  }

  async function saveRoutineTiming(kid, rt) {
    const ed = state.routineEdit;
    if (!ed || !timingOk(ed)) return;
    const j = await change({ action: 'routine_edit', key: rt.key, minutes: ed.minutes, at: ed.at });
    if (!j) return;
    state.routineEdit = null;
    render();
    const parts = [j.minutes ? j.minutes + ' min timer' : 'no timer', j.at ? 'reminder at ' + hm12(j.at) : 'no reminder'];
    toast('"' + rt.task + '": ' + parts.join(', ') + '.' + (j.changed_today ? ' Today\'s list too.' : ''));
  }

  function stopRoutine(kid, rt) {
    ask('Stop "' + rt.task + '" for ' + kid.name + '?', 'It won\'t come back on ' + daysLabel(rt.days).toLowerCase() + '. Today\'s copy comes off too if it isn\'t checked off.', 'Stop it', async () => {
      const j = await change({ action: 'routine_remove', key: rt.key });
      if (j) toast(j.removed ? '"' + rt.task + '" stopped.' : 'That routine was already gone.');
    }, true);
  }

  // ----- Stats tab -----

  function statsScreen() {
    const s = state.stats;
    const range = h('div', { class: 'seg full', role: 'group', 'aria-label': 'Time range' }, [['week', 'This week'], ['month', 'Last 4 weeks']].map(x => h('button', {
      'aria-pressed': String(state.statsRange === x[0]), text: x[1], onclick: () => { state.statsRange = x[0]; state.statsPick = -1; render(); }
    })));
    if (!s) return [h('div', { class: 'card' }, [range, h('div', { class: 'empty', text: state.statsLoading ? 'Adding it up…' : 'Can\'t load the stats right now.' })])];

    const r = s[state.statsRange];
    const kids = s.kids || [];
    const streaks = {};
    (s.streaks || []).forEach(x => { streaks[x.kid] = x.days; });
    const colorOf = name => kidColor(kids.find(k => k.name === name));

    const cards = (r.kids || []).map(k => {
      const c = colorOf(k.kid);
      const facts = [
        kpi('Streak', streaks[k.kid] ? plural(streaks[k.kid], 'day') : 'None yet', 'Days in a row with everything checked off'),
        kpi('Music', k.music_days ? k.music_done_days + ' of ' + plural(k.music_days, 'day') : 'None', 'Music days with all practice checked off'),
        kpi('First check-off', k.first_tap && k.first_tap.time ? k.first_tap.time : '—', 'Average time of each day\'s first tap')
      ];
      return h('section', { class: 'card', style: colorVars(c) }, [
        h('div', { class: 'kidhead' }, [h('span', { class: 'dot' }), k.kid]),
        h('div', { class: 'hero' }, [k.percent === null ? '—' : k.percent + '%', h('small', { text: k.total ? k.done + ' of ' + plural(k.total, 'task') : 'no tasks yet' })]),
        h('div', { class: 'kpis' }, facts)
      ]);
    });

    return [
      h('div', { class: 'card' }, [range]),
      h('div', { class: 'statgrid' }, cards),
      chartCard(r, kids),
      carriedCard(r, colorOf),
      h('p', { class: 'note', text: s.note || 'These count taps on the board, not proof the work was done.' })
    ];
  }

  function kpi(label, value, title) { return h('div', { class: 'kpi', title: title }, [h('div', { class: 'k', text: label }), h('div', { class: 'v', text: value })]); }

  /** Tasks checked off per day (this week) or per week (last 4 weeks), one bar per kid. */
  function chartCard(r, kids) {
    const week = state.statsRange === 'week';
    const bars = r.bars || [];
    const max = Math.max(1, ...bars.map(b => Math.max(0, ...(b.values || []).map(v => v || 0))));
    const legend = h('div', { class: 'legend' }, kids.map(k => h('span', { style: colorVars(kidColor(k)) }, [h('i'), k.name])));
    const view = h('div', { class: 'seg', role: 'group', 'aria-label': 'Show as' }, [['chart', 'Chart'], ['table', 'Numbers']].map(x => h('button', {
      'aria-pressed': String(state.statsView === x[0]), text: x[1], onclick: () => { state.statsView = x[0]; render(); }
    })));
    const title = week ? 'Done each day' : 'Done each week';
    const parts = [h('h2', {}, [title, view]), legend];

    if (state.statsView === 'table') {
      parts.push(h('table', { class: 'nums' }, [
        h('thead', {}, [h('tr', {}, [h('th', { text: '' })].concat(bars.map(b => h('th', { text: b.label }))))]),
        h('tbody', {}, kids.map((k, i) => h('tr', {}, [h('td', { text: k.name })].concat(bars.map(b => h('td', { text: b.future ? '–' : String(b.values[i] || 0) }))))))
      ]));
    } else {
      const pick = state.statsPick;
      parts.push(h('div', { class: 'chart', role: 'img', 'aria-label': title + '. Tap a ' + (week ? 'day' : 'week') + ' for the numbers, or pick Numbers.' }, [
        h('div', { class: 'gridline' }), h('span', { class: 'gridlabel', text: String(max) })
      ].concat(bars.map((b, i) => h('button', {
        class: 'grp' + (b.future ? ' future' : ''), 'aria-pressed': String(pick === i), 'aria-label': b.label,
        onclick: () => { state.statsPick = pick === i ? -1 : i; render(); }
      }, [
        h('div', { class: 'bars' }, kids.map((k, ki) => {
          const v = b.values[ki];
          return v ? h('span', { class: 'bar', style: colorVars(kidColor(k)) + ';height:' + Math.max(3, v / max * 100) + '%' }) : null;
        })),
        h('span', { class: 'xl', text: b.label })
      ])))));
      const b = bars[pick];
      parts.push(h('div', { class: 'readout', text: b
        ? (week ? '' : 'Week of ') + (b.from ? niceDate(b.from) : b.label) + ': ' + (b.future ? 'still ahead' : kids.map((k, i) => k.name + ' ' + (b.values[i] || 0)).join(', '))
        : 'Tap a ' + (week ? 'day' : 'week') + ' to see the numbers.' }));
    }
    return h('section', { class: 'card' }, parts);
  }

  function carriedCard(r, colorOf) {
    const rows = r.carried || [];
    return h('section', { class: 'card' }, [h('h2', {}, ['Carried over most']), h('p', { class: 'lead', style: 'margin:-4px 2px 4px', text: 'Days a task showed "From yesterday" on the board.' })]
      .concat(rows.length ? rows.map(x => h('div', { class: 'row', style: colorVars(colorOf(x.kid)) }, [
        h('span', { class: 'ico', text: x.icon || '⭐' }),
        h('div', { class: 'label' }, [h('span', { text: x.task }), h('div', { class: 'meta', text: x.kid })]),
        h('b', { style: 'padding-right:10px', text: plural(x.days, 'day') })
      ])) : [h('div', { class: 'empty', text: 'Nothing carried over. Nice.' })]));
  }

  // ----- Music tab -----

  function musicScreen() {
    const d = state.data;
    const all = d.pending || [];
    const waiting = all.filter(p => String(p.status).toLowerCase() === 'pending');
    const running = all.filter(p => String(p.status).toLowerCase() === 'approved');
    const kidOf = name => (d.kids || []).find(k => k.name === name);
    const md = k => { const d = keyDate(k); return MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate(); };
    const range = p => {
      if (!p.from_date || !p.to_date) return p.to_date ? 'until ' + md(p.to_date) : '';
      return p.from_date.slice(0, 7) === p.to_date.slice(0, 7) ? md(p.from_date) + '–' + keyDate(p.to_date).getUTCDate() : md(p.from_date) + ' – ' + md(p.to_date);
    };

    const waitCard = h('section', { class: 'card', style: '--c:#FF8A00' }, [
      h('h2', {}, ['Waiting for you', waiting.length > 1 ? h('button', { class: 'soft-btn good', 'data-busy': '', disabled: state.busy, text: 'Approve all',
        onclick: () => approve(waiting.map(p => p.id), true) }) : null])
    ].concat(waiting.length ? waiting.map(p => h('div', { class: 'row stack', style: colorVars(kidColor(kidOf(p.kid))) }, [
      h('span', { class: 'ico muted' }, [icon('music')]),
      h('div', { class: 'label' }, [h('span', { text: p.task }), h('div', { class: 'meta', text: p.kid + ' · ' + range(p) })]),
      h('div', { class: 'row-acts' }, [
        h('button', { class: 'soft-btn good', 'data-busy': '', disabled: state.busy, text: 'Approve', 'aria-label': 'Approve ' + p.task, onclick: () => approve([p.id]) }),
        h('button', { class: 'soft-btn bad', 'data-busy': '', disabled: state.busy, text: 'No', 'aria-label': 'Say no to ' + p.task, onclick: () => reject(p) })
      ])
    ])) : [h('div', { class: 'empty', text: 'Nothing waiting. Music practice from the Thursday email shows up here for you to approve.' })]));

    const runCard = running.length ? h('section', { class: 'card', style: '--c:#FF8A00' }, [h('h2', {}, ['On the kids\' lists now'])].concat(running.map(p => h('div', { class: 'row', style: colorVars(kidColor(kidOf(p.kid))) }, [
      h('span', { class: 'ico muted' }, [icon('music')]),
      h('div', { class: 'label' }, [h('span', { text: p.task }), h('div', { class: 'meta', text: p.kid + (p.to_date ? ' · until ' + niceDate(p.to_date) : '') })]),
      h('button', { class: 'soft-btn', text: 'Stop', 'aria-label': 'Stop ' + p.task, onclick: () => ask('Stop "' + p.task + '"?', 'It won\'t show on ' + p.kid + '\'s list from tomorrow.', 'Stop it',
        async () => { const j = await change({ action: 'reject', ids: [p.id] }); if (j) toast('Stopped.'); }, true) })
    ])))) : null;

    return [waitCard, runCard];
  }

  async function approve(ids, all) {
    const j = await change({ action: 'approve', ids: ids });
    if (!j) return;
    toast((all ? 'All approved.' : 'Approved.') + (j.added_today ? ' It\'s on today\'s list.' : ' It starts on the next music day.'));
  }
  function reject(p) {
    ask('Say no to "' + p.task + '"?', 'It won\'t go on ' + p.kid + '\'s list.', 'Say no', async () => {
      const j = await change({ action: 'reject', ids: [p.id] });
      if (j) toast('Left off the list.');
    }, true);
  }


  // =====================================================================
  // 6. Message bar and pop-ups
  // =====================================================================

  let toastTimer = 0;
  function toast(text, opts) {
    opts = opts || {};
    if (!text) return;
    $('toastText').textContent = text;
    const btn = $('toastBtn');
    btn.classList.toggle('hidden', !opts.action);
    btn.textContent = opts.action || '';
    btn.onclick = () => { hideToast(); if (opts.fn) opts.fn(); };
    $('toast').classList.toggle('bad', !!opts.bad);
    $('toast').classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, opts.action ? 7000 : 4000);
  }
  function hideToast() { $('toast').classList.remove('show'); }

  /** A yes/no question at the bottom of the screen. */
  function ask(title, text, yes, onYes, danger) {
    const sheet = $('sheet');
    const close = () => { sheet.classList.add('hidden'); sheet.replaceChildren(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    const yesBtn = h('button', { class: 'main-btn' + (danger ? ' danger' : ''), text: yes, onclick: () => { close(); onYes(); } });
    sheet.replaceChildren(h('div', { class: 'panel', onclick: e => e.stopPropagation() }, [
      h('h3', { text: title }), text ? h('p', { text: text }) : null,
      h('div', { class: 'acts' }, [h('button', { class: 'soft-btn', text: 'Cancel', onclick: close }), yesBtn])
    ]));
    sheet.onclick = close;
    sheet.classList.remove('hidden');
    document.addEventListener('keydown', onKey);
    yesBtn.focus();
  }

  function settings() {
    const sheet = $('sheet');
    const close = () => { sheet.classList.add('hidden'); sheet.replaceChildren(); };
    sheet.replaceChildren(h('div', { class: 'panel', onclick: e => e.stopPropagation() }, [
      h('h3', { text: 'This phone' }),
      h('p', { text: 'Set up for ' + (state.setup.w || 'a parent') + '. ' + (state.lastOk ? 'Last update ' + clock(state.lastOk) + '. ' : '') + 'App version ' + APP_VERSION + '.' }),
      h('p', { text: 'To move the app to a new phone, open the setup link there. If a phone is lost, run makeNewParentToken in Apps Script.' }),
      h('div', { class: 'acts' }, [
        h('button', { class: 'soft-btn bad', text: 'Forget this phone', onclick: () => ask('Forget this phone?', 'The app stops working here until you open a setup link again.', 'Forget it', () => {
          ['setup', 'data', 'stats', 'kid', 'tab'].forEach(k => { try { localStorage.removeItem(STORE[k]); } catch (e) { /* fine */ } });
          state.setup = null; state.data = null; state.stats = null; render();
        }, true) }),
        h('button', { class: 'main-btn', text: 'Close', onclick: close })
      ])
    ]));
    sheet.onclick = close;
    sheet.classList.remove('hidden');
  }


  // =====================================================================
  // 7. Start
  // =====================================================================

  function start() {
    // Folding or unfolding the phone changes the layout (Lists shows all three lists side by side when open).
    WIDE.addEventListener('change', () => render());

    state.setup = readLocal(STORE.setup);
    readSetupLink();
    const saved = readLocal(STORE.data);
    if (state.setup && saved && saved.data) { state.data = saved.data; state.lastOk = saved.at || 0; }
    state.stats = state.setup ? readLocal(STORE.stats) : null;
    const tab = readLocal(STORE.tab);
    if (TABS.some(t => t.id === tab)) state.tab = tab;
    state.kid = readLocal(STORE.kid) || '';
    if (state.data && !(state.data.kids || []).some(k => k.name === state.kid)) state.kid = (state.data.kids[0] || {}).name || '';

    $('refresh').appendChild(icon('refresh'));
    $('settings').appendChild(icon('gear'));
    $('refresh').addEventListener('click', () => { load(); if (state.tab === 'stats') { state.statsAt = Date.now(); loadStats(); } });
    $('settings').addEventListener('click', settings);

    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); state.installEvent = e; render(); });
    window.addEventListener('appinstalled', () => { state.installEvent = null; render(); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
    // A setup link opened while the app is already open in this tab.
    window.addEventListener('hashchange', () => {
      if (!/^#setup=/.test(location.hash)) return;
      state.setupError = '';
      readSetupLink();
      paintTop();
      render();
      if (state.justSetUp) { toast('Set up for ' + (state.setup.w || 'you') + '. Next: install the app.'); load(); }
    });
    setInterval(() => { if (document.visibilityState === 'visible') load(); }, REFRESH_SECONDS * 1000);

    paintTop();
    render();
    if (state.justSetUp) toast('Set up for ' + (state.setup.w || 'you') + '. Next: install the app.');
    if (state.setup) { load(); if (state.tab === 'stats') loadStats(); }

    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* the app still works without it */ });
  }

  start();
})();
