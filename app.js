// Jote Pap (จดแป๊ป) — quick money tracker
// Plain ES module, no build step. Storage: Firebase (Google sign-in) or this device.

/* =========================================================
   Constants
   ========================================================= */
const CATS = [
  { id: "food",     label: "Food",       chip: "#e5242b", color: "#e5242b", kind: "spend" },
  { id: "shopping", label: "Shopping",   chip: "#1f5bff", color: "#1f5bff", kind: "spend" },
  { id: "fixed",    label: "Fixed cost", chip: "#ffd23f", color: "#d99700", kind: "fixed" },
  { id: "other",    label: "Etc.",       chip: "#7a3fd8", color: "#7a3fd8", kind: "spend" },
  { id: "income",   label: "Income",     chip: "#0b7f50", color: "#0b7f50", kind: "income" },
  { id: "saving",   label: "Saving",     chip: "#3fb6ff", color: "#0e8fd6", kind: "saving" },
];
const CAT = Object.fromEntries(CATS.map((c) => [c.id, c]));
const SPEND = new Set(["food", "shopping", "other"]);
const SIGNED = new Set(["other"]); // Etc. may be negative: a correction that puts money back

const DEFAULT_TEMPLATE = [
  { cat: "fixed", name: "rent", amount: 5000 },
  { cat: "fixed", name: "internet", amount: 200 },
  { cat: "fixed", name: "iCloud", amount: 99 },
  { cat: "fixed", name: "TRUE", amount: 373.43 },
  { cat: "fixed", name: "water", amount: null },
  { cat: "fixed", name: "electricity", amount: null },
  { cat: "fixed", name: "AIA", amount: 3665.33 },
  { cat: "fixed", name: "gg drive", amount: 99 },
  { cat: "fixed", name: "9arm", amount: 65 },
  { cat: "fixed", name: "Mom", amount: 1000 },
  { cat: "fixed", name: "Netflix", amount: 105 },
  { cat: "fixed", name: "laundry", amount: 649 },
  { cat: "fixed", name: "claude", amount: 750 },
  { cat: "income", name: "salary", amount: 22715 },
];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/* =========================================================
   Helpers
   ========================================================= */
const $ = (s) => document.querySelector(s);
const pad = (n) => String(n).padStart(2, "0");
const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const monthOf = (key) => key.slice(0, 7);
const todayKey = () => dateKey(new Date());
const daysIn = (m) => { const [y, mo] = m.split("-").map(Number); return new Date(y, mo, 0).getDate(); };
const addMonths = (m, n) => { const [y, mo] = m.split("-").map(Number); const d = new Date(y, mo - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const monthName = (m, short) => { const [y, mo] = m.split("-").map(Number); return `${MONTHS[mo - 1]}${short ? "" : " " + y}`; };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const fmt = (n, { sign = false, dec } = {}) => {
  const v = Math.abs(n) < 0.005 ? 0 : n;
  const d = dec ?? (Math.round(v) === Math.round(v * 100) / 100 ? 0 : 2);
  const s = Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  return (v < 0 ? "-" : sign ? "+" : "") + "฿" + s;
};
const fmtShort = (n) => {
  const a = Math.abs(n);
  if (a >= 1000) return "฿" + (n / 1000).toFixed(a >= 10000 ? 0 : 1).replace(/\.0$/, "") + "k";
  return "฿" + Math.round(n);
};

// Amounts work like a spreadsheet cell: "45+30", "+20+50", "=3*45", "(120+80)/2", "1,200" -> number.
// A small parser, never eval: numbers, + - * / (x × ÷ too) and brackets.
function parseAmount(str) {
  const s = String(str).replace(/[,\s฿]/g, "").replace(/^=/, "").replace(/[x×]/gi, "*").replace(/÷/g, "/").replace(/−/g, "-");
  if (!s || !/^[0-9.+\-*/()]+$/.test(s)) return NaN;
  let i = 0;
  const num = () => { const m = /^\d*\.?\d+|^\d+\.?/.exec(s.slice(i)); if (!m) throw 0; i += m[0].length; return parseFloat(m[0]); };
  const atom = () => {
    if (s[i] === "+") { i++; return atom(); }
    if (s[i] === "-") { i++; return -atom(); }
    if (s[i] === "(") { i++; const v = sum(); if (s[i] !== ")") throw 0; i++; return v; }
    return num();
  };
  const prod = () => { let v = atom(); while (s[i] === "*" || s[i] === "/") { const op = s[i++], r = atom(); v = op === "*" ? v * r : v / r; } return v; };
  const sum = () => { let v = prod(); while (s[i] === "+" || s[i] === "-") { const op = s[i++], r = prod(); v = op === "+" ? v + r : v - r; } return v; };
  try {
    const v = sum();
    if (i !== s.length) return NaN;
    return Number.isFinite(v) ? Math.round(v * 100) / 100 : NaN;
  } catch { return NaN; }
}
// Like Excel: when you leave an amount box (or press Enter), a sum turns into its result.
function settleAmount(inp) {
  const raw = inp.value.trim();
  if (!/[0-9.)]\s*[+\-*/x×÷−]|^\s*[=+(]/i.test(raw)) return;   // just a number: leave it as typed
  const v = parseAmount(raw);
  if (Number.isFinite(v)) inp.value = String(v);
}
// Press and hold (about half a second) on anything matching sel inside root; Enter or Space does the same from the keyboard.
// A held press doesn't also count as a tap, and moving the finger (scrolling) cancels it.
function onHold(root, sel, fn, ms = 550) {
  if (!root) return;
  let timer = 0, x = 0, y = 0, el = null, fired = 0;
  const stop = () => { clearTimeout(timer); el?.classList.remove("holding"); el = null; };
  root.addEventListener("pointerdown", (ev) => {
    fired = 0;
    const t = ev.target.closest(sel);
    if (!t || ev.button > 0 || ev.target.closest("button, input, a, form")) return;
    stop(); el = t; x = ev.clientX; y = ev.clientY;
    el.classList.add("holding");
    timer = setTimeout(() => { const t2 = el; stop(); fired = Date.now(); navigator.vibrate?.(15); fn(t2); }, ms);
  });
  root.addEventListener("pointermove", (ev) => { if (el && Math.hypot(ev.clientX - x, ev.clientY - y) > 10) stop(); });
  ["pointerup", "pointercancel", "pointerleave"].forEach((n) => root.addEventListener(n, stop));
  root.addEventListener("contextmenu", (ev) => { if (ev.target.closest(sel)) ev.preventDefault(); });
  // the click that ends a hold is not a tap (only right after the hold: the held element may be gone by then)
  root.addEventListener("click", (ev) => { if (fired && Date.now() - fired < 600) { ev.preventDefault(); ev.stopPropagation(); } fired = 0; }, true);
  root.addEventListener("keydown", (ev) => {
    const t = ev.target.closest?.(sel);
    if (t && ev.target === t && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); fn(t); }
  });
}
const isAmountBox = (el) => el instanceof HTMLInputElement && el.inputMode === "decimal";
document.addEventListener("focusout", (ev) => { if (isAmountBox(ev.target)) settleAmount(ev.target); }, true);
document.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && isAmountBox(ev.target)) settleAmount(ev.target); }, true);

// Phone number pads have no + − × ÷ keys, so a small row of them sits just above the keyboard
// while an amount box is focused. Tapping a key never takes focus away, so the keypad stays open.
const calcBar = (() => {
  if (!matchMedia("(pointer: coarse)").matches) return null;
  const bar = document.createElement("div");
  bar.className = "calc-bar"; bar.hidden = true;
  bar.setAttribute("role", "toolbar"); bar.setAttribute("aria-label", "Maths keys");
  const KEYS = [["+", "+", "Plus"], ["−", "-", "Minus"], ["×", "×", "Times"], ["÷", "÷", "Divide"], ["(", "(", "Open bracket"], [")", ")", "Close bracket"], ["=", "=", "Work it out"]];
  bar.innerHTML = KEYS.map(([t, v, l]) => `<button type="button" data-k="${v}" aria-label="${l}"${v === "=" ? ' class="eq"' : ""}>${t}</button>`).join("");
  document.body.append(bar);
  let inp = null;
  // Pinned by its top edge only (never top and bottom together, or it stretches), just above the keyboard.
  let raf = 0;
  const place = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const vv = window.visualViewport;
      const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
      bar.style.transform = `translateY(${Math.round(bottom - bar.offsetHeight)}px)`;
    });
  };
  bar.addEventListener("pointerdown", (ev) => ev.preventDefault());   // keep focus (and the keypad) in the box
  bar.addEventListener("mousedown", (ev) => ev.preventDefault());
  bar.addEventListener("click", (ev) => {
    const k = ev.target.closest("button")?.dataset.k;
    if (!k || !inp) return;
    if (k === "=") settleAmount(inp);
    else {
      const a = inp.selectionStart ?? inp.value.length, b = inp.selectionEnd ?? a;
      inp.setRangeText(k, a, b, "end");
      inp.dispatchEvent(new Event("input", { bubbles: true }));
    }
    inp.focus();
  });
  document.addEventListener("focusin", (ev) => {
    if (!isAmountBox(ev.target)) return;
    inp = ev.target; bar.hidden = false; place();
  });
  document.addEventListener("focusout", (ev) => {
    if (ev.target !== inp) return;
    setTimeout(() => { if (!isAmountBox(document.activeElement)) { bar.hidden = true; inp = null; } }, 0);
  });
  window.visualViewport?.addEventListener("resize", () => !bar.hidden && place());
  window.visualViewport?.addEventListener("scroll", () => !bar.hidden && place());
  window.addEventListener("scroll", () => !bar.hidden && place(), { passive: true });
  return bar;
})();

/* =========================================================
   Stores: one small record per month, only recent months loaded
   ---------------------------------------------------------
   month record = { s: 1 once the template was added, e: { id: entry } }
   entry        = { c: cat, n: name, a: amount, d: day, t: time, k?: template key }
   ========================================================= */
const pack = (e) => {
  const o = { c: e.cat, n: e.name, a: e.amount ?? null, d: Number(e.date.slice(8)), t: e.ts || Date.now() };
  if (e.tplKey) o.k = e.tplKey;
  if (e.card) o.x = e.card;
  if (e.owe?.length) o.o = e.owe;
  return o;
};
const unpack = (m, id, o) => ({
  id, cat: o.c, name: o.n, amount: o.a ?? null, date: `${m}-${pad(o.d)}`, ts: o.t, ...(o.k ? { tpl: true, tplKey: o.k } : {}), ...(o.x ? { card: o.x } : {}),
  ...(o.o ? { owe: Object.values(o.o) } : {}),
});
const unpackMonth = (m, doc) => Object.entries(doc?.e || {}).map(([id, o]) => unpack(m, id, o));

class MonthStore {
  constructor() { this.months = new Map(); this.loading = new Map(); this.where = new Map(); this.fn = null; this.inflight = 0; this.failed = null; }
  // server confirmations still out, and the last refused write: drives the "Synced / Saving / Not saved" pill
  track(p) {
    this.inflight++; this.failed = null; paintSync();
    return p.then(() => true, (err) => { this.failed = err; saveFailed(err); return false; })
      .finally(() => { this.inflight--; paintSync(); });
  }
  onChange(fn) { this.fn = fn; }
  // card charges read from the card alert emails: { [gmail message id]: record }
  onCard(fn) { this.cardFn = fn; this.openCard(); }
  emitCard() { this.cardFn?.(this.card || {}); }
  emit() { if (this.fn) this.fn([...this.months].flatMap(([m, doc]) => unpackMonth(m, doc))); }
  got(m, doc) {
    const old = this.months.get(m);
    if (old) for (const id in old.e) if (this.where.get(id) === m) this.where.delete(id);
    doc = { s: doc?.s || 0, e: { ...(doc?.e || {}) } };
    this.months.set(m, doc);
    for (const id in doc.e) this.where.set(id, m);
    this.loading.get(m)?.done?.();
    this.emit();
  }
  watch(ms) {
    return Promise.all(ms.map((m) => {
      if (!this.loading.has(m)) {
        const w = {}; w.p = new Promise((r) => (w.done = r));
        this.loading.set(m, w); this.open(m);
      }
      return this.loading.get(m).p;
    }));
  }
  get(id) { const m = this.where.get(id); return m && unpack(m, id, this.months.get(m).e[id]); }
  async put(id, e) {
    const m = monthOf(e.date), prev = this.where.get(id);
    await this.watch([m]);
    if (prev && prev !== m) await this.write(prev, { [id]: null });
    return this.write(m, { [id]: pack(e) });
  }
  // each write resolves once it is on this device; .synced resolves true/false when the cloud answers
  async update(id, patch) { const cur = this.get(id); if (cur) return this.put(id, { ...cur, ...patch }); }
  async remove(id) { const m = this.where.get(id); if (m) return this.write(m, { [id]: null }); }
  // add template items the month does not have yet; returns how many were added
  async seed(m, items, force) {
    await this.watch([m]);
    const doc = await this.fresh(m);
    if (!doc) return 0;
    // "already added" counts only if the month really holds bills (a month moved from the
    // old database could carry the mark with no bills in it)
    if (doc.s && !force && Object.values(doc.e).some((o) => o.k)) return 0;
    const have = new Set(Object.values(doc.e).map((o) => o.k).filter(Boolean));
    const add = {};
    items.filter(([, e]) => !have.has(e.tplKey) && !doc.e[e.id]).forEach(([id, e]) => (add[id] = pack(e)));
    await this.write(m, add, 1);
    return Object.keys(add).length;
  }
}

class LocalStore extends MonthStore {
  constructor() {
    super();
    const old = localStorage.getItem("jotepap.v1");   // earlier single-blob format
    if (old) {
      const { entries = {}, meta = {} } = JSON.parse(old);
      const docs = {};
      Object.values(entries).forEach((e) => {
        if (!e.date) return;
        const m = monthOf(e.date);
        (docs[m] ||= { s: meta.seeded?.[m] ? 1 : 0, e: {} }).e[e.id] = pack(e);
      });
      Object.entries(docs).forEach(([m, d]) => localStorage.setItem("jp:" + m, JSON.stringify(d)));
      localStorage.setItem("jp:meta", JSON.stringify({ template: meta.template, startMonth: meta.startMonth }));
      localStorage.removeItem("jotepap.v1");
    }
  }
  label() { return "Try it now mode: saved on this device only"; }
  read(m) { return JSON.parse(localStorage.getItem("jp:" + m) || "null"); }
  open(m) { this.got(m, this.read(m)); }
  async fresh(m) { return this.months.get(m); }
  async write(m, changes, seeded) {
    const doc = this.months.get(m) || { s: 0, e: {} };
    for (const [id, v] of Object.entries(changes)) if (v) doc.e[id] = v; else delete doc.e[id];
    if (seeded) doc.s = 1;
    if (Object.keys(doc.e).length || doc.s) localStorage.setItem("jp:" + m, JSON.stringify(doc));
    else localStorage.removeItem("jp:" + m);
    this.got(m, doc);
    return { local: true, synced: Promise.resolve(true) };
  }
  openCard() { this.card = JSON.parse(localStorage.getItem("jp:card") || "{}"); this.emitCard(); }
  async writeCard(changes) {
    this.card = { ...this.card };
    for (const [id, v] of Object.entries(changes)) if (v) this.card[id] = v; else delete this.card[id];
    localStorage.setItem("jp:card", JSON.stringify(this.card));
    this.emitCard();
    return { local: true, synced: Promise.resolve(true) };
  }
  async loadMeta() { return JSON.parse(localStorage.getItem("jp:meta") || "{}"); }
  async setMeta(patch) { localStorage.setItem("jp:meta", JSON.stringify({ ...(await this.loadMeta()), ...patch })); }
  async all() {
    return Object.keys(localStorage).filter((k) => /^jp:\d{4}-\d{2}$/.test(k)).flatMap((k) => unpackMonth(k.slice(3), this.read(k.slice(3))));
  }
}

// A write the server refused is rolled back on the device, so say so loudly instead of failing quietly.
const SAVE_HINTS = {
  "permission-denied": "Not saved: Firestore rules block this account. Firebase > Firestore > Rules.",
  "not-found": "Not saved: no Firestore database yet. Firebase > Firestore > Create database.",
  "unauthenticated": "Not saved: signed out. Sign in again.",
};
function saveFailed(err) {
  console.error(err);
  toast(SAVE_HINTS[err?.code] || `Not saved: ${err?.code || err?.message || err}`);
}

// Realtime Database, like Fade: one live connection, no on-device database to wait for.
// The last data seen is kept in localStorage, so a refresh paints at once and the live data follows.
class CloudStore extends MonthStore {
  constructor(user) {
    super();
    this.cloud = true;
    this.user = user;
    this.waitList = new Set();
    this.connected = new Promise((r) => (this.connect_ = r));
    this.cacheKey = "jp:snap:" + user.uid;
    try {
      const c = JSON.parse(localStorage.getItem(this.cacheKey));
      if (c) {
        for (const [m, doc] of Object.entries(c.months || {})) { this.months.set(m, doc); for (const id in doc.e || {}) this.where.set(id, m); }
        this.cachedMeta = c.meta || null;
        this.card = c.card || null;
      }
    } catch {}
  }
  label() { return `Signed in as ${this.user.email}`; }
  connect(d, db) {
    this.d = d; this.db = db;
    // no answer from the database at all: most likely it hasn't been created yet
    let up = false;
    d.onValue(d.ref(db, ".info/connected"), (snap) => { if (snap.val()) up = true; });
    setTimeout(() => {
      if (up || !navigator.onLine) return;
      this.readFailed = { code: "no-database" }; paintSync();
      toast("Can't reach the Realtime Database. Firebase console > Build > Realtime Database: is it created (Singapore)?", null, null, 15000);
    }, 10000);
    this.waitList.forEach((m) => this.listen(m)); this.waitList.clear();
    if (this.cardFn) this.listenCard();
    this.connect_();
  }
  path(m) { return `users/${this.user.uid}/months/${m}`; }
  metaPath() { return `users/${this.user.uid}/meta`; }
  open(m) {
    if (this.months.has(m)) this.loading.get(m)?.done?.();   // painted from the saved copy; live data follows
    if (this.db) this.listen(m); else this.waitList.add(m);
  }
  listen(m) {
    this.d.onValue(this.d.ref(this.db, this.path(m)), (snap) => { this.readFailed = null; this.live = true; this.got(m, snap.val()); this.saveCache(); paintSync(); }, (err) => {
      console.error(err);
      this.failed = err; this.readFailed = err; paintSync();
      toast(/permission/i.test(err.code || err.message) ? `Can't read this account's data (${this.user.email}). Check the Realtime Database rules.` : "Can't read your data: " + (err.code || err.message), null, null, 10000);
      this.loading.get(m)?.done?.();
    });
  }
  cardPath() { return `users/${this.user.uid}/card`; }
  openCard() { if (this.card) this.emitCard(); if (this.db) this.listenCard(); }
  listenCard() {
    if (this.cardOn) return;
    this.cardOn = true;
    this.d.onValue(this.d.ref(this.db, this.cardPath()), (snap) => { this.card = snap.val() || {}; this.cardLive = true; this.emitCard(); this.saveCache(); }, (err) => console.error("card", err));
  }
  writeCard(changes) {
    this.card = { ...(this.card || {}) };
    for (const [id, v] of Object.entries(changes)) if (v) this.card[id] = v; else delete this.card[id];
    this.emitCard(); this.saveCache();
    return { local: false, synced: this.track(this.connected.then(() => this.d.update(this.d.ref(this.db, this.cardPath()), Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v || null]))))) };
  }
  saveCache() {
    clearTimeout(this.cacheT);
    this.cacheT = setTimeout(() => {
      try { localStorage.setItem(this.cacheKey, JSON.stringify({ months: Object.fromEntries(this.months), meta: S.meta, card: this.card })); } catch {}
    }, 300);
  }
  // only the server's answer counts for seeding
  async fresh(m) {
    await this.connected;
    try { const v = (await this.d.get(this.d.ref(this.db, this.path(m)))).val() || {}; return { s: v.s || 0, e: v.e || {} }; }
    catch (err) { console.warn("seed skipped, server not reached", err); return null; }
  }
  write(m, changes, seeded) {
    // show it at once, then send it; .synced says when the server has it
    const doc = { s: this.months.get(m)?.s || 0, e: { ...(this.months.get(m)?.e || {}) } };
    const patch = {};
    for (const [id, v] of Object.entries(changes)) { patch["e/" + id] = v || null; if (v) doc.e[id] = v; else delete doc.e[id]; }
    if (seeded) { patch.s = 1; doc.s = 1; }
    this.got(m, doc); this.saveCache();
    return { local: false, synced: this.track(this.connected.then(() => this.d.update(this.d.ref(this.db, this.path(m)), patch))) };
  }
  async loadMeta() {
    await this.connected;
    try { return (await this.d.get(this.d.ref(this.db, this.metaPath()))).val() || {}; }
    catch (err) { console.warn("meta from server failed", err); return this.cachedMeta ? { ...this.cachedMeta, _cached: true } : null; }
  }
  async setMeta(patch) {
    await this.connected;
    try { await this.d.update(this.d.ref(this.db, this.metaPath()), patch); this.saveCache(); } catch (err) { saveFailed(err); throw err; }
  }
  async allMonths() { await this.connected; return (await this.d.get(this.d.ref(this.db, `users/${this.user.uid}/months`))).val() || {}; }
  async all() { return Object.entries(await this.allMonths()).flatMap(([m, doc]) => unpackMonth(m, doc)); }
  async serverReport() { return Object.entries(await this.allMonths()).map(([m, doc]) => [m, Object.keys(doc?.e || {}).length]).sort(); }
  forget() { localStorage.removeItem(this.cacheKey); }
}

// One-time move from the old Firestore database. Adds what is missing, never deletes, and is safe to run again.
async function moveFromFirestore(store, app, cfgVer, force) {
  const meta = S.meta;
  if (meta.movedFromFirestore && !force) return;
  try {
    const fs = await import(`https://www.gstatic.com/firebasejs/${cfgVer}/firebase-firestore.js`);
    const fdb = fs.getFirestore(app);
    const uid = store.user.uid;
    const [monthsSnap, metaSnap] = await Promise.all([
      fs.getDocsFromServer(fs.collection(fdb, "users", uid, "months")),
      fs.getDocFromServer(fs.doc(fdb, "users", uid, "meta", "main")),
    ]);
    let n = 0;
    for (const d of monthsSnap.docs) {
      const old = d.data() || {}, have = (await store.fresh(d.id)) || { s: 0, e: {} };
      const add = {};
      const keys = new Set(Object.values(have.e).map((o) => o.k).filter(Boolean));
      for (const [id, o] of Object.entries(old.e || {})) if (!have.e[id] && !(o.k && keys.has(o.k))) { add[id] = o; n++; }
      if (Object.keys(add).length || (old.s && !have.s)) await store.write(d.id, add, old.s && !have.s).synced;
    }
    const om = metaSnap.exists() ? metaSnap.data() : {};
    const metaPatch = { movedFromFirestore: Date.now() };
    if (om.template && !meta.templateSet) { metaPatch.template = om.template; metaPatch.templateSet = 1; }
    if (om.startMonth && (!meta.startMonth || om.startMonth < meta.startMonth)) metaPatch.startMonth = om.startMonth;
    await store.setMeta(metaPatch);
    Object.assign(S.meta, metaPatch);
    toast(n ? `Moved ${n} entr${n === 1 ? "y" : "ies"} to the new faster database` : `Old database checked: ${monthsSnap.size} month${monthsSnap.size === 1 ? "" : "s"}, nothing new to move`, null, null, 8000);
    render();
    return n;
  } catch (err) {
    console.warn("move from Firestore not finished, will retry next time", err);
    toast("Couldn't read the old database: " + (err.code || err.message) + ". It will try again next time.", null, null, 12000);
    if (force) throw err;
  }
}

/* =========================================================
   State
   ========================================================= */
const S = {
  store: null,
  meta: {},
  entries: [],
  view: monthOf(todayKey()),
  cat: "food",
  editing: null,
  day: null,
  chatCat: "fixed",
  chatMonth: null,         // month open in the Fixed & income chat; set to this month each time it opens
  tab: "today",
  user: null,
  card: {},                // card charges from the alert emails
  cardEdit: null,
};

/* =========================================================
   Boot / auth
   ========================================================= */
const FB_VER = "10.12.2";
let fbAuth = null;

// ?tour shows the landing page even on a device that already uses the app
const TOUR = new URLSearchParams(location.search).has("tour");

async function boot() {
  const cfg = window.JOTE_CONFIG || {};
  document.body.dataset.tab = S.tab;

  if (TOUR) return showLogin();

  if (localStorage.getItem("jotepap.mode") === "local") return startLocal();

  if (!cfg.firebase) {
    showLogin();
    const g = $("#btnGoogle");
    g.disabled = true; g.style.opacity = .5;
    $("#loginNote").textContent = "Google sign-in is not connected yet (add Firebase config in config.js).";
    return;
  }

  // Signed in last time on this device: show the saved copy now, connect in the background
  let early = null;
  try {
    const last = JSON.parse(localStorage.getItem("jp:last"));
    if (last?.uid) { S.user = last; early = new CloudStore(last); start(early); }
  } catch {}

  $("#bootMsg").textContent = "Loading sign-in...";
  const base = `https://www.gstatic.com/firebasejs/${FB_VER}`;
  // one after another: Safari can fail to link Firebase's modules when they load at the same time
  // ("Importing binding name ... is not found"), so firebase-app goes first
  let appM, authM, dbM;
  try {
    appM = await import(`${base}/firebase-app.js`);
    authM = await import(`${base}/firebase-auth.js`);
    dbM = await import(`${base}/firebase-database.js`);
  } catch (e) { e.fbLoad = true; throw e; }
  sessionStorage.removeItem("jp:fbretry");
  const app = appM.initializeApp(cfg.firebase);
  const auth = authM.getAuth(app);
  const db = dbM.getDatabase(app);
  fbAuth = { auth, authM };
  $("#bootMsg").textContent = "Checking your account...";

  // only after coming back from Google's full-page sign-in
  if (sessionStorage.getItem("jp:redirect")) {
    sessionStorage.removeItem("jp:redirect");
    authM.getRedirectResult(auth).catch((e) => ($("#loginNote").textContent = $("#ldNote").textContent = `${AUTH_HINTS[e.code] || e.message} (${e.code})`));
  }
  let answered = false;
  // if the account check is slow, show the sign-in card anyway; a late "signed in" still opens the app
  setTimeout(() => {
    if (answered || $("#boot").hidden) return;
    showLogin();
    $("#loginNote").textContent = $("#ldNote").textContent = "Still checking your Google account. If you were signed in, the app opens by itself.";
  }, 6000);
  authM.onAuthStateChanged(auth, (user) => {
    answered = true;
    if (!user) {
      if (early) { early.forget(); localStorage.removeItem("jp:last"); return location.reload(); }
      $("#loginNote").textContent = $("#ldNote").textContent = "";
      return showLogin();
    }
    const who = { uid: user.uid, email: user.email, displayName: user.displayName, photoURL: user.photoURL };
    localStorage.setItem("jp:last", JSON.stringify(who));
    if (early && early.user.uid !== user.uid) { early.forget(); return location.reload(); }
    S.user = user;
    const store = early || new CloudStore(who);
    store.user = who; store.app = app;
    store.connect(dbM, db);
    if (!early) start(store); else setAvatar();
  });
}

