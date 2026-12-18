/*
 * app.js — the Family Board parents' app (Part B).
 *
 * How it works, in short:
 *   - The first time, you open your setup link (Family Board > Show my links in the sheet).
 *     The part after "#setup=" holds the web app address, your parent token and your name.
 *     It's read here, saved on this phone, and wiped from the address bar. It never goes to GitHub.
 *   - After that, the app asks the web app for everything ("parent_load") when it opens,
 *     and every minute while it's on screen. A change shows on screen at once and saves in
 *     the background (see "Changes" in section 4).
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

  const APP_VERSION = '1.8 (Dec 2026)';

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

  // The tabs along the bottom: label, icon, and the title at the top of the screen.
  // Stats is inside the Kids tab (since 1.8).
  const TABS = [
    { id: 'add', label: 'Add', title: 'Add', icon: 'plus' },
    { id: 'ask', label: 'Ask', title: 'Ask Claude', icon: 'spark' },
    { id: 'cal', label: 'Calendar', title: 'Calendar', icon: 'calendar' },
    { id: 'lists', label: 'Lists', title: 'Lists', icon: 'list' },
    { id: 'kids', label: 'Kids', title: 'Kids', icon: 'star' },
    { id: 'inbox', label: 'Inbox', title: 'Inbox', icon: 'inbox' }
  ];

  // What this phone remembers (only on this phone).
  const STORE = {
    setup: 'fbapp_setup', data: 'fbapp_data', stats: 'fbapp_stats', tab: 'fbapp_tab', kid: 'fbapp_kid', noInstall: 'fbapp_no_install',
    kidsView: 'fbapp_kids_view'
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
    spark: '<path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1-5.1-1.9 5.1-1.9z"/><path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
    inbox: '<path d="M4 13.5l2.4-7A2 2 0 0 1 8.3 5h7.4a2 2 0 0 1 1.9 1.5l2.4 7V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M4 13.5h4.5l1.5 2.5h4l1.5-2.5H20"/>',
    cart: '<path d="M3.5 4.5h2.2l2.1 10.2a1.5 1.5 0 0 0 1.5 1.2h7.6a1.5 1.5 0 0 0 1.5-1.1l1.6-6.3H6.6"/><circle cx="9.5" cy="19.5" r="1.3"/><circle cx="17" cy="19.5" r="1.3"/>',
    note: '<path d="M5 4.5h14v9.5l-5.5 5.5H5z"/><path d="M13.5 19.5V14H19"/>',
    mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="M4 7l8 6 8-6"/>',
    alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4.5M12 17.5h.01"/>',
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

  function newRoutineForm() {
    return { open: false, task: '', icon: '⭐', days: 'all', some: [], today: true, minutes: '', at: '', also: {} };
  }

  const state = {
    setup: null,           // { u: web app address, t: parent token, w: 'Dad' or 'Mom' }
    server: null,          // the last data from the web app
    data: null,            // what's on screen: the web app's data plus changes still saving
    stats: null,           // the last answer to stats
    tab: 'add',
    kid: '',
    listTab: 'shopping',
    text: '',              // the Add tab's text box
    addWhen: 'tomorrow',   // kid tasks from the Add tab: today or tomorrow
    noteColor: 'yellow',
    kidText: '', kidWhen: 'today', kidIcon: '⭐',
    kidTiming: { minutes: '', at: '' },   // timer and reminder time for tasks added on the Kids tab
    kidAlso: {},           // other kids ticked under "Add tasks" ("<name> too")
    routine: newRoutineForm(),
    routineEdit: null,     // { key, minutes, at } while a routine's timer and time are being changed
    statsRange: 'week', statsView: 'chart', statsPick: -1,
    kidsView: 'lists',     // the Kids tab shows the kids' lists or the stats
    select: null,          // { tab, ids } while picking several rows to remove
    askText: '', askChat: [], asking: false, askLogAll: false,   // the Ask tab (this visit only)
    offline: false, problem: '', loading: false, statsLoading: false, lastOk: 0,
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
      if (changed) { state.server = null; state.data = null; state.stats = null; saveLocal(STORE.data, null); saveLocal(STORE.stats, null); }
      state.justSetUp = true;
    } catch (e) {
      state.setupError = 'That setup link didn\'t work. Copy it again from Show my links.';
    }
  }


  // =====================================================================
  // 4. Talking to the web app
  // =====================================================================

  /** Sends one request. The token goes inside the body, never in the address. */
  async function api(body, waitMs) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), waitMs || 30000);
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

  /** New data from the web app. Changes that haven't saved yet stay on screen on top of it. */
  function setData(d) {
    state.server = d;
    state.lastOk = Date.now();
    state.offline = false;
    state.problem = '';
    saveLocal(STORE.data, { data: d, at: state.lastOk });
    relayer();
    const kids = state.data.kids || [];
    if (!kids.some(k => k.name === state.kid)) state.kid = kids.length ? kids[0].name : '';
  }

  function notAllowed(j) {
    return j && j.error === 'Not allowed.';
  }
  const NOT_ALLOWED_TEXT = 'This phone\'s link doesn\'t work anymore. Open your new link from Family Board > Show my links in the sheet.';

  /** Asks for everything the app shows. If it fails, the last data stays on screen. */
  async function load() {
    if (!state.setup || state.loading) return;
    if (savingCount()) return;   // changes are saving; the last one brings fresh data back
    state.loading = true;
    const changesBefore = changeCount;
    paintTop();
    try {
      const j = await api({ action: 'parent_load' });
      if (changeCount !== changesBefore || savingCount()) {
        // You changed something while this was loading. That change's answer is newer, so this one is dropped.
      } else if (j && j.ok) {
        savedNoData = [];
        setData(j);
      } else {
        state.problem = notAllowed(j) ? NOT_ALLOWED_TEXT : ((j && j.error) || 'Something went wrong.');
      }
    } catch (e) {
      state.offline = true;
    }
    state.loading = false;
    paintTop();
    render();
    if (onStats()) loadStats();
  }

  async function loadStats() {
    if (!state.setup || state.statsLoading) return;
    state.statsLoading = true;
    try {
      const j = await api({ action: 'stats' });
      if (j && j.ok) { state.stats = j; saveLocal(STORE.stats, j); }
    } catch (e) { /* the last stats stay */ }
    state.statsLoading = false;
    if (onStats()) render();
  }

  /** True when the Kids tab is showing the stats. */
  function onStats() { return state.tab === 'kids' && state.kidsView === 'stats'; }
  /** Asks for the stats again if they're from another day or more than 2 minutes old. */
  function freshStats(force) {
    if (force || !state.stats || state.stats.today !== (state.data && state.data.today) || Date.now() - (state.statsAt || 0) > 120000) {
      state.statsAt = Date.now();
      loadStats();
    }
  }

  // ----- Changes: on screen at once, saved in the background -----
  //
  // A change (add, remove, check off, ...) shows on screen the moment you tap. Then it goes to
  // the web app in the background, one at a time, in the order you made them, so you can keep
  // going. "Saving…" shows at the top until they're all saved. If one doesn't save, it comes
  // back off the screen and a message says why.
  //
  // How the screen stays right: state.server is the last data the web app sent. What's on
  // screen (state.data) is that, with every change that isn't saved yet laid on top of it.
  // Each change brings a small "apply" function that lays it on top.

  const outbox = [];        // changes waiting to go, oldest first
  let sending = null;       // the change on its way right now
  let savedNoData = [];     // changes that saved, but the data showing them hasn't come back yet
  let changeCount = 0;      // goes up with every change, so an older refresh can't undo a newer change
  let tmpCount = 0;

  /** How many changes are still saving. */
  function savingCount() { return outbox.length + (sending ? 1 : 0); }
  /** An id for a row that's on screen but not saved yet. Rows with pending: true can't be tapped. */
  function tmpId() { tmpCount++; return 'tmp-' + tmpCount; }

  /** Rebuilds what's on screen: the web app's last data plus every change not saved yet. */
  function relayer() {
    if (!state.server) { state.data = null; return; }
    const d = JSON.parse(JSON.stringify(state.server));
    savedNoData.concat(sending ? [sending] : [], outbox).forEach(job => {
      if (job.apply) { try { job.apply(d); } catch (e) { /* the web app's data will show it */ } }
    });
    state.data = d;
  }

  /**
   * Makes a change. apply(data) shows it on screen right away (it can be left out).
   * Returns a promise of the web app's answer once it's saved, or null if it didn't save
   * (a message is shown). opts.failed(answer) runs if it didn't save, to put a form back.
   */
  function change(body, apply, opts) {
    changeCount++;
    return new Promise(resolve => {
      const job = { body: body, apply: apply, opts: opts || {}, resolve: resolve };
      if (apply && state.data) { try { apply(state.data); } catch (e) { /* the web app's data will show it */ } }
      outbox.push(job);
      paintTop();
      render();
      sendNext();
    });
  }

  /** Sends the oldest waiting change, then the next, until none are left. */
  async function sendNext() {
    if (sending || !outbox.length) return;
    const job = sending = outbox.shift();
    paintTop();
    let j = null, offline = false;
    try {
      // Only the last change waiting asks for fresh data back; the ones before it don't need it.
      j = await api(Object.assign({}, job.body, { fresh: outbox.length === 0 }));
    } catch (e) {
      offline = true;
    }
    sending = null;
    if (j && j.ok) {
      if (j.data) { savedNoData = []; setData(j.data); }
      else savedNoData.push(job);
    } else {
      if (offline) state.offline = true;
      if (notAllowed(j)) state.problem = NOT_ALLOWED_TEXT;
      toast(offline ? 'No connection, so that didn\'t save. Try again when you have signal.' : ((j && j.error) || 'That didn\'t save. Try again.'), { bad: true });
      if (job.opts.failed) job.opts.failed(j);
    }
    relayer();
    paintTop();
    render();
    job.resolve(j && j.ok ? j : null);
    if (outbox.length) sendNext();
    else if (savedNoData.length) load();   // the last change didn't save, so ask for fresh data
  }

  // Small helpers the "apply" functions use. They work on the copy they're given.
  const LIST_KEY = { Shopping: 'shopping', Todo: 'todo', Notes: 'notes' };
  /** Every row of a tab: shopping, to-do, notes, or all the kids' tasks. */
  function rowsOf(d, tab) {
    if (tab === 'Daily') return (d.kids || []).reduce((all, k) => all.concat(k.tasks || []), []);
    return d[LIST_KEY[tab]] || [];
  }
  function findRow(d, tab, id) { return rowsOf(d, tab).find(r => r.id === id); }
  function dropRows(d, tab, ids) {
    const gone = r => ids.indexOf(r.id) !== -1;
    if (tab === 'Daily') (d.kids || []).forEach(k => { k.tasks = (k.tasks || []).filter(t => !gone(t)); });
    else d[LIST_KEY[tab]] = (d[LIST_KEY[tab]] || []).filter(r => !gone(r));
  }
  function sameText(a, b) { return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase(); }

  /** Shows an add_many on screen: what the web app will add (it skips ones already there). */
  function addLocal(d, body) {
    if (body.tab === 'Daily') {
      const date = body.date === 'today' ? d.today : body.date === 'tomorrow' ? addDays(d.today, 1) : body.date;
      (body.kids || [body.kid]).forEach(name => {
        const k = (d.kids || []).find(x => x.name === name);
        if (!k) return;
        k.tasks = k.tasks || [];
        body.items.forEach(task => {
          if (k.tasks.some(t => t.date === date && sameText(t.task, task))) return;
          k.tasks.push({ id: tmpId(), date: date, task: task, icon: body.icon || '⭐', source: 'manual', carried: 0, done: false,
            minutes: Number(body.minutes) || 0, at: body.at || '', pending: true });
        });
        k.tasks.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      });
      return;
    }
    const key = LIST_KEY[body.tab];
    d[key] = d[key] || [];
    body.items.forEach(item => {
      if (d[key].some(r => !r.done && sameText(r.item, item))) return;
      d[key].push({ id: tmpId(), item: item, category: body.category || '', 'for': body['for'] || '', added_by: body.added_by || '', done: false, pending: true });
    });
  }

  /** Checks something off (or back on). It shows at once; if it doesn't save, it goes back. */
  function toggle(tab, row) {
    const id = row.id, done = !row.done;
    return change({ action: 'toggle', tab: tab, id: id, done: done }, d => { const r = findRow(d, tab, id); if (r) r.done = done; });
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
      const screens = { add: addScreen, ask: askScreen, cal: calScreen, lists: listsScreen, kids: kidsScreen, inbox: inboxScreen };
      parts.push.apply(parts, screens[state.tab]());
      parts.push(selectBar());
    }
    main.replaceChildren.apply(main, parts.filter(Boolean));
  }
  // When you leave a text box, catch up on any redraw that waited. If you left it by tapping
  // a button, that button's own action redraws, so nothing gets swapped out under your finger.
  document.addEventListener('focusout', e => {
    if (e.relatedTarget && $('main').contains(e.relatedTarget)) return;
    setTimeout(() => { if (renderLater) render(); }, 50);
  });

  function paintTop() {
    const w = state.setup && state.setup.w ? state.setup.w : '';
    const me = $('who');
    me.textContent = w ? w.charAt(0).toUpperCase() : '';
    me.setAttribute('style', w ? colorVars(personColor(w)) : '');
    me.setAttribute('aria-label', w ? 'This phone is set up for ' + w : '');
    me.title = w;
    me.classList.toggle('hidden', !w);
    const st = $('status');
    const saving = savingCount() > 0;
    st.classList.toggle('hidden', !state.offline && !saving);
    st.classList.toggle('off', state.offline && !saving);
    st.textContent = saving ? 'Saving…' : state.offline ? 'Offline' + (state.lastOk ? ' · ' + clock(state.lastOk) : '') : '';
    $('refresh').classList.toggle('spin', state.loading || saving);
  }

  function paintTitle() {
    const t = TABS.find(x => x.id === state.tab);
    $('title').textContent = t ? t.title : 'Family Board';
    $('kicker').textContent = state.data && state.data.today ? longDate(state.data.today) : 'Family Board';
    // How tall the top bar is, so things that stay put while scrolling sit just under it.
    requestAnimationFrame(() => { const top = $('top'); if (top && top.offsetHeight) document.documentElement.style.setProperty('--toph', top.offsetHeight + 'px'); });
  }

  function paintNav() {
    paintTitle();
    // The Inbox badge: suggestions from emails plus music practice, waiting for you.
    const pending = state.data ? inboxRows().length + waitingMusic().length : 0;
    $('navInner').replaceChildren.apply($('navInner'), TABS.map(t => h('button', {
      class: 'navbtn', 'aria-current': state.tab === t.id ? 'page' : null,
      onclick: () => goTab(t.id)
    }, [h('span', { class: 'ic' }, [icon(t.icon)]), t.label, t.id === 'inbox' && pending ? h('span', { class: 'badge', text: String(pending), 'aria-label': pending + ' waiting' }) : null])));
  }

  function goTab(id) {
    state.tab = id;
    state.select = null;
    saveLocal(STORE.tab, id);
    render();
    window.scrollTo(0, 0);
    if (onStats()) freshStats();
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
          return choice(c, look[0], () => addItems('Shopping', { category: c }, c), true, look[1]);
        }))
      ]),
      h('section', { class: 'card' }, [
        h('h2', {}, ['Lists']),
        h('div', { class: 'grid' }, (d.parents || []).map(p =>
          choice(p.name + '\'s to-do', personColor(p.name), () => addItems('Todo', { 'for': p.name }, p.name + '\'s to-do list'), false, initial(p.name)))
          .concat([
            choice('Shared to-do', TODO_COLOR, () => addItems('Todo', { 'for': '' }, 'the shared to-do list'), false, icon('list')),
            choice('Note', NOTE_LOOK[state.noteColor] || NOTE_LOOK.yellow, addNote, false, icon('note'))
          ])),
        h('div', { class: 'dots', role: 'group', 'aria-label': 'Note color' }, Object.keys(NOTE_LOOK).map(c => h('button', {
          class: 'colordot', style: '--c:' + NOTE_LOOK[c], 'aria-label': c + ' note', 'aria-pressed': String(state.noteColor === c),
          onclick: () => { state.noteColor = c; render(); }
        })))
      ]),
      h('section', { class: 'card' }, [
        h('h2', {}, ['For the kids', whenSwitch('addWhen')]),
        h('div', { class: 'grid' }, (d.kids || []).map(k =>
          choice(k.name, kidColor(k), () => addItems('Daily', { kid: k.name, date: state.addWhen }, k.name + '\'s list for ' + state.addWhen), false, initial(k.name)))
          .concat((d.kids || []).length > 1 ? [choice((d.kids.length === 2 ? 'Both kids' : 'All the kids'), familyColor(),
            () => addItems('Daily', { kids: d.kids.map(k => k.name), date: state.addWhen }, andList(d.kids.map(k => k.name)) + '\'s lists for ' + state.addWhen), false, icon('star'))] : [])),
        h('p', { class: 'lead', text: who ? 'Shopping and to-dos say "added by ' + who + '".' : '' })
      ])
      ])
    ];
    setTimeout(paintHint, 0);
    return parts;
  }

  /**
   * A tile on the Add tab: a small picture (an emoji, a person's initial, or an icon) and its name.
   * glyph: '🥦', 'D', or an icon from icon(). Fixed pictures and names from Config only.
   */
  function choice(label, color, onclick, cap, glyph) {
    const letter = typeof glyph === 'string' && /^[A-Z]$/.test(glyph);
    return h('button', { class: 'choice' + (cap ? ' cap' : ''), style: colorVars(color), onclick: onclick }, [
      h('span', { class: 'glyph' + (letter ? ' letter' : typeof glyph === 'string' ? ' emoji' : '') }, [glyph || h('span', { class: 'dot' })]),
      h('span', { class: 'clabel', text: String(label).replace(/-/g, '\u2011') })   // \u2011 keeps "to-do" together when a name wraps
    ]);
  }
  function initial(name) { return String(name || '?').charAt(0).toUpperCase(); }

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

  /** ['A', 'B'] -> "A and B"; ['A', 'B', 'C'] -> "A, B and C" */
  function andList(names) { return names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]; }

  /**
   * Shopping, to-do or kid tasks from the Add tab's text box. Several at once is fine.
   * The text box empties at once and the items show on their lists; if they don't save, the text comes back.
   */
  function addItems(tab, extra, where) {
    const items = splitItems(state.text, tab !== 'Daily');
    if (!items.length) { toast('Type something first.'); focusText(); return; }
    if (items.length > MAX_BULK) { toast('That\'s more than ' + MAX_BULK + ' at once. Add them in two goes.', { bad: true }); return; }
    const typed = state.text;
    const body = Object.assign({ action: 'add_many', tab: tab, items: items, added_by: state.setup.w }, extra);
    state.text = '';
    toast('Adding ' + (items.length === 1 ? '"' + items[0] + '"' : items.length + ' items') + ' to ' + where + '…');
    change(body, d => addLocal(d, body), { failed: () => { if (!state.text) { state.text = typed; render(); } } }).then(j => {
      if (!j) return;
      const skipped = j.skipped || [];
      let msg = j.added ? 'Added ' + (j.added === 1 && items.length === 1 ? '"' + items[0] + '"' : plural(j.added, tab === 'Daily' ? 'task' : 'item')) + ' to ' + where + '.' : '';
      if (skipped.length) msg += ' ' + (skipped.length === 1 ? '"' + skipped[0] + '" was' : skipped.length + ' were') + ' already there.';
      toast(msg.trim(), j.added ? { action: 'Undo', fn: () => change({ action: 'remove_many', tab: tab, ids: j.ids }, d => dropRows(d, tab, j.ids)).then(r => r && toast('Taken back off.')) } : {});
    });
  }

  function addNote() {
    const text = String(state.text || '').trim();
    if (!text) { toast('Type the note first.'); focusText(); return; }
    const color = state.noteColor;
    state.text = '';
    change({ action: 'add', tab: 'Notes', text: text, color: color },
      d => { d.notes = (d.notes || []).concat([{ id: tmpId(), text: text, color: color, pending: true }]); },
      { failed: () => { if (!state.text) { state.text = text; render(); } } }).then(j => {
      if (j) toast('Note added.', { action: 'Undo', fn: () => change({ action: 'remove_many', tab: 'Notes', ids: [j.row.id] }, d => dropRows(d, 'Notes', [j.row.id])) });
    });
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

  // ----- Picking several rows to remove (Lists and Kids tabs) -----
  // "Select" at the top of a list turns its rows into tick boxes. The bar at the bottom
  // says how many are picked and removes them all in one go, after asking.

  function selecting(tab) { return !!state.select && state.select.tab === tab; }
  function startSelect(tab) { state.select = { tab: tab, ids: [] }; render(); }
  function endSelect() { state.select = null; render(); }
  function flipPick(id) {
    const ids = state.select.ids, i = ids.indexOf(id);
    if (i === -1) ids.push(id); else ids.splice(i, 1);
    render();
  }

  /** "Select" for the top of a list, or "Select all" / "Select none" while picking. rows: what it can pick. */
  function selectTools(tab, rows, what) {
    const can = rows.filter(r => !r.pending);
    if (!can.length) return null;
    if (!selecting(tab)) {
      return h('div', { class: 'listtools' }, [h('button', { class: 'linkish', text: 'Select', 'aria-label': 'Select ' + what + ' to remove', onclick: () => startSelect(tab) })]);
    }
    const all = can.every(r => state.select.ids.indexOf(r.id) !== -1);
    return h('div', { class: 'listtools' }, [
      h('span', { class: 'muted', text: 'Tap the ones to remove' }),
      h('button', { class: 'linkish', text: all ? 'Select none' : 'Select all', onclick: () => { state.select.ids = all ? [] : can.map(r => r.id); render(); } })
    ]);
  }

  /** A row while picking: the whole row is one big tick box. */
  function pickRow(r, color, children, name) {
    const on = state.select.ids.indexOf(r.id) !== -1;
    const flip = () => { if (!r.pending) flipPick(r.id); };
    return h('div', {
      class: 'row pick' + (on ? ' on' : '') + (r.done ? ' done' : '') + (r.pending ? ' saving' : ''), style: colorVars(color),
      role: 'checkbox', 'aria-checked': String(on), 'aria-disabled': r.pending ? 'true' : null, 'aria-label': name, tabindex: '0',
      onclick: flip, onkeydown: e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); } }
    }, [h('span', { class: 'tick' }, [h('span', { class: 'box' }, [icon('check')])])].concat(children));
  }

  /** The bar at the bottom of the screen while picking. */
  function selectBar() {
    const s = state.select;
    if (!s || !state.data) return null;
    const there = rowsOf(state.data, s.tab).map(r => r.id);
    s.ids = s.ids.filter(id => there.indexOf(id) !== -1);   // something the other phone removed drops out
    const n = s.ids.length;
    return h('div', { class: 'selbar', role: 'region', 'aria-label': 'Remove several' }, [
      h('span', { class: 'seltext', text: n ? n + ' picked' : 'Pick what to remove' }),
      h('button', { class: 'soft-btn', text: 'Cancel', onclick: endSelect }),
      h('button', { class: 'main-btn danger', text: n ? 'Remove ' + n : 'Remove', disabled: !n, onclick: removePicked })
    ]);
  }

  function removePicked() {
    const s = state.select;
    if (!s || !s.ids.length) return;
    const tab = s.tab, ids = s.ids.slice();
    const noun = { Notes: 'note', Daily: 'task', Todo: 'to-do', Shopping: 'item' }[tab];
    ask('Remove ' + plural(ids.length, noun) + (tab === 'Daily' ? ' from ' + state.kid + '\'s list' : '') + '?',
      tab === 'Daily' ? 'Routines come back on their next day. To stop one for good, use Routines.' : 'They come off the board too.',
      'Remove', () => {
        state.select = null;
        change({ action: 'remove_many', tab: tab, ids: ids }, d => dropRows(d, tab, ids))
          .then(j => { if (j) toast('Removed ' + plural(j.removed, noun) + '.'); });
      }, true);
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
      onclick: () => { state.listTab = x[0]; state.select = null; render(); }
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
    const out = [selectTools('Shopping', rows, 'shopping items')];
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
    const out = [selectTools('Todo', rows, 'to-dos')];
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
      if (next !== null && !selecting(tab)) meta.push(h('button', {
        class: 'give', disabled: !!r.pending, 'aria-label': next ? 'Give "' + r.item + '" to ' + next : 'Make "' + r.item + '" shared', onclick: () => assignTodo(r, next)
      }, [icon('swap'), next ? 'Give to ' + next : 'Make shared']));
    } else if (r.added_by) {
      meta.push(h('span', { text: r.added_by }));
    }
    if (r.pending) meta.push(h('span', { text: 'Saving…' }));
    const label = h('div', { class: 'label' }, [h('span', { class: 'text', text: r.item }), meta.length ? h('div', { class: 'meta' }, meta) : null]);
    if (selecting(tab)) return pickRow(r, color, [label], r.item);
    return h('div', { class: 'row' + (r.done ? ' done' : '') + (r.pending ? ' saving' : ''), style: colorVars(color) }, [
      h('button', { class: 'tick', disabled: !!r.pending, 'aria-label': (r.done ? 'Uncheck ' : 'Check off ') + r.item, onclick: () => toggle(tab, r) }, [h('span', { class: 'box' }, [icon('check')])]),
      label,
      h('button', { class: 'x', disabled: !!r.pending, 'aria-label': 'Remove ' + r.item, onclick: () => removeItem(tab, r) }, [icon('x')])
    ]);
  }

  /** Who a to-do goes to next when you tap its arrow: Dad, then Mom, then shared, and around again. */
  function nextTodoFor(r) {
    const order = (state.data.parents || []).map(p => p.name).concat(['']);
    if (order.length < 2) return null;
    return order[(order.indexOf(todoFor(r)) + 1) % order.length];
  }

  function assignTodo(r, forWho) {
    const before = todoFor(r), id = r.id;
    const give = who => d => { const row = findRow(d, 'Todo', id); if (row) row['for'] = who; };
    change({ action: 'todo_assign', id: id, 'for': forWho }, give(forWho)).then(j => {
      if (j) toast('"' + r.item + '" is ' + (forWho ? forWho + '\'s now.' : 'shared now.'),
        { action: 'Undo', fn: () => change({ action: 'todo_assign', id: id, 'for': before }, give(before)) });
    });
  }

  function removeItem(tab, r) {
    change({ action: 'remove_many', tab: tab, ids: [r.id] }, d => dropRows(d, tab, [r.id])).then(j => {
      if (!j) return;
      const back = tab === 'Shopping'
        ? { action: 'add_many', tab: tab, items: [r.item], category: r.category, added_by: r.added_by }
        : { action: 'add_many', tab: tab, items: [r.item], added_by: r.added_by, 'for': todoFor(r) };
      toast('Removed "' + r.item + '".', { action: 'Undo', fn: () => change(back, d => addLocal(d, back)) });
    });
  }

  function clearButton(tab, rows) {
    const n = rows.filter(r => r.done).length;
    if (!n || selecting(tab)) return null;
    return h('button', { class: 'dashed', text: 'Clear ' + plural(n, 'checked item'), onclick: () => ask(
      'Clear ' + plural(n, 'checked item') + '?', 'They come off the board too.', 'Clear',
      () => change({ action: 'clear_done', tab: tab }, d => { d[LIST_KEY[tab]] = (d[LIST_KEY[tab]] || []).filter(r => !r.done); }), true) });
  }

  function notesList() {
    const rows = state.data.notes || [];
    if (!rows.length) return [h('div', { class: 'empty', text: 'No notes on the board.' })];
    return [selectTools('Notes', rows, 'notes')].concat(rows.map(r => {
      const swatch = h('span', { class: 'swatch', style: 'background:' + (NOTE_LOOK[String(r.color).toLowerCase()] || NOTE_LOOK.yellow) });
      const label = h('div', { class: 'label' }, [h('span', { text: r.text }), r.pending ? h('div', { class: 'meta', text: 'Saving…' }) : null]);
      if (selecting('Notes')) return pickRow(r, '#8D6CFF', [swatch, label], r.text);
      return h('div', { class: 'row' + (r.pending ? ' saving' : '') }, [
        swatch, label,
        h('button', { class: 'x', disabled: !!r.pending, 'aria-label': 'Remove note', onclick: () => {
          change({ action: 'remove_many', tab: 'Notes', ids: [r.id] }, d => dropRows(d, 'Notes', [r.id])).then(j => {
            if (j) toast('Note removed.', { action: 'Undo', fn: () => change({ action: 'add', tab: 'Notes', text: r.text, color: r.color },
              d => { d.notes = (d.notes || []).concat([{ id: tmpId(), text: r.text, color: r.color, pending: true }]); }) });
          });
        } }, [icon('x')])
      ]);
    }));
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

    const parts = [chips, h('button', { class: 'dashed newev', onclick: () => eventForm({ date: now.date }) }, [icon('plus'), 'New event'])];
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
        h('button', { class: 'daylink', 'aria-label': 'Add an event on ' + longDate(k), text: '+ Add', onclick: () => eventForm({ date: k }) }),
        h('a', { class: 'daylink', href: dayLink, target: '_blank', rel: 'noopener', 'aria-label': 'Open ' + longDate(k) + ' in Google Calendar', text: 'Open' })]),
      dinner ? h('div', { class: 'dinner' }, [h('span', { class: 'tag' }, ['Dinner']), h('span', { text: dinner })]) : null,
      list.length ? h('div', { class: 'evs' }, list.map(x => eventRow(x.e, k, x.whole, now))) : h('div', { class: 'empty small', text: 'Nothing planned.' })
    ]);
  }

  /** "tomorrow" or "9 days to go", for countdown events. */
  function daysToGo(from, to) {
    const n = Math.round((keyDate(to) - keyDate(from)) / 86400000);
    return n === 1 ? 'tomorrow' : n + ' days to go';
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
        e.location ? h('span', { class: 'evplace' }, [icon('pin'), h('span', { text: e.location })]) : null,
        e.countdown && e.start_date > now.date ? h('span', { class: 'evplace', text: '⏳ On the board: ' + daysToGo(now.date, e.start_date) }) : null,
        e.pending ? h('span', { class: 'evplace', text: 'Saving…' }) : null
      ])
    ];
    const label = (who.length ? who.join(' and ') + ': ' : '') + (e.title || 'event') + ', ' + (whole ? 'all day' : hm12(startHM) + ' to ' + hm12(endHM)) + (e.location ? ', at ' + e.location : '');
    return CAL_LINK.test(String(e.link || ''))
      ? h('a', { class: 'ev' + (past ? ' past' : ''), href: e.link, target: '_blank', rel: 'noopener', 'aria-label': label + '. Opens in Google Calendar.' }, body)
      : h('div', { class: 'ev' + (past ? ' past' : '') + (e.pending ? ' saving' : ''), 'aria-label': label }, body);
  }

  /**
   * The "New event" form, in a panel over the calendar. It puts the event on the Family Board
   * calendar, so it shows on the board and in Google Calendar too. To change or delete an
   * event, tap it: it opens in Google Calendar.
   * f: what to start with, like { date: '2026-12-20' }. If saving fails, the form comes back as it was.
   * opts (can be left out): { heading, button, note, submit(body, f, names) } for the Inbox's "Fix"
   * button, which uses the same form and then approves the event instead of adding a new one.
   */
  function eventForm(f, problem, opts) {
    const d = state.data;
    if (!d) return;
    opts = opts || {};
    f = Object.assign({ title: '', who: [], date: d.today, allDay: false, start: '', end: '', location: '', countdown: false }, f);
    const lastDay = addDays(d.today, 366);
    const names = people().filter(p => p.kind !== 'family').map(p => p.name);
    const sheet = $('sheet');
    const close = () => { sheet.classList.add('hidden'); sheet.replaceChildren(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    let error = problem || '';

    function draw(focusId) {
      const whoChip = (label, color, pressed, onclick) => h('button', { class: 'chip text who', style: colorVars(color), 'aria-pressed': String(pressed), onclick: onclick },
        [h('span', { class: 'dot' }), label]);
      const chips = names.map(n => whoChip(n, personColor(n), f.who.indexOf(n) !== -1, () => {
        const i = f.who.indexOf(n);
        if (i === -1) f.who.push(n); else f.who.splice(i, 1);
        draw();
      })).concat([whoChip('Family', familyColor(), !f.who.length, () => { f.who = []; draw(); })]);
      sheet.replaceChildren(h('div', { class: 'panel form', onclick: e => e.stopPropagation() }, [
        h('h3', { text: opts.heading || 'New event' }),
        opts.note ? h('p', { class: 'lead', style: 'margin:-4px 0 10px', text: opts.note }) : null,
        error ? h('p', { class: 'formerr', role: 'alert', text: error }) : null,
        h('input', { type: 'text', id: 'evTitle', maxlength: '80', placeholder: 'What is it? Like "Soccer practice"', 'aria-label': 'What the event is', value: f.title,
          oninput: e => { f.title = e.target.value; } }),
        h('div', { class: 'flabel top', text: 'Who' }),
        h('div', { class: 'chips', role: 'group', 'aria-label': 'Who it\'s for' }, chips),
        h('div', { class: 'timing' }, [
          h('label', { class: 'field' }, [h('span', { class: 'flabel', text: 'Day' }),
            h('input', { type: 'date', id: 'evDate', value: f.date, min: d.today, max: lastDay, oninput: e => { f.date = e.target.value; } })]),
          h('label', { class: 'check-line low' }, [
            h('input', { type: 'checkbox', checked: f.allDay, onchange: e => { f.allDay = e.target.checked; draw(); } }), 'All day'])
        ]),
        f.allDay ? null : h('div', { class: 'timing' }, [
          h('label', { class: 'field' }, [h('span', { class: 'flabel', text: 'Starts' }),
            h('input', { type: 'time', id: 'evStart', value: f.start, oninput: e => { f.start = e.target.value; } })]),
          h('label', { class: 'field' }, [h('span', { class: 'flabel', text: 'Ends (blank = 1 hour)' }),
            h('input', { type: 'time', id: 'evEnd', value: f.end, oninput: e => { f.end = e.target.value; } })])
        ]),
        h('input', { type: 'text', class: 'gap', maxlength: '80', placeholder: 'Where (you can leave it blank)', 'aria-label': 'Where', value: f.location,
          oninput: e => { f.location = e.target.value; } }),
        // Shows "9 days  Zoo trip" at the top of the board until the day comes.
        h('label', { class: 'check-line low' }, [
          h('input', { type: 'checkbox', checked: f.countdown, onchange: e => { f.countdown = e.target.checked; } }), 'Count down on the board']),
        h('div', { class: 'acts' }, [
          h('button', { class: 'soft-btn', text: 'Cancel', onclick: close }),
          h('button', { class: 'main-btn', text: opts.button || 'Add event', onclick: save })
        ])
      ]));
      const el = $(focusId || '');
      if (el) el.focus();
    }

    function save() {
      const title = f.title.replace(/\s+/g, ' ').trim();
      const why = !title ? ['Type what the event is first.', 'evTitle']
        : !/^\d{4}-\d{2}-\d{2}$/.test(f.date) || f.date < d.today || f.date > lastDay ? ['Pick a day from today to a year from now.', 'evDate']
        : !f.allDay && !f.start ? ['Pick a start time, or tick All day.', 'evStart']
        : !f.allDay && f.end && f.end <= f.start ? ['The end time has to be after the start time.', 'evEnd']
        : null;
      if (why) { error = why[0]; draw(why[1]); return; }
      close();
      const body = { action: 'event_add', title: title, who: f.who.slice(), date: f.date, all_day: f.allDay,
        start: f.allDay ? '' : f.start, end: f.allDay ? '' : f.end, location: f.location.replace(/\s+/g, ' ').trim() };
      if (f.countdown) body.countdown = true;
      if (opts.submit) { opts.submit(body, f, names); return; }
      toast('Adding "' + title + '" to the calendar…');
      change(body, data => addEventLocal(data, body, names), {
        failed: j => eventForm(f, (j && j.error) || 'No connection, so it didn\'t save. Try again when you have signal.')
      }).then(j => { if (j) toast('"' + title + '" is on the calendar for ' + dayLabel(body.date) + '.'); });
    }

    sheet.onclick = close;
    sheet.classList.remove('hidden');
    document.addEventListener('keydown', onKey);
    draw(problem ? null : 'evTitle');
  }

  /** Shows a new event on the calendar while it saves. Everyone picked is the same as Family. */
  function addEventLocal(d, body, names) {
    if (!Array.isArray(d.events)) return;
    const who = body.who.length === names.length ? [] : body.who.slice();
    let endDate = body.date, end = body.end;
    if (!body.all_day && !end) {
      const p = body.start.split(':').map(Number);
      const mins = p[0] * 60 + p[1] + 60;
      if (mins >= 24 * 60) endDate = addDays(body.date, 1);
      end = String(Math.floor(mins / 60) % 24).padStart(2, '0') + ':' + String(mins % 60).padStart(2, '0');
    }
    d.events.push({ id: tmpId(), title: body.title, who: who, all_day: body.all_day,
      start: body.all_day ? '' : body.date + 'T' + body.start, end: body.all_day ? '' : endDate + 'T' + end,
      start_date: body.date, end_date: endDate, location: body.location, countdown: !!body.countdown, pending: true });
  }

  // ----- Kids tab -----

  /** Lists or Stats, at the top of the Kids tab. */
  function kidsViewSwitch() {
    return h('div', { class: 'seg full top', role: 'group', 'aria-label': 'Lists or stats' }, [['lists', 'Lists'], ['stats', 'Stats']].map(x => h('button', {
      'aria-pressed': String(state.kidsView === x[0]), text: x[1],
      onclick: () => {
        state.kidsView = x[0]; saveLocal(STORE.kidsView, x[0]); state.select = null;
        render(); window.scrollTo(0, 0);
        if (x[0] === 'stats') freshStats();
      }
    })));
  }

  function kidsScreen() {
    if (state.kidsView === 'stats') return [kidsViewSwitch()].concat(statsScreen());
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
      onclick: () => {
        state.kid = k.name; saveLocal(STORE.kid, k.name);
        state.routine.open = false; state.routine.also = {}; state.routineEdit = null; state.kidAlso = {}; state.select = null;
        render();
      }
    }, [h('span', { class: 'av', text: k.name.charAt(0).toUpperCase() }), k.name])));

    // The nightly job builds each day's lists at 3 AM. If it didn't run, the board or this app
    // built them later in the morning instead (Nightly.gs), and this says so.
    const by = d.today_built_by;
    const builtNote = by === 'board' || by === 'app' ? h('div', { class: 'card warn' }, [
      h('b', { text: 'The 3 AM job didn\'t run last night.' }),
      h('p', { text: 'The ' + (by === 'board' ? 'board' : 'app') + ' built today\'s lists instead, so the routines are all there. ' +
        'To fix the 3 AM job, open Apps Script, pick setupNightlyTrigger and click Run.' })
    ]) : null;

    const todayCard = h('section', { class: 'card', style: colorVars(c) }, [
      h('h2', {}, ['Today', h('span', { class: 'sub', text: todays.length ? done + ' of ' + todays.length + ' done' : '' })]),
      todays.length ? h('div', { class: 'progress' }, [h('i', { style: 'width:' + Math.round(done / todays.length * 100) + '%' })]) : null,
      selectTools('Daily', todays.concat(later), kid.name + '\'s tasks')
    ].concat(todays.length ? todays.map(t => taskRow(kid, t, c)) : [h('div', { class: 'empty', text: 'Nothing on ' + kid.name + '\'s list today.' })]));

    const laterCard = later.length ? h('section', { class: 'card', style: colorVars(c) }, [h('h2', {}, ['Coming up'])].concat(groupByDate(later).map(g =>
      [h('div', { class: 'group', text: dayLabel(g.date) })].concat(g.rows.map(t => taskRow(kid, t, c)))).reduce((a, b) => a.concat(b), []))) : null;

    const taskKids = [kid.name].concat(otherKids(kid).filter(k => state.kidAlso[k.name]).map(k => k.name));
    const addCard = h('section', { class: 'card', style: colorVars(c) }, [
      h('h2', {}, ['Add tasks', whenSwitch('kidWhen')]),
      h('textarea', { id: 'kidText', rows: '3', placeholder: 'One task per line', 'aria-label': 'Tasks for ' + andList(taskKids), value: state.kidText,
        oninput: e => { state.kidText = e.target.value; grow(e.target); } }),
      iconChips('kidIcon'),
      timingFields(state.kidTiming)
    ].concat(alsoBoxes(kid, state.kidAlso), [
      h('button', { class: 'main-btn wide', text: 'Add to ' + andList(taskKids) + '\'s ' + (taskKids.length > 1 ? 'lists' : 'list'), onclick: () => addKidTasks(kid, taskKids) })
    ]));

    return [kidsViewSwitch(), picker, builtNote, h('div', { class: 'cols two' }, [h('div', {}, [todayCard, laterCard]), h('div', {}, [addCard, routinesCard(kid, c)])])];
  }

  function otherKids(kid) { return (state.data.kids || []).filter(k => k.name !== kid.name); }

  /** "<name> too" tick boxes, so one add goes on more than one kid's list. picked: { <name>: true } */
  function alsoBoxes(kid, picked) {
    return otherKids(kid).map(k => h('label', { class: 'check-line' }, [
      h('input', { type: 'checkbox', checked: !!picked[k.name], onchange: e => { picked[k.name] = e.target.checked; render(); } }),
      h('span', { class: 'dot', style: '--c:' + kidColor(k) }), k.name + ' too'
    ]));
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
    if (t.pending) tags.push(h('span', { text: 'Saving…' }));
    const icoEl = h('span', { class: 'ico', text: t.icon || '⭐' });
    const label = h('div', { class: 'label' }, [h('span', { class: 'text', text: t.task }), h('div', { class: 'meta' }, tags)]);
    if (selecting('Daily')) return pickRow(t, c, [icoEl, label], t.task + (t.date === state.data.today ? '' : ', ' + dayLabel(t.date)));
    const isToday = t.date === state.data.today;
    return h('div', { class: 'row' + (t.done ? ' done' : '') + (t.pending ? ' saving' : ''), style: colorVars(c) }, [
      isToday ? h('button', { class: 'tick', disabled: !!t.pending, 'aria-label': (t.done ? 'Uncheck ' : 'Check off ') + t.task, onclick: () => toggle('Daily', t) }, [h('span', { class: 'box' }, [icon('check')])]) : null,
      icoEl, label,
      h('button', { class: 'x', disabled: !!t.pending, 'aria-label': 'Remove ' + t.task, onclick: () => removeTask(kid, t) }, [icon('x')])
    ]);
  }

  function removeTask(kid, t) {
    const routine = t.source === 'template';
    ask('Take "' + t.task + '" off ' + kid.name + '\'s list' + (t.date === state.data.today ? ' today' : ' for ' + dayLabel(t.date)) + '?',
      routine ? 'It\'s a routine, so it comes back on its next day. To stop it for good, use Routines.' : 'This is a one-off, so it won\'t come back.',
      'Take it off', () => {
        change({ action: 'remove_many', tab: 'Daily', ids: [t.id] }, d => dropRows(d, 'Daily', [t.id]))
          .then(j => { if (j) toast('Taken off ' + kid.name + '\'s list.'); });
      }, true);
  }

  /** Tasks from the Kids tab, for this kid and any kids ticked "too". */
  function addKidTasks(kid, kids) {
    const items = splitItems(state.kidText, false);
    if (!items.length) { toast('Type a task first. One per line for several.'); const t = $('kidText'); if (t) t.focus(); return; }
    if (items.length > MAX_BULK) { toast('That\'s more than ' + MAX_BULK + ' at once.', { bad: true }); return; }
    if (!timingOk(state.kidTiming)) return;
    const typed = { text: state.kidText, timing: state.kidTiming, also: state.kidAlso };
    const body = { action: 'add_many', tab: 'Daily', date: state.kidWhen, icon: state.kidIcon, items: items,
      minutes: state.kidTiming.minutes, at: state.kidTiming.at };
    // One kid: the name alone. Several: the list. (An older web app that doesn't know "kids"
    // then says "Pick <kid> or <kid>" instead of quietly adding to just one.)
    if (kids.length > 1) body.kids = kids; else body.kid = kids[0];
    const when = state.kidWhen;
    state.kidText = '';
    state.kidTiming = { minutes: '', at: '' };
    state.kidAlso = {};
    change(body, d => addLocal(d, body), { failed: () => {
      if (!state.kidText) { state.kidText = typed.text; state.kidTiming = typed.timing; state.kidAlso = typed.also; render(); }
    } }).then(j => {
      if (!j) return;
      let msg = j.added ? 'Added ' + plural(j.added, 'task') + ' for ' + when + (kids.length > 1 ? ' (' + andList(kids) + ')' : '') + '.' : '';
      if ((j.skipped || []).length) msg += ' ' + (j.skipped.length === 1 ? '"' + j.skipped[0] + '" was' : j.skipped.length + ' were') + ' already there.';
      toast(msg.trim(), j.added ? { action: 'Undo', fn: () => change({ action: 'remove_many', tab: 'Daily', ids: j.ids }, d => dropRows(d, 'Daily', j.ids)) } : {});
    });
  }

  /**
   * The "Timer" and "Remind at" boxes. obj keeps what's typed (minutes, at).
   * On the board, tapping a task with a timer asks "Start 15 minutes?", and it checks itself off when time's up.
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
      list.push(h('div', { class: 'row' + (rt.pending ? ' saving' : ''), style: colorVars(c) }, [
        h('span', { class: 'ico', text: rt.icon || '⭐' }),
        h('div', { class: 'label' }, [h('span', { text: rt.task }), h('div', { class: 'meta' }, [
          h('span', { class: 'tag', text: daysLabel(rt.days) }), rt.today ? h('span', { class: 'tag', text: 'Today' }) : null].concat(timingTags(rt),
          [rt.pending ? h('span', { text: 'Saving…' }) : null]))]),
        h('button', { class: 'x', disabled: !!rt.pending, 'aria-label': 'Timer and reminder for ' + rt.task, 'aria-pressed': String(!!ed && ed.key === rt.key),
          onclick: () => { state.routineEdit = ed && ed.key === rt.key ? null : { key: rt.key, minutes: rt.minutes ? String(rt.minutes) : '', at: rt.at || '' }; render(); } }, [icon('clock')]),
        h('button', { class: 'x', disabled: !!rt.pending, 'aria-label': 'Stop ' + rt.task, onclick: () => stopRoutine(kid, rt) }, [icon('x')])
      ]));
      if (ed && ed.key === rt.key) {
        list.push(h('div', { class: 'editbox' }, [
          timingFields(ed),
          h('div', { class: 'row-top' }, [
            h('button', { class: 'soft-btn', text: 'Cancel', onclick: () => { state.routineEdit = null; render(); } }),
            h('button', { class: 'main-btn', text: 'Save', onclick: () => saveRoutineTiming(kid, rt) })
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
      const forKids = [kid.name].concat(otherKids(kid).filter(k => r.also[k.name]).map(k => k.name));
      parts.push(
        h('div', { class: 'group', text: 'New routine for ' + andList(forKids) }),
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
        timingFields(r)
      );
      alsoBoxes(kid, r.also).forEach(x => parts.push(x));
      parts.push(
        runsToday ? h('label', { class: 'check-line' }, [
          h('input', { type: 'checkbox', checked: r.today, onchange: e => { r.today = e.target.checked; } }), 'Put it on today\'s list too']) : null,
        h('div', { class: 'row-top' }, [
          h('button', { class: 'soft-btn', text: 'Cancel', onclick: () => { r.open = false; render(); } }),
          h('button', { class: 'main-btn', text: 'Add routine', onclick: () => addRoutine(kid, forKids) })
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

  /** A routine for this kid and any kids ticked "too". The form closes at once and comes back if it doesn't save. */
  function addRoutine(kid, kids) {
    const r = state.routine;
    const task = String(r.task || '').trim();
    if (!task) { toast('Type the routine first, like "Go to school".'); const t = $('routineTask'); if (t) t.focus(); return; }
    const days = routineDays();
    if (!days) { toast('Pick at least one day.'); return; }
    if (!timingOk(r)) return;
    const body = { action: 'routine_add', task: task, icon: r.icon, days: days, today: r.today, minutes: r.minutes, at: r.at };
    if (kids.length > 1) body.kids = kids; else body.kid = kids[0];
    const form = r;
    state.routine = newRoutineForm();
    const onToday = r.today && routineRunsOn(days, state.data.today);
    change(body, d => {
      kids.forEach(name => {
        const k = (d.kids || []).find(x => x.name === name);
        if (!k) return;
        k.routines = (k.routines || []).concat([{ key: tmpId(), task: task, icon: body.icon, days: days, today: routineRunsOn(days, d.today),
          minutes: Number(body.minutes) || 0, at: body.at || '', pending: true }]);
        if (onToday) addLocal(d, { tab: 'Daily', kid: name, date: 'today', items: [task], icon: body.icon, minutes: body.minutes, at: body.at });
      });
    }, { failed: () => { if (!state.routine.open) { state.routine = form; render(); } } }).then(j => {
      if (!j) return;
      const added = j.added_for || kids;
      let msg = '"' + task + '" added for ' + andList(added) + ' (' + daysLabel(days).toLowerCase() + ')' + (j.added_today ? ', starting today.' : '.');
      if ((j.skipped || []).length) msg += ' ' + andList(j.skipped) + (j.skipped.length > 1 ? ' already have it.' : ' already has it.');
      toast(msg);
    });
  }

  function saveRoutineTiming(kid, rt) {
    const ed = state.routineEdit;
    if (!ed || !timingOk(ed)) return;
    const key = rt.key, minutes = Number(ed.minutes) || 0, at = ed.at || '';
    state.routineEdit = null;
    change({ action: 'routine_edit', key: key, minutes: ed.minutes, at: ed.at }, d => {
      (d.kids || []).forEach(k => (k.routines || []).forEach(x => { if (x.key === key) { x.minutes = minutes; x.at = at; } }));
    }).then(j => {
      if (!j) return;
      const parts = [j.minutes ? j.minutes + ' min timer' : 'no timer', j.at ? 'reminder at ' + hm12(j.at) : 'no reminder'];
      toast('"' + rt.task + '": ' + parts.join(', ') + '.' + (j.changed_today ? ' Today\'s list too.' : ''));
    });
  }

  function stopRoutine(kid, rt) {
    ask('Stop "' + rt.task + '" for ' + kid.name + '?', 'It won\'t come back on ' + daysLabel(rt.days).toLowerCase() + '. Today\'s copy comes off too if it isn\'t checked off.', 'Stop it', () => {
      const key = rt.key, name = kid.name, task = rt.task;
      change({ action: 'routine_remove', key: key }, d => {
        const k = (d.kids || []).find(x => x.name === name);
        if (!k) return;
        k.routines = (k.routines || []).filter(x => x.key !== key);
        k.tasks = (k.tasks || []).filter(t => !(t.date === d.today && t.source === 'template' && !t.done && sameText(t.task, task)));
      }).then(j => { if (j) toast(j.removed ? '"' + task + '" stopped.' : 'That routine was already gone.'); });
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

  // ----- Ask tab (Ask Claude) -----
  // Ask a question about the family's week, or ask it to add things. What it adds happens
  // right away, and its card has an Undo button for 10 minutes. Below: what was asked on
  // the board and in the app in the last 30 days.

  // Ready questions under the box. These only ask; nothing gets added from them.
  const ASK_IDEAS = ['What\'s on this weekend?', 'What\'s for dinner this week?', 'What do the kids have left today?', 'What\'s the weather this week?'];

  function askScreen() {
    const d = state.data;
    if (d.ask_on === undefined) {
      return [h('div', { class: 'card empty', text: 'Ask Claude needs the newest Apps Script code. See Part L in the README.' })];
    }
    if (!d.ask_on) {
      return [h('div', { class: 'card empty', text: 'Ask Claude needs the Claude key in Apps Script (CLAUDE_API_KEY in Script Properties, from Part J).' }), askLogCard()];
    }
    const box = h('input', {
      type: 'text', id: 'askText', maxlength: '300', autocomplete: 'off', enterkeyhint: 'send',
      placeholder: state.askChat.length ? 'Ask a follow-up…' : 'Ask anything, or "add milk and eggs"', 'aria-label': 'Your question',
      value: state.askText, disabled: state.asking,
      oninput: e => { state.askText = e.target.value; },
      onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); askClaude(state.askText); } }
    });
    const parts = [
      h('div', { class: 'entry' }, [
        h('div', { class: 'askrow' }, [box,
          h('button', { class: 'main-btn', text: state.asking ? 'Asking…' : 'Ask', disabled: state.asking, onclick: () => askClaude(state.askText) })]),
        h('div', { class: 'hint', text: state.asking ? 'Claude is thinking…' : 'What it adds goes on right away. Each answer has Undo for 10 minutes.' })
      ])
    ];
    if (!state.askChat.length) {
      parts.push(h('div', { class: 'chips askideas' }, ASK_IDEAS.map(q => h('button', { class: 'chip text', text: q, disabled: state.asking, onclick: () => askClaude(q) }))));
    } else {
      parts.push(h('div', { class: 'askchat' }, state.askChat.slice().reverse().map(askCard)));
      if (!state.asking) parts.push(h('button', { class: 'dashed', text: 'New question (start over)', onclick: () => { state.askChat = []; render(); } }));
    }
    parts.push(askLogCard());
    return parts;
  }

  /** One question and its answer, with what was added and Undo. */
  function askCard(x) {
    const canUndo = x.askId && !x.undone && Date.now() < x.undoUntil;
    return h('section', { class: 'card askcard' + (x.error ? ' problem' : '') }, [
      h('div', { class: 'askq', text: x.q }),
      x.pending ? h('div', { class: 'aska muted', text: 'Thinking…' }) : null,
      x.a ? h('div', { class: 'aska', text: x.a }) : null,
      x.error ? h('div', { class: 'aska', text: x.error }) : null,
      (x.added || []).length ? h('ul', { class: 'askadded' + (x.undone ? ' undone' : '') }, x.added.map(a => h('li', {}, [icon('check'), h('span', { text: a })]))) : null,
      (x.notes || []).map(n => h('div', { class: 'asknote', text: n })),
      x.undone ? h('div', { class: 'asknote', text: 'Undone: those were taken back off.' }) : null,
      canUndo ? h('div', { class: 'row-acts askacts' }, [h('button', { class: 'soft-btn', text: 'Undo', onclick: () => askUndo(x) })]) : null
    ].reduce((all, c) => all.concat(c), []));
  }

  /** Sends a question. The last 3 in this conversation go along, so "and Sunday?" works. */
  async function askClaude(question) {
    question = String(question || '').replace(/\s+/g, ' ').trim();
    if (!question || state.asking) return;
    const history = state.askChat.filter(x => x.a && !x.error).slice(-3).map(x => ({ q: x.q, a: x.a }));
    const entry = { q: question, pending: true };
    state.askChat.push(entry);
    state.asking = true;
    state.askText = '';
    if (document.activeElement) document.activeElement.blur();
    render();
    let j = null, offline = false;
    try { j = await api({ action: 'ask', question: question, who: whoAmI(), history: history }, 90000); } catch (e) { offline = true; }
    state.asking = false;
    entry.pending = false;
    if (j && j.ok) {
      entry.a = j.answer;
      entry.added = j.added || [];
      entry.notes = j.notes || [];
      if (j.undo) { entry.askId = j.ask_id; entry.undoUntil = Date.now() + (j.undo_minutes || 10) * 60000; }
      if (j.data) setData(j.data);
      else load();   // the Ask tab's list of questions has this one now
    } else {
      if (notAllowed(j)) state.problem = NOT_ALLOWED_TEXT;
      entry.error = offline ? 'No connection. Try again when you have signal.' : ((j && j.error) || 'That didn\'t work. Try again.');
      state.askText = question;   // back in the box, to try again
    }
    render();
  }

  async function askUndo(x) {
    let j = null;
    try { j = await api({ action: 'ask_undo', ask_id: x.askId }); } catch (e) { j = null; }
    if (j && j.ok) {
      x.undone = true;
      if (j.data) setData(j.data);
      toast('Undone.');
    } else {
      toast((j && j.error) || 'No connection, so it wasn\'t undone. Try again.', { bad: true });
    }
    render();
  }

  /** What was asked in the last 30 days, on the board and in the app, newest first. */
  function askLogCard() {
    const rows = state.data.asks || [];
    const imp = state.data.importer;
    const open = state.askLogAll ? rows : rows.slice(0, 6);
    return h('section', { class: 'card' }, [
      h('h2', {}, [h('span', { text: 'Asked lately' }), h('span', { class: 'sub', text: 'board and app, kept 30 days' })]),
      rows.length ? null : h('div', { class: 'empty small', text: 'Nothing asked yet. Questions from the board show up here too.' })
    ].concat(open.map(r => h('div', { class: 'asklog' }, [
      h('div', { class: 'meta' }, [
        h('span', { class: 'tag' + (r.where === 'board' ? ' warm' : ' cool'), text: r.where === 'board' ? 'Board' : 'App' }),
        h('span', { text: [r.who, whenLabel(r.asked_at)].filter(Boolean).join(' · ') }),
        r.status === 'undone' ? h('span', { class: 'tag', text: 'Undone' }) : null
      ]),
      h('div', { class: 'askq small', text: r.question }),
      h('div', { class: 'aska small', text: r.answer }),
      r.added ? h('div', { class: 'asknote', text: r.added }) : null
    ])), [
      rows.length > 6 ? h('button', { class: 'dashed', text: state.askLogAll ? 'Show fewer' : 'Show all ' + rows.length, onclick: () => { state.askLogAll = !state.askLogAll; render(); } }) : null,
      imp ? h('p', { class: 'lead', text: 'Claude this month (email import and Ask together): $' + Number(imp.cost || 0).toFixed(2) + ' of $' + imp.limit + '.' }) : null
    ]));
  }


  // ----- Inbox tab -----
  //
  // What Claude found in forwarded emails, one card per email, waiting for one of you to
  // approve it. Music practice waits here too. Nothing reaches the board until you approve it.

  // How each kind of suggestion looks: its icon and its tag.
  const KIND_LOOK = {
    event: ['calendar', 'Calendar'], task: ['star', 'Kid task'], shopping: ['cart', 'Shopping'],
    todo: ['check', 'To-do'], note: ['note', 'Note'], nothing: ['mail', ''], problem: ['alert', '']
  };

  function inboxRows() { return ((state.data && state.data.inbox) || []).filter(r => String(r.status).toLowerCase() === 'pending'); }
  function waitingMusic() { return ((state.data && state.data.pending) || []).filter(p => String(p.status).toLowerCase() === 'pending'); }
  /** 'Teacher Name <teacher@school.org>' -> 'Teacher Name' */
  function senderName(from) {
    const s = String(from || '').trim();
    const m = s.match(/^"?([^"<]+?)"?\s*<[^<>]+>$/);
    return m ? m[1].trim() : s;
  }
  /** Who sent it, for matching: their email address if there is one, otherwise their name. */
  function senderKey(from) {
    const m = String(from || '').match(/[^\s<>"']+@[^\s<>"']+/);
    return (m ? m[0] : String(from || '')).trim().toLowerCase();
  }
  /** '2026-12-17T15:04' -> 'Today 3:04 PM' */
  function whenLabel(stamp) {
    const m = String(stamp || '').match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/);
    return m ? dayLabel(m[1]) + ' ' + hm12(m[2]) : '';
  }
  function whoAmI() { return (state.setup && state.setup.w) || ''; }

  function inboxScreen() {
    const d = state.data;
    const imp = d.importer || null;
    // One card per email, newest first.
    const emails = [];
    inboxRows().forEach(r => {
      let g = emails.find(e => e.id === r.email_id);
      if (!g) { g = { id: r.email_id, subject: r.subject, from: r.from, received: r.received_at, summary: r.note, rows: [] }; emails.push(g); }
      g.rows.push(r);
    });
    emails.sort((a, b) => (a.received < b.received ? 1 : a.received > b.received ? -1 : 0));
    const nothing = !emails.length && !waitingMusic().length;
    return [
      imp && imp.problem ? h('div', { class: 'card problem' }, [h('b', { text: imp.problem })]) : null,
      nothing ? h('div', { class: 'card empty', text: imp ? 'Nothing waiting. Forward a school or teacher email to the address below, and what Claude finds shows up here for you to approve.'
        : 'Nothing waiting. Music practice from the teacher\'s email shows up here for you to approve.' }) : null
    ].concat(emails.map(emailCard), [musicWaitCard(), musicRunCard(), importCard(imp)]);
  }

  function emailCard(g) {
    const real = g.rows.filter(r => r.kind !== 'nothing' && r.kind !== 'problem');
    return h('section', { class: 'card mailcard', style: '--c:#FF8A00' }, [
      h('h2', {}, [h('span', { text: g.subject || '(no subject)' }),
        real.length > 1 ? h('button', { class: 'soft-btn good', text: 'Approve all', onclick: () => approveInbox(real) }) : null]),
      h('div', { class: 'meta', text: [senderName(g.from), whenLabel(g.received)].filter(Boolean).join(' · ') }),
      g.summary ? h('p', { class: 'lead', text: g.summary }) : null
    ].concat(g.rows.map(inboxRow)));
  }

  /** One suggestion: what it is, where it would go, and the buttons. */
  function inboxRow(r) {
    const look = KIND_LOOK[r.kind] || KIND_LOOK.note;
    if (r.kind === 'nothing' || r.kind === 'problem') {
      return h('div', { class: 'row stack' }, [
        h('span', { class: 'ico muted' }, [icon(look[0])]),
        h('div', { class: 'label' }, [h('span', { text: r.kind === 'problem' ? 'Couldn\'t read this email. ' + r.title : 'Nothing to put on the board.' })]),
        h('div', { class: 'row-acts' }, [h('button', { class: 'soft-btn', text: 'OK', 'aria-label': 'Clear this from the inbox', onclick: () => approveInbox([r]) })])
      ]);
    }
    const who = String(r.who || '').split(',').map(n => n.trim()).filter(Boolean);
    const color = r.kind === 'shopping' ? (CATEGORY_LOOK[String(r.category).toLowerCase()] || CATEGORY_LOOK.other)[0]
      : r.kind === 'todo' ? TODO_COLOR : r.kind === 'note' ? '#E0B400' : who.length === 1 ? personColor(who[0]) : familyColor();
    const meta = [h('span', { class: 'tag', text: look[1] })];
    const add = text => { if (text) meta.push(h('span', { text: text })); };
    if (r.kind === 'event') {
      add(who.length ? who.join(', ') : 'Family');
      add(r.end_date && r.end_date > r.date ? niceDate(r.date) + ' – ' + niceDate(r.end_date) : dayLabel(r.date));
      add(r.all_day || !r.start ? 'All day' : hm12(r.start) + (r.end ? ' – ' + hm12(r.end) : ''));
      add(r.place);
    } else if (r.kind === 'task') {
      add(r.who); add('on ' + dayLabel(r.date) + '\'s list');
    } else if (r.kind === 'shopping') {
      add(r.category);
    } else if (r.kind === 'todo') {
      add(todoFor(r) || 'Either of you');
    } else if (r.kind === 'note') {
      add('Sticky note on the board');
    }
    return h('div', { class: 'row stack', style: colorVars(color) }, [
      h('span', { class: 'ico muted' }, [icon(look[0])]),
      h('div', { class: 'label' }, [h('span', { text: r.title }), h('div', { class: 'meta' }, meta)]),
      h('div', { class: 'row-acts' }, [
        r.kind === 'event' ? h('button', { class: 'soft-btn', text: 'Fix', 'aria-label': 'Change ' + r.title + ' before approving it', onclick: () => fixEvent(r) }) : null,
        h('button', { class: 'soft-btn good', text: 'Approve', 'aria-label': 'Approve ' + r.title, onclick: () => approveInbox([r]) }),
        h('button', { class: 'soft-btn bad', text: 'No', 'aria-label': 'Say no to ' + r.title, onclick: () => rejectInbox(r) })
      ])
    ]);
  }

  /** Takes suggestions off the screen while they save. */
  function dropInbox(ids) { return d => { d.inbox = (d.inbox || []).filter(r => ids.indexOf(r.id) === -1); }; }

  function approveInbox(rows) {
    const ids = rows.map(r => r.id);
    change({ action: 'inbox_approve', ids: ids, added_by: whoAmI() }, dropInbox(ids)).then(j => {
      if (!j) return;
      // Some went on and some couldn't (the ones that couldn't come back with the reason).
      if (j.problems && j.problems.length) toast('Couldn\'t add ' + j.problems[0], { bad: true });
      else if (j.notes && j.notes.length) toast(j.notes[0]);
      else toast(approvedText(rows));
    });
  }
  function approvedText(rows) {
    const real = rows.filter(r => r.kind !== 'nothing' && r.kind !== 'problem');
    if (!real.length) return 'Cleared.';
    if (real.length > 1) return 'Approved all ' + real.length + '.';
    const r = real[0];
    return {
      event: '"' + r.title + '" is on the calendar.',
      task: 'On ' + r.who + '\'s list for ' + dayLabel(r.date) + '.',
      shopping: 'On the shopping list.',
      todo: 'On the to-do list.',
      note: 'The note is on the board.'
    }[r.kind] || 'Approved.';
  }
  function rejectInbox(r) {
    change({ action: 'inbox_reject', ids: [r.id] }, dropInbox([r.id])).then(j => { if (j) toast('Left off.'); });
  }

  /** "Fix": the event form, filled in with what Claude found. Saving it approves the event. */
  function fixEvent(r) {
    const f = { title: r.title, who: String(r.who || '').split(',').map(n => n.trim()).filter(Boolean), date: r.date,
      allDay: !!r.all_day || !r.start, start: r.start || '', end: r.end || '', location: r.place || '' };
    const opts = {
      heading: 'Fix, then approve',
      button: 'Approve',
      note: r.end_date && r.end_date > r.date ? 'It lasts until ' + niceDate(r.end_date) + '. Moving the first day makes it a one-day event.' : '',
      submit: (body, form, names) => {
        toast('Adding "' + body.title + '" to the calendar…');
        const edit = { title: body.title, who: body.who, date: body.date, all_day: body.all_day, start: body.start, end: body.end, location: body.location, countdown: !!body.countdown };
        change({ action: 'inbox_approve', ids: [r.id], added_by: whoAmI(), edit: edit }, d => { dropInbox([r.id])(d); addEventLocal(d, body, names); }, {
          failed: j => eventForm(form, (j && j.error) || 'No connection, so it didn\'t save. Try again when you have signal.', opts)
        }).then(j => { if (j) toast('"' + body.title + '" is on the calendar for ' + dayLabel(body.date) + '.'); });
      }
    };
    eventForm(f, '', opts);
  }

  /** The forwarding address, "Check now", and what Claude has cost this month. */
  function importCard(imp) {
    if (!imp) return null;   // a web app from before email import
    const ready = imp.on && imp.key;
    const copy = () => {
      const done = () => toast('Copied. Forward school and teacher emails to it.');
      const hold = () => toast('Press and hold the address to copy it.');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(imp.address).then(done, hold);
      else hold();
    };
    const status = !imp.key ? 'Not ready yet: the Claude key isn\'t set. See the setup steps.'
      : !imp.on ? 'Not turned on yet: run setupImport in Apps Script.'
      : 'Checks every 10 minutes' + (imp.last_run ? ' · last ' + whenLabel(imp.last_run) : '') +
        ' · Claude this month $' + Number(imp.cost || 0).toFixed(2) + ' of $' + imp.limit;
    return h('section', { class: 'card' }, [
      h('h2', {}, ['Add from email', ready ? h('button', { class: 'soft-btn', text: state.checking ? 'Checking…' : 'Check now', disabled: !!state.checking, onclick: checkNow }) : null]),
      h('p', { class: 'lead', style: 'margin:0', text: 'Forward an email from school, a teacher or a coach to this address. Claude reads it, and any PDF or picture with it, and puts what it finds here for you to approve.' }),
      imp.address ? h('div', { class: 'addr' }, [h('code', { text: imp.address }), h('button', { class: 'soft-btn', text: 'Copy', onclick: copy })]) : null,
      h('div', { class: 'meta', text: status })
    ]);
  }

  /** Checks for forwarded emails right now. Claude can take a little while to read them. */
  async function checkNow() {
    if (state.checking || !state.setup) return;
    state.checking = true;
    render();
    const changesBefore = changeCount;
    try {
      const j = await api({ action: 'inbox_check' }, 180000);
      if (j && j.ok) {
        if (j.data && changeCount === changesBefore && !savingCount()) { savedNoData = []; setData(j.data); }
        toast(j.checked ? 'Read ' + plural(j.checked, 'email') + ', found ' + plural(j.found, 'thing') + '.' + (j.waiting ? ' ' + j.waiting + ' more next time.' : '')
          : (j.message || 'No new emails.'));
      } else {
        toast(notAllowed(j) ? NOT_ALLOWED_TEXT : ((j && j.error) || 'Couldn\'t check right now.'), { bad: true });
      }
    } catch (e) {
      toast('No connection, so it couldn\'t check. Try again when you have signal.', { bad: true });
    }
    state.checking = false;
    paintTop();
    render();
  }

  // ----- Music practice (in the Inbox tab) -----
  //
  // Practice from the music teacher's email runs every music day until the teacher's next
  // email is approved. Practice added straight to the sheet runs until its to_date.

  function musicRange(p) {
    const md = k => { const d = keyDate(k); return MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate(); };
    if (p.from) return 'starts ' + dayLabel(p.from_date) + ', until the next email';
    if (!p.from_date || !p.to_date) return p.to_date ? 'until ' + md(p.to_date) : '';
    return p.from_date.slice(0, 7) === p.to_date.slice(0, 7) ? md(p.from_date) + '–' + keyDate(p.to_date).getUTCDate() : md(p.from_date) + ' – ' + md(p.to_date);
  }
  function kidOf(name) { return (state.data.kids || []).find(k => k.name === name); }

  function musicWaitCard() {
    const waiting = waitingMusic();
    if (!waiting.length) return null;
    return h('section', { class: 'card', style: '--c:#FF8A00' }, [
      h('h2', {}, ['Music practice', waiting.length > 1 ? h('button', { class: 'soft-btn good', text: 'Approve all',
        onclick: () => approve(waiting.map(p => p.id), true) }) : null])
    ].concat(waiting.map(p => h('div', { class: 'row stack', style: colorVars(kidColor(kidOf(p.kid))) }, [
      h('span', { class: 'ico muted' }, [icon('music')]),
      h('div', { class: 'label' }, [h('span', { text: p.task }),
        h('div', { class: 'meta', text: [p.kid, senderName(p.from), musicRange(p)].filter(Boolean).join(' · ') })]),
      h('div', { class: 'row-acts' }, [
        h('button', { class: 'soft-btn good', text: 'Approve', 'aria-label': 'Approve ' + p.task, onclick: () => approve([p.id]) }),
        h('button', { class: 'soft-btn bad', text: 'No', 'aria-label': 'Say no to ' + p.task, onclick: () => reject(p) })
      ])
    ]))));
  }

  function musicRunCard() {
    const today = state.data.today;
    const running = (state.data.pending || []).filter(p => String(p.status).toLowerCase() === 'approved');
    if (!running.length) return null;
    // From an email: "until the next email", or the day it ends once the next email is approved.
    const until = p => {
      if (!p.from) return p.to_date ? 'until ' + niceDate(p.to_date) : '';
      const replaced = running.some(q => q !== p && q.kid === p.kid && senderKey(q.from) === senderKey(p.from) && q.from_date > p.from_date);
      if (replaced) return p.to_date < today ? 'ended' : 'last day ' + dayLabel(p.to_date);
      return p.from_date > today ? 'starts ' + dayLabel(p.from_date) + ', until the next email' : 'until the next email';
    };
    return h('section', { class: 'card', style: '--c:#FF8A00' }, [h('h2', {}, ['On the kids\' lists now'])].concat(running.map(p => h('div', { class: 'row', style: colorVars(kidColor(kidOf(p.kid))) }, [
      h('span', { class: 'ico muted' }, [icon('music')]),
      h('div', { class: 'label' }, [h('span', { text: p.task }), h('div', { class: 'meta', text: [p.kid, until(p)].filter(Boolean).join(' · ') })]),
      h('button', { class: 'soft-btn', text: 'Stop', 'aria-label': 'Stop ' + p.task, onclick: () => ask('Stop "' + p.task + '"?', 'It won\'t show on ' + p.kid + '\'s list from tomorrow.', 'Stop it',
        () => change({ action: 'reject', ids: [p.id] }, setStatus([p.id], 'rejected')).then(j => { if (j) toast('Stopped.'); }), true) })
    ]))));
  }

  /** Shows music practice as approved or said no to, while it saves. */
  function setStatus(ids, status) {
    return d => (d.pending || []).forEach(p => { if (ids.indexOf(p.id) !== -1) p.status = status; });
  }
  function approve(ids, all) {
    change({ action: 'approve', ids: ids }, setStatus(ids, 'approved')).then(j => {
      if (j) toast((all ? 'All approved.' : 'Approved.') + (j.added_today ? ' It\'s on today\'s list.' : ' It starts on the next music day.') +
        (j.ended ? ' Last week\'s practice ends the day before.' : ''));
    });
  }
  function reject(p) {
    ask('Say no to "' + p.task + '"?', 'It won\'t go on ' + p.kid + '\'s list.', 'Say no', () => {
      change({ action: 'reject', ids: [p.id] }, setStatus([p.id], 'rejected')).then(j => { if (j) toast('Left off the list.'); });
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
          ['setup', 'data', 'stats', 'kid', 'tab', 'kidsView'].forEach(k => { try { localStorage.removeItem(STORE[k]); } catch (e) { /* fine */ } });
          state.setup = null; state.server = null; state.data = null; state.stats = null; render();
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
    if (state.setup && saved && saved.data) { state.server = saved.data; relayer(); state.lastOk = saved.at || 0; }
    state.stats = state.setup ? readLocal(STORE.stats) : null;
    let tab = readLocal(STORE.tab);
    if (tab === 'music') tab = 'inbox';   // the Music tab became the Inbox in 1.5
    if (readLocal(STORE.kidsView) === 'stats') state.kidsView = 'stats';
    if (tab === 'stats') { tab = 'kids'; state.kidsView = 'stats'; }   // Stats moved inside Kids in 1.8
    if (TABS.some(t => t.id === tab)) state.tab = tab;
    state.kid = readLocal(STORE.kid) || '';
    if (state.data && !(state.data.kids || []).some(k => k.name === state.kid)) state.kid = (state.data.kids[0] || {}).name || '';

    $('refresh').appendChild(icon('refresh'));
    $('settings').appendChild(icon('gear'));
    $('refresh').addEventListener('click', () => { load(); if (onStats()) freshStats(true); });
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
    if (state.setup) { load(); if (onStats()) loadStats(); }

    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* the app still works without it */ });
  }

  start();
})();