// First-time visitors get the landing page; anyone who has used the app on this device gets the plain sign-in card.
function showLogin() {
  $("#boot").hidden = true;
  $("#app").hidden = true;
  const landing = TOUR || !localStorage.getItem("jotepap.seen");
  $("#landing").hidden = !landing;
  $("#login").hidden = landing;
  if (landing) import("./landing.js").then((m) => m.runDemo()).catch(() => {});
}

const AUTH_HINTS = {
  "auth/unauthorized-domain": "This site is not in Firebase > Authentication > Settings > Authorized domains.",
  "auth/operation-not-allowed": "Google sign-in is not enabled in Firebase > Authentication > Sign-in method.",
  "auth/popup-blocked": "The browser blocked the sign-in window. Trying a full-page sign-in instead.",
  "auth/popup-closed-by-user": "The sign-in window closed before finishing.",
  "auth/configuration-not-found": "Authentication is not set up yet: Firebase > Authentication > Get started.",
  "auth/internal-error": "Firebase could not finish sign-in.",
  "auth/network-request-failed": "No connection to Google. Check the internet and try again.",
  "auth/cancelled-popup-request": "Another sign-in window was already open. Try again.",
  "auth/web-storage-unsupported": "This browser blocks the storage Google sign-in needs (private mode or blocked cookies).",
};

async function googleSignIn() {
  if (!fbAuth) return;
  const { auth, authM } = fbAuth;
  const provider = new authM.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const note = $("#landing").hidden ? $("#loginNote") : $("#ldNote");
  note.textContent = "Opening Google sign-in...";
  // if Google never answers, say so instead of showing "Opening..." for ever
  const slow = setTimeout(() => {
    if (!$("#app").hidden) return;
    note.textContent = "Google sign-in didn't come back. Close any Google window, allow pop-ups for this site, and try again.";
  }, 30000);
  // popup first: redirect sign-in is unreliable in Safari when the app and auth domains differ
  try {
    await authM.signInWithPopup(auth, provider);
    note.textContent = "";
  } catch (e) {
    console.error(e);
    clearTimeout(slow);
    note.textContent = `${AUTH_HINTS[e.code] || e.message} (${e.code || "no code"})`;
    if (e.code === "auth/popup-blocked") { sessionStorage.setItem("jp:redirect", "1"); return authM.signInWithRedirect(auth, provider); }
  }
}

function startLocal() {
  localStorage.setItem("jotepap.mode", "local");
  start(new LocalStore());
}

let started = false;
async function start(store) {
  S.store = store;
  localStorage.setItem("jotepap.seen", "1");
  $("#boot").hidden = true;
  $("#login").hidden = true;
  $("#landing").hidden = true;
  $("#app").hidden = false;
  setAvatar();
  if (!started) { started = true; wireUI(); setTab(S.tab, { keepScroll: true }); matchMedia("(max-width: 1023px)").addEventListener("change", () => setTab(S.tab, { keepScroll: true })); }
  renderCats();
  $("#fDate").value = todayKey();
  // half-typed entry survives a refresh until it is added
  try { const d = JSON.parse(localStorage.getItem("jp:draft")); if (d) { $("#fName").value = d.n || ""; $("#fAmt").value = d.a || ""; if (d.c && CAT[d.c]) selectCat(d.c); } } catch {}

  store.onChange((list) => { S.entries = list; render(); });
  store.onCard((c) => { S.card = c; renderSummary(); renderCard(); if (!S.cardPulled) pullCard(); });
  if (store.cloud) { S.meta = { ...(store.cachedMeta || {}) }; store.emit(); render(); }
  await store.watch(neededMonths());
  const meta = await store.loadMeta();
  if (store.cloud && meta && !meta._cached && store.app) { S.meta = { ...meta }; await moveFromFirestore(store, store.app, FB_VER); Object.assign(meta, S.meta); }
  // write defaults only when the server said there is nothing yet; never on a failed or cached read
  const sure = meta && !meta._cached;
  S.meta = meta ? { ...meta } : {};
  delete S.meta._cached;
  if (sure && !S.meta.template?.length) { S.meta.template = DEFAULT_TEMPLATE; await store.setMeta({ template: DEFAULT_TEMPLATE }); }
  if (sure && !S.meta.startMonth) { S.meta.startMonth = await firstMonth(store); await store.setMeta({ startMonth: S.meta.startMonth }); }
  if (sure) await ensureSeeded(monthOf(todayKey()));
  if (S.meta.oweMonths?.length) store.watch(S.meta.oweMonths);   // older months where a friend still owes you
  render();
  pullCard();
  // entries made in "Try it now" mode on this device are not in the account: point to them once
  if (store.cloud && !localStorage.getItem("jp:copied") && !sessionStorage.getItem("jp:copyHint") && deviceMonths().length) {
    sessionStorage.setItem("jp:copyHint", "1");
    toast(`This device has entries from "Try it now" mode`, "Show", openSheet, 10000);
  }
}

async function firstMonth(store) {
  try { const ms = (await store.all()).map((e) => monthOf(e.date)).sort(); if (ms[0]) return ms[0]; } catch {}
  return monthOf(todayKey());
}

function setAvatar() {
  const u = S.user;
  if (u && u.photoURL) { $("#avatarImg").src = u.photoURL; $("#avatarImg").hidden = false; $("#avatarTxt").hidden = true; }
  else if (u && u.displayName) { $("#avatarTxt").textContent = u.displayName.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase(); }
}

/* =========================================================
   Monthly template seeding
   ========================================================= */
async function ensureSeeded(m, force = false, ahead = 0) {
  const now = monthOf(todayKey());
  if (!force && (m > addMonths(now, ahead) || m < (S.meta.startMonth || now))) return 0;
  const items = (S.meta.template || []).map((t, i) => {
    const id = `tpl-${m}-${i}-${t.name.toLowerCase().replace(/[^a-z0-9ก-๙]+/g, "")}`;
    const owe = t.owe?.length && OWE_CATS.has(t.cat) ? { owe: t.owe.map((x) => ({ w: x.w, f: x.f })) } : {};
    return [id, { id, cat: t.cat, name: t.name, amount: t.amount ?? null, date: `${m}-01`, tplKey: `${t.cat}:${t.name.toLowerCase()}`, ts: Date.now() + i, ...owe }];
  });
  return S.store.seed(m, items, force);
}

// the viewed month, the 5 before it (for the 6-month chart) and this month (for the summary)
function neededMonths() {
  const ms = new Set([monthOf(todayKey())]);
  for (let i = 0; i < 6; i++) ms.add(addMonths(S.view, -i));
  if (S.chatMonth) ms.add(S.chatMonth);
  return [...ms];
}

/* =========================================================
   Calculations
   ========================================================= */
// e.owe: friends who owe you part of an entry you paid, [{ w: name, a: baht } or { w, f: fraction of the amount }, p: paid back at]
// The budget counts only your share; the friends' part is money coming back, listed in "Owed to me".
const full = (e) => (typeof e.amount === "number" ? e.amount : 0);
const r2 = (n) => Math.round(n * 100) / 100;
const OWE_CATS = new Set(["food", "shopping", "other", "fixed"]);
const oweShare = (e, x) => { const f = full(e); return f > 0 ? r2(Math.min(f, x.f != null ? f * x.f : Number(x.a) || 0)) : 0; };
const owedOn = (e) => (e.owe?.length && OWE_CATS.has(e.cat) ? Math.min(full(e), e.owe.reduce((a, x) => a + oweShare(e, x), 0)) : 0);
const amt = (e) => full(e) - owedOn(e);          // your share
// Money basis (Today, Month left, Set my balance): a friend's part is money that left your bank or card and is not
// back yet, so it counts as gone until they pay. Paying back adds a "Paid back" income entry on that day (x.pb).
// Parts marked paid before that existed (x.p without x.pb) count as already back, as they did then.
const lentOn = (e) => (e.owe?.length && OWE_CATS.has(e.cat) ? Math.max(0, owedOn(e) - e.owe.reduce((a, x) => a + (x.p && !x.pb ? oweShare(e, x) : 0), 0)) : 0);
const inMonth = (m) => S.entries.filter((e) => e.date && monthOf(e.date) === m);
const sumBy = (list, pred) => list.reduce((a, e) => a + (pred(e) ? amt(e) : 0), 0);
// the "Balance fix" entry of Set my balance: it moves Month left but is not a day's spending
const isFix = (e) => { const b = S.meta?.balFix; return !!b && Object.values(b).includes(e.id); };

function monthStats(m) {
  const list = inMonth(m);
  const income = sumBy(list, (e) => e.cat === "income");
  const fixed = sumBy(list, (e) => e.cat === "fixed");
  const saving = sumBy(list, (e) => e.cat === "saving");
  const spend = sumBy(list, (e) => SPEND.has(e.cat));
  const pool = income - fixed - saving;           // money available for daily spending
  const lent = list.reduce((a, e) => a + lentOn(e), 0);   // friends' parts you paid, not back yet
  return { list, income, fixed, saving, spend, lent, pool, left: pool - spend - lent, dim: daysIn(m) };
}

function todayStats() {
  const t = todayKey(), m = monthOf(t);
  const st = monthStats(m);
  const day = Number(t.slice(8));
  const daysLeft = st.dim - day + 1;               // includes today
  // the Balance fix counts as before today whatever its date, so it never shows up as spent today
  const before = sumBy(st.list, (e) => SPEND.has(e.cat) && (e.date < t || isFix(e)));
  const spentToday = sumBy(st.list, (e) => SPEND.has(e.cat) && e.date === t && !isFix(e));
  const budget = (st.pool - st.lent - before) / daysLeft;    // what today was allowed at the start of the day
  return { ...st, daysLeft, spentToday, budget, leftToday: budget - spentToday, monthLeft: st.pool - st.lent - before - spentToday };
}

/* =========================================================
   Rendering
   ========================================================= */
function render() {
  if (!S.store) return;
  renderSummary();
  renderSuggestions();
  renderToday();
  renderOwe();
  renderChat();
  renderInsights();
  if (S.tab === "data") renderData();
  renderCard();
  $("#monthLabel").textContent = monthName(S.view);
  nameCharts();
}
function nameCharts() {
  document.querySelectorAll(".chart svg[role=img]").forEach((svg) => {
    const h = svg.closest(".dk-panel, .chart-card")?.querySelector(".dk-h span, h3, .dk-h");
    svg.setAttribute("aria-label", (h?.textContent.trim() || "Chart") + " chart");
  });
}

// what you owe on the card and have not paid yet (null if unknown). One number for the whole app:
//  - card limit − CardX's latest "credit left" (− refunds since), or
//  - the amount you typed yourself (Set my balance, or hold Owed on card). Until CardX's next email it stays as typed
//    (− refunds since). After it: new charges are added on top (what CardX moved since you typed), unless the
//    credit left went UP, which means a card payment reached CardX: then CardX's own number takes over.
function cardOwedInfo() {
  const lim = S.meta?.cardLimit, hasLim = Number.isFinite(lim) && lim > 0, last = cardLatest();
  const cx = hasLim && last ? cardDebt(lim) : null;
  const fix = S.meta?.cardOwedFix;
  if (fix && Number.isFinite(fix.a)) {
    if (!last || (last.t || 0) <= (fix.at || 0)) {
      const back = cardRefundsAfter(fix.t || 0);
      return { owed: r2(fix.a - back), src: "fix", fix, back, cx, lim: hasLim ? lim : null, last };
    }
    if (cx != null && Number.isFinite(fix.cx) && cx >= fix.cx - 0.005)
      return { owed: r2(fix.a + cx - fix.cx), src: "fix", fix, since: r2(cx - fix.cx), back: 0, cx, lim, last };
  }
  if (cx != null) return { owed: cx, src: "cardx", back: cardRefundsAfter(last.t || 0), cx, lim, last };
  return null;
}
const cardOwed = () => cardOwedInfo()?.owed ?? null;
// save what you owe on the card now. With no limit yet and a CardX "credit left" known, the limit is worked out
// from it, so later emails keep the number right; otherwise the typed number holds until CardX's next email.
async function setCardOwed(a) {
  const last = cardLatest(), lim = S.meta.cardLimit, hasLim = Number.isFinite(lim) && lim > 0;
  const patch = {};
  if (!hasLim && last && a >= 0) {
    patch.cardLimit = r2(a + last.lim + cardRefundsAfter(last.t || 0));
    patch.cardOwedFix = null;
  } else if (hasLim && last && Math.abs(cardDebt(lim) - a) < 0.005) patch.cardOwedFix = null;   // same as CardX: nothing to keep
  else patch.cardOwedFix = { a: r2(a), t: Date.now(), at: last?.t || 0, ...(hasLim && last ? { cx: cardDebt(lim) } : {}) };
  Object.assign(S.meta, patch);
  if (patch.cardOwedFix === null) delete S.meta.cardOwedFix;
  await S.store.setMeta(patch).catch(() => {});
}
// the big Month left (before the card bill), as Today shows it
function mainLeft() {
  const owed = cardOwed() || 0;
  return todayStats().monthLeft - (owed ? balParts().waiting : 0) + owed;
}
// Change the card owed (typed, Use CardX, new limit) without moving your bank: once you set your balance this month,
// the Balance fix takes the difference, so Month left stays your bank balance and only "after card" moves.
// Returns an undo.
async function cardOwedChange(change) {
  const before = { lim: S.meta.cardLimit, fix: S.meta.cardOwedFix }, fe = balEntry(), main0 = fe ? mainLeft() : 0;
  await change();
  let undoFix = null;
  if (fe) {
    const d = r2(mainLeft() - main0);
    if (Math.abs(d) >= 0.005) { await S.store.put(fe.id, { ...fe, amount: r2(full(fe) + d) }); undoFix = fe; }
  }
  render();
  return async () => {
    S.meta.cardLimit = before.lim; if (before.fix) S.meta.cardOwedFix = before.fix; else delete S.meta.cardOwedFix;
    await S.store.setMeta({ cardLimit: before.lim ?? null, cardOwedFix: before.fix ?? null }).catch(() => {});
    if (undoFix) await S.store.put(undoFix.id, undoFix);
    render();
  };
}

// Two views of the same month:
//  main     = before the card owed is taken off (the card bill is paid later)
//  after    = after the card bill: Month left as the data says (card charges count as spent)
// main = after + owed, so a new card charge leaves main unchanged (bank unchanged) and paying the bill lowers it.
function renderSummary() {
  const s = todayStats();
  const owed = cardOwed() || 0;
  // charges still in To check are already in the card owed but not in Data yet: count them as spent here too,
  // so pressing their button later changes neither number
  const wait = owed ? balParts().waiting : 0;
  const per = (left, d) => d > 0 ? left / d : left;
  s.budget -= wait / s.daysLeft; s.monthLeft -= wait;          // after card bill
  const budget = s.budget + owed / s.daysLeft;
  const leftToday = budget - s.spentToday, monthLeft = s.monthLeft + owed;
  const lt = $("#sLeftToday");
  lt.textContent = fmt(leftToday);
  lt.classList.toggle("neg", leftToday < 0);
  $("#sSpentToday").textContent = fmt(s.spentToday);
  $("#sMonthLeft").textContent = fmt(monthLeft);
  const after = s.daysLeft - 1;                      // days after today
  $("#sBudget").textContent = fmt(budget);
  $("#sTomorrow").textContent = after > 0 ? `${fmt(monthLeft / after)}/day` : "Last day";
  $("#sBudgetCard").hidden = !owed;
  $("#sTomorrowCard").hidden = !owed || after <= 0;
  if (owed) {
    $("#sBudgetCard").textContent = `${fmt(s.budget)} after card`;
    if (after > 0) $("#sTomorrowCard").textContent = `${fmt(per(s.monthLeft, after))}/day after card`;
  }
  $("#sDaysLeft").textContent = `${s.daysLeft} day${s.daysLeft === 1 ? "" : "s"} left` + (owed ? ` · ${fmt(s.monthLeft)} after card` : "");
  const pct = budget > 0 ? Math.min(100, (s.spentToday / budget) * 100) : s.spentToday > 0 ? 100 : 0;
  const bar = $("#sBar");
  bar.style.width = pct + "%";
  bar.classList.toggle("over", leftToday < 0);
}

// small line icons (24×24, drawn with the text colour)
const ICO = {
  food: `<path d="M7 3v7M4.5 3v4.5a2.5 2.5 0 0 0 5 0V3M7 10v11"/><path d="M18 21V3c-2.2 1.2-3.5 4-3.5 8H18"/>`,
  shopping: `<path d="M5 8h14l-1.2 12.5H6.2L5 8z"/><path d="M9 10V6.5a3 3 0 0 1 6 0V10"/>`,
  fixed: `<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z"/><path d="M9 8h6M9 12h6M9 16h3"/>`,
  other: `<circle cx="5.5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18.5" cy="12" r="1.2"/>`,
  income: `<path d="M12 3v11M7.5 9.5 12 14l4.5-4.5"/><path d="M4 14v6h16v-6"/>`,
  saving: `<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M12 9v1M7 19v2M17 19v2"/>`,
  lunch: `<circle cx="12" cy="12" r="3.8"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>`,
  dinner: `<path d="M19.5 14.5A8 8 0 1 1 9.5 4.5a6.5 6.5 0 0 0 10 10z"/>`,
  drink: `<path d="M5 8h11v5.5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5V8z"/><path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8.5 3.5v2M12.5 3.5v2"/>`,
};
const CAT_SHORT = { shopping: "Shop", fixed: "Fixed" };   // the small category buttons
const ico = (k) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICO[k] || ""}</svg>`;
function renderCats() {
  $("#cats").innerHTML = CATS.map((c) => `
    <button type="button" class="cat" role="radio" data-cat="${c.id}" aria-checked="${c.id === S.cat}"
      aria-label="${c.label}" style="--c:${c.color};--chip:${c.chip};--on:${["fixed", "saving"].includes(c.id) ? "var(--ink)" : "#fff"}">${ico(c.id)}<span aria-hidden="true">${CAT_SHORT[c.id] || c.label}</span></button>`).join("");
}

// the same category cards inside a form: a hidden input named c holds the choice
function catPick(cur, list = CATS, label = "Category") {
  return `<div class="cats cats-pick" role="radiogroup" aria-label="${esc(label)}" style="--n:${list.length}"><input type="hidden" name="c" value="${esc(cur || "")}" />${list.map((c) => `
    <button type="button" class="cat" role="radio" data-pick="${c.id}" aria-checked="${c.id === cur}" aria-label="${c.label}"
      style="--c:${c.color};--chip:${c.chip};--on:${["fixed", "saving"].includes(c.id) ? "var(--ink)" : "#fff"}">${ico(c.id)}<span aria-hidden="true">${CAT_SHORT[c.id] || c.label}</span></button>`).join("")}</div>`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest(".cats-pick [data-pick]"); if (!b) return;
  const box = b.closest(".cats-pick");
  box.querySelector("input[name=c]").value = b.dataset.pick;
  box.querySelectorAll("[data-pick]").forEach((x) => x.setAttribute("aria-checked", x === b));
});

// three fixed quick picks: they put the name in, switch to Food, and bring back the last amount used for that name
const QUICK = [["lunch", "Lunch"], ["dinner", "Dinner"], ["drink", "Drink"]];
function renderSuggestions() {
  const last = (n) => S.entries.filter((e) => e.cat === "food" && e.name && e.name.trim().toLowerCase() === n.toLowerCase() && e.amount != null)
    .sort((a, b) => (b.ts || 0) - (a.ts || 0))[0]?.amount;
  $("#sugg").innerHTML = QUICK.map(([k, n]) => { const a = last(n);
    return `<button type="button" class="chip" data-name="${n}" data-cat="food" data-amt="${a ?? ""}">${ico(k)}${n}</button>`; }).join("")
    + (OWE_CATS.has(S.cat) ? `<button type="button" class="chip chip-split" data-split aria-pressed="${!$("#split").hidden}">${OWE_ICO}Friend owes me</button>` : "");
}

const X_ICON = `<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
function itemHTML(e, { showDate = false, fill = false } = {}) {
  const c = CAT[e.cat] || CAT.other;
  const blank = e.amount == null;
  const sign = e.cat === "income" ? "+" : "";
  const sub = [c.label, showDate ? fmtDate(e.date) : "", oweText(e)].filter(Boolean).join(" · ");
  const am = blank && fill
    ? `<input class="fill-inp" data-fill="${e.id}" inputmode="decimal" placeholder="fill in" aria-label="${esc(e.name)} amount" />`
    : `<span class="am ${e.cat === "income" || e.amount < 0 ? "inc" : ""}">${blank ? "—" : sign + fmt(e.amount)}</span>`;
  return `<li class="item ${S.editing === e.id ? "editing" : ""}" data-edit="${e.id}">
    <span class="dot" style="background:${c.chip}"></span>
    <span class="nm"><b>${esc(e.name || c.label)}</b><small>${sub}</small></span>
    ${am}
    <button class="x" data-del="${e.id}" aria-label="Delete ${esc(e.name)}">${X_ICON}</button>
    ${entTag(e.id)}
  </li>`;
}
function fmtDate(k) { const d = new Date(k + "T00:00:00"); return `${DOW[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`; }
const byNewest = (a, b) => (b.date || "").localeCompare(a.date || "") || (b.ts || 0) - (a.ts || 0);

function renderToday() {
  paintSync();
  const t = todayKey();
  const list = S.entries.filter((e) => e.date === t && !e.tpl).sort(byNewest);
  $("#todayTitle").textContent = `Today · ${fmtDate(t)}`;
  $("#todayCount").textContent = list.length ? `${list.length} item${list.length > 1 ? "s" : ""}` : "";
  $("#listToday").innerHTML = list.length ? list.map((e) => itemHTML(e)).join("") : `<li class="empty">${S.store?.cloud && !S.store.live ? "Loading your data..." : "Nothing yet today."}</li>`;
}

/* ---------- Fixed & income chat ---------- */
const FIXEDISH = ["income", "fixed", "saving"];
const fixedOf = (m) => inMonth(m).filter((e) => !SPEND.has(e.cat))
  .sort((a, b) => FIXEDISH.indexOf(a.cat) - FIXEDISH.indexOf(b.cat) || (a.ts || 0) - (b.ts || 0));
function renderChat() {
  const now = monthOf(todayKey());
  // the badge always counts this month's blanks, whatever month the chat shows
  const due = fixedOf(now).filter((e) => e.amount == null).length;
  const badge = $("#fabBadge");
  badge.hidden = !due; badge.textContent = due;
  if ($("#chat").hidden) return;
  const m = S.chatMonth || now;
  const list = fixedOf(m);
  const blanks = list.filter((e) => e.amount == null).length;
  $("#chatMonth").textContent = monthName(m);
  $("#chatNow").hidden = m === now;
  $(".chat-mo").classList.toggle("past", m < now);
  $(".chat-mo").classList.toggle("future", m > now);
  const st = monthStats(m);
  $("#chatSub").textContent = `${list.length} items${blanks ? ` · ${blanks} to fill` : ""}`;
  paintSync();
  $("#chatSum").innerHTML = `<span>In <b>${fmt(st.income, { dec: 0 })}</b></span><span>Fixed <b>${fmt(st.fixed, { dec: 0 })}</b></span><span>Saved <b>${fmt(st.saving, { dec: 0 })}</b></span><span class="pool">Spendable <b>${fmt(st.pool, { dec: 0 })}</b></span>`;
  // keep focus and typing if the user is mid-edit when a sync arrives
  const act = document.activeElement, keep = act && act.closest?.("#chatList") ? [act.dataset.id, act.dataset.f, act.value, act.selectionStart, act.selectionEnd] : null;
  let lastCat = "";
  $("#chatList").innerHTML = list.length ? list.map((e) => {
    const head = e.cat !== lastCat ? `<li class="chat-day">${CAT[e.cat].label}</li>` : "";
    lastCat = e.cat;
    return head + `<li class="msg ${e.cat === "income" ? "me" : ""} c-${e.cat}">
      <div class="bub">
        <input class="b-nm" data-id="${e.id}" data-f="name" value="${esc(e.name)}" aria-label="Name" />
        <span class="b-am"><span>฿</span><input class="b-amt ${e.amount == null ? "blank" : ""}" data-id="${e.id}" data-f="amount" value="${e.amount ?? ""}" placeholder="fill in" inputmode="decimal" aria-label="${esc(e.name)} amount" /></span>
        ${rowTag(`${e.id}:amount`) || rowTag(`${e.id}:name`)}
      </div>
      ${OWE_CATS.has(e.cat) ? `<button type="button" class="b-x b-ow-btn ${e.owe?.length ? "on" : ""}" data-cowe="${e.id}" aria-label="Split ${esc(e.name)} with a friend">${OWE_ICO}</button>` : ""}
      <button type="button" class="b-x" data-cdel="${e.id}" aria-label="Remove ${esc(e.name)}">${X_ICON}</button>
      ${e.owe?.length ? `<small class="b-ow">${esc(oweText(e))}</small>` : ""}
    </li>`;
  }).join("") : `<li class="chat-empty">Nothing yet for ${monthName(m)}. Add rent, bills or salary below.</li>`;
  if (keep) {
    const el = $(`#chatList [data-id="${keep[0]}"][data-f="${keep[1]}"]`);
    if (el) { el.value = keep[2]; el.focus(); try { el.setSelectionRange(keep[3], keep[4]); } catch {} }
  }
}
// The round button can be dragged like a chat head; it snaps to the nearest side and remembers where it was.
function chatHead() {
  const fab = $("#fab");
  const place = (p) => {
    const nav = phone() ? $("#tabs").offsetHeight : 0;   // stay above the bottom bar
    fab.style.top = Math.max(70, Math.min(innerHeight - 76 - nav, p.y)) + "px"; fab.style.bottom = "auto";
    fab.style.left = p.side === "l" ? "14px" : "auto"; fab.style.right = p.side === "l" ? "auto" : "14px";
    $("#chat").classList.toggle("left", p.side === "l");
  };
  let pos = null;
  try { pos = JSON.parse(localStorage.getItem("jp:fab")); } catch {}
  if (pos) place(pos);
  let drag = null;
  fab.addEventListener("pointerdown", (e) => { const r = fab.getBoundingClientRect(); drag = { x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false }; fab.setPointerCapture(e.pointerId); });
  fab.addEventListener("pointermove", (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
    drag.moved = true; fab.classList.add("drag");
    fab.style.left = e.clientX - drag.dx + "px"; fab.style.top = e.clientY - drag.dy + "px"; fab.style.right = fab.style.bottom = "auto";
  });
  fab.addEventListener("pointerup", (e) => {
    if (!drag) return;
    const moved = drag.moved; drag = null; fab.classList.remove("drag");
    if (!moved) return openChat();
    pos = { side: e.clientX < innerWidth / 2 ? "l" : "r", y: e.clientY - 30 };
    place(pos); localStorage.setItem("jp:fab", JSON.stringify(pos));
  });
  fab.addEventListener("pointercancel", () => { drag = null; fab.classList.remove("drag"); });
  fab.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openChat(); } });
  addEventListener("resize", () => pos && place(pos));
}
function openChat(open = $("#chat").hidden) {
  $("#chat").hidden = !open;
  $("#fab").classList.toggle("on", open);
  $("#fab").setAttribute("aria-expanded", open);
  if (open) { S.chatMonth = monthOf(todayKey()); renderChat(); const b = $("#chatList"); b.scrollTop = 0; }
}
// look at or edit another month's fixed costs and income (up to a year ahead gets the template)
async function chatGo(m) {
  S.chatMonth = m;
  renderChat();
  await S.store.watch([m]);
  await ensureSeeded(m, false, 12);
  renderChat();
  $("#chatList").scrollTop = 0;
}
// Save while typing (short pause), and right away if the page is closed or refreshed.
const chatTimers = new Map();
function chatSoon(inp) {
  clearTimeout(chatTimers.get(inp.dataset.id + inp.dataset.f));
  chatTimers.set(inp.dataset.id + inp.dataset.f, setTimeout(() => chatSave(inp, true), 500));
}
function chatFlush() {
  chatTimers.forEach((t) => clearTimeout(t)); chatTimers.clear();
  const a = document.activeElement;
  if (a?.dataset?.f && a.closest("#chatList")) chatSave(a, true);
}
// per-field sticker under each bubble: saving -> saved (or "on phone" offline, or "not saved")
const rowSt = new Map(), rowT = new Map();
const ROW_LABEL = { saving: "Saving", phone: "On phone", saved: "Saved", failed: "Not saved" };
function rowTag(k) { const st = rowSt.get(k); return st ? `<span class="b-st ${st}" data-st-for="${k}" role="status">${ROW_LABEL[st]}</span>` : ""; }
function setRow(k, st) {
  clearTimeout(rowT.get(k));
  if (st) rowSt.set(k, st); else rowSt.delete(k);
  const bub = $(`#chatList [data-id="${k.split(":")[0]}"]`)?.closest(".bub");
  if (bub) { bub.querySelector(".b-st")?.remove(); bub.insertAdjacentHTML("beforeend", rowTag(k)); }
  if (st === "saved") rowT.set(k, setTimeout(() => {
    const el = $(`#chatList [data-st-for="${k}"]`);
    if (el) { el.classList.add("gone"); setTimeout(() => rowSt.get(k) === "saved" && setRow(k, null), 400); } else rowSt.delete(k);
  }, 2200));
}
async function chatSave(inp, quiet) {
  chatTimers.delete(inp.dataset.id + inp.dataset.f);
  const k = `${inp.dataset.id}:${inp.dataset.f}`;
  const e = S.entries.find((x) => x.id === inp.dataset.id);
  if (!e) return;
  if (inp.dataset.f === "name") {
    const n = inp.value.trim();
    if (n && n !== e.name) return showSaved(k, await S.store.update(e.id, { name: n }));
    if (!quiet) inp.value = e.name;
    if (rowSt.get(k) === "saving") setRow(k, "saved");
    return;
  }
  const raw = inp.value.trim();
  const v = raw === "" ? null : parseAmount(raw);
  if (v !== null && !Number.isFinite(v)) { if (!quiet) { shake(inp); inp.value = e.amount ?? ""; } return; }
  const val = v === null ? null : Math.abs(v);
  if (val !== e.amount) return showSaved(k, await S.store.update(e.id, { amount: val }));
  if (rowSt.get(k) === "saving") setRow(k, "saved");
}
async function showSaved(k, r, set = setRow) {
  if (!r) return set(k, "failed");
  if (!r.local) set(k, navigator.onLine ? "saving" : "phone");
  set(k, (await r.synced) ? "saved" : "failed");
}
// same sticker on rows of the daily lists (Today, day spend list), keyed by entry id
const entSt = new Map(), entT = new Map();
function entTag(id) { const st = entSt.get(id); return st ? `<span class="b-st ${st}" role="status">${ROW_LABEL[st]}</span>` : ""; }
function setEnt(id, st) {
  clearTimeout(entT.get(id));
  if (st) entSt.set(id, st); else entSt.delete(id);
  document.querySelectorAll(`.item[data-edit="${id}"]`).forEach((li) => { li.querySelector(".b-st")?.remove(); li.insertAdjacentHTML("beforeend", entTag(id)); });
  if (st === "saved") entT.set(id, setTimeout(() => {
    document.querySelectorAll(`.item[data-edit="${id}"] .b-st`).forEach((el) => el.classList.add("gone"));
    setTimeout(() => entSt.get(id) === "saved" && setEnt(id, null), 400);
  }, 2200));
}

// Whole-app status: always visible in the chat header.
function paintSync() {
  if (!S.store) return;
  const st = S.store, cloud = !!st.cloud;
  const [cls, txt] = st.readFailed ? ["bad", "Can't read account"] : cloud && !st.live ? ["wait", "Connecting"] : st.failed ? ["bad", "Not saved"]
    : st.inflight && !navigator.onLine ? ["wait", "Offline · on phone, will sync"]
    : st.inflight ? ["wait", "Saving"]
    : cloud ? ["ok", navigator.onLine ? "All synced" : "Offline · all on phone"] : ["local", "Device only · Sign in"];
  document.querySelectorAll(".js-sync").forEach((el) => {
    el.className = "sync js-sync " + cls; el.textContent = txt;
    if (cloud) { el.removeAttribute("role"); el.removeAttribute("tabindex"); } else { el.setAttribute("role", "button"); el.tabIndex = 0; }
  });
}
async function chatAdd(ev) {
  ev.preventDefault();
  const name = $("#chatName").value.trim(), raw = $("#chatAmt").value.trim();
  const v = raw === "" ? null : parseAmount(raw);
  if (!name) { shake($("#chatName")); $("#chatName").focus(); return; }
  if (v !== null && !Number.isFinite(v)) { shake($("#chatAmt")); return; }
  const cat = S.chatCat, t = todayKey(), m = S.chatMonth || monthOf(t);
  const id = uid();
  await S.store.put(id, { cat, name, amount: v === null ? null : Math.abs(v), date: monthOf(t) === m ? t : `${m}-01`, ts: Date.now() });
  $("#chatName").value = ""; $("#chatAmt").value = "";
  $("#chatName").focus();
  const li = $(`#chatList [data-id="${id}"]`)?.closest("li");
  li?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  li?.classList.add("new");
}

/* ---------- Friends owe me ----------
   You pay the whole bill; a friend pays you back later. The entry keeps the whole amount (it is what left
   your bank or card), e.owe holds each friend's part, and every total counts only your share. */
const OWE_ICO = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.6"/><path d="M16.5 14.2c2.6.4 4.5 2.6 4.5 5.8"/></svg>`;
const oweText = (e) => (e.owe || []).filter((x) => x.w).map((x) => x.p ? `${x.w} paid back`
  : full(e) > 0 ? `${x.w} owes ${fmt(oweShare(e, x))}` : `${x.w} pays ${x.f != null ? Math.round(x.f * 100) + "%" : fmt(Number(x.a) || 0)}`).join(" · ");
// every friend's part not paid back yet, in the months loaded (older months with one are loaded at start)
function oweOpen() {
  const out = [];
  S.entries.forEach((e) => {
    if (!OWE_CATS.has(e.cat)) return;
    (e.owe || []).forEach((x, i) => { const a = x.p ? 0 : oweShare(e, x); if (a > 0 && x.w) out.push({ e, i, w: x.w, a }); });
  });
  return out;
}
// names typed before, newest first, for the name box suggestions
function friendNames() {
  const seen = new Map();
  [...S.entries].sort(byNewest).forEach((e) => (e.owe || []).forEach((x) => { const k = String(x.w || "").trim(); if (k && !seen.has(k.toLowerCase())) seen.set(k.toLowerCase(), k); }));
  (S.meta.template || []).forEach((t) => (t.owe || []).forEach((x) => { if (x.w && !seen.has(x.w.toLowerCase())) seen.set(x.w.toLowerCase(), x.w); }));
  return [...seen.values()];
}
function renderOwe() {
  const open = oweOpen();
  $("#friendList").innerHTML = friendNames().map((n) => `<option value="${esc(n)}"></option>`).join("");
  $("#owePane").hidden = !open.length;
  if (!open.length) return;
  const by = new Map();
  open.forEach((o) => { const k = o.w.trim().toLowerCase(); const g = by.get(k) || { k, w: o.w.trim(), a: 0, list: [] }; g.a += o.a; g.list.push(o); by.set(k, g); });
  $("#oweTotal").textContent = `${fmt(open.reduce((a, o) => a + o.a, 0))} to come back`;
  $("#oweList").innerHTML = [...by.values()].sort((a, b) => b.a - a.a).map((g) => `
    <div class="owe-g">
      <div class="owe-gh"><span class="owe-av" aria-hidden="true">${esc(g.w.slice(0, 1).toUpperCase())}</span><span class="owe-who"><b>${esc(g.w)}</b> owes you</span><b class="owe-sum">${fmt(g.a)}</b>
        ${g.list.length > 1 ? `<button type="button" class="owe-btn" data-opaid-all="${esc(g.k)}">All paid</button>` : ""}</div>
      <ul class="owe-l">${g.list.sort((a, b) => byNewest(a.e, b.e)).map((o) => `
        <li><span class="owe-nm"><span>${esc(o.e.name)}</span><small>${fmtDate(o.e.date)} · you paid ${fmt(full(o.e))}${o.e.card ? " by card" : ""}</small></span>
          <b>${fmt(o.a)}</b><button type="button" class="owe-btn" data-opaid="${o.e.id}:${o.i}" aria-label="${esc(g.w)} paid back ${esc(o.e.name)}">Paid</button></li>`).join("")}</ul>
    </div>`).join("");
}
// mark parts as paid back: the money is back in your bank today, so one "Paid back · name" income entry per friend
// goes on today and Month left goes up by it (until now their part counted as money gone)
async function owePaid(list) {
  if (!list.length) return;
  const t = todayKey(), at = Date.now(), before = [], added = [];
  const byW = new Map();
  list.forEach((o) => { const k = o.w.trim().toLowerCase(); byW.set(k, [...(byW.get(k) || []), o]); });
  const pbOf = new Map();
  for (const [, os] of byW) {
    const id = uid(), a = r2(os.reduce((p, o) => p + o.a, 0));
    await S.store.put(id, { cat: "income", name: `Paid back · ${os[0].w.trim()}`, amount: a, date: t, ts: at });
    added.push(id); os.forEach((o) => pbOf.set(`${o.e.id}:${o.i}`, id));
  }
  const byE = new Map();
  list.forEach((o) => byE.set(o.e.id, [...(byE.get(o.e.id) || []), o.i]));
  for (const [id, idx] of byE) {
    const e = S.store.get(id); if (!e?.owe) continue;
    before.push([id, e.owe]);
    await S.store.update(id, { owe: e.owe.map((x, i) => (idx.includes(i) ? { ...x, p: at, pb: pbOf.get(`${id}:${i}`) } : { ...x })) });
  }
  const total = list.reduce((a, o) => a + o.a, 0), who = [...new Set(list.map((o) => o.w.trim()))].join(", ");
  toast(`${who} paid back ${fmt(total)} · Month left +${fmt(total)}`, "Undo", async () => {
    for (const [id, owe] of before) await S.store.update(id, { owe });
    for (const id of added) await S.store.remove(id);
    syncOweMonths();
  });
  syncOweMonths();
}
// remember which months still hold an unpaid part, so they load at start even when they are old
async function syncOweMonths() {
  if (!S.store) return;
  const loaded = new Set(S.store.months.keys());
  let had = S.meta.oweMonths || [];
  try { const m = await S.store.loadMeta(); if (m && !m._cached) had = m.oweMonths || []; } catch {}
  const next = [...new Set([...had.filter((m) => !loaded.has(m)), ...oweOpen().map((o) => monthOf(o.e.date))])].sort();
  S.meta.oweMonths = next;
  if (next.join() !== had.join()) S.store.setMeta({ oweMonths: next.length ? next : null }).catch(() => {});
}
// the template's split goes on bills already made for this month and later ones, if they have none yet
async function applyTplOwe() {
  const now = monthOf(todayKey());
  let n = 0;
  for (const t of S.meta.template || []) {
    if (!t.owe?.length || !OWE_CATS.has(t.cat)) continue;
    const key = `${t.cat}:${t.name.toLowerCase()}`;
    for (const e of S.entries.filter((x) => x.tplKey === key && monthOf(x.date) >= now && !x.owe?.length)) {
      await S.store.update(e.id, { owe: t.owe.map((x) => ({ w: x.w, f: x.f })) }); n++;
    }
  }
  if (n) syncOweMonths();
  return n;
}

// the "Friends owe me" box in the add form: one row per friend, a blank amount means an equal share
function splitRow(x = {}) {
  return `<div class="split-row" data-p="${x.p || ""}">
    <input class="inp sp-w" list="friendList" placeholder="Friend's name" maxlength="30" value="${esc(x.w || "")}" aria-label="Friend's name" />
    <div class="amt-wrap"><span class="cur">฿</span><input class="inp amt sp-a" inputmode="decimal" placeholder="equal" value="${x.f == null && x.a != null ? x.a : ""}" aria-label="What they owe you" /></div>
    <button type="button" class="x sp-x" aria-label="Remove this friend">${X_ICON}</button>
    ${x.p ? `<span class="sp-paid">paid back</span>` : ""}
  </div>`;
}
function openSplit(list) {
  $("#split").hidden = false;
  $("#splitRows").innerHTML = (list?.length ? list : [{}]).map(splitRow).join("");
  splitHint(); renderSuggestions();
}
function closeSplit() { $("#split").hidden = true; $("#splitRows").innerHTML = ""; renderSuggestions(); }
function readSplit() {
  if ($("#split").hidden) return [];
  const rows = [...document.querySelectorAll("#splitRows .split-row")]
    .map((r) => ({ w: r.querySelector(".sp-w").value.trim(), raw: r.querySelector(".sp-a").value.trim(), p: Number(r.dataset.p) || null }))
    .filter((x) => x.w);
  return rows.map(({ w, raw, p }) => {
    const v = raw ? parseAmount(raw) : NaN;
    return clean({ w, ...(Number.isFinite(v) && v !== 0 ? { a: Math.abs(v) } : { f: Math.round(1e6 / (rows.length + 1)) / 1e6 }), p });
  });
}
function splitHint() {
  if ($("#split").hidden) return;
  const a = parseAmount($("#fAmt").value), owe = readSplit();
  const e = { cat: S.cat, amount: Number.isFinite(a) ? Math.abs(a) : null, owe };
  $("#splitHint").textContent = e.amount && owe.length ? `You pay ${fmt(amt(e))} · friends ${fmt(owedOn(e))}` : "Blank = equal share";
}

// Insights: what was spent on one day. Follows today unless a day is tapped in the chart.
function renderDay() {
  const t = todayKey(), d = S.day || t;
  const list = S.entries.filter((e) => e.date === d && SPEND.has(e.cat)).sort(byNewest);
  $("#dayTitle").textContent = d === t ? `Today · ${fmtDate(d)}` : fmtDate(d);
  $("#dayTotal").textContent = list.length ? `${list.length} item${list.length > 1 ? "s" : ""} · ${fmt(sumBy(list, () => true))}` : "";
  $("#btnDayToday").hidden = d === t;
  $("#listDay").innerHTML = list.length ? list.map((e) => itemHTML(e)).join("")
    : `<li class="empty">${d === t ? "Nothing spent yet today." : "Nothing spent this day."}</li>`;
}

function svgEl(w, h, inner) { return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img">${inner}</svg>`; }
function niceMax(v) {
  if (v <= 0) return 100;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 1.2 ? 1.2 : n <= 1.5 ? 1.5 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 3 ? 3 : n <= 4 ? 4 : n <= 5 ? 5 : n <= 6 ? 6 : n <= 8 ? 8 : 10) * p;
}
function yGrid(w, h, pad, max, ticks = 4) {
  let g = "";
  for (let i = 0; i <= ticks; i++) {
    const v = (max / ticks) * i;
    const y = h - pad.b - (v / max) * (h - pad.t - pad.b);
    g += `<line class="grid-l" x1="${pad.l}" x2="${w - pad.r}" y1="${y}" y2="${y}"/>`;
    g += `<text class="ax" x="${pad.l - 6}" y="${y + 3}" text-anchor="end">${fmtShort(v)}</text>`;
  }
  return g;
}

function attachTip(container, items) {
  const card = container.closest(".chart-card");
  let tip = card.querySelector(".tip");
  if (!tip) { tip = document.createElement("div"); tip.className = "tip"; tip.hidden = true; card.appendChild(tip); }
  container.querySelectorAll("[data-i]").forEach((r) => {
    const show = (ev) => {
      const it = items[Number(r.dataset.i)];
      if (!it) return;
      tip.innerHTML = it.html;
      tip.hidden = false;
      const cb = card.getBoundingClientRect(), rb = r.getBoundingClientRect();
      const x = Math.min(Math.max(rb.left + rb.width / 2 - cb.left, 60), cb.width - 60);
      tip.style.left = x + "px";
      tip.style.top = (it.y != null ? container.getBoundingClientRect().top - cb.top + it.y : rb.top - cb.top) + "px";
      if (it.onShow) it.onShow();
    };
    r.addEventListener("pointerenter", show);
    r.addEventListener("pointerdown", show);
    r.addEventListener("pointerleave", () => { tip.hidden = true; items.onHide && items.onHide(); });
  });
}

/* ---------- Insights: the desk ---------- */
// Category colors for charts (validated on white: lightness band, colorblind separation, 3:1 contrast).
const DKC = { food: "#e5242b", shopping: "#1f5bff", other: "#c23fb8", fixed: "#b07d00", saving: "#0f9c8a", income: "#0f9c8a" };
const DK = { up: "#0b7f50", dn: "#c4141b", amber: "#ffd23f", ink: "#15172e", mute: "#6b6f8e", track: "#f3f1ea", line: "#15172e" };
const kfmt = (n) => { const a = Math.abs(n); return (n < 0 ? "-" : "") + (a >= 1000 ? (a / 1000).toFixed(a >= 100000 ? 0 : 1).replace(/\.0$/, "") + "k" : String(Math.round(a))); };
const pct = (v, d = 0) => (Number.isFinite(v) ? (v * 100).toFixed(d) + "%" : "—");
const tone = (good) => (good ? "up" : "dn");

// Spending of one month, per day (1-based index - 1), and how many of its days have passed.
function monthSeries(m) {
  const st = monthStats(m), dim = st.dim, t = todayKey(), cur = monthOf(t);
  const daily = Array.from({ length: dim }, () => 0);
  st.list.forEach((e) => { if (SPEND.has(e.cat) && !isFix(e)) daily[Number(e.date.slice(8)) - 1] += amt(e); });
  const elapsed = m === cur ? Number(t.slice(8)) : m < cur ? dim : 0;
  return { st, dim, daily, elapsed, isCur: m === cur };
}

function renderInsights() {
  const m = S.view;
  const { st, dim, daily, elapsed, isCur } = monthSeries(m);
  const { spend, income, fixed, saving } = st;
  const pool = st.pool - st.lent;                          // spendable, less friends' parts you paid that aren't back yet
  const plan = pool > 0 ? pool / dim : 0;
  // the Balance fix is a one-off correction, not spending: it is left out of the daily rate and added once
  const fixAmt = sumBy(st.list, (e) => SPEND.has(e.cat) && isFix(e));
  const burn = elapsed ? (spend - fixAmt) / elapsed : 0;
  const proj = elapsed ? burn * dim + fixAmt : 0;
  const pace = pool * (elapsed / dim);
  const paceD = pace - spend;                              // + under pace (good), - over
  const daysAfter = dim - elapsed;                         // days still to come after today
  const safe = isCur ? st.left / Math.max(1, daysAfter) : elapsed ? null : plan;
  const spendTx = st.list.filter((e) => SPEND.has(e.cat) && !isFix(e) && amt(e) > 0);

  // header
  $("#dkMeta").textContent = `${monthName(m).toUpperCase()} · D${elapsed}/${dim} · ${pct(elapsed / dim)} ELAPSED`;
  const badge = $("#dkBadge");
  const [bt, bc] = !elapsed ? ["PLANNED", ""] : isCur ? (paceD >= 0 ? ["ON PACE", "up"] : ["OVER PACE", "dn"]) : st.left >= 0 ? ["CLOSED IN BUDGET", "up"] : ["CLOSED OVER", "dn"];
  badge.textContent = bt; badge.className = "dk-badge " + bc;

  // tiles
  const tiles = [
    ["Left", fmt(st.left, { dec: 0 }), `${pct(pool ? st.left / pool : NaN)} of spendable`, tone(st.left >= 0)],
    [isCur ? "Safe / day" : "Plan / day", safe == null ? "—" : fmt(safe, { dec: 0 }), isCur ? `next ${daysAfter} day${daysAfter === 1 ? "" : "s"}` : `pool ÷ ${dim}`, safe == null ? "" : tone(safe >= 0)],
    ["Burn / day", elapsed ? fmt(burn, { dec: 0 }) : "—", `plan ${fmt(plan, { dec: 0 })}`, elapsed ? tone(burn <= plan) : ""],
    ["Pace", elapsed ? fmt(paceD, { sign: true, dec: 0 }) : "—", elapsed ? (paceD >= 0 ? "under pace" : "over pace") : "not started", elapsed ? tone(paceD >= 0) : ""],
    ["Proj. month end", elapsed ? fmt(pool - proj, { dec: 0 }) : "—", elapsed ? `spend ${fmt(proj, { dec: 0 })}` : "", elapsed ? tone(pool - proj >= 0) : ""],
    ["Spent", fmt(spend - fixAmt, { dec: 0 }), `${pct(pool ? (spend - fixAmt) / pool : NaN)} of spendable · ${spendTx.length} txns${fixAmt ? ` · balance fix ${fmt(fixAmt, { dec: 0, sign: true })}` : ""}`, ""],
    ["Income", fmt(income, { dec: 0 }), `spendable ${fmt(pool, { dec: 0 })}`, ""],
    ["Fixed / income", pct(income ? fixed / income : NaN), fmt(fixed, { dec: 0 }), ""],
    ["Savings rate", pct(income ? saving / income : NaN), fmt(saving, { dec: 0 }), saving > 0 ? "up" : ""],
    ["Runway", burn > 0 ? `${Math.max(0, Math.floor(st.left / burn))}d` : "—", "days of cash at this burn", burn > 0 ? tone(st.left / burn >= daysAfter) : ""],
  ];
  $("#dkTiles").innerHTML = tiles.map(([k, v, s, c]) =>
    `<div class="dk-tile"><div class="k">${k}</div><div class="v ${c}">${v}</div><div class="s">${s}</div></div>`).join("");

  drawBullet({ pool, spend, pace, proj, elapsed, dim });
  drawDaily($("#chDaily"), daily, plan, m, elapsed);
  renderDay();
  drawCats(m, st, elapsed);
  drawDow(m);
  drawStats(st, daily, plan, elapsed, spendTx);
  drawMonths(m);
  drawTop(st.list);
  renderDeep(m, { pool, spend, dim, elapsed, isCur, daily });
}

// Budget burn: one bar for the month. Track = spendable, fill = spent, ticks = where pace and the projection land.
function drawBullet({ pool, spend, pace, proj, elapsed, dim }) {
  const el = $("#dkBullet");
  $("#dkBurnMeta").textContent = pool > 0 ? `${pct(spend / pool)} used · ${pct(elapsed / dim)} of month gone` : "no spendable money yet";
  const w = Math.max(280, el.clientWidth || 600), h = 58, l = 2, r = 2, iw = w - l - r;
  const max = Math.max(pool, spend, proj, 1);
  const x = (v) => l + (Math.max(0, v) / max) * iw;
  const over = spend > pace;
  let s = `<rect x="${l}" y="10" width="${iw}" height="18" rx="4" fill="${DK.track}"/>`;
  if (pool > 0) s += `<rect x="${l}" y="10" width="${x(pool) - l}" height="18" rx="4" fill="#fff" stroke="#15172e" stroke-width="2"/>`;
  if (spend > 0) s += `<rect x="${l}" y="10" width="${Math.max(4, x(spend) - l)}" height="18" rx="4" fill="${over ? DK.dn : "#1f5bff"}"/>`;
  const tick = (v, col, label, anchor, dash) => `<line x1="${x(v)}" x2="${x(v)}" y1="4" y2="34" stroke="${col}" stroke-width="2" ${dash ? 'stroke-dasharray="3 3"' : ""}/>` +
    `<text class="ax" x="${x(v)}" y="50" text-anchor="${anchor}">${label}</text>`;
  if (elapsed && pool > 0) s += tick(pace, "#d99700", `pace ${kfmt(pace)}`, "middle");
  if (elapsed && proj > 0) s += tick(proj, DK.ink, `proj ${kfmt(proj)}`, proj > max * 0.85 ? "end" : "middle", true);
  s += `<text class="ax" x="${l}" y="50">0</text>`;
  if (pool > 0 && Math.abs(x(pool) - x(pace)) > 60 && Math.abs(x(pool) - x(proj)) > 60) s += `<text class="ax" x="${x(pool)}" y="50" text-anchor="end">${kfmt(pool)}</text>`;
  el.innerHTML = svgEl(w, h, s);
}

function drawDaily(el, daily, plan, m, elapsed) {
  const w = Math.max(280, el.clientWidth || 600), h = 150;
  const pad = { t: 10, r: 6, b: 20, l: 40 };
  const max = niceMax(Math.max(plan * 1.2, ...daily));
  const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
  const bw = iw / daily.length, bar = Math.max(2, Math.min(16, bw - 3));
  const y = (v) => pad.t + ih - (Math.max(0, v) / max) * ih;
  const today = todayKey();
  // 7-day trailing average, only for days that have passed
  const ma = daily.map((_, i) => { const a = daily.slice(Math.max(0, i - 6), i + 1); return a.reduce((p, v) => p + v, 0) / a.length; });
  let s = yGrid(w, h, pad, max);
  const ti = daily.findIndex((_, i) => `${m}-${pad2(i + 1)}` === today);
  if (ti >= 0) s += `<rect x="${pad.l + ti * bw}" y="${pad.t}" width="${bw}" height="${ih}" fill="#fff1b8" rx="3"/>`;
  const items = [];
  daily.forEach((v, i) => {
    const day = i + 1, key = `${m}-${pad2(day)}`, x = pad.l + i * bw + (bw - bar) / 2;
    const over = plan > 0 && v > plan;
    if (v > 0) {
      const top = y(v), hh = pad.t + ih - top, r = Math.min(3, bar / 2, hh);
      s += `<path d="M${x},${pad.t + ih} V${top + r} Q${x},${top} ${x + r},${top} H${x + bar - r} Q${x + bar},${top} ${x + bar},${top + r} V${pad.t + ih} Z" fill="${over ? "#e5242b" : "#1f5bff"}"/>`;
    } else if (day <= elapsed) {
      s += `<rect x="${x}" y="${pad.t + ih - 3}" width="${bar}" height="3" rx="1.5" fill="#d9d6cc"/>`;
    }

    if (day === 1 || day % 5 === 0) s += `<text class="ax" x="${pad.l + i * bw + bw / 2}" y="${h - 5}" text-anchor="middle">${day}</text>`;
    s += `<rect class="hit" data-i="${i}" data-day="${key}" x="${pad.l + i * bw}" y="${pad.t}" width="${bw}" height="${ih}"/>`;
    items.push({ html: `${fmtDate(key)}<br><b>${fmt(v)}</b>${plan ? ` · ${over ? "over" : "within"} plan` : ""}${day <= elapsed ? `<br>7d avg ${fmt(ma[i], { dec: 0 })}` : ""}`, y: y(v) });
  });
  if (plan > 0) s += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${y(plan)}" y2="${y(plan)}" stroke="#15172e" stroke-width="1.5" stroke-dasharray="5 4"/>`;
  if (elapsed > 1) s += `<polyline points="${ma.slice(0, elapsed).map((v, i) => `${pad.l + i * bw + bw / 2},${y(v)}`).join(" ")}" fill="none" stroke="#d99700" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
  s += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${pad.t + ih}" y2="${pad.t + ih}" stroke="#15172e" stroke-width="1.5"/>`;
  el.innerHTML = svgEl(w, h, s);
  attachTip(el, items);
  el.querySelectorAll("[data-day]").forEach((r) => r.addEventListener("click", () => {
    S.day = r.dataset.day === todayKey() ? null : r.dataset.day;
    renderDay();
  }));
}
const pad2 = pad;

// Category table: month to date, share, per day, and change against last month at the same point.
function drawCats(m, st, elapsed) {
  const lm = addMonths(m, -1), lmList = inMonth(lm), lmDim = daysIn(lm);
  const cutoff = elapsed >= st.dim ? lmDim : Math.min(elapsed, lmDim);  // compare like for like
  const spendTotal = st.spend;
  const row = (id, base) => {
    const v = sumBy(st.list, (e) => e.cat === id);
    const lv = sumBy(lmList, (e) => e.cat === id && Number(e.date.slice(8)) <= cutoff);
    const d = lv ? (v - lv) / Math.abs(lv) : null;
    const share = base ? v / base : NaN;
    const goodDir = id === "saving" ? d >= 0 : d <= 0;
    return `<tr><td><i style="background:${DKC[id]}"></i>${CAT[id].label}</td>
      <td class="bar"><span><b style="width:${Math.max(0, Math.min(1, share || 0)) * 100}%;background:${DKC[id]}"></b></span></td>
      <td>${kfmt(v)}</td><td>${pct(share)}</td><td>${elapsed ? kfmt(v / elapsed) : "—"}</td>
      <td class="${d == null ? "" : tone(goodDir)}">${d == null ? "—" : (d >= 0 ? "+" : "") + pct(d)}</td></tr>`;
  };
  $("#dkCats").innerHTML = `<thead><tr><th>Category</th><th><span class="sr-only">Bar</span></th><th>MTD</th><th>Share</th><th>/day</th><th>vs LM</th></tr></thead><tbody>
    ${["food", "shopping", "other"].map((id) => row(id, spendTotal)).join("")}
    <tr class="sep"><td colspan="6">share of income</td></tr>
    ${["fixed", "saving"].map((id) => row(id, st.income)).join("")}</tbody>`;
}

// Average spend by weekday over the loaded months (up to today).
function drawDow(m) {
  const el = $("#chDow");
  const end = m < monthOf(todayKey()) ? `${m}-${pad2(daysIn(m))}` : todayKey();
  const firstEntry = S.entries.filter((e) => e.date && SPEND.has(e.cat)).reduce((a, e) => (e.date < a ? e.date : a), end);
  const start = `${addMonths(m, -5)}-01` > firstEntry ? `${addMonths(m, -5)}-01` : firstEntry;
  const sum = Array(7).fill(0), cnt = Array(7).fill(0);
  for (let d = new Date(start + "T00:00:00"), e = new Date(end + "T00:00:00"); d <= e; d.setDate(d.getDate() + 1)) cnt[(d.getDay() + 6) % 7]++;
  S.entries.forEach((e) => { if (SPEND.has(e.cat) && !isFix(e) && e.date >= start && e.date <= end) sum[(new Date(e.date + "T00:00:00").getDay() + 6) % 7] += amt(e); });
  const avg = sum.map((v, i) => (cnt[i] ? v / cnt[i] : 0));
  const days = cnt.reduce((a, b) => a + b, 0);
  $("#dkDowMeta").textContent = `avg per day · ${days} days`;
  const w = Math.max(240, el.clientWidth || 360), h = 120, pad = { t: 8, r: 4, b: 18, l: 36 };
  const max = niceMax(Math.max(...avg)), iw = w - pad.l - pad.r, ih = h - pad.t - pad.b, bw = iw / 7, bar = Math.min(28, bw - 8);
  const top = avg.indexOf(Math.max(...avg));
  let s = yGrid(w, h, pad, max, 3);
  const items = [];
  avg.forEach((v, i) => {
    const x = pad.l + i * bw + (bw - bar) / 2, t = pad.t + ih - (v / max) * ih, hh = pad.t + ih - t, r = Math.min(3, hh);
    if (v > 0) s += `<path d="M${x},${pad.t + ih} V${t + r} Q${x},${t} ${x + r},${t} H${x + bar - r} Q${x + bar},${t} ${x + bar},${t + r} V${pad.t + ih} Z" fill="${i === top && v > 0 ? "#e5242b" : "#1f5bff"}"/>`;
    s += `<text class="ax" x="${pad.l + i * bw + bw / 2}" y="${h - 5}" text-anchor="middle">${DOW[(i + 1) % 7]}</text>`;
    s += `<rect class="hit" data-i="${i}" x="${pad.l + i * bw}" y="${pad.t}" width="${bw}" height="${ih}"/>`;
    items.push({ html: `${DOW[(i + 1) % 7]}<br>avg <b>${fmt(v, { dec: 0 })}</b> · ${cnt[i]} days`, y: t });
  });
  s += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${pad.t + ih}" y2="${pad.t + ih}" stroke="#15172e" stroke-width="1.5"/>`;
  el.innerHTML = svgEl(w, h, s);
  attachTip(el, items);
}

function drawStats(st, daily, plan, elapsed, tx) {
  const past = daily.slice(0, elapsed);
  const sorted = [...past].sort((a, b) => a - b);
  const median = sorted.length ? (sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2) : 0;
  const maxV = Math.max(0, ...past), maxI = past.indexOf(maxV);
  const big = tx.reduce((a, e) => (!a || amt(e) > amt(a) ? e : a), null);
  // run of days at or under plan, ending yesterday (today is still open)
  let streak = 0;
  const isCur = S.view === monthOf(todayKey());
  for (let i = (isCur ? elapsed - 1 : elapsed) - 1; i >= 0 && plan > 0 && past[i] <= plan; i--) streak++;
  const rows = [
    ["Biggest day", maxV ? `${fmt(maxV, { dec: 0 })} <small>${fmtDate(`${S.view}-${pad2(maxI + 1)}`)}</small>` : "—"],
    ["Median day", elapsed ? fmt(median, { dec: 0 }) : "—"],
    ["Biggest buy", big ? `${fmt(amt(big), { dec: 0 })} <small>${esc(big.name)}</small>` : "—"],
    ["Avg ticket", tx.length ? fmt(sumBy(tx, () => true) / tx.length, { dec: 0 }) : "—"],
    ["Days over plan", plan > 0 && elapsed ? `${past.filter((v) => v > plan).length} / ${elapsed}` : "—"],
    ["No-spend days", elapsed ? `${past.filter((v) => v <= 0).length}` : "—"],
    ["Under-plan streak", plan > 0 ? `${streak}d` : "—"],
    ["Transactions", `${tx.length}`],
  ];
  $("#dkStats").innerHTML = rows.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join("");
}

function drawMonths(m) {
  // up to 6 months, not before the first month that has data
  const first = S.entries.reduce((a, e) => (e.date && e.date < a ? e.date : a), `${m}-99`).slice(0, 7);
  const months = Array.from({ length: 6 }, (_, i) => addMonths(m, -i)).filter((mm, i) => i === 0 || mm >= first);
  const vals = months.map((mm) => ({ mm, ...monthStats(mm) }));
  const maxSpend = Math.max(1, ...vals.map((v) => v.spend));
  $("#dkMonths").innerHTML = `<thead><tr><th>Month</th><th>Income</th><th>Fixed</th><th>Spend</th><th>Saved</th><th>Net</th></tr></thead><tbody>${
    vals.map((v) => `<tr class="${v.mm === m ? "on" : !(v.income || v.fixed || v.spend || v.saving) ? "nil" : ""}"><td>${monthName(v.mm, true)} ${v.mm.slice(2, 4)}</td><td>${kfmt(v.income)}</td><td>${kfmt(v.fixed)}</td>
      <td class="spark"><span style="width:${(v.spend / maxSpend) * 100}%"></span><em>${kfmt(v.spend)}</em></td><td>${kfmt(v.saving)}</td>
      <td class="${v.income || v.spend || v.fixed ? tone(v.left >= 0) : ""}">${kfmt(v.left)}</td></tr>`).join("")}</tbody>`;
}

function drawTop(list) {
  const g = new Map();
  const spend = list.filter((e) => SPEND.has(e.cat) && !isFix(e) && amt(e) > 0);
  const total = sumBy(spend, () => true);
  spend.forEach((e) => {
    const k = (e.name || CAT[e.cat].label).trim().toLowerCase();
    const t = g.get(k) || { name: (e.name || CAT[e.cat].label).trim(), v: 0, n: 0, cat: e.cat };
    t.v += amt(e); t.n++; g.set(k, t);
  });
  const top = [...g.values()].sort((a, b) => b.v - a.v).slice(0, 8);
  $("#topItems").innerHTML = top.length
    ? `<thead><tr><th>#</th><th class="nm">Item</th><th>N</th><th>Total</th><th>Share</th></tr></thead><tbody>${top.map((t, i) =>
      `<tr><td>${i + 1}</td><td class="nm"><i style="background:${DKC[t.cat]}"></i>${esc(t.name)}</td><td>${t.n}</td><td>${kfmt(t.v)}</td><td>${pct(t.v / total)}</td></tr>`).join("")}</tbody>`
    : `<tbody><tr><td class="dk-empty">No spending yet.</td></tr></tbody>`;
}

/* ---------- Deep dive: distribution, volatility, forecast ---------- */
const mean = (a) => (a.length ? a.reduce((p, v) => p + v, 0) / a.length : 0);
const sdev = (a) => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(a.reduce((p, v) => p + (v - m) ** 2, 0) / (a.length - 1)); };
const quant = (a, q) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * q, lo = Math.floor(i); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo); };
const skew = (a) => { const s = sdev(a), m = mean(a); return a.length > 2 && s ? a.reduce((p, v) => p + ((v - m) / s) ** 3, 0) / a.length : 0; };
const erf = (x) => { const t = 1 / (1 + 0.3275911 * Math.abs(x)); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; };
const ncdf = (z) => 0.5 * (1 + erf(z / Math.SQRT2));
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (k, n) => { const d = new Date(k + "T00:00:00"); d.setDate(d.getDate() + n); return dayKey(d); };

// Daily spend for every calendar day in [start, end], per category too.
function dailyWindow(start, end) {
  const idx = new Map(), days = [];
  for (let k = start; k <= end; k = addDays(k, 1)) { idx.set(k, days.length); days.push({ k, v: 0, c: { food: 0, shopping: 0, other: 0 } }); }
  S.entries.forEach((e) => {
    if (!SPEND.has(e.cat) || isFix(e) || !idx.has(e.date)) return;
    const d = days[idx.get(e.date)]; d.v += amt(e); d.c[e.cat] += amt(e);
  });
  return days;
}

// History used for the statistics: up to 90 completed days ending yesterday (or the viewed month's last day).
function history(m) {
  const t = todayKey(), cur = monthOf(t);
  const end = m < cur ? `${m}-${pad(daysIn(m))}` : addDays(t, -1);
  const floor = `${addMonths(m, -5)}-01`;
  const first = S.entries.filter((e) => e.date && SPEND.has(e.cat)).reduce((a, e) => (e.date < a ? e.date : a), end);
  let start = addDays(end, -89);
  if (start < floor) start = floor;
  if (start < first) start = first;
  return start <= end ? dailyWindow(start, end) : [];
}

function renderDeep(m, ctx) {
  const H = history(m), vals = H.map((d) => d.v);
  const mu = mean(vals), sd = sdev(vals), n = vals.length;
  $("#dpMeta").textContent = n ? `${n} day${n > 1 ? "s" : ""} · ${fmtDate(H[0].k)} – ${fmtDate(H[n - 1].k)}` : "needs a few days of history";

  // forecast: balance at month end, normal model on daily spend
  const { pool, spend, dim, elapsed, isCur, daily } = ctx;
  const B = pool - spend, R = isCur ? dim - elapsed : 0;
  const expEnd = B - mu * R, sdEnd = sd * Math.sqrt(R);
  const pOk = !isCur ? (B >= 0 ? 1 : 0) : sdEnd > 0 ? ncdf(expEnd / sdEnd) : expEnd >= 0 ? 1 : 0;
  const today = isCur ? daily[elapsed - 1] || 0 : null;
  const zToday = isCur && sd ? (today - mu) / sd : null;
  const outl = H.filter((d) => sd && (d.v - mu) / sd > 2).length;

  const tiles = [
    ["P(month ends ≥ 0)", n >= 3 || !isCur ? pct(pOk) : "—", isCur ? "chance you don't run out" : "realised", n >= 3 || !isCur ? tone(pOk >= 0.7) + (pOk < 0.4 ? "" : "") : ""],
    ["Expected end", isCur && n >= 3 ? fmt(expEnd, { dec: 0 }) : "—", isCur && n >= 3 ? `90%: ${kfmt(expEnd - 1.645 * sdEnd)} … ${kfmt(expEnd + 1.645 * sdEnd)}` : "", isCur && n >= 3 ? tone(expEnd >= 0) : ""],
    ["Mean / day  μ", n ? fmt(mu, { dec: 0 }) : "—", `median ${fmt(quant(vals, 0.5), { dec: 0 })}`, ""],
    ["Std dev  σ", n > 1 ? fmt(sd, { dec: 0 }) : "—", `CV ${mu ? pct(sd / mu) : "—"} · ${mu && sd / mu > 1 ? "lumpy" : "steady"}`, ""],
    ["P90 day", n ? fmt(quant(vals, 0.9), { dec: 0 }) : "—", `1 day in 10 costs more`, ""],
    ["Skew", n > 2 ? skew(vals).toFixed(2) : "—", n > 2 ? (skew(vals) > 1 ? "few big days drive it" : "evenly spread") : "", ""],
    ["Today z-score", zToday == null ? "—" : (zToday >= 0 ? "+" : "") + zToday.toFixed(2) + "σ", zToday == null ? "" : Math.abs(zToday) < 1 ? "a normal day" : zToday > 0 ? "heavier than usual" : "lighter than usual", zToday == null ? "" : tone(zToday <= 1)],
    ["Outlier days", n ? `${outl}` : "—", "over μ + 2σ", outl ? "dn" : ""],
  ];
  $("#dpTiles").innerHTML = tiles.map(([k, v, s, c]) => `<div class="dk-tile"><div class="k">${k}</div><div class="v ${c}">${v}</div><div class="s">${s}</div></div>`).join("");

  drawCone(ctx, { mu, sd, n });
  drawBand(H, m);
  drawHist(vals, mu, sd);
  drawTickets(m);
  drawHeat(m);
  drawRisk(H);
  drawReadout(m, ctx, H, { mu, sd, n, expEnd, sdEnd, pOk, R });
}

// Month-end forecast: actual balance so far, then expected path with 1σ and 2σ cones.
function drawCone({ pool, dim, elapsed, isCur, daily }, { mu, sd, n }) {
  const el = $("#chCone");
  const w = Math.max(280, el.clientWidth || 600), h = 160, pad = { t: 10, r: 8, b: 20, l: 44 };
  const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
  const bal = [pool]; daily.forEach((v, i) => bal.push(bal[i] - v));      // bal[d] = after day d
  const live = isCur && n >= 3;
  const B = bal[elapsed], R = dim - elapsed;
  const at = (d, k) => B - mu * (d - elapsed) + k * sd * Math.sqrt(Math.max(0, d - elapsed));
  const ys = [pool, 0, ...bal.slice(0, elapsed + 1)];
  if (live) ys.push(at(dim, 2), at(dim, -2));
  let lo = Math.min(...ys), hi = Math.max(...ys);
  const span = niceMax(hi - Math.min(0, lo)), base = lo < 0 ? -niceMax(-lo) : 0, top = Math.max(span + base, niceMax(hi));
  const x = (d) => pad.l + (d / dim) * iw, y = (v) => pad.t + ih - ((v - base) / (top - base)) * ih;
  let s = "";
  for (let i = 0; i <= 4; i++) { const v = base + ((top - base) / 4) * i; s += `<line class="grid-l" x1="${pad.l}" x2="${w - pad.r}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${pad.l - 6}" y="${y(v) + 3}" text-anchor="end">${fmtShort(v)}</text>`; }
  if (live && R > 0) {
    const band = (k) => { const up = [], dn = []; for (let d = elapsed; d <= dim; d++) { up.push(`${x(d)},${y(at(d, k))}`); dn.unshift(`${x(d)},${y(at(d, -k))}`); } return up.concat(dn).join(" "); };
    s += `<polygon points="${band(2)}" fill="#cfdcff"/><polygon points="${band(1)}" fill="#9db4ff"/>`;
    s += `<line x1="${x(elapsed)}" y1="${y(B)}" x2="${x(dim)}" y2="${y(at(dim, 0))}" stroke="#1f5bff" stroke-width="2" stroke-dasharray="5 4"/>`;
  }
  s += `<line x1="${x(0)}" y1="${y(pool)}" x2="${x(dim)}" y2="${y(0)}" stroke="#8a8daa" stroke-width="1.5" stroke-dasharray="2 4"/>`;
  s += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${y(0)}" y2="${y(0)}" stroke="#e5242b" stroke-width="2"/>`;
  if (elapsed) s += `<polyline points="${bal.slice(0, elapsed + 1).map((v, d) => `${x(d)},${y(v)}`).join(" ")}" fill="none" stroke="#15172e" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${x(elapsed)}" cy="${y(B)}" r="5" fill="#ffd23f" stroke="#15172e" stroke-width="2"/>`;
  [0, 10, 20, dim].forEach((d) => (s += `<text class="ax" x="${x(d)}" y="${h - 6}" text-anchor="middle">${d || 1}</text>`));
  const items = [];
  for (let d = 0; d <= dim; d++) {
    s += `<rect class="hit" data-i="${d}" x="${x(d) - iw / dim / 2}" y="${pad.t}" width="${iw / dim}" height="${ih}"/>`;
    const lbl = d === 0 ? "start" : fmtDate(`${S.view}-${pad2(d)}`);
    items.push(d <= elapsed ? { html: `${lbl}<br>balance <b>${fmt(bal[d], { dec: 0 })}</b>`, y: y(bal[d]) }
      : live ? { html: `${lbl}<br>expected <b>${fmt(at(d, 0), { dec: 0 })}</b><br>1σ ${kfmt(at(d, -1))} … ${kfmt(at(d, 1))}`, y: y(at(d, 0)) }
      : { html: `${lbl}<br>no forecast yet`, y: pad.t + ih / 2 });
  }
  el.innerHTML = svgEl(w, h, s);
  attachTip(el, items);
}

// Volatility: each day's spend against its rolling 14-day mean ± 2σ. Points outside the band are outliers.
function drawBand(H, m) {
  const el = $("#chBand");
  const D = H.slice(-60), vals = D.map((d) => d.v), N = D.length;
  if (N < 3) { el.innerHTML = `<p class="dk-empty">Needs at least 3 days of history.</p>`; return; }
  const roll = D.map((_, i) => { const a = vals.slice(Math.max(0, i - 13), i + 1); const mu = mean(a), sd = sdev(a); return { mu, lo: Math.max(0, mu - 2 * sd), hi: mu + 2 * sd }; });
  const w = Math.max(280, el.clientWidth || 600), h = 150, pad = { t: 8, r: 8, b: 20, l: 40 };
  const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
  const max = niceMax(Math.max(...vals, ...roll.map((r) => r.hi)));
  const x = (i) => pad.l + (N === 1 ? iw / 2 : (i / (N - 1)) * iw), y = (v) => pad.t + ih - (v / max) * ih;
  let s = yGrid(w, h, pad, max, 3);
  s += `<polygon points="${roll.map((r, i) => `${x(i)},${y(r.hi)}`).concat(roll.map((r, i) => `${x(i)},${y(r.lo)}`).reverse()).join(" ")}" fill="#fff1b8"/>`;
  s += `<polyline points="${roll.map((r, i) => `${x(i)},${y(r.mu)}`).join(" ")}" fill="none" stroke="#d99700" stroke-width="2" stroke-linejoin="round"/>`;
  const items = [];
  D.forEach((d, i) => {
    const out = d.v > roll[i].hi && i >= 6;
    s += `<circle cx="${x(i)}" cy="${y(d.v)}" r="${out ? 5.5 : 3.5}" fill="${out ? "#e5242b" : "#1f5bff"}" stroke="#fff" stroke-width="1.5"/>`;
    s += `<rect class="hit" data-i="${i}" x="${x(i) - iw / N / 2}" y="${pad.t}" width="${iw / N}" height="${ih}"/>`;
    items.push({ html: `${fmtDate(d.k)}<br><b>${fmt(d.v, { dec: 0 })}</b> · avg ${kfmt(roll[i].mu)}${out ? "<br>outlier" : ""}`, y: y(d.v) });
  });
  [0, Math.floor((N - 1) / 2), N - 1].forEach((i) => { const [, mo, dd] = D[i].k.split("-"); s += `<text class="ax" x="${x(i)}" y="${h - 6}" text-anchor="${i === 0 ? "start" : i === N - 1 ? "end" : "middle"}">${Number(dd)} ${MONTHS[Number(mo) - 1]}</text>`; });
  s += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${pad.t + ih}" y2="${pad.t + ih}" stroke="#15172e" stroke-width="1.5"/>`;
  el.innerHTML = svgEl(w, h, s);
  attachTip(el, items);
}

// Distribution of daily spend with mean and ±1σ.
function drawHist(vals, mu, sd) {
  const el = $("#chHist");
  if (vals.length < 3) { el.innerHTML = `<p class="dk-empty">Needs at least 3 days of history.</p>`; return; }
  const maxV = Math.max(...vals), step = niceMax(maxV / 8) || 1, bins = Math.max(1, Math.ceil((maxV + 0.01) / step));
  const cnt = Array(bins).fill(0); vals.forEach((v) => cnt[Math.min(bins - 1, Math.floor(v / step))]++);
  const w = Math.max(240, el.clientWidth || 360), h = 130, pad = { t: 8, r: 6, b: 20, l: 28 };
  const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b, xmax = bins * step;
  const x = (v) => pad.l + (v / xmax) * iw, cmax = Math.max(...cnt), y = (c) => pad.t + ih - (c / cmax) * ih;
  let s = "";
  if (sd) s += `<rect x="${x(Math.max(0, mu - sd))}" y="${pad.t}" width="${x(Math.min(xmax, mu + sd)) - x(Math.max(0, mu - sd))}" height="${ih}" fill="#fff1b8"/>`;
  for (let i = 0; i <= 2; i++) { const c = Math.round((cmax / 2) * i); s += `<text class="ax" x="${pad.l - 5}" y="${y(c) + 3}" text-anchor="end">${c}</text>`; }
  const items = [];
  cnt.forEach((c, i) => {
    const x0 = x(i * step) + 1, bw = Math.max(1, x((i + 1) * step) - x(i * step) - 2);
    if (c) { const t = y(c), r = Math.min(3, pad.t + ih - t); s += `<path d="M${x0},${pad.t + ih} V${t + r} Q${x0},${t} ${x0 + r},${t} H${x0 + bw - r} Q${x0 + bw},${t} ${x0 + bw},${t + r} V${pad.t + ih} Z" fill="#1f5bff"/>`; }
    s += `<rect class="hit" data-i="${i}" x="${x(i * step)}" y="${pad.t}" width="${x(step) - pad.l}" height="${ih}"/>`;
    items.push({ html: `${fmtShort(i * step)}–${fmtShort((i + 1) * step)}<br><b>${c}</b> day${c === 1 ? "" : "s"} · ${pct(c / vals.length)}`, y: y(c) });
  });
  s += `<line x1="${x(mu)}" x2="${x(mu)}" y1="${pad.t - 4}" y2="${pad.t + ih}" stroke="#15172e" stroke-width="2"/><text class="ax strong" x="${x(mu) + 4}" y="${pad.t + 6}">μ ${kfmt(mu)}</text>`;
  [0, Math.round(bins / 2), bins].forEach((i) => (s += `<text class="ax" x="${x(i * step)}" y="${h - 6}" text-anchor="${i === 0 ? "start" : i === bins ? "end" : "middle"}">${fmtShort(i * step)}</text>`));
  s += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${pad.t + ih}" y2="${pad.t + ih}" stroke="#15172e" stroke-width="1.5"/>`;
  el.innerHTML = svgEl(w, h, s);
  attachTip(el, items);
}

// Ticket sizes this month: how many purchases, and how much of the money, in each size band.
function drawTickets(m) {
  const tx = inMonth(m).filter((e) => SPEND.has(e.cat) && !isFix(e) && amt(e) > 0).map(amt);
  const total = tx.reduce((a, v) => a + v, 0);
  const B = [[0, 50], [50, 100], [100, 200], [200, 500], [500, 1000], [1000, Infinity]];
  const rows = B.map(([a, b]) => { const t = tx.filter((v) => v >= a && v < b); return { l: b === Infinity ? `${kfmt(a)}+` : `${kfmt(a)}–${kfmt(b)}`, n: t.length, v: t.reduce((p, x) => p + x, 0) }; });
  const nMax = Math.max(1, ...rows.map((r) => r.n));
  $("#dpTickets").innerHTML = tx.length ? `<thead><tr><th>Size ฿</th><th class="nm">Purchases</th><th>N</th><th class="nm">Money</th><th>Share</th></tr></thead><tbody>${rows.map((r) => `<tr>
    <td>${r.l}</td><td class="bar"><span><b style="width:${(r.n / nMax) * 100}%;background:#1f5bff"></b></span></td><td>${r.n}</td>
    <td class="bar"><span><b style="width:${total ? (r.v / total) * 100 : 0}%;background:#e5242b"></b></span></td><td>${pct(total ? r.v / total : 0)}</td></tr>`).join("")}</tbody>`
    : `<tbody><tr><td class="dk-empty">No purchases this month.</td></tr></tbody>`;
}

// Calendar heatmap of daily spend, up to 6 months, one blue ramp.
function drawHeat(m) {
  const el = $("#chHeat");
  const t = todayKey(), end = m < monthOf(t) ? `${m}-${pad(daysIn(m))}` : t;
  // from the first month with spending (at most 6 months back), so there are no empty months on the left
  const firstMo = S.entries.filter((e) => e.date && SPEND.has(e.cat)).reduce((a, e) => (e.date < a ? e.date : a), end).slice(0, 7);
  const start0 = `${[addMonths(m, -5), firstMo].sort()[1]}-01`;
  const sd = new Date(start0 + "T00:00:00"); sd.setDate(sd.getDate() - ((sd.getDay() + 6) % 7));   // back to Monday
  const D = dailyWindow(dayKey(sd), end);
  const nz = D.filter((d) => d.v > 0 && d.k >= start0).map((d) => d.v);
  const cuts = [0.2, 0.4, 0.6, 0.8].map((q) => quant(nz, q));
  const RAMP = ["#f3f1ea", "#d6e1ff", "#9db4ff", "#5a83ff", "#1f5bff", "#0d2f9e"];
  const lvl = (v) => (v <= 0 ? 0 : 1 + cuts.filter((c) => v > c).length);
  const weeks = Math.ceil(D.length / 7), cell = Math.max(9, Math.min(16, Math.floor(((el.clientWidth || 600) - 30) / weeks) - 2)), gap = 2;
  const w = 30 + weeks * (cell + gap), h = 16 + 7 * (cell + gap);
  let s = "";
  ["Mon", "", "Wed", "", "Fri", "", ""].forEach((d, i) => d && (s += `<text class="ax" x="0" y="${16 + i * (cell + gap) + cell - 2}">${d}</text>`));
  const items = [];
  let lastMo = "";
  D.forEach((d, i) => {
    const wk = Math.floor(i / 7), dow = i % 7, x = 30 + wk * (cell + gap), y = 16 + dow * (cell + gap);
    if (d.k < start0) return;
    const mo = d.k.slice(0, 7);
    if (mo !== lastMo && dow <= 1) { s += `<text class="ax" x="${x}" y="10">${MONTHS[Number(mo.slice(5)) - 1]}</text>`; lastMo = mo; }
    s += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3" fill="${RAMP[lvl(d.v)]}" ${d.k === t ? 'stroke="#15172e" stroke-width="2"' : ""}/>`;
    s += `<rect class="hit" data-i="${items.length}" x="${x - 1}" y="${y - 1}" width="${cell + 2}" height="${cell + 2}"/>`;
    items.push({ html: `${fmtDate(d.k)}<br><b>${fmt(d.v, { dec: 0 })}</b>`, y });
  });
  el.innerHTML = `<div class="heat-scroll">${svgEl(w, h, s)}</div>`;
  $("#dpHeatLeg").innerHTML = `less ${RAMP.map((c) => `<i style="background:${c}"></i>`).join("")} more`;
  attachTip(el, items);
  const sc = el.querySelector(".heat-scroll"); sc.scrollLeft = sc.scrollWidth;
}

// Category risk: average and swing per day, and how much of the total day-to-day swing each one causes.
function drawRisk(H) {
  const tot = H.map((d) => d.v), mt = mean(tot), vt = sdev(tot) ** 2;
  const rows = ["food", "shopping", "other"].map((id) => {
    const a = H.map((d) => d.c[id]), mu = mean(a), sd = sdev(a);
    const cov = a.length > 1 ? a.reduce((p, v, i) => p + (v - mu) * (tot[i] - mt), 0) / (a.length - 1) : 0;
    return { id, mu, sd, cv: mu ? sd / mu : NaN, max: Math.max(0, ...a), share: vt ? cov / vt : NaN, active: a.filter((v) => v > 0).length };
  });
  $("#dpRisk").innerHTML = H.length > 1 ? `<thead><tr><th>Category</th><th>μ/day</th><th>σ/day</th><th>CV</th><th>Max</th><th>Days</th><th><span class="sr-only">Bar</span></th><th>Swing</th></tr></thead><tbody>${rows.map((r) => `<tr>
    <td><i style="background:${DKC[r.id]}"></i>${CAT[r.id].label}</td><td>${kfmt(r.mu)}</td><td>${kfmt(r.sd)}</td><td>${Number.isFinite(r.cv) ? r.cv.toFixed(2) : "—"}</td>
    <td>${kfmt(r.max)}</td><td>${pct(r.active / H.length)}</td>
    <td class="bar sm"><span><b style="width:${Math.max(0, Math.min(1, r.share || 0)) * 100}%;background:${DKC[r.id]}"></b></span></td><td>${pct(r.share)}</td></tr>`).join("")}</tbody>`
    : `<tbody><tr><td class="dk-empty">Needs a few days of history.</td></tr></tbody>`;
}

/* ---------- Readout: the numbers, written out ---------- */
const lsq = (y) => {          // least squares y = a + b·x over x = 0..n-1, with the slope's t-statistic
  const n = y.length, xm = (n - 1) / 2, ym = mean(y);
  let sxx = 0, sxy = 0; y.forEach((v, i) => { sxx += (i - xm) ** 2; sxy += (i - xm) * (v - ym); });
  const b = sxx ? sxy / sxx : 0, a = ym - b * xm;
  const sse = y.reduce((p, v, i) => p + (v - a - b * i) ** 2, 0), sst = y.reduce((p, v) => p + (v - ym) ** 2, 0);
  const se = n > 2 && sxx ? Math.sqrt(sse / (n - 2) / sxx) : 0;
  return { b, t: se ? b / se : 0, r2: sst ? 1 - sse / sst : 0 };
};
const welch = (a, b) => { const v = sdev(a) ** 2 / a.length + sdev(b) ** 2 / b.length; return v ? (mean(a) - mean(b)) / Math.sqrt(v) : 0; };
const acf1 = (a) => { const m = mean(a), d = a.reduce((p, v) => p + (v - m) ** 2, 0); let c = 0; for (let i = 1; i < a.length; i++) c += (a[i] - m) * (a[i - 1] - m); return d ? c / d : 0; };
const gini = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length, t = s.reduce((p, v) => p + v, 0); return n && t ? s.reduce((p, v, i) => p + (2 * (i + 1) - n - 1) * v, 0) / (n * t) : 0; };
const B$ = (n) => `<b>${fmt(n, { dec: 0 })}</b>`;
const sig = (t) => (Math.abs(t) >= 2 ? "clear" : "noise");

function drawReadout(m, { pool, spend, dim, elapsed, isCur }, H, { mu, sd, n, expEnd, sdEnd, pOk, R }) {
  const out = [];
  const add = (k, text, stat, c = "") => out.push(`<li class="${c}"><span class="rd-k">${k}</span><p>${text}</p>${stat ? `<small>${stat}</small>` : ""}</li>`);
  const vals = H.map((d) => d.v);
  $("#rdMeta").textContent = `${monthName(m).toUpperCase()} · ${n} DAY${n === 1 ? "" : "S"} OF HISTORY`;

  // 1. where the month stands
  if (pool > 0 || spend > 0) {
    if (isCur && n >= 3) add("Position", `You've spent ${B$(spend)} of ${B$(pool)} (${pct(pool ? spend / pool : NaN)}) with ${pct(elapsed / dim)} of the month gone. At your usual rate the month ends at ${B$(expEnd)}, and the chance it ends at zero or better is <b>${pOk > 0.99 ? "over 99%" : pOk < 0.01 ? "under 1%" : pct(pOk)}</b>.`,
      `90% range ${kfmt(expEnd - 1.645 * sdEnd)} … ${kfmt(expEnd + 1.645 * sdEnd)} · μ ${kfmt(mu)}/day, σ ${kfmt(sd)}, ${R} days left`, tone(pOk >= 0.7));
    else if (!isCur && elapsed) add("Position", `The month closed with ${B$(pool - spend)} ${pool - spend >= 0 ? "left" : "over budget"}: ${B$(spend)} spent of ${B$(pool)} (${pct(pool ? spend / pool : NaN)}).`, "", tone(pool >= spend));
  }

  // 2. the pace you need from here
  if (isCur && R > 0 && pool > 0) {
    const need = (pool - spend) / R;
    if (need <= 0) add("Required pace", `You're already ${B$(spend - pool)} over. Nothing more can be spent this month without going further under.`, "", "dn");
    else if (n >= 3 && mu > 0) {
      const gap = need / mu - 1;
      add("Required pace", gap >= 0 ? `To end at zero you can average up to ${B$(need)} a day for the last ${R} days. That's <b>${pct(gap)}</b> more than you usually spend, so there's room.`
        : `To end at zero you need to keep to ${B$(need)} a day for the last ${R} days. That's a <b>${pct(-gap)}</b> cut from your usual ${B$(mu)}.`,
        `${quant(vals, 0) <= need ? `${pct(vals.filter((v) => v <= need).length / n)} of your past days were at or under that` : ""}`, tone(gap >= 0));
    }
  }

  // 3. trend over the last 30 days
  const T = vals.slice(-30);
  if (T.length >= 10) {
    const { b, t, r2 } = lsq(T), wk = b * 7;
    add("Trend", Math.abs(t) < 2 ? `Daily spending has been <b>flat</b> over the last ${T.length} days. Any drift is within the noise.`
      : `Daily spending is <b>${b > 0 ? "rising" : "falling"}</b>: about ${B$(Math.abs(wk))} a day ${b > 0 ? "more" : "less"} each week over the last ${T.length} days.`,
      `OLS slope ${fmt(b, { sign: true, dec: 1 })}/day · t = ${t.toFixed(2)} (${sig(t)}) · R² ${r2.toFixed(2)}`, Math.abs(t) < 2 ? "" : tone(b < 0));
  }

  // 4. last 7 days against the 4 weeks before
  if (vals.length >= 14) {
    const a = vals.slice(-7), b = vals.slice(-35, -7), d = mean(b) ? mean(a) / mean(b) - 1 : NaN, t = welch(a, b);
    if (Number.isFinite(d)) add("Last 7 days", `The past week averaged ${B$(mean(a))} a day, <b>${pct(Math.abs(d))} ${d >= 0 ? "above" : "below"}</b> the ${b.length} days before it${Math.abs(t) < 2 ? ", which is ordinary week-to-week wobble" : ""}.`,
      `Welch t = ${t.toFixed(2)} (${sig(t)}) · prior μ ${kfmt(mean(b))}`, Math.abs(t) < 2 ? "" : tone(d < 0));
  }

  // 5. weekend effect
  const we = H.filter((d) => [0, 6].includes(new Date(d.k + "T00:00:00").getDay())).map((d) => d.v);
  const wd = H.filter((d) => ![0, 6].includes(new Date(d.k + "T00:00:00").getDay())).map((d) => d.v);
  if (we.length >= 4 && wd.length >= 8 && mean(wd) > 0) {
    const r = mean(we) / mean(wd), t = welch(we, wd);
    add("Weekends", Math.abs(t) < 2 ? (Math.abs(r - 1) < 0.15 ? `Weekends and weekdays cost about the same (${B$(mean(we))} vs ${B$(mean(wd))} a day). There's no weekend effect.`
      : `Weekends look ${r > 1 ? "pricier" : "cheaper"} (${B$(mean(we))} vs ${B$(mean(wd))} a day), but the days vary too much to call it a real pattern yet.`)
      : `A weekend day costs <b>${r.toFixed(1)}×</b> a weekday (${B$(mean(we))} vs ${B$(mean(wd))}).${r > 1 ? ` Weekends are ${pct((we.length * mean(we)) / (we.length * mean(we) + wd.length * mean(wd)))} of spending on ${pct(we.length / H.length)} of the days.` : ""}`,
      `Welch t = ${t.toFixed(2)} (${sig(t)}) · ${we.length} weekend vs ${wd.length} weekdays`);
  }

  // 6. persistence: does a heavy day predict the next one
  if (n >= 14) {
    const r = acf1(vals), band = 2 / Math.sqrt(n);
    add("Day to day", Math.abs(r) < band ? `Each day is independent: a heavy day says nothing about tomorrow, so one splurge doesn't start a run.`
      : r > 0 ? `Heavy days come in <b>runs</b>. After a big day, the next one tends to be big too, so watch the day after a splurge.`
      : `Heavy days are followed by <b>lighter</b> ones. You tend to make up for a splurge the next day.`,
      `lag-1 autocorrelation ${r.toFixed(2)} · noise band ±${band.toFixed(2)}`);
  }

  // 7. concentration of purchases this month
  const tx = inMonth(m).filter((e) => SPEND.has(e.cat) && !isFix(e) && amt(e) > 0).map(amt).sort((x, y) => y - x);
  if (tx.length >= 5) {
    const k = Math.max(1, Math.round(tx.length * 0.1)), tot = tx.reduce((p, v) => p + v, 0), top = tx.slice(0, k).reduce((p, v) => p + v, 0), g = gini(tx);
    add("Big tickets", `Your ${k > 1 ? `biggest ${k} purchases` : "single biggest purchase"} (top 10%) took <b>${pct(top / tot)}</b> of the money, and the median purchase was ${B$(quant(tx, 0.5))}. ${g > 0.5 ? "A few large buys drive the month, so cut those first." : "Spending is spread across many small buys, so habits matter more than one-offs."}`,
      `${tx.length} purchases · Gini ${g.toFixed(2)} (0 = all equal, 1 = one buy is everything)`);
  }

  // 8. the category that drives the swings, and quiet days
  if (n >= 7 && sd > 0) {
    const tot = vals, mt = mean(tot), vt = sd ** 2;
    const sh = ["food", "shopping", "other"].map((id) => { const a = H.map((d) => d.c[id]), am = mean(a); return { id, s: a.reduce((p, v, i) => p + (v - am) * (tot[i] - mt), 0) / (a.length - 1) / vt, mu: am }; }).sort((x, y) => y.s - x.s);
    const zero = vals.filter((v) => v === 0).length;
    add("Driver", `<b>${CAT[sh[0].id].label}</b> accounts for ${pct(sh[0].s)} of your day-to-day swings, averaging ${B$(sh[0].mu)} a day. Steadying it would do the most for predictability.${zero ? ` You had ${zero} no-spend day${zero > 1 ? "s" : ""} (${pct(zero / n)}).` : ""}`,
      sh.map((r) => `${CAT[r.id].label} ${pct(r.s)}`).join(" · "));
  }

  $("#rdList").innerHTML = out.length ? out.join("") : `<li class="dk-empty">Add a week or two of spending and the readout will fill in.</li>`;
}

/* =========================================================
   Actions
   ========================================================= */
function selectCat(id) {
  S.cat = id;
  $("#fAmt").placeholder = SIGNED.has(id) ? "0 or -50" : "0";
  if (!OWE_CATS.has(id)) $("#split").hidden = true;
  renderCats();
  renderSuggestions();
}

async function submitForm(ev) {
  ev.preventDefault();
  const name = $("#fName").value.trim();
  const amount = parseAmount($("#fAmt").value);
  const date = $("#fDate").value || todayKey();
  if (!Number.isFinite(amount) || amount === 0) { $("#fAmt").focus(); shake($("#fAmt")); return; }
  const entry = { cat: S.cat, name: name || CAT[S.cat].label, amount: SIGNED.has(S.cat) ? amount : Math.abs(amount), date };
  entry.owe = OWE_CATS.has(S.cat) ? readSplit() : [];
  const oweMsg = entry.owe.length ? ` · ${oweText(entry)}` : "";

  if (S.editing) {
    const eid = S.editing, had = S.store.get(eid)?.owe?.length;
    setEnt(eid, "saving");
    const r = await S.store.update(eid, entry);
    cancelEdit();
    showSaved(eid, r, setEnt);
    if (had || entry.owe.length) { syncOweMonths(); if (oweMsg) toast(`Saved${oweMsg}`); }
  } else {
    const id = uid();
    entSt.set(id, "saving");
    const r = await S.store.put(id, { ...entry, ts: Date.now() });
    showSaved(id, r, setEnt);
    if (monthOf(date) !== S.view) await ensureSeeded(monthOf(date));
    toast(`${CAT[S.cat].label} ${fmt(entry.amount)} added${oweMsg}${navigator.onLine ? "" : " · on phone, will sync"}`, "Undo", () => S.store.remove(id));
    if (entry.owe.length) syncOweMonths();
    closeSplit();
    $("#fName").value = ""; $("#fAmt").value = "";
    localStorage.removeItem("jp:draft");
    $("#fDate").value = todayKey();
    if (matchMedia("(pointer:fine)").matches) $("#fName").focus();
    else document.activeElement?.blur?.();
  }
}

const phone = () => matchMedia("(max-width: 1023px)").matches;
function setTab(t, { keepScroll } = {}) {
  document.documentElement.style.setProperty("--top-h", $(".topbar").offsetHeight + "px");
  S.tab = t; document.body.dataset.tab = t;
  document.querySelectorAll(".tab").forEach((b) => {
    const on = b.dataset.tab === t || (t === "today" && b.dataset.tab === "insights" && !phone());
    b.classList.toggle("on", on);
    if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  if (t === "insights") { renderInsights(); nameCharts(); }
  if (t === "data") renderData();
  if (t === "card") { renderCard(); pullCard(); }
  if (phone() && !keepScroll) scrollTo({ top: 0 });
}

function startEdit(id) {
  const e = S.entries.find((x) => x.id === id);
  if (!e) return;
  // on a phone the form lives in Today: go there, and come back after saving
  if (phone() && S.tab !== "today") { S.backTab = S.tab; setTab("today"); }
  S.editing = id;
  selectCat(e.cat);
  $("#fName").value = e.name || "";
  $("#fAmt").value = e.amount ?? "";
  $("#fDate").value = e.date;
  if (e.owe?.length && OWE_CATS.has(e.cat)) openSplit(e.owe); else closeSplit();
  $("#btnAdd").textContent = "Save";
  $("#btnCancelEdit").hidden = false;
  $("#btnDelEdit").hidden = false;
  render();
  $(".add").scrollIntoView({ behavior: "smooth", block: "center" });
  $("#fAmt").focus();
}
function cancelEdit() {
  S.editing = null;
  $("#fName").value = ""; $("#fAmt").value = ""; $("#fDate").value = todayKey();
  closeSplit();
  $("#btnAdd").textContent = "Add";
  $("#btnCancelEdit").hidden = true;
  $("#btnDelEdit").hidden = true;
  render();
  if (S.backTab) { const t = S.backTab; S.backTab = null; setTab(t, { keepScroll: true }); }
}

async function del(id) {
  const e = S.entries.find((x) => x.id === id);
  if (!e) return;
  await S.store.remove(id);
  if (S.editing === id) cancelEdit();
  toast(`Deleted ${e.name}`, "Undo", async () => { await S.store.put(id, e); if (e.owe?.length) syncOweMonths(); });
  if (e.owe?.length) syncOweMonths();
}

async function fill(id, val) {
  const v = parseAmount(val);
  if (!Number.isFinite(v)) return;
  const e = S.entries.find((x) => x.id === id);
  setEnt(id, "saving");
  showSaved(id, await S.store.update(id, { amount: e && SIGNED.has(e.cat) ? v : Math.abs(v) }), setEnt);
}

function shake(el) { el.animate([{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "translateX(0)" }], { duration: 220 }); }

let toastT;
function toast(msg, action, fn, ms) {
  const t = $("#toast");
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action)}</button>` : ""}`;
  if (action) t.querySelector("button").onclick = () => { fn(); t.classList.remove("on"); };
  t.classList.add("on");
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove("on"), ms || (action ? 4500 : 1800));
}

/* ---------- Settings ---------- */
function deviceMonths() {
  return Object.keys(localStorage).filter((k) => /^jp:\d{4}-\d{2}$/.test(k)).map((k) => k.slice(3)).sort()
    .map((m) => { try { return [m, JSON.parse(localStorage.getItem("jp:" + m))?.e || {}]; } catch { return [m, {}]; } })
    .filter(([, e]) => Object.keys(e).length);
}
function paintDeviceCopy() {
  const box = $("#deviceCopy");
  const ms = S.store.cloud ? deviceMonths() : [];
  const n = ms.reduce((a, [, e]) => a + Object.keys(e).length, 0);
  box.hidden = !n;
  if (!n) return;
  const done = localStorage.getItem("jp:copied");
  $("#deviceCopyTxt").textContent = `This device also has ${n} entr${n === 1 ? "y" : "ies"} saved in "Try it now" mode (${monthName(ms[0][0])}${ms.length > 1 ? " – " + monthName(ms[ms.length - 1][0]) : ""}). `
    + (done ? "You copied them into your account before; copying again skips entries already there." : "They are not in your account yet.");
}
async function checkData() {
  const out = $("#checkOut");
  out.hidden = false;
  if (!S.store.cloud) {
    const ms = deviceMonths();
    out.textContent = ms.length ? `On this device: ${ms.map(([m, e]) => `${monthName(m)} ${Object.keys(e).length}`).join(", ")}.` : "No entries on this device.";
    return;
  }
  out.textContent = "Asking the server...";
  const u = S.store.user;
  let oldTxt = "";
  try {
    const fs = await import(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-firestore.js`);
    const snap = await fs.getDocsFromServer(fs.collection(fs.getFirestore(S.store.app), "users", u.uid, "months"));
    const rows = snap.docs.map((d) => [d.id, Object.keys(d.data()?.e || {}).length]).sort();
    oldTxt = ` Old database: ${rows.length} month${rows.length === 1 ? "" : "s"}, ${rows.reduce((a, [, k]) => a + k, 0)} entries${rows.length ? ": " + rows.map(([m, k]) => `${monthName(m)} ${k}`).join(", ") : ""}.`;
    $("#btnMoveAgain").hidden = !rows.length;
  } catch (err) { oldTxt = ` Old database: could not read (${err.code || err.message}).`; }
  try {
    const rep = await S.store.serverReport();
    const n = rep.reduce((a, [, k]) => a + k, 0);
    out.textContent = `Signed in as ${u.email}. New database: ${rep.length} month${rep.length === 1 ? "" : "s"}, ${n} entries`
      + (rep.length ? `: ${rep.map(([m, k]) => `${monthName(m)} ${k}`).join(", ")}.` : ".") + oldTxt
      + ` Account ID ends ${u.uid.slice(-6)}.`;
  } catch (err) {
    out.textContent = `Signed in as ${u.email}. New database: could not read (${err.code || err.message}).${oldTxt} Account ID ends ${u.uid.slice(-6)}.`;
  }
}

async function copyDeviceData() {
  const ms = deviceMonths();
  if (!ms.length || !confirm("Copy this device's \"Try it now\" entries into your Google account? Nothing is deleted.")) return;
  let added = 0;
  for (const [m, e] of ms) {
    await S.store.watch([m]);
    const have = S.store.months.get(m)?.e || {};
    const keys = new Set(Object.values(have).map((o) => o.k).filter(Boolean));
    const same = (o) => `${o.c}|${(o.n || "").trim().toLowerCase()}|${o.a ?? ""}|${o.d}`;
    const seen = new Set(Object.values(have).map(same));
    const changes = {};
    for (const [id, o] of Object.entries(e)) {
      // skip: already there, that month already has this bill, or the same entry was typed in both places
      if (have[id] || (o.k && keys.has(o.k)) || seen.has(same(o))) continue;
      changes[id] = o;
    }
    if (Object.keys(changes).length) { added += Object.keys(changes).length; await S.store.write(m, changes); }
  }
  localStorage.setItem("jp:copied", String(Date.now()));
  toast(added ? `Copied ${added} entr${added === 1 ? "y" : "ies"} into your account` : "Everything was already in your account");
  paintDeviceCopy();
  render();
}

function openSheet() {
  $("#whoami").textContent = S.store.label();
  $("#localNote").hidden = !(S.store instanceof LocalStore);
  paintDeviceCopy();
  renderTpl(S.meta.template || []);
  renderBal();
  $("#sheet").hidden = false; $("#sheetBg").hidden = false;
}
function closeSheet() { $("#sheet").hidden = true; $("#sheetBg").hidden = true; }
// one compact line per bill: category · name · amount · split · remove; the split line opens only when used
function tplRowHTML(r, i) {
  const c = CAT[r.cat] || CAT.fixed, who = (r.owe || []).map((x) => x.w).join(", ");
  return `<div class="tpl-row" ${i != null ? `data-i="${i}"` : ""} style="--chip:${c.chip};--c:${c.color}">
      <select aria-label="Category">${CATS.map((k) => `<option value="${k.id}" ${k.id === r.cat ? "selected" : ""}>${CAT_SHORT[k.id] || k.label}</option>`).join("")}</select>
      <input class="tp-n" value="${esc(r.name)}" placeholder="Name" aria-label="Name" />
      <input class="tp-a" value="${r.amount ?? ""}" placeholder="later" inputmode="decimal" aria-label="Amount" />
      <button class="sp${who ? " on" : ""}" type="button" aria-label="Split with a friend" aria-pressed="${!!who}" ${OWE_CATS.has(r.cat) ? "" : "hidden"}>${OWE_ICO}</button>
      <button class="x" type="button" aria-label="Remove row">${X_ICON}</button>
      <input class="w" value="${esc(who)}" placeholder="Split equally with… (friend's name)" list="friendList" aria-label="Split ${esc(r.name)} with" ${who ? "" : "hidden"} />
    </div>`;
}
function renderTpl(rows) {
  S.tplOld = rows.map((r) => ({ ...r }));   // what the rows said when the sheet opened, to update this month's bills on save
  $("#tplRows").innerHTML = rows.map((r, i) => tplRowHTML(r, i)).join("");
  tplTotals();
}
function tplTotals() {
  const sum = { income: 0, fixed: 0, saving: 0 };
  readTpl().forEach((r) => { if (r.cat in sum && Number.isFinite(r.amount)) sum[r.cat] += r.amount; });
  $("#tplSum").innerHTML = `<span>In <b>${fmt(sum.income, { dec: 0 })}</b></span><span>Fixed <b>${fmt(sum.fixed, { dec: 0 })}</b></span><span>Saved <b>${fmt(sum.saving, { dec: 0 })}</b></span>`;
}
function readTpl(withIndex = false) {
  return [...document.querySelectorAll(".tpl-row")].map((row) => {
    const sel = row.querySelector("select"), name = row.querySelector(".tp-n"), n = row.querySelector(".tp-a"), w = row.querySelector(".w");
    const v = parseAmount(n.value);
    const who = (w.hidden ? "" : w.value).split(",").map((x) => x.trim()).filter(Boolean);
    const owe = OWE_CATS.has(sel.value) && who.length ? { owe: who.map((x) => ({ w: x, f: Math.round(1e6 / (who.length + 1)) / 1e6 })) } : {};
    const i = withIndex && row.dataset.i != null ? { _i: Number(row.dataset.i) } : {};
    return { cat: sel.value, name: name.value.trim(), amount: Number.isFinite(v) ? v : null, ...owe, ...i };
  }).filter((r) => r.name);
}
// save the template and carry its changes onto bills already made for this month and later ones:
// a new amount replaces the old one where the bill still has the old amount (one you typed in yourself,
// or one a card charge filled, is left alone); a new name or category goes on every one of them
async function saveTpl() {
  const rows = readTpl(true), old = S.tplOld || [];
  const tpl = rows.map(({ _i, ...r }) => r);
  S.meta.template = tpl; await S.store.setMeta({ template: tpl });
  const now = monthOf(todayKey());
  const changes = rows.filter((r) => r._i != null && old[r._i]).map((r) => [old[r._i], r])
    .filter(([o, r]) => o.cat !== r.cat || o.name !== r.name || (o.amount ?? null) !== (r.amount ?? null));
  let n = 0;
  if (changes.length) {
    await S.store.watch(Array.from({ length: 13 }, (_, i) => addMonths(now, i)));
    for (const [o, r] of changes) {
      const key = `${o.cat}:${o.name.toLowerCase()}`;
      for (const e of S.entries.filter((x) => x.tplKey === key && monthOf(x.date) >= now)) {
        const patch = { cat: r.cat, name: r.name, tplKey: `${r.cat}:${r.name.toLowerCase()}` };
        if ((e.amount ?? null) === (o.amount ?? null) && !e.card) patch.amount = r.amount ?? null;
        await S.store.update(e.id, patch); n++;
      }
    }
  }
  S.tplOld = tpl.map((r) => ({ ...r }));
  $("#tplRows").querySelectorAll(".tpl-row").forEach((row, i) => (row.dataset.i = i));
  return n;
}

async function exportCSV() {
  downloadCSV((await S.store.all()).sort((a, b) => (a.date || "").localeCompare(b.date || "")), `jote-pap-${todayKey()}`);
}
function downloadCSV(list, name) {
  const rows = [["date", "category", "name", "amount", "my share", "friends owe"],
    ...list.map((e) => [e.date, CAT[e.cat]?.label || e.cat, e.name, e.amount ?? "", e.amount == null ? "" : r2(amt(e)), oweText(e)])];
  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv" }));
  a.download = name + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* =========================================================
   Data: every entry in a table you can sort and filter
   ========================================================= */
const DF_KEY = "jp:dataf";
const DF = Object.assign({ q: "", range: "month", cats: [], blank: false, sort: "date", dir: -1, limit: 200 },
  (() => { try { const o = JSON.parse(localStorage.getItem(DF_KEY)); delete o?.limit; return o || {}; } catch { return {}; } })());
const saveDF = () => { const { limit, ...keep } = DF; localStorage.setItem(DF_KEY, JSON.stringify(keep)); };

function dataMonths() {
  const v = S.view, now = monthOf(todayKey());
  if (DF.range === "month") return [v];
  if (DF.range === "3m") return [v, addMonths(v, -1), addMonths(v, -2)];
  let a, b;
  if (DF.range === "year") { a = v.slice(0, 4) + "-01"; b = v.slice(0, 4) + "-12"; }
  else { a = [S.meta.startMonth || now, v, S.dataFirst || now].sort()[0]; b = [addMonths(now, 1), v].sort()[1]; }
  const out = []; for (let m = a; m <= b && out.length < 240; m = addMonths(m, 1)) out.push(m);
  return out;
}
function dataRows() {
  const ms = new Set(dataMonths());
  const q = DF.q.trim().toLowerCase();
  const cats = new Set(DF.cats);
  return S.entries.filter((e) => ms.has(monthOf(e.date))
    && (!cats.size || cats.has(e.cat))
    && (!DF.blank || e.amount == null)
    && (!q || (e.name || "").toLowerCase().includes(q) || (CAT[e.cat]?.label || "").toLowerCase().includes(q)));
}
const DT_COLS = [
  { k: "date", label: "Date", col: "cd" },
  { k: "name", label: "Name", col: "cn" },
  { k: "cat", label: "Category", short: "Cat.", col: "cc" },
  { k: "amount", label: "Amount", r: true, col: "ca" },
];
function dataSort(rows) {
  const d = DF.dir, coll = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
  const cmp = {
    date: (a, b) => a.date.localeCompare(b.date) || (a.ts || 0) - (b.ts || 0),
    name: (a, b) => coll.compare(a.name || "", b.name || ""),
    cat: (a, b) => CATS.findIndex((c) => c.id === a.cat) - CATS.findIndex((c) => c.id === b.cat),
    amount: (a, b) => (a.amount ?? 0) - (b.amount ?? 0),
  }[DF.sort] || (() => 0);
  return rows.sort((a, b) => {
    if (DF.sort === "amount" && (a.amount == null) !== (b.amount == null)) return a.amount == null ? 1 : -1; // blanks always last
    return d * cmp(a, b) || byNewest(a, b);
  });
}
function rangeLabel(r) {
  return { month: monthName(S.view), "3m": `${monthName(addMonths(S.view, -2), true)} – ${monthName(S.view)}`, year: S.view.slice(0, 4), all: "All time" }[r];
}
let dataLoading = null;
async function renderData() {
  if (!S.store) return;
  // "All time": start at the earliest month that really has data
  if (DF.range === "all" && S.dataFirst === undefined) {
    S.dataFirst = null;
    S.store.all().then((l) => { S.dataFirst = l.map((e) => monthOf(e.date)).sort()[0] || null; if (S.tab === "data") renderData(); }).catch(() => {});
  }
  // load the months in range (live), then draw; draw at once with what is already here
  const need = dataMonths().filter((m) => !S.store.loading.has(m));
  if (need.length && !dataLoading) {
    dataLoading = S.store.watch(need).finally(() => { dataLoading = null; if (S.tab === "data") renderData(); });
  }
  $("#dtQ").value !== DF.q && document.activeElement !== $("#dtQ") && ($("#dtQ").value = DF.q);
  const sel = $("#dtRange");
  [...sel.options].forEach((o) => (o.textContent = rangeLabel(o.value)));
  sel.value = DF.range;

  const active = DF.cats.length || DF.blank || DF.q;
  $("#dtCats").innerHTML = CATS.map((c) => `<button type="button" class="fchip" data-fcat="${c.id}" aria-pressed="${DF.cats.includes(c.id)}"><i style="background:${c.chip}"></i>${c.label}</button>`).join("")
    + `<button type="button" class="fchip" data-fblank aria-pressed="${DF.blank}">Blank only</button>`
    + (active ? `<button type="button" class="fchip clear" data-fclear>Clear filters</button>` : "");

  const rows = dataSort(dataRows());
  const sum = (f) => rows.filter(f).reduce((a, e) => a + amt(e), 0);
  const owedRows = rows.reduce((a, e) => a + (e.owe || []).reduce((b, x) => b + (x.p ? 0 : oweShare(e, x)), 0), 0);
  const spent = sum((e) => SPEND.has(e.cat)), inc = sum((e) => e.cat === "income"), fx = sum((e) => e.cat === "fixed"), sv = sum((e) => e.cat === "saving");
  const blanks = rows.filter((e) => e.amount == null).length;
  $("#dtSum").innerHTML = [
    `<span><b>${rows.length}</b> row${rows.length === 1 ? "" : "s"}${dataLoading ? " · loading…" : ""}</span>`,
    spent ? `<span>Spent <b>${fmt(spent)}</b></span>` : "",
    inc ? `<span>Income <b class="inc">${fmt(inc)}</b></span>` : "",
    fx ? `<span>Fixed <b>${fmt(fx)}</b></span>` : "",
    sv ? `<span>Saving <b>${fmt(sv)}</b></span>` : "",
    owedRows ? `<span>Friends owe <b>${fmt(owedRows)}</b></span>` : "",
    blanks ? `<span><b>${blanks}</b> blank</span>` : "",
  ].join("");

  const arrow = `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 2v8M2.5 6.5L6 10l3.5-3.5"/></svg>`;
  $("#dtHead").innerHTML = DT_COLS.map((c) => {
    const on = DF.sort === c.k;
    return `<th scope="col" class="${c.r ? "r" : ""}" ${on ? `aria-sort="${DF.dir > 0 ? "ascending" : "descending"}"` : ""}><button type="button" data-sort="${c.k}"><span class="l">${c.label}</span><span class="s" aria-hidden="true">${c.short || c.label}</span>${arrow}</button></th>`;
  }).join("");

  const thisYear = todayKey().slice(0, 4);
  const shown = rows.slice(0, DF.limit);
  const byDate = DF.sort === "date";
  $("#dtBody").innerHTML = shown.map((e, i) => {
    const c = CAT[e.cat] || CAT.other, d = new Date(e.date + "T00:00:00");
    // each day gets one of three tints, in turn, so neighbouring days always differ whatever the sort
    const band = Math.round(Date.UTC(+e.date.slice(0, 4), +e.date.slice(5, 7) - 1, +e.date.slice(8)) / 864e5) % 3;
    const rep = byDate && i > 0 && shown[i - 1].date === e.date;   // same day as the row above: date shown once
    const date = `${d.getDate()} ${MONTHS[d.getMonth()]}${e.date.slice(0, 4) !== thisYear ? " " + e.date.slice(2, 4) : ""}`;
    const blank = e.amount == null, inc = e.cat === "income" || e.amount < 0;
    return `<tr data-edit="${e.id}" tabindex="0" class="bd${band}${rep ? " rep" : ""}${S.editing === e.id ? " editing" : ""}" aria-label="Edit ${esc(e.name || c.label)}">
      <td class="td-d">${rep ? `<span class="sr-only">${date}</span>` : date}</td>
      <td class="td-n" title="${esc(e.name)}">${esc(e.name || "—")}${e.card ? `<span class="cardmark">card</span>` : ""}${e.owe?.length ? `<span class="cardmark owemark">${esc(oweText(e))}</span>` : ""}</td>
      <td class="td-c"><i style="background:${c.chip}" aria-hidden="true"></i><span>${c.label}</span></td>
      <td class="td-a r ${blank ? "blank" : inc ? "inc" : ""}">${blank ? "fill in" : (e.cat === "income" ? "+" : "") + fmt(e.amount)}</td>
    </tr>`;
  }).join("");
  $("#dtEmpty").hidden = rows.length > 0;
  $("#dtEmpty").textContent = active ? "Nothing matches these filters." : `Nothing recorded in ${rangeLabel(DF.range)}. Expected something? Settings > Check my data shows what the server has.`;
  $(".dt-wrap").hidden = !rows.length;
  $("#dtMore").hidden = rows.length <= DF.limit;
  $("#dtMore").textContent = `Show more (${rows.length - shown.length} left)`;
}
function wireData() {
  let qT;
  $("#dtQ").addEventListener("input", (e) => { clearTimeout(qT); qT = setTimeout(() => { DF.q = e.target.value; DF.limit = 200; saveDF(); renderData(); }, 150); });
  $("#dtRange").addEventListener("change", (e) => { DF.range = e.target.value; DF.limit = 200; saveDF(); renderData(); });
  $("#dtCats").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.fcat) { const c = b.dataset.fcat; DF.cats = DF.cats.includes(c) ? DF.cats.filter((x) => x !== c) : [...DF.cats, c]; }
    else if ("fblank" in b.dataset) DF.blank = !DF.blank;
    else if ("fclear" in b.dataset) { DF.cats = []; DF.blank = false; DF.q = ""; $("#dtQ").value = ""; }
    DF.limit = 200; saveDF(); renderData();
    const again = $(`#dtCats [data-fcat="${b.dataset.fcat}"]`) || ("fblank" in b.dataset && $("#dtCats [data-fblank]"));
    if (again) again.focus();
  });
  $("#dtHead").addEventListener("click", (e) => {
    const b = e.target.closest("[data-sort]"); if (!b) return;
    const k = b.dataset.sort;
    if (DF.sort === k) DF.dir = -DF.dir; else { DF.sort = k; DF.dir = k === "name" || k === "cat" ? 1 : -1; }
    saveDF(); renderData();
    $(`#dtHead [data-sort="${k}"]`).focus();
  });
  $("#dtMore").addEventListener("click", () => { DF.limit += 200; renderData(); });
  $("#dtExport").addEventListener("click", () => {
    const rows = dataSort(dataRows());
    downloadCSV(rows, `jote-pap-${DF.range === "all" ? "all" : rangeLabel(DF.range).replace(/\s+/g, "")}${DF.cats.length || DF.q || DF.blank ? "-filtered" : ""}`);
  });
}

/* =========================================================
   Wiring
   ========================================================= */
/* =========================================================
   Card: charges read from the CardX alert emails, with fixed rules (no AI)
   A small Google Apps Script in the Gmail account (card/Code.gs) hands over the alert emails;
   each charge waits in "To check" until you add, link or skip it.
   ========================================================= */
const TH_MON = { "ม.ค.": 1, "ก.พ.": 2, "มี.ค.": 3, "เม.ย.": 4, "พ.ค.": 5, "มิ.ย.": 6, "ก.ค.": 7, "ส.ค.": 8, "ก.ย.": 9, "ต.ค.": 10, "พ.ย.": 11, "ธ.ค.": 12 };
const num = (x) => Number(String(x).replace(/,/g, ""));
// "...ผ่านบัตรที่ลงท้ายด้วย 8464 ที่ SHOPEE ยอดเงิน 115.00 บ. เมื่อ 3 ธ.ค. 69 คุณมีวงเงินคงเหลือใช้ได้ 29,557.84 บ."
// refund: "...ที่ลงท้ายด้วย 8464 มีรายการคืนเงินสำเร็จ จำนวน 524.50 บ. จาก WL *STEAM PURCHASE BELLEVUE USA เมื่อวันที่ 8 ธ.ค. 69"
const cardDay = (dd, mon, yy, t) => {
  let y = Number(yy); if (y < 100) y += 2500; if (y > 2400) y -= 543;   // 69 = 2569 BE = 2026
  const mo = TH_MON[mon];
  return mo ? `${y}-${pad(mo)}-${pad(Number(dd))}` : dayKey(new Date(t || Date.now()));
};
function parseCardMail(text, t) {
  const s = String(text || "").replace(/\s+/g, " ");
  const rf = s.match(/ลงท้ายด้วย\s*(\d{4})\s*มีรายการคืนเงินสำเร็จ\s*จำนวน\s*([\d,]+(?:\.\d+)?)\s*(บ\.|บาท|[A-Z]{3})\s*จาก\s+(.+?)\s+เมื่อ(?:วันที่)?\s*(\d{1,2})\s*([ก-๙]{1,3}\.[ก-๙]{1,3}\.)\s*(\d{2,4})/);
  if (rf) return { l4: rf[1], m: rf[4].trim(), a: num(rf[2]), cur: /^บ/.test(rf[3]) ? "THB" : rf[3], d: cardDay(rf[5], rf[6], rf[7], t), rf: 1 };
  const m = s.match(/ลงท้ายด้วย\s*(\d{4})\s*ที่\s+(.+?)\s+ยอดเงิน\s*([\d,]+(?:\.\d+)?)\s*(บ\.|บาท|[A-Z]{3})\s*เมื่อ\s*(\d{1,2})\s*([ก-๙]{1,3}\.[ก-๙]{1,3}\.)\s*(\d{2,4})/);
  if (!m) return null;
  const d = cardDay(m[5], m[6], m[7], t);
  const lim = s.match(/วงเงินคงเหลือใช้ได้\s*([\d,]+(?:\.\d+)?)/);
  return { l4: m[1], m: m[2].trim(), a: num(m[3]), cur: /^บ/.test(m[4]) ? "THB" : m[4], d, ...(lim ? { lim: num(lim[1]) } : {}) };
}

// shop name → fixed cost in the template: the card amount fills that bill in, never adds a second one
const CARD_FIXED = [
  [/\bAIA/i, "AIA"], [/NETFLIX/i, "Netflix"], [/APPLE\.COM|ICLOUD/i, "iCloud"], [/GOOGLE.*(ONE|STORAGE|DRIVE)/i, "gg drive"],
  [/ANTHROPIC|CLAUDE/i, "claude"], [/TRUE ?(MOVE|ONLINE|INTERNET|CORP)|TRUEMOVE/i, "TRUE"],
];
// shop name → category for everything else; unknown shops go to Etc.
const CARD_CATS = [
  [/7-?11|7-?ELEVEN|SEVEN.?ELEVEN|FAMILY ?MART|LAWSON|CJ ?MORE|GRAB ?FOOD|LINE ?MAN|FOODPANDA|ROBINHOOD|STARBUCKS|CAFE|COFFEE|KFC|MCDONALD|BURGER|PIZZA|SUSHI|RESTAURANT|BAKERY|SHABU|YAYOI|TOPS|LOTUS|BIG ?C|MAKRO|GOURMET|VILLA MARKET/i, "food"],
  [/SHOPEE|LAZADA|AMAZON|UNIQLO|CENTRAL|ROBINSON|IKEA|POWER ?BUY|HOMEPRO|TEMU|ALIEXPRESS|WATSONS|BOOTS|DECATHLON|NIKE|ADIDAS|H&M|ZARA|MUJI|DAISO|BANANA|ADVICE/i, "shopping"],
];
const mkey = (m) => String(m).toUpperCase().replace(/[^A-Z0-9ก-๙]+/g, " ").trim();
const cardName = (m) => (/7-?11|7-?ELEVEN/i.test(m) ? "7-11" : String(m).replace(/^TMN\s+/i, "").trim());
const cardTHB = (r) => { const v = r.thb != null ? r.thb : r.cur === "THB" ? r.a : null; return v != null && r.rf ? -Math.abs(v) : v; };
// what you owe on the card: limit − CardX's latest "credit left" − refunds that came after that email
// (a refund email doesn't say the credit left; the next charge email's credit left already includes it)
const cardRefundsAfter = (t) => cardEntries().filter(([, r]) => r.rf && (r.t || 0) > t).reduce((a, [, r]) => a - (cardTHB(r) || 0), 0);
function cardDebt(lim) {
  const last = cardLatest(); if (!last) return null;
  return Math.round((lim - last.lim - cardRefundsAfter(last.t || 0)) * 100) / 100;
}
const tplByName = (n) => (S.meta.template || []).find((t) => t.cat === "fixed" && t.name.toLowerCase() === String(n || "").toLowerCase());
const dayGap = (a, b) => Math.abs(new Date(a + "T00:00:00") - new Date(b + "T00:00:00")) / 864e5;
const cardEntries = () => Object.entries(S.card || {}).filter(([, r]) => r.st !== "del");

// entries typed by hand that this charge could be (same baht, a few days apart); bills from Fixed & income are not in here
function cardNear(id, r, days) {
  const amount = cardTHB(r); if (amount == null) return [];
  const taken = new Set(cardEntries().filter(([k]) => k !== id).map(([, x]) => x.e).filter(Boolean));
  return S.entries.filter((e) => !e.tplKey && !e.card && !taken.has(e.id) && e.cat !== "income" && e.cat !== "saving" && Math.abs((e.amount ?? NaN) - amount) < 0.005 && dayGap(e.date, r.d) <= days)
    .sort((a, b) => dayGap(a.date, r.d) - dayGap(b.date, r.d));
}
// the daily-spending version of the charge: a new entry with a category
function cardNew(r) {
  if (r.rf) {
    if (r.c) return { kind: "new", cat: r.c === "fixed" ? "other" : r.c, name: r.n || `Refund · ${cardName(r.m)}` };
    const k = mkey(r.m), orig = cardEntries().map(([, x]) => x).filter((x) => !x.rf && mkey(x.m) === k && x.e).sort((a, b) => b.t - a.t)[0];
    const oe = orig && S.store.get(orig.e), learned = S.meta.cardMap?.[k], rule = CARD_CATS.find(([re]) => re.test(r.m));
    const cat = (oe && SPEND.has(oe.cat) && oe.cat) || (learned && SPEND.has(learned.c) && learned.c) || (rule ? rule[1] : "other");
    return { kind: "new", cat, name: `Refund · ${cardName(r.m)}` };
  }
  if (r.c && r.c !== "fixed") return { kind: "new", cat: r.c, name: r.n || cardName(r.m) };
  const learned = S.meta.cardMap?.[mkey(r.m)];
  if (learned && learned.c !== "fixed") return { kind: "new", cat: learned.c, name: learned.n };
  const rule = CARD_CATS.find(([re]) => re.test(r.m));
  return { kind: "new", cat: r.c === "fixed" ? "fixed" : rule ? rule[1] : "other", name: r.n || cardName(r.m) };
}
// a Fixed & income bill whose name is in the shop name ("TrueiService Pay" in "TRUEISERVICE PAY")
const tplInShop = (m) => (S.meta.template || []).filter((t) => t.cat === "fixed" && mkey(t.name).length >= 3).find((t) => ` ${mkey(m)} `.includes(` ${mkey(t.name)} `));
// what adding this charge would do: link to an entry typed by hand, fill a fixed cost, or add a new entry
function cardSuggest(id, r) {
  if (r.rf) {                                                         // a refund: a hand-typed refund entry, or money back
    if (r.to?.startsWith("link:")) { const e = S.store.get(r.to.slice(5)); if (e) return { kind: "link", entry: e }; }
    if (r.to !== "new" && !r.c && !r.nolink) { const near = cardNear(id, r, 3)[0]; if (near) return { kind: "link", entry: near }; }
    return cardNew(r);
  }
  if (r.to) {                                                         // the user's own choice in "Put in"
    if (r.to === "new") return cardNew(r);
    if (r.to.startsWith("fixed:") && tplByName(r.to.slice(6))) return { kind: "fixed", name: tplByName(r.to.slice(6)).name };
    if (r.to.startsWith("link:")) { const e = S.store.get(r.to.slice(5)); if (e) return { kind: "link", entry: e }; }
  }
  if (r.c) return r.c === "fixed" && tplByName(r.n) ? { kind: "fixed", name: tplByName(r.n).name } : cardNew(r);
  if (!r.nolink) { const near = cardNear(id, r, 1)[0]; if (near) return { kind: "link", entry: near }; }
  const own = tplInShop(r.m);
  if (own) return { kind: "fixed", name: own.name };
  const fx = CARD_FIXED.find(([re]) => re.test(r.m));
  if (fx && tplByName(fx[1])) return { kind: "fixed", name: tplByName(fx[1]).name };
  const learned = S.meta.cardMap?.[mkey(r.m)];
  if (learned?.c === "fixed" && tplByName(learned.n)) return { kind: "fixed", name: tplByName(learned.n).name };
  return cardNew(r);
}
const cardTo = (sg) => (sg.kind === "link" ? `link:${sg.entry.id}` : sg.kind === "fixed" ? `fixed:${sg.name}` : "new");
// "Put in": daily spending, one of the Fixed & income bills, or an entry already in Data
function cardToHTML(id, r) {
  const sg = cardSuggest(id, r), cur = cardTo(sg), dl = cardNew(r);
  const near = cardNear(id, r, 3);
  if (sg.kind === "link" && !near.some((e) => e.id === sg.entry.id)) near.unshift(sg.entry);
  const fixed = r.rf ? [] : (S.meta.template || []).filter((t) => t.cat === "fixed");
  const opt = (v, label) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(label)}</option>`;
  return `<label class="cd-to"><span>Put in</span><select class="inp" data-cto>
    <optgroup label="${r.rf ? "Money back" : "Daily spending"}">${opt("new", `New entry: ${CAT[dl.cat]?.label || "Etc."} · ${dl.name}`)}</optgroup>
    ${fixed.length ? `<optgroup label="Fixed &amp; income">${fixed.map((t) => opt(`fixed:${t.name}`, `${t.name}${t.amount != null && t.amount !== "" ? ` · ${fmt(Number(t.amount))}` : ""}`)).join("")}</optgroup>` : ""}
    ${near.length ? `<optgroup label="Already in Data">${near.map((e) => opt(`link:${e.id}`, `${e.name} · ${fmt(e.amount)} · ${fmtDate(e.date)}`)).join("")}</optgroup>` : ""}
  </select></label>`;
}
const fixedEntry = (m, name) => S.entries.find((e) => monthOf(e.date) === m && e.tplKey === `fixed:${name.toLowerCase()}`);
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null));

async function cardAccept(id, quiet) {
  const r = S.card[id]; if (!r) return false;
  const amount = cardTHB(r);
  if (amount == null) { S.cardEdit = id; renderCard(); if (!quiet) toast(`Type the baht amount for ${r.a} ${r.cur} first`); return false; }
  const m = monthOf(r.d);
  await S.store.watch([m]);
  await ensureSeeded(m);
  const sg = cardSuggest(id, r);
  const rec = { ...r, st: "added" };
  if (sg.kind === "link") { rec.e = sg.entry.id; await S.store.update(rec.e, { card: id }); }
  else if (sg.kind === "fixed" && fixedEntry(m, sg.name) && !fixedEntry(m, sg.name).card) {
    const fe = fixedEntry(m, sg.name);
    rec.e = fe.id; rec.prev = fe.amount ?? "blank";
    await S.store.update(fe.id, { amount, card: id });
  } else {
    rec.e = uid(); rec.made = 1;
    await S.store.put(rec.e, { cat: sg.kind === "fixed" ? "fixed" : sg.cat, name: sg.name, amount, date: r.d, ts: Date.now(), card: id });
  }
  await S.store.writeCard({ [id]: clean(rec) });
  if (!quiet) toast(sg.kind === "link" ? `Linked to ${sg.entry.name}` : sg.kind === "fixed" ? `${sg.name} set to ${fmt(amount)}` : `${CAT[sg.cat].label} ${fmt(amount)} added`, "Undo", () => cardUndo(id));
  return true;
}
// take a charge back out of Data: remove what it added, or restore the bill it filled in
async function cardUndo(id) {
  const r = S.card[id]; if (!r) return;
  for (const x of r.es || []) if (S.store.get(x)) await S.store.remove(x);   // the parts of a split charge
  if (r.e && S.store.get(r.e)) {
    if (r.made) await S.store.remove(r.e);
    else await S.store.update(r.e, { card: null, ...(r.prev !== undefined ? { amount: r.prev === "blank" ? null : r.prev } : {}) });
  }
  const { e, made, prev, es, ...rest } = r;
  await S.store.writeCard({ [id]: { ...rest, st: "new" } });
}
const paintSplit = (id) => { const f = $(`[data-csplit="${id}"]`); if (f) cardSplitPaint(f); };
// one card payment, several things (7-11: noodles = Food, razor = Shopping): one entry per part, all tied to the charge
const cardParts = (r) => (r.es || []).map((x) => S.store.get(x)).filter(Boolean);
function cardSplitHTML(id, r) {
  const total = cardTHB(r), sg = cardSuggest(id, r);
  const have = cardParts(r);
  const rows = have.length ? have.map((e) => ({ n: e.name, c: e.cat, a: e.amount }))
    : [{ n: sg.kind === "link" ? sg.entry.name : sg.name, c: sg.kind === "link" ? sg.entry.cat : sg.kind === "fixed" ? "fixed" : sg.cat, a: "" }, { n: "", c: "shopping", a: "" }];
  return `<form class="cd-split" data-csplit="${id}" data-total="${total}">
    <p class="cd-sp-h">Split ${fmt(total)} into parts</p>
    <div class="cd-sp-rows">${rows.map((x, i) => cardSplitRow(x, i)).join("")}</div>
    <button class="cd-sp-more" type="button" data-cact="sprow">+ Add a part</button>
    <p class="cd-sp-left" aria-live="polite"></p>
    <div class="cd-act">
      <button class="btn btn-add sm" type="submit">Save split</button>
      <button class="btn btn-ghost sm" type="button" data-cact="close">Cancel</button>
    </div>
  </form>`;
}
function cardSplitRow(x, i) {
  return `<div class="cd-sp-row">
    <label><span class="sr-only">Part ${i + 1}: what for</span><input class="inp" name="n" value="${esc(x.n || "")}" placeholder="What for?" autocomplete="off" /></label>
    <label><span class="sr-only">Part ${i + 1}: baht</span><input class="inp" name="a" inputmode="decimal" value="${x.a ?? ""}" placeholder="฿" autocomplete="off" /></label>
    ${catPick(x.c, CATS.filter((k) => k.id !== "income"), `Part ${i + 1}: category`)}
  </div>`;
}
// the parts as typed; a part with a name but no amount takes what is left
function cardSplitRead(f) {
  const total = Number(f.dataset.total);
  const rows = [...f.querySelectorAll(".cd-sp-row")].map((row) => ({ n: row.querySelector("[name=n]").value.trim(), c: row.querySelector("[name=c]").value, a: parseAmount(row.querySelector("[name=a]").value) }))
    .filter((x) => x.n || Number.isFinite(x.a));
  const typed = rows.reduce((t, x) => t + (Number.isFinite(x.a) ? x.a : 0), 0);
  const blank = rows.filter((x) => !Number.isFinite(x.a));
  const left = Math.round((total - typed) * 100) / 100;
  if (blank.length === 1 && left > 0) blank[0].a = left;
  const sum = rows.reduce((t, x) => t + (Number.isFinite(x.a) ? x.a : 0), 0);
  return { total, rows, left, blank: blank.length, ok: rows.length >= 2 && rows.every((x) => Number.isFinite(x.a) && x.a > 0) && Math.abs(sum - total) < 0.005 };
}
function cardSplitPaint(f) {
  const { left, blank, rows } = cardSplitRead(f), el = f.querySelector(".cd-sp-left");
  el.classList.remove("err");
  if (rows.length < 2) el.textContent = "Fill in at least two parts.";
  else if (blank === 1 && left > 0) el.textContent = `The part with no amount gets ${fmt(left)}.`;
  else if (Math.abs(left) < 0.005) el.textContent = "Adds up to the charge.";
  else { el.textContent = left > 0 ? `${fmt(left)} still to split` : `${fmt(-left)} too much`; el.classList.add("err"); }
}
async function cardSplitSave(id, f) {
  const r = S.card[id]; if (!r) return;
  const sp = cardSplitRead(f);
  if (!sp.ok) { cardSplitPaint(f); f.querySelector(".cd-sp-left").classList.add("err"); return; }
  const m = monthOf(r.d);
  await S.store.watch([m]);
  await ensureSeeded(m);
  if (r.st === "added") await cardUndo(id);                   // splitting again: the old parts go first
  const es = [];
  for (const [i, x] of sp.rows.entries()) {
    const eid = uid(); es.push(eid);
    await S.store.put(eid, { cat: x.c, name: x.n || cardName(r.m), amount: x.a, date: r.d, ts: Date.now() + i, card: id });
  }
  const { e, made, prev, to, ...rest } = S.card[id] || r;
  S.cardSplit = null; S.cardEdit = null;
  await S.store.writeCard({ [id]: clean({ ...rest, st: "added", es }) });
  toast(`Split into ${es.length} entries`, "Undo", () => cardUndo(id));
}
async function cardAddAll() {
  const todo = cardEntries().filter(([, r]) => r.st === "new").sort((a, b) => a[1].d.localeCompare(b[1].d));
  let n = 0, wait = 0;
  for (const [id, r] of todo) { if (cardTHB(r) == null) { wait++; continue; } if (await cardAccept(id, true)) n++; }
  toast(`${n} added${wait ? ` · ${wait} need a baht amount` : ""}`);
}
async function cardSave(id, f) {
  const r = S.card[id]; if (!r) return;
  const sg = cardSuggest(id, r);
  const cur = sg.kind === "link" ? { c: sg.entry.cat, n: sg.entry.name } : sg.kind === "fixed" ? { c: "fixed", n: sg.name } : { c: sg.cat, n: sg.name };
  const n = f.n.value.trim() || cardName(r.m), c = f.c.value, a = parseAmount(f.a.value), d = f.d.value || r.d;
  const rec = { ...r, d };
  if (n !== cur.n || c !== cur.c) { rec.n = n; rec.c = c; delete rec.to; }
  if (Number.isFinite(a) && a !== 0) { const v = r.rf ? Math.abs(a) : a; if (v !== (r.cur === "THB" ? r.a : null)) rec.thb = v; else delete rec.thb; }
  if (r.st === "added" && r.e && S.store.get(r.e)) await S.store.update(r.e, { name: n, cat: c, amount: cardTHB(rec), date: d });
  if (rec.c && !r.rf) { const map = { ...(S.meta.cardMap || {}), [mkey(r.m)]: { c, n } }; S.meta.cardMap = map; S.store.setMeta({ cardMap: map }).catch(() => {}); }
  S.cardEdit = null;
  await S.store.writeCard({ [id]: clean(rec) });
  toast("Saved");
}

const CARD_SCRIPT_V = 2;   // VERSION in card/Code.gs
let cardPulling = null;
async function pullCard(force) {
  const h = S.meta.cardHook;
  if (!h?.url || !S.store || cardPulling) return cardPulling;
  if (S.store.cloud && !S.store.cardLive) {                           // wait for the saved charges, or old ones come back
    if (force) { S.cardErr = true; S.cardState = "Still loading your saved charges from the database. Try again in a moment."; paintCardState(); }
    return;
  }
  if (!force && Date.now() - (S.cardPulled || 0) < 120000) return;
  S.cardPulled = Date.now();
  const from = new Date(`${S.meta.startMonth || monthOf(todayKey())}-01T00:00:00`).getTime();
  const since = Math.max(from, (S.meta.cardSince || 0) - 3 * 864e5);
  S.cardState = "Checking email…"; paintCardState();
  cardPulling = (async () => {
    try {
      const res = await fetch(`${h.url}${h.url.includes("?") ? "&" : "?"}key=${encodeURIComponent(h.key || "")}&since=${since}`, { cache: "no-store" });
      const j = await res.json();
      if (!j.ok) throw new Error(j.error === "bad-key" ? "The key doesn't match KEY in the script's settings." : j.error || "No answer");
      const add = {}; let last = S.meta.cardSince || 0;
      // the same charge twice (an email forwarded again): same shop, amount, day and credit left
      const sig = (r) => [r.m, r.a, r.cur, r.d, r.lim, r.rf].join("|");
      const seen = new Set(Object.values(S.card).filter((r) => r.m).map(sig));
      for (const it of j.items || []) {
        last = Math.max(last, it.t);
        if (S.card[it.id]) continue;
        const p = parseCardMail(it.body, it.t);
        if (p && seen.has(sig(p))) continue;
        if (p) seen.add(sig(p));
        add[it.id] = p ? { ...p, t: it.t, st: "new" } : { st: "bad", t: it.t, d: dayKey(new Date(it.t)), s: String(it.subject || "").slice(0, 120), b: String(it.body || "").replace(/\s+/g, " ").slice(0, 300) };
      }
      const n = Object.keys(add).length;
      if (n) await S.store.writeCard(add);
      if (last > (S.meta.cardSince || 0)) { S.meta.cardSince = last; S.store.setMeta({ cardSince: last }).catch(() => {}); }
      const at = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const got = (j.items || []).length;
      S.cardErr = !j.v || j.v < CARD_SCRIPT_V;
      S.cardState = S.cardErr
        ? "The app is talking to an old copy of the script. In Apps Script: paste the new Code.gs, Save, then Deploy > Manage deployments > pencil > Version: New version > Deploy. (Deploy > New deployment makes a new URL instead: paste that URL into Connect.)"
        : n ? `${n} new charge${n > 1 ? "s" : ""} · ${at}`
        : got ? `Up to date · ${got} card email${got > 1 ? "s" : ""} found, all already here · ${at}`
        : `Up to date · no card emails since ${fmtDate(dayKey(new Date(since)))} · ${at}`;
    } catch (err) {
      console.error(err);
      S.cardErr = true;
      S.cardState = `Couldn't read the emails: ${/Failed to fetch|NetworkError|Load failed/i.test(err.message) ? "the script didn't answer. Is it deployed with access: Anyone?" : err.message}`;
    } finally { cardPulling = null; renderCard(); }
  })();
  return cardPulling;
}
function paintCardState() {
  const el = $("#cdState"); if (!el) return;
  el.textContent = S.cardState || "";
  el.classList.toggle("err", !!S.cardErr);
}

const CARD_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/></svg>`;
function cardSugHTML(id, r) {
  const amount = cardTHB(r);
  if (amount == null) return { text: `${r.a.toFixed(2)} ${esc(r.cur)}: type the baht amount from your statement`, btn: "Add" };
  const sg = cardSuggest(id, r);
  if (sg.kind === "link") return { text: `Already in Data: <b>${esc(sg.entry.name)}</b> ${fmt(sg.entry.amount)} on ${fmtDate(sg.entry.date)}. Link it so it isn't counted twice.`, btn: "Link" };
  if (sg.kind === "fixed") {
    const fe = fixedEntry(monthOf(r.d), sg.name);
    const was = !fe ? "add it" : fe.card ? "already filled by another charge: adds a second one" : fe.amount == null ? "fill in the blank" : fe.amount === amount ? "same amount" : `${fmt(fe.amount)} → ${fmt(amount)}`;
    return { text: `<i class="cd-dot" style="background:${CAT.fixed.chip}"></i>Fixed cost <b>${esc(sg.name)}</b>: ${was}`, btn: `Update ${esc(sg.name)}` };
  }
  return { text: `<i class="cd-dot" style="background:${CAT[sg.cat].chip}"></i>${CAT[sg.cat].label} · <b>${esc(sg.name)}</b>`, btn: "Add" };
}
function cardFormHTML(id, r) {
  const sg = cardSuggest(id, r);
  const e = r.st === "added" && r.e ? S.store.get(r.e) : null;
  const n = e?.name ?? (sg.kind === "link" ? sg.entry.name : sg.name), c = e?.cat ?? (sg.kind === "link" ? sg.entry.cat : sg.kind === "fixed" ? "fixed" : sg.cat);
  const a = cardTHB(r) == null ? null : Math.abs(cardTHB(r));
  return `<form class="cd-form" data-cform="${id}">
    <label><span>Name</span><input class="inp" name="n" value="${esc(n)}" autocomplete="off" /></label>
    <div class="cd-cat"><span>Category</span>${catPick(c)}</div>
    <label><span>${r.rf ? "Baht back" : "Baht"}${r.cur !== "THB" ? ` (card: ${r.a} ${esc(r.cur)})` : ""}</span><input class="inp" name="a" inputmode="decimal" value="${a ?? ""}" placeholder="0.00" /></label>
    <label><span>Date</span><input class="inp" type="date" name="d" value="${r.d}" /></label>
    <div class="cd-act">
      <button class="btn btn-add sm" type="submit">Save</button>
      <button class="btn btn-ghost sm" type="button" data-cact="close">Cancel</button>
      ${r.st === "added" ? `<button class="btn btn-ghost sm" type="button" data-cact="undo">Take out of Data</button>` : ""}
      <button class="btn btn-ghost sm cd-del" type="button" data-cact="del">Delete charge</button>
    </div>
  </form>`;
}
function cardItemHTML(id, r) {
  const rfTag = r.rf ? `<span class="cd-tag rf">Refund</span>` : "";
  const head = `<div class="cd-row"><span class="cd-d">${fmtDate(r.d).replace(/^\S+ /, "")}</span><b class="cd-m">${rfTag}${esc(r.m)}</b><span class="cd-a${r.rf ? " rf" : ""}">${r.cur === "THB" ? fmt(cardTHB(r)) : cardTHB(r) != null ? `${fmt(cardTHB(r))} <small>${r.a.toFixed(2)} ${esc(r.cur)}</small>` : `${r.a.toFixed(2)} ${esc(r.cur)}`}</span></div>`;
  const form = S.cardSplit === id ? cardSplitHTML(id, r) : S.cardEdit === id ? cardFormHTML(id, r) : "";
  if (r.st === "new") {
    const s = cardSugHTML(id, r);
    return `<li class="cd-it todo" data-cid="${id}">${head}<div class="cd-sg">${s.text}</div>${form || `${cardTHB(r) != null ? cardToHTML(id, r) : ""}<div class="cd-act">
      <button class="btn btn-add sm" type="button" data-cact="ok">${s.btn}</button>
      <button class="btn btn-ghost sm" type="button" data-cact="edit">Edit</button>
      ${cardTHB(r) != null && !r.rf ? `<button class="btn btn-ghost sm" type="button" data-cact="split">Split</button>` : ""}
      <button class="btn btn-ghost sm" type="button" data-cact="skip">Skip</button></div>`}</li>`;
  }
  const e = r.e ? S.store.get(r.e) : null;
  const parts = cardParts(r);
  const tag = r.st === "skip" ? `<span class="cd-tag skip">Skipped</span>` : parts.length ? `<span class="cd-tag ok">${parts.map((p) => `<i class="cd-dot" style="background:${CAT[p.cat]?.chip}" title="${CAT[p.cat]?.label || ""}"></i>${esc(p.name)}`).join(" · ")}</span>` : e ? `<span class="cd-tag ok"><i class="cd-dot" style="background:${CAT[e.cat]?.chip}" title="${CAT[e.cat]?.label || ""}"></i>${mkey(e.name) === mkey(r.m) ? `<span class="sr-only">${CAT[e.cat]?.label || ""}</span>` : esc(e.name)}</span>` : `<span class="cd-tag ok">Added</span>`;
  const amt = r.cur === "THB" ? fmt(cardTHB(r)) : cardTHB(r) != null ? fmt(cardTHB(r)) : `${r.a.toFixed(2)} ${esc(r.cur)}`;
  // one line: date · shop · where it went · amount, then Redo (or Back for a skipped one)
  const btn = r.st === "skip" ? `<button class="cd-redo" type="button" data-cact="unskip" aria-label="Put ${esc(r.m)} back in To check">Back</button>`
    : `<button class="cd-redo" type="button" data-cact="undo" aria-label="Redo ${esc(r.m)}: take it out of Data and choose again">Redo</button>`;
  return `<li class="cd-it done${form ? " open" : ""}" data-cid="${id}"><button type="button" class="cd-open" data-cact="edit" aria-label="Edit ${esc(r.m)} ${fmtDate(r.d)}">
    <span class="cd-d">${fmtDate(r.d).replace(/^\S+ /, "")}</span><span class="cd-mt">${rfTag}<b class="cd-m">${esc(r.m)}</b>${tag}</span><span class="cd-a${r.rf ? " rf" : ""}">${amt}</span></button>${form ? "" : btn}${form}</li>`;
}
function renderCard() {
  const all = cardEntries();
  const todo = all.filter(([, r]) => r.st === "new").sort((a, b) => a[1].d.localeCompare(b[1].d) || a[1].t - b[1].t);
  const badge = $("#cardBadge");
  if (badge) { badge.hidden = !todo.length; badge.textContent = todo.length; }
  if (S.tab !== "card" || !$("#cdBody")) return;
  const h = S.meta.cardHook;
  $("#cdSetup").open = !h?.url || S.cardSetup;
  $("#cdUrl").value ||= h?.url || ""; $("#cdKey").value ||= h?.key || "";
  $("#cdSetupNote").textContent = h?.url ? "Connected. Change the address or key here." : "";
  $("#cdSetup summary").textContent = h?.url ? "Card email settings" : "Connect card emails";
  $("#cdCheck").hidden = !h?.url;

  const m = S.view;
  const mine = all.filter(([, r]) => r.d && monthOf(r.d) === m && r.st !== "bad").sort((a, b) => b[1].d.localeCompare(a[1].d) || b[1].t - a[1].t);
  const total = mine.reduce((s, [, r]) => s + (cardTHB(r) || 0), 0);
  const noBaht = mine.filter(([, r]) => cardTHB(r) == null).length;
  const latest = cardLatest();
  // the big number is what you owe on the card now (not paid yet): the amount you typed, or limit − CardX's latest
  // "credit left"; this month's charges (already counted as spent in Data) sit under it. Hold it to type a new amount.
  const lim = S.meta.cardLimit, hasLim = Number.isFinite(lim) && lim > 0;
  const info = cardOwedInfo(), owed = info?.owed ?? null;
  const backN = latest ? all.filter(([, r]) => r.rf && (r.t || 0) > latest.t).length : 0;
  const when = latest ? fmtDate(latest.d).replace(/^\S+ /, "") : "";
  const cardx = hasLim && latest ? cardDebt(lim) : null;
  const limForm = `<form class="cd-lim" id="cdLimForm"><label for="cdLim">Card limit</label>
      <input class="inp" id="cdLim" inputmode="decimal" placeholder="e.g. 35000" value="${hasLim ? lim : ""}" autocomplete="off" />
      <button class="btn sm" type="submit">Save</button>${hasLim ? `<button class="btn btn-ghost sm" type="button" data-lim="cancel">Cancel</button>` : ""}</form>`;
  const owedForm = `<form class="cd-lim" id="cdOwedForm"><label for="cdOwed">Owed on card now</label>
      <input class="inp" id="cdOwed" inputmode="decimal" placeholder="0.00" value="${owed != null ? owed.toFixed(2) : ""}" autocomplete="off" />
      <button class="btn sm" type="submit">Save</button><button class="btn btn-ghost sm" type="button" data-owed="cancel">Cancel</button>
      ${info?.src === "fix" && cardx != null && Math.abs(cardx - info.owed) >= 0.005 ? `<button class="btn btn-ghost sm" type="button" data-owed="cardx">Use CardX ${fmt(cardx)}</button>` : ""}</form>`;
  const holdBig = (label, v) => `<div class="cd-big" data-hold="owed" tabindex="0" role="button" aria-label="${label} ${fmt(v)}. Hold to type what you owe on the card">
      <small>${label} · <span class="hold-tip">hold to change</span></small><b>${fmt(v)}</b></div>`;
  const tools = S.cdLimEdit || S.cdOwedEdit ? "" : `<span class="cd-btns"><button class="cd-limbtn" type="button" data-owed="edit">Set owed</button>${owed != null || latest ? `<button class="cd-limbtn" type="button" data-lim="edit">${hasLim ? "Change limit" : "Card limit"}</button>` : ""}</span>`;
  $("#cdSum").innerHTML = owed != null ? `
    ${holdBig("Owed on card · not paid yet", owed)}
    <div class="cd-facts">
      <span>${monthName(m)} spend <b>${fmt(total)}</b> · ${mine.length} charge${mine.length === 1 ? "" : "s"}${noBaht ? ` · ${noBaht} in other currency` : ""}</span>
      ${info.src === "fix"
        ? `<span>You typed <b>${fmt(info.fix.a)}</b> (${fmtDate(dayKey(new Date(info.fix.t))).replace(/^\S+ /, "")})${info.back ? ` − refunds since ${fmt(info.back)}` : ""}${info.since ? ` + CardX since ${fmt(info.since)}` : ""}${info.cx != null && Math.abs(info.cx - info.owed) >= 0.005 ? ` · CardX says ${fmt(info.cx)}` : ""}</span>`
        : `<span>Credit left <b>${fmt(latest.lim)}</b> of ${fmt(lim)} (${when})${backN ? ` · ${backN} refund${backN > 1 ? "s" : ""} since` : ""}</span>`}
      ${tools}
    </div>${S.cdOwedEdit ? owedForm : S.cdLimEdit ? limForm : ""}` : `
    ${holdBig(`Card spend · ${monthName(m)}`, total)}
    <div class="cd-facts">
      <span><b>${mine.length}</b> charge${mine.length === 1 ? "" : "s"}${noBaht ? ` · ${noBaht} in other currency` : ""}</span>
      ${latest ? `<span>Credit left <b>${fmt(latest.lim)}</b> (${when})</span>` : ""}
      ${S.cdOwedEdit ? "" : `<span class="cd-btns"><button class="cd-limbtn" type="button" data-owed="edit">Type what I owe</button></span>`}
    </div>${S.cdOwedEdit ? owedForm : latest ? `<p class="cd-limhint">Type your card limit, or hold the number above and type what you owe, to see the full amount you owe, not just this month.</p>${limForm}` : ""}`;
  paintCardState();

  $("#cdTodoWrap").hidden = !todo.length;
  $("#cdTodoN").textContent = todo.length;
  $("#cdTodo").innerHTML = todo.map(([id, r]) => cardItemHTML(id, r)).join("");
  const done = mine.filter(([, r]) => r.st !== "new");
  $("#cdMonthH").textContent = `${monthName(m)} on card`;
  $("#cdList").innerHTML = done.length ? done.map(([id, r]) => cardItemHTML(id, r)).join("") : `<li class="empty">${h?.url ? "Nothing added from the card this month yet." : "Connect your card emails above to see charges here."}</li>`;
  const bad = all.filter(([, r]) => r.st === "bad");
  $("#cdBadWrap").hidden = !bad.length;
  $("#cdBad").innerHTML = bad.map(([id, r]) => `<li class="cd-it" data-cid="${id}"><div class="cd-row"><span class="cd-d">${fmtDate(r.d).replace(/^\S+ /, "")}</span><b class="cd-m">${esc(r.s || "Card email")}</b></div>
    <div class="cd-sg">${esc(r.b || "")}</div><div class="cd-act"><button class="btn btn-ghost sm" type="button" data-cact="del">Delete</button></div></li>`).join("");
}
function wireCard() {
  $("#cdCheck").addEventListener("click", () => pullCard(true));
  $("#cdSetupForm").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const url = $("#cdUrl").value.trim(), key = $("#cdKey").value.trim();
    if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) { $("#cdSetupNote").textContent = "The address should start with https://script.google.com/"; return; }
    if (!key) { $("#cdKey").focus(); return; }
    S.meta.cardHook = { url, key }; S.cardSetup = false;
    await S.store.setMeta({ cardHook: S.meta.cardHook });
    S.cardPulled = 0; renderCard(); pullCard(true);
  });
  $("#cdOff").addEventListener("click", async () => {
    S.meta.cardHook = null; await S.store.setMeta({ cardHook: null });
    $("#cdUrl").value = ""; $("#cdKey").value = ""; S.cardState = ""; renderCard();
  });
  $("#cdAll").addEventListener("click", cardAddAll);
  // an email the script doesn't fetch (a refund), pasted by hand: read with the same rules, then it waits in To check
  $("#cdPasteForm").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const text = $("#cdPasteText").value, note = $("#cdPasteNote");
    const p = parseCardMail(text);
    if (!p) { note.textContent = "Couldn't read that. Paste the whole CardX email text, with the card number, amount and date."; return; }
    const sig = (r) => [r.m, r.a, r.cur, r.d, r.lim, r.rf].join("|");
    if (Object.values(S.card || {}).some((r) => r.m && r.st !== "del" && sig(r) === sig(p))) { note.textContent = "That one is already here."; return; }
    // no email time in pasted text: the time you paste it. A refund shows up in CardX's "credit left" only from the
    // emails after it, and it is usually pasted soon after it arrives (its own date can be days before the email)
    // A charge email is sent minutes after the charge, so a pasted charge is timed on its own day (not later than now):
    // timing an old charge "now" would make its stale credit left the latest one and throw off Owed on card.
    const t = p.rf ? Date.now() : Math.min(Date.now(), new Date(`${p.d}T12:00:00`).getTime());
    await S.store.writeCard({ [`paste-${uid()}`]: { ...p, t, st: "new" } });
    $("#cdPasteText").value = ""; note.textContent = ""; $("#cdPaste").open = false;
    toast(`${p.rf ? "Refund" : "Charge"} ${fmt(p.a)} from ${cardName(p.m)}: now in To check`);
  });
  const editOwed = () => { S.cdOwedEdit = true; S.cdLimEdit = false; renderCard(); const i = $("#cdOwed"); i?.focus(); i?.select(); };
  onHold($("#cdSum"), "[data-hold=owed]", editOwed);
  $("#cdSum").addEventListener("click", async (ev) => {
    const o = ev.target.closest("[data-owed]");
    if (o) {
      if (o.dataset.owed === "edit") return editOwed();
      S.cdOwedEdit = false;
      if (o.dataset.owed === "cardx") {
        const undo = await cardOwedChange(async () => { delete S.meta.cardOwedFix; await S.store.setMeta({ cardOwedFix: null }).catch(() => {}); });
        toast(`Owed on card follows CardX again: ${fmt(cardOwed() ?? 0)}`, "Undo", undo);
      }
      renderCard(); return;
    }
    const b = ev.target.closest("[data-lim]"); if (!b) return;
    S.cdLimEdit = b.dataset.lim === "edit"; S.cdOwedEdit = false; renderCard();
    if (S.cdLimEdit) $("#cdLim")?.focus();
  });
  $("#cdSum").addEventListener("submit", async (ev) => {
    if (ev.target.id === "cdOwedForm") {
      ev.preventDefault();
      const a = parseAmount($("#cdOwed").value);
      if (!Number.isFinite(a) || a < 0) { $("#cdOwed").focus(); return; }
      S.cdOwedEdit = false;
      const undo = await cardOwedChange(() => setCardOwed(a));
      toast(`Owed on card is now ${fmt(cardOwed() ?? a)}`, "Undo", undo);
      return;
    }
    if (ev.target.id !== "cdLimForm") return;
    ev.preventDefault();
    const lim = parseAmount($("#cdLim").value);
    if (!Number.isFinite(lim) || lim <= 0) { $("#cdLim").focus(); return; }
    // a new limit means "follow CardX": drop a typed owed amount
    S.cdLimEdit = false;
    const undo = await cardOwedChange(async () => {
      S.meta.cardLimit = lim; delete S.meta.cardOwedFix;
      await S.store.setMeta({ cardLimit: lim, cardOwedFix: null }).catch(() => {});
    });
    toast(`Card limit ${fmt(lim)}: owed on card ${fmt(cardOwed() ?? 0)}`, "Undo", undo);
  });
  $("#cdBody").addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-cact]"); if (!b) return;
    const id = b.closest("[data-cid]")?.dataset.cid; if (!id) return;
    const act = b.dataset.cact, r = S.card[id];
    if (act === "ok") await cardAccept(id);
    else if (act === "edit" && r.es) { S.cardEdit = null; S.cardSplit = S.cardSplit === id ? null : id; renderCard(); paintSplit(id); }
    else if (act === "edit") { S.cardSplit = null; S.cardEdit = S.cardEdit === id ? null : id; renderCard(); $(`[data-cform="${id}"] [name=a]`)?.focus(); }
    else if (act === "split") { S.cardEdit = null; S.cardSplit = id; renderCard(); paintSplit(id); $(`[data-csplit="${id}"] .cd-sp-row:nth-child(1) [name=a]`)?.focus(); }
    else if (act === "sprow") {
      const f = b.closest("[data-csplit]"), box = f.querySelector(".cd-sp-rows");
      box.insertAdjacentHTML("beforeend", cardSplitRow({ n: "", c: "other", a: "" }, box.children.length));
      box.lastElementChild.querySelector("[name=n]").focus(); cardSplitPaint(f);
    }
    else if (act === "close") { S.cardEdit = null; S.cardSplit = null; renderCard(); }
    else if (act === "skip") { await S.store.writeCard({ [id]: { ...r, st: "skip" } }); toast("Skipped: not added to Data", "Undo", () => S.store.writeCard({ [id]: { ...r, st: "new" } })); }
    else if (act === "unskip") await S.store.writeCard({ [id]: { ...r, st: "new" } });
    else if (act === "undo") { S.cardEdit = null; await cardUndo(id); toast("Back in To check: choose where it goes"); }
    else if (act === "del") {
      if (r.st === "added") await cardUndo(id);
      S.cardEdit = null;
      // kept as a marker so the next email check doesn't bring it back
      await S.store.writeCard({ [id]: { st: "del", t: r.t || Date.now() } });
      toast("Charge deleted");
    }
  });
  $("#cdBody").addEventListener("change", async (ev) => {
    const sel = ev.target.closest("[data-cto]"); if (!sel) return;
    const id = sel.closest("[data-cid]")?.dataset.cid, r = S.card[id]; if (!r) return;
    const to = sel.value, { n, c, nolink, ...rest } = r;
    // remember a bill choice for this shop, so its next charge goes there too
    if (to.startsWith("fixed:")) { const map = { ...(S.meta.cardMap || {}), [mkey(r.m)]: { c: "fixed", n: to.slice(6) } }; S.meta.cardMap = map; S.store.setMeta({ cardMap: map }).catch(() => {}); }
    else if (to === "new" && S.meta.cardMap?.[mkey(r.m)]?.c === "fixed") { const map = { ...S.meta.cardMap }; delete map[mkey(r.m)]; S.meta.cardMap = map; S.store.setMeta({ cardMap: map }).catch(() => {}); }
    await S.store.writeCard({ [id]: clean({ ...(to === "new" ? r : rest), to }) });
  });
  $("#cdBody").addEventListener("submit", (ev) => {
    const sp = ev.target.closest("[data-csplit]");
    if (sp) { ev.preventDefault(); cardSplitSave(sp.dataset.csplit, sp); return; }
    const f = ev.target.closest("[data-cform]"); if (!f) return; ev.preventDefault(); cardSave(f.dataset.cform, f);
  });
  $("#cdBody").addEventListener("input", (ev) => { const f = ev.target.closest("[data-csplit]"); if (f) cardSplitPaint(f); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) pullCard(); });
}

/* =========================================================
   Set my balance
   money you really have  F = bank − card owed − bills not paid yet + income not received yet
   new Balance fix        A' = A + (Month left − (F + W))   W = card charges still in To check (already in the card owed)
   so Month left after the card bill becomes F (and F + W until those charges are added),
   and the main Month left (before the card bill) becomes F + card owed = bank − unpaid bills + income to come.
   The card owed typed here becomes the app's card owed, so the two numbers can never disagree.
   ========================================================= */
const balMonth = () => monthOf(todayKey());
const balEntry = () => { const id = S.meta.balFix?.[balMonth()]; return id ? S.store.get(id) : null; };
const cardLatest = () => cardEntries().filter(([, r]) => r.lim != null).sort((a, b) => b[1].t - a[1].t)[0]?.[1];
function balParts() {
  const m = balMonth(), list = inMonth(m);
  const bills = list.filter((e) => (e.cat === "fixed" || e.cat === "saving") && full(e) > 0 && !e.card).sort((a, b) => a.cat.localeCompare(b.cat) || a.name.localeCompare(b.name));
  const income = list.filter((e) => e.cat === "income" && amt(e) > 0);
  // charges already in the card debt that will be added to this month later: not taken off twice
  // (only what pressing its button would add: a link adds nothing, filling a bill adds the difference)
  const adds = (id, r) => {
    const a = cardTHB(r); if (a == null) return 0;
    const sg = cardSuggest(id, r);
    if (sg.kind === "link") return 0;
    const fe = sg.kind === "fixed" ? fixedEntry(m, sg.name) : null;
    return fe && !fe.card ? a - full(fe) : a;
  };
  const waiting = cardEntries().filter(([, r]) => r.st === "new" && r.d && monthOf(r.d) === m).reduce((a, [id, r]) => a + adds(id, r), 0);
  return { bills, income, waiting };
}
function renderBal() {
  const { bills, income } = balParts();
  const lim = S.meta.cardLimit;
  $("#balLimit").value = lim ?? "";
  const box = (e, kind) => `<label class="bal-chk"><input type="checkbox" data-bal="${kind}" data-id="${e.id}" checked /><span>${esc(e.name)}</span><b>${fmt(full(e))}</b></label>`;
  $("#balBills").hidden = !bills.length;
  $("#balBills").innerHTML = `<legend>Bills this month · untick any not paid yet</legend>${bills.map((e) => box(e, "bill")).join("")}`;
  $("#balIncome").hidden = !income.length;
  $("#balIncome").innerHTML = `<legend>Income this month · untick any not received yet</legend>${income.map((e) => box(e, "inc")).join("")}`;
  // always fill the card debt with the app's card owed now: a value left in the box from an earlier day is stale
  balDebtFill();
  balPreview();
}
// the Card debt box = the card owed the app uses everywhere (the amount you typed, or limit − CardX's "credit left")
function balDebtFill() {
  const info = cardOwedInfo();
  $("#balDebt").value = info ? info.owed.toFixed(2) : "";
  balDebtNote();
}
function balDebtNote() {
  const info = cardOwedInfo(), last = cardLatest(), from = $("#balFrom");
  const lim = parseAmount($("#balLimit").value);
  let txt = "";
  if (Number.isFinite(lim) && lim > 0 && lim !== S.meta.cardLimit && last) {
    const back = cardRefundsAfter(last.t || 0);
    txt = `From CardX: limit ${fmt(lim)} − credit left ${fmt(last.lim)} (${fmtDate(last.d)})${back ? ` − refunds since ${fmt(back)}` : ""} = ${fmt(r2(lim - last.lim - back))}`;
  } else if (info?.src === "cardx") {
    txt = `From CardX: limit ${fmt(info.lim)} − credit left ${fmt(info.last.lim)} (${fmtDate(info.last.d)})${info.back ? ` − refunds since ${fmt(info.back)}` : ""} = ${fmt(info.owed)}`;
  } else if (info?.src === "fix") {
    txt = `You typed ${fmt(info.fix.a)} on ${fmtDate(dayKey(new Date(info.fix.t)))}${info.back ? `, − refunds since ${fmt(info.back)}` : ""}${info.since ? `, + CardX charges since ${fmt(info.since)}` : ""}.${info.cx != null && Math.abs(info.cx - info.owed) >= 0.005 ? ` CardX alone says ${fmt(info.cx)}.` : ""}`;
  }
  const typed = parseAmount($("#balDebt").value || "0");
  if (Number.isFinite(typed) && Math.abs(typed - (info?.owed ?? 0)) >= 0.005) txt += `${txt ? " " : ""}Saving sets Owed on card to ${fmt(typed)}.`;
  from.hidden = !txt; from.textContent = txt;
}
function balCalc() {
  const bank = parseAmount($("#balBank").value), debt = parseAmount($("#balDebt").value || "0");
  if (!Number.isFinite(bank) || !Number.isFinite(debt)) return null;
  const { bills, income, waiting } = balParts();
  const off = (kind) => new Set([...document.querySelectorAll(`[data-bal="${kind}"]:not(:checked)`)].map((x) => x.dataset.id));
  const ub = off("bill"), ui = off("inc");
  const unpaid = bills.filter((e) => ub.has(e.id)).reduce((a, e) => a + full(e), 0);
  const toCome = income.filter((e) => ui.has(e.id)).reduce((a, e) => a + amt(e), 0);
  // charges in To check are part of the card owed: they count only while there is a card owed
  // (Today takes them off the same way, so adding them later changes nothing)
  const wait = debt > 0 ? waiting : 0;
  // money friends still owe you is not counted: it isn't in your bank yet (Month left goes up when you press Paid)
  const real = r2(bank - debt - unpaid + toCome);                // after the card bill
  const main = r2(real + debt);                                   // the big Month left, before the card bill
  const left = todayStats().monthLeft;
  const a0 = amt(balEntry() || {});
  const a1 = r2(a0 + left - (real + wait));
  return { bank, debt, unpaid, toCome, wait, real, main, left, a0, a1 };
}
function balPreview() {
  const c = balCalc(), out = $("#balOut");
  $("#balSave").disabled = !c;
  if (!c) { out.innerHTML = `<span class="muted small">Type your bank balance to see the result.</span>`; return; }
  const line = (label, v, sign) => `<div><span>${label}</span><b>${sign}${fmt(Math.abs(v))}</b></div>`;
  out.innerHTML = `
    ${line("Bank", c.bank, "")}
    ${c.unpaid ? line("Bills not paid yet", c.unpaid, "− ") : ""}
    ${c.toCome ? line("Income still to come", c.toCome, "+ ") : ""}
    <div class="bal-tot"><span>Month left</span><b>${fmt(c.main)}</b></div>
    ${line("Card owed", c.debt, "− ")}
    <div class="bal-tot"><span>After card bill (what you really have)</span><b>${fmt(c.real)}</b></div>
    <p class="muted small">Month left now ${fmt(todayStats().monthLeft + (cardOwed() || 0) - (cardOwed() ? balParts().waiting : 0))} → ${fmt(c.main)}. Balance fix ${fmt(c.a0)} → ${fmt(c.a1)}${c.a1 < 0 ? " (money back)" : ""}.${c.wait ? ` ${fmt(c.wait)} of card charges still in To check are already in the card owed.` : ""}</p>`;
  balDebtNote();
}
async function balSave(ev) {
  ev.preventDefault();
  const c = balCalc(); if (!c) { $("#balBank").focus(); return; }
  const m = balMonth(), t = todayKey();
  const before = { lim: S.meta.cardLimit, fix: S.meta.cardOwedFix };
  const lim = parseAmount($("#balLimit").value);
  if (Number.isFinite(lim) && lim > 0 && lim !== S.meta.cardLimit) {
    S.meta.cardLimit = lim; delete S.meta.cardOwedFix;
    await S.store.setMeta({ cardLimit: lim, cardOwedFix: null }).catch(() => {});
  }
  // the card debt typed here is the card owed from now on, so Today shows exactly what this preview said
  const now = cardOwed();
  if (now == null ? c.debt > 0 : Math.abs(now - c.debt) >= 0.005) await setCardOwed(c.debt);
  const prev = balEntry();
  const date = t.slice(8) === "01" ? t : addDays(t, -1);     // yesterday, so it sits apart from today's spending
  const id = prev?.id || uid();
  if (Math.abs(c.a1) < 0.005) { if (prev) await S.store.remove(id); }
  else await S.store.put(id, { cat: "other", name: "Balance fix", amount: c.a1, date, ts: prev?.ts || Date.now() });
  const map = { ...(S.meta.balFix || {}), [m]: id };
  S.meta.balFix = map; await S.store.setMeta({ balFix: map });
  render(); renderBal();
  toast(`Month left is now ${$("#sMonthLeft").textContent}`, "Undo", async () => {
    if (prev) await S.store.put(id, prev); else await S.store.remove(id);
    S.meta.cardLimit = before.lim; if (before.fix) S.meta.cardOwedFix = before.fix; else delete S.meta.cardOwedFix;
    await S.store.setMeta({ cardLimit: before.lim ?? null, cardOwedFix: before.fix ?? null }).catch(() => {});
    render(); if (!$("#sheet").hidden) renderBal();
  });
}
function wireBal() {
  $("#balForm").addEventListener("submit", balSave);
  $("#balForm").addEventListener("input", (ev) => {
    // a new card limit fills the card debt from CardX's "credit left"
    if (ev.target.id === "balLimit") {
      const l = parseAmount($("#balLimit").value), last = cardLatest();
      if (Number.isFinite(l) && l > 0 && last) $("#balDebt").value = r2(l - last.lim - cardRefundsAfter(last.t || 0)).toFixed(2);
    }
    balPreview();
  });
  $("#balForm").addEventListener("change", balPreview);
  // hold Month left to set your balance
  onHold($(".sum-month"), ".sum-month", () => {
    openSheet();
    const f = $("#balForm"), b = $("#balBank");
    f.previousElementSibling?.scrollIntoView({ block: "start", behavior: "smooth" });
    b.focus({ preventScroll: true }); b.select();
  });
}

function wireUI() {
  $("#cats").addEventListener("click", (e) => { const b = e.target.closest("[data-cat]"); if (b) { selectCat(b.dataset.cat); $("#fName").focus(); } });
  $("#addForm").addEventListener("submit", submitForm);
  $("#fName").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("#fAmt").focus(); } });
  $("#sugg").addEventListener("click", (e) => {
    if (e.target.closest("[data-split]")) { if ($("#split").hidden) { openSplit([]); $("#splitRows .sp-w").focus(); } else closeSplit(); return; }
    const b = e.target.closest("[data-name]"); if (!b) return;
    if (b.dataset.cat && b.dataset.cat !== S.cat) selectCat(b.dataset.cat);
    $("#fName").value = b.dataset.name;
    if (b.dataset.amt && !$("#fAmt").value) $("#fAmt").value = b.dataset.amt;
    $("#fAmt").focus(); $("#fAmt").select();
  });
  $("#btnCancelEdit").addEventListener("click", cancelEdit);
  $("#splitAdd").addEventListener("click", () => { $("#splitRows").insertAdjacentHTML("beforeend", splitRow()); $("#splitRows .split-row:last-child .sp-w").focus(); splitHint(); });
  $("#splitRows").addEventListener("click", (e) => {
    const x = e.target.closest(".sp-x"); if (!x) return;
    x.closest(".split-row").remove();
    if (!$("#splitRows .split-row")) closeSplit(); else splitHint();
  });
  $("#split").addEventListener("input", splitHint);
  $("#split").addEventListener("focusout", () => setTimeout(splitHint));   // after a sum like 1200/2 turns into its result
  $("#fAmt").addEventListener("input", () => { if (!$("#split").hidden) splitHint(); });
  $("#oweList").addEventListener("click", (e) => {
    const one = e.target.closest("[data-opaid]"), all = e.target.closest("[data-opaid-all]");
    if (one) { const [id, i] = one.dataset.opaid.split(":"); owePaid(oweOpen().filter((o) => o.e.id === id && o.i === Number(i))); }
    else if (all) owePaid(oweOpen().filter((o) => o.w.trim().toLowerCase() === all.dataset.opaidAll));
  });
  $("#btnDelEdit").addEventListener("click", () => S.editing && del(S.editing));

  document.addEventListener("click", (e) => {
    const d = e.target.closest("[data-del]");
    if (d) { e.stopPropagation(); return del(d.dataset.del); }
    if (e.target.closest(".fill-inp")) return;
    const it = e.target.closest("[data-edit]");
    if (it) startEdit(it.dataset.edit);
  });
  document.addEventListener("keydown", (e) => {
    if (e.target.matches?.(".fill-inp") && e.key === "Enter") { e.preventDefault(); fill(e.target.dataset.fill, e.target.value); }
    if (e.target.matches?.("tr[data-edit]") && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); startEdit(e.target.dataset.edit); }
    if (e.key === "Escape") { if (S.editing) cancelEdit(); closeSheet(); openChat(false); }
  });
  document.addEventListener("focusout", (e) => { if (e.target.matches?.(".fill-inp") && e.target.value) fill(e.target.dataset.fill, e.target.value); });

  $("#tabs").addEventListener("click", (e) => { const t = e.target.closest("[data-tab]"); if (t) setTab(t.dataset.tab); });
  wireData();
  wireCard();
  wireBal();

  const go = async (n) => { S.view = addMonths(S.view, n); render(); await S.store.watch(neededMonths()); await ensureSeeded(S.view); };
  $("#prevMonth").addEventListener("click", () => go(-1));
  $("#nextMonth").addEventListener("click", () => go(1));
  $("#monthLabel").addEventListener("click", () => { S.view = monthOf(todayKey()); render(); });

  $("#btnMenu").addEventListener("click", openSheet);
  $("#btnCloseSheet").addEventListener("click", closeSheet);
  $("#sheetBg").addEventListener("click", closeSheet);
  $("#tplRows").addEventListener("click", (e) => {
    const row = e.target.closest(".tpl-row"); if (!row) return;
    if (e.target.closest(".x")) { row.remove(); tplTotals(); }
    else if (e.target.closest(".sp")) {
      const w = row.querySelector(".w"), b = row.querySelector(".sp");
      w.hidden = !w.hidden; b.setAttribute("aria-pressed", !w.hidden); b.classList.toggle("on", !w.hidden);
      if (!w.hidden) w.focus();
    }
  });
  $("#tplRows").addEventListener("input", tplTotals);
  $("#tplRows").addEventListener("change", (e) => {
    if (!e.target.matches("select")) return;
    const row = e.target.closest(".tpl-row"), c = CAT[e.target.value];
    row.style.setProperty("--chip", c.chip); row.style.setProperty("--c", c.color);
    row.querySelector(".sp").hidden = !OWE_CATS.has(c.id);
    if (!OWE_CATS.has(c.id)) row.querySelector(".w").hidden = true;
    tplTotals();
  });
  $("#btnTplAdd").addEventListener("click", () => {
    $("#tplRows").insertAdjacentHTML("beforeend", tplRowHTML({ cat: "fixed", name: "", amount: null }));
    $("#tplRows .tpl-row:last-child .tp-n").focus();
  });
  $("#btnTplSave").addEventListener("click", async () => {
    const u = await saveTpl();
    const n = await applyTplOwe();
    toast(`Template saved${u ? ` · ${u} bill${u > 1 ? "s" : ""} updated from this month on` : ""}${n ? ` · split added to ${n}` : ""}`);
  });
  $("#btnTplApply").addEventListener("click", async () => {
    await saveTpl();
    await applyTplOwe();
    const n = await ensureSeeded(S.view, true);
    toast(n ? `Added ${n} item${n > 1 ? "s" : ""} to ${monthName(S.view)}` : "Nothing missing");
  });
  $("#btnExport").addEventListener("click", exportCSV);
  $("#btnDeviceCopy").addEventListener("click", copyDeviceData);
  $("#btnCheck").addEventListener("click", checkData);
  $("#btnMoveAgain").addEventListener("click", async () => {
    $("#btnMoveAgain").disabled = true;
    try { await moveFromFirestore(S.store, S.store.app, FB_VER, true); await checkData(); } catch {} finally { $("#btnMoveAgain").disabled = false; }
  });
  $("#btnSignOut").addEventListener("click", async () => {
    localStorage.removeItem("jotepap.mode");
    S.store?.forget?.(); localStorage.removeItem("jp:last");   // no saved copy left behind after signing out
    if (fbAuth) await fbAuth.authM.signOut(fbAuth.auth);
    location.reload();
  });

  let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(renderInsights, 120); });
  chatHead();
  $("#chatClose").addEventListener("click", () => openChat(false));
  $("#chatTpl").addEventListener("click", () => { openChat(false); openSheet(); });
  $("#chatForm").addEventListener("submit", chatAdd);
  $("#chatPrev").addEventListener("click", () => chatGo(addMonths(S.chatMonth || monthOf(todayKey()), -1)));
  $("#chatNext").addEventListener("click", () => chatGo(addMonths(S.chatMonth || monthOf(todayKey()), 1)));
  $("#chatNow").addEventListener("click", () => chatGo(monthOf(todayKey())));
  $("#chatName").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("#chatAmt").focus(); } });
  $("#chatCats").addEventListener("click", (e) => {
    const b = e.target.closest("[data-ccat]"); if (!b) return;
    S.chatCat = b.dataset.ccat;
    $("#chatCats").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
  });
  $("#chatList").addEventListener("change", (e) => { if (e.target.dataset.f) chatSave(e.target); });
  ["#fName", "#fAmt"].forEach((q) => $(q).addEventListener("input", () => {
    if (S.editing) return;
    const n = $("#fName").value, a = $("#fAmt").value;
    if (n || a) localStorage.setItem("jp:draft", JSON.stringify({ n, a, c: S.cat }));
    else localStorage.removeItem("jp:draft");
  }));
  $("#chatList").addEventListener("input", (e) => { if (e.target.dataset.f) { setRow(`${e.target.dataset.id}:${e.target.dataset.f}`, "saving"); chatSoon(e.target); } });
  addEventListener("online", paintSync); addEventListener("offline", paintSync);
  addEventListener("pagehide", chatFlush);
  document.addEventListener("visibilitychange", () => { if (document.hidden) chatFlush(); });
  $("#chatList").addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.dataset.f) { e.preventDefault(); e.target.blur(); } });
  $("#chatList").addEventListener("click", async (e) => {
    const o = e.target.closest("[data-cowe]");
    if (o) {
      openChat(false); startEdit(o.dataset.cowe);
      if ($("#split").hidden) openSplit([]);
      $("#splitRows .sp-w")?.focus();
      return;
    }
    const b = e.target.closest("[data-cdel]"); if (!b) return;
    const it = S.entries.find((x) => x.id === b.dataset.cdel); if (!it) return;
    await S.store.remove(it.id);
    toast(`Removed ${it.name}`, "Undo", () => S.store.put(it.id, it));
  });
  $("#btnDayToday").addEventListener("click", () => { S.day = null; renderDay(); });

  // roll over at midnight / when returning to the app
  let lastDay = todayKey();
  const rollover = async () => {
    const t = todayKey();
    if (t !== lastDay) {
      if (monthOf(t) !== monthOf(lastDay) && S.view === monthOf(lastDay)) S.view = monthOf(t);  // month ended: follow it
      if (S.chatMonth === monthOf(lastDay)) S.chatMonth = monthOf(t);
      lastDay = t; S.day = null;
      if (!$("#fAmt").value) $("#fDate").value = t;
    }
    await S.store.watch(neededMonths());
    await ensureSeeded(monthOf(t));
    render();
  };
  const tick = () => { const n = new Date(); setTimeout(async () => { await rollover(); tick(); }, new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 0, 0, 2) - n); };
  tick();
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState !== "visible") return;
    await rollover();
  });
}

// Local ("Try it now") mode -> back to the sign-in card, so this device can use the synced account
function toGoogle() {
  chatFlush();
  localStorage.removeItem("jotepap.mode");
  location.reload();
}
document.addEventListener("click", (e) => { if (e.target.closest(".js-to-google, .js-sync.local")) toGoogle(); });
document.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches?.(".js-sync.local")) { e.preventDefault(); toGoogle(); } });

$("#btnGoogle").addEventListener("click", googleSignIn);
$("#btnLocal").addEventListener("click", startLocal);
$("#landing").addEventListener("click", (e) => {
  const b = e.target.closest("[data-go]"); if (!b) return;
  if (TOUR) { location.href = location.pathname; return; }   // previewing: go back to the app
  if (b.dataset.go === "open") {
    if (!fbAuth) return startLocal();
    $("#landing").hidden = true; $("#login").hidden = false; return;
  }
  if (b.dataset.go === "google") {
    if (fbAuth) googleSignIn(); else $("#ldNote").textContent = "Google sign-in is not set up on this copy. Use \"Try it now\" instead.";
  } else startLocal();
});
boot().catch((e) => { console.error(e);
  // a failed module load sticks for the whole page, so reload once on our own before showing the error
  if (e.fbLoad && navigator.onLine && !sessionStorage.getItem("jp:fbretry")) { sessionStorage.setItem("jp:fbretry", "1"); location.reload(); return; } showLogin(); $("#loginNote").textContent = $("#ldNote").textContent = "Could not load sign-in: " + e.message; });

if ("serviceWorker" in navigator && isSecureContext) navigator.serviceWorker.register("sw.js").catch(() => {});

/* ---------- pull down to refresh (the home-screen app has no reload button) ---------- */
(() => {
  const el = document.createElement("div");
  el.className = "ptr"; el.setAttribute("aria-hidden", "true");
  el.innerHTML = '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5"/></svg>';
  document.body.appendChild(el);
  const MAX = 110, GO = 70;
  let y0 = null, d = 0, busy = false;
  const scrolled = (t) => {           // true when the finger is on something that can still scroll up
    for (let n = t; n && n !== document.body; n = n.parentElement) if (n.scrollTop > 0) return true;
    return false;
  };
  const paint = () => {
    const p = Math.min(d / GO, 1);
    el.style.transform = `translate(-50%, ${Math.min(d, MAX) - 48}px) rotate(${d * 3}deg)`;
    el.style.opacity = p; el.classList.toggle("go", d >= GO);
  };
  addEventListener("touchstart", (e) => {
    if (busy || e.touches.length !== 1 || scrollY > 0 || scrolled(e.target)) { y0 = null; return; }
    if (e.target.closest("input, textarea, select, dialog, .sheet, .sheet-bg, .chat")) { y0 = null; return; }
    y0 = e.touches[0].clientY; d = 0; el.style.transition = "none";
  }, { passive: true });
  addEventListener("touchmove", (e) => {
    if (y0 == null) return;
    const dy = e.touches[0].clientY - y0;
    if (dy <= 0 || scrollY > 0) { if (d) { d = 0; paint(); } return; }
    e.preventDefault(); d = dy * 0.5; paint();
  }, { passive: false });
  addEventListener("touchend", async () => {
    if (y0 == null) return; y0 = null;
    el.style.transition = "";
    if (d < GO) { d = 0; paint(); return; }
    busy = true; d = GO; paint(); el.classList.add("spin");
    try { const r = await navigator.serviceWorker?.getRegistration(); await Promise.race([r?.update(), new Promise((ok) => setTimeout(ok, 1500))]); } catch {}
    location.reload();
  });
})();
