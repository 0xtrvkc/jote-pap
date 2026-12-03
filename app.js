// Jote Pap (จดแป๊ป) — quick money tracker
// Plain ES module, no build step. Storage: Firebase (Google sign-in) or this device.

/* =========================================================
   Constants
   ========================================================= */
const CATS = [
  { id: "food",     label: "Food",       chip: "#ff3b3b", color: "#e5242b", kind: "spend" },
  { id: "shopping", label: "Shopping",   chip: "#1f5bff", color: "#1f5bff", kind: "spend" },
  { id: "fixed",    label: "Fixed cost", chip: "#ffd23f", color: "#d99700", kind: "fixed" },
  { id: "other",    label: "Etc.",       chip: "#7a3fd8", color: "#7a3fd8", kind: "spend" },
  { id: "income",   label: "Income",     chip: "#12a66a", color: "#12a66a", kind: "income" },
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

// "45+30" or "1,200" -> number
function parseAmount(str) {
  const s = String(str).replace(/[,\s฿]/g, "");
  if (!s) return NaN;
  if (!/^[0-9.+\-]+$/.test(s)) return NaN;
  const parts = s.match(/[+\-]?[0-9.]+/g);
  if (!parts || parts.join("") !== s) return NaN;
  const v = parts.reduce((a, p) => a + parseFloat(p), 0);
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : NaN;
}

/* =========================================================
   Stores: one small record per month, only recent months loaded
   ---------------------------------------------------------
   month record = { s: 1 once the template was added, e: { id: entry } }
   entry        = { c: cat, n: name, a: amount, d: day, t: time, k?: template key }
   ========================================================= */
const pack = (e) => {
  const o = { c: e.cat, n: e.name, a: e.amount ?? null, d: Number(e.date.slice(8)), t: e.ts || Date.now() };
  if (e.tplKey) o.k = e.tplKey;
  return o;
};
const unpack = (m, id, o) => ({
  id, cat: o.c, name: o.n, amount: o.a, date: `${m}-${pad(o.d)}`, ts: o.t, ...(o.k ? { tpl: true, tplKey: o.k } : {}),
});
const unpackMonth = (m, doc) => Object.entries(doc?.e || {}).map(([id, o]) => unpack(m, id, o));

class MonthStore {
  constructor() { this.months = new Map(); this.loading = new Map(); this.where = new Map(); this.fn = null; }
  onChange(fn) { this.fn = fn; }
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
    await this.write(m, { [id]: pack(e) });
  }
  async update(id, patch) { const cur = this.get(id); if (cur) await this.put(id, { ...cur, ...patch }); }
  async remove(id) { const m = this.where.get(id); if (m) await this.write(m, { [id]: null }); }
  // add template items the month does not have yet; returns how many were added
  async seed(m, items, force) {
    await this.watch([m]);
    const doc = await this.fresh(m);
    if (doc.s && !force) return 0;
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
  label() { return "Saved on this device only"; }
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
  }
  async loadMeta() { return JSON.parse(localStorage.getItem("jp:meta") || "{}"); }
  async setMeta(patch) { localStorage.setItem("jp:meta", JSON.stringify({ ...(await this.loadMeta()), ...patch })); }
  async all() {
    return Object.keys(localStorage).filter((k) => /^jp:\d{4}-\d{2}$/.test(k)).flatMap((k) => unpackMonth(k.slice(3), this.read(k.slice(3))));
  }
}

class FirebaseStore extends MonthStore {
  constructor(fb, db, user) { super(); this.fb = fb; this.db = db; this.user = user; }
  label() { return `Signed in as ${this.user.email}`; }
  ref(m) { return this.fb.doc(this.db, "users", this.user.uid, "months", m); }
  metaRef() { return this.fb.doc(this.db, "users", this.user.uid, "meta", "main"); }
  open(m) {
    this.fb.onSnapshot(this.ref(m), (snap) => this.got(m, snap.exists() ? snap.data() : null),
      (err) => toast("Sync error: " + err.code));
  }
  // read from the server when online, so a stale cache never re-adds template items
  async fresh(m) {
    try { const s = await this.fb.getDoc(this.ref(m)); const d = s.exists() ? s.data() : {}; return { s: d.s || 0, e: d.e || {} }; }
    catch { return this.months.get(m); }
  }
  async write(m, changes, seeded) {
    const e = {};
    for (const [id, v] of Object.entries(changes)) e[id] = v || this.fb.deleteField();
    const patch = seeded ? { s: 1, e } : { e };
    await this.fb.setDoc(this.ref(m), patch, { merge: true });
  }
  async loadMeta() { const s = await this.fb.getDoc(this.metaRef()); return s.exists() ? s.data() : {}; }
  async setMeta(patch) { await this.fb.setDoc(this.metaRef(), patch, { merge: true }); }
  async all() {
    const snap = await this.fb.getDocs(this.fb.collection(this.db, "users", this.user.uid, "months"));
    return snap.docs.flatMap((d) => unpackMonth(d.id, d.data()));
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
  day: null,        // day shown in the Insights day list; null = today
  tab: "today",
  user: null,
};

/* =========================================================
   Boot / auth
   ========================================================= */
const FB_VER = "10.12.2";
let fbAuth = null;

async function boot() {
  const cfg = window.JOTE_CONFIG || {};
  document.body.dataset.tab = S.tab;

  if (localStorage.getItem("jotepap.mode") === "local") return startLocal();

  if (!cfg.firebase) {
    showLogin();
    const g = $("#btnGoogle");
    g.disabled = true; g.style.opacity = .5;
    $("#loginNote").textContent = "Google sign-in is not connected yet (add Firebase config in config.js).";
    return;
  }

  const base = `https://www.gstatic.com/firebasejs/${FB_VER}`;
  const [appM, authM, fsM] = await Promise.all([
    import(`${base}/firebase-app.js`),
    import(`${base}/firebase-auth.js`),
    import(`${base}/firebase-firestore.js`),
  ]);
  const app = appM.initializeApp(cfg.firebase);
  const auth = authM.getAuth(app);
  const db = fsM.initializeFirestore(app, {
    localCache: fsM.persistentLocalCache({ tabManager: fsM.persistentMultipleTabManager() }),
  });
  fbAuth = { auth, authM };

  authM.getRedirectResult(auth).catch((e) => ($("#loginNote").textContent = `${AUTH_HINTS[e.code] || e.message} (${e.code})`));
  authM.onAuthStateChanged(auth, (user) => {
    if (!user) return showLogin();
    S.user = user;
    start(new FirebaseStore(fsM, db, user));
  });
}

function showLogin() {
  $("#app").hidden = true;
  $("#login").hidden = false;
}

const AUTH_HINTS = {
  "auth/unauthorized-domain": "This site is not in Firebase > Authentication > Settings > Authorized domains.",
  "auth/operation-not-allowed": "Google sign-in is not enabled in Firebase > Authentication > Sign-in method.",
  "auth/popup-blocked": "The browser blocked the sign-in window. Trying a full-page sign-in instead.",
  "auth/popup-closed-by-user": "The sign-in window closed before finishing.",
  "auth/configuration-not-found": "Authentication is not set up yet: Firebase > Authentication > Get started.",
  "auth/internal-error": "Firebase could not finish sign-in.",
  "auth/network-request-failed": "No connection to Google. Check the internet and try again.",
};

async function googleSignIn() {
  if (!fbAuth) return;
  const { auth, authM } = fbAuth;
  const provider = new authM.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const note = $("#loginNote");
  note.textContent = "Opening Google sign-in...";
  // popup first: redirect sign-in is unreliable in Safari when the app and auth domains differ
  try {
    await authM.signInWithPopup(auth, provider);
    note.textContent = "";
  } catch (e) {
    console.error(e);
    note.textContent = `${AUTH_HINTS[e.code] || e.message} (${e.code || "no code"})`;
    if (e.code === "auth/popup-blocked") return authM.signInWithRedirect(auth, provider);
  }
}

function startLocal() {
  localStorage.setItem("jotepap.mode", "local");
  start(new LocalStore());
}

let started = false;
async function start(store) {
  S.store = store;
  $("#login").hidden = true;
  $("#app").hidden = false;
  setAvatar();
  if (!started) { started = true; wireUI(); }
  renderCats();
  $("#fDate").value = todayKey();

  store.onChange((list) => { S.entries = list; render(); });
  await store.watch(neededMonths());
  S.meta = await store.loadMeta();
  if (!S.meta.template) { S.meta.template = DEFAULT_TEMPLATE; await store.setMeta({ template: DEFAULT_TEMPLATE }); }
  if (!S.meta.startMonth) { S.meta.startMonth = monthOf(todayKey()); await store.setMeta({ startMonth: S.meta.startMonth }); }
  await ensureSeeded(monthOf(todayKey()));
  render();
}

function setAvatar() {
  const u = S.user;
  if (u && u.photoURL) { $("#avatarImg").src = u.photoURL; $("#avatarImg").hidden = false; $("#avatarTxt").hidden = true; }
  else if (u && u.displayName) { $("#avatarTxt").textContent = u.displayName.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase(); }
}

/* =========================================================
   Monthly template seeding
   ========================================================= */
async function ensureSeeded(m, force = false) {
  const now = monthOf(todayKey());
  if (!force && (m > now || m < (S.meta.startMonth || now))) return 0;
  const items = (S.meta.template || []).map((t, i) => {
    const id = `tpl-${m}-${i}-${t.name.toLowerCase().replace(/[^a-z0-9ก-๙]+/g, "")}`;
    return [id, { id, cat: t.cat, name: t.name, amount: t.amount ?? null, date: `${m}-01`, tplKey: `${t.cat}:${t.name.toLowerCase()}`, ts: Date.now() + i }];
  });
  return S.store.seed(m, items, force);
}

// the viewed month, the 5 before it (for the 6-month chart) and this month (for the summary)
function neededMonths() {
  const ms = new Set([monthOf(todayKey())]);
  for (let i = 0; i < 6; i++) ms.add(addMonths(S.view, -i));
  return [...ms];
}

/* =========================================================
   Calculations
   ========================================================= */
const amt = (e) => (typeof e.amount === "number" ? e.amount : 0);
const inMonth = (m) => S.entries.filter((e) => e.date && monthOf(e.date) === m);
const sumBy = (list, pred) => list.reduce((a, e) => a + (pred(e) ? amt(e) : 0), 0);

function monthStats(m) {
  const list = inMonth(m);
  const income = sumBy(list, (e) => e.cat === "income");
  const fixed = sumBy(list, (e) => e.cat === "fixed");
  const saving = sumBy(list, (e) => e.cat === "saving");
  const spend = sumBy(list, (e) => SPEND.has(e.cat));
  const pool = income - fixed - saving;           // money available for daily spending
  return { list, income, fixed, saving, spend, pool, left: pool - spend, dim: daysIn(m) };
}

function todayStats() {
  const t = todayKey(), m = monthOf(t);
  const st = monthStats(m);
  const day = Number(t.slice(8));
  const daysLeft = st.dim - day + 1;               // includes today
  const before = sumBy(st.list, (e) => SPEND.has(e.cat) && e.date < t);
  const spentToday = sumBy(st.list, (e) => SPEND.has(e.cat) && e.date === t);
  const budget = (st.pool - before) / daysLeft;    // what today was allowed at the start of the day
  return { ...st, daysLeft, spentToday, budget, leftToday: budget - spentToday, monthLeft: st.pool - before - spentToday };
}

/* =========================================================
   Rendering
   ========================================================= */
function render() {
  if (!S.store) return;
  renderSummary();
  renderSuggestions();
  renderToday();
  renderMonth();
  renderInsights();
  $("#monthLabel").textContent = monthName(S.view);
}

function renderSummary() {
  const s = todayStats();
  const lt = $("#sLeftToday");
  lt.textContent = fmt(s.leftToday);
  lt.classList.toggle("neg", s.leftToday < 0);
  $("#sSpentToday").textContent = fmt(s.spentToday);
  $("#sMonthLeft").textContent = fmt(s.monthLeft);
  $("#sBudget").textContent = `Daily budget ${fmt(s.budget)}`;
  $("#sDaysLeft").textContent = `${s.daysLeft} day${s.daysLeft === 1 ? "" : "s"} left`;
  const pct = s.budget > 0 ? Math.min(100, (s.spentToday / s.budget) * 100) : s.spentToday > 0 ? 100 : 0;
  const bar = $("#sBar");
  bar.style.width = pct + "%";
  bar.classList.toggle("over", s.leftToday < 0);
}

function renderCats() {
  $("#cats").innerHTML = CATS.map((c) => `
    <button type="button" class="cat" role="radio" data-cat="${c.id}" aria-checked="${c.id === S.cat}"
      style="${c.id === S.cat ? `background:${c.chip}` : ""}">
      <i style="background:${c.chip}"></i>${c.label}
    </button>`).join("");
}

function renderSuggestions() {
  const tally = new Map();
  S.entries.filter((e) => e.cat === S.cat && e.name && !e.tpl).forEach((e) => {
    const k = e.name.trim().toLowerCase();
    const t = tally.get(k) || { name: e.name.trim(), n: 0, last: 0, amount: e.amount };
    t.n++; if ((e.ts || 0) >= t.last) { t.last = e.ts || 0; t.amount = e.amount; t.name = e.name.trim(); }
    tally.set(k, t);
  });
  const top = [...tally.values()].sort((a, b) => b.n - a.n || b.last - a.last).slice(0, 10);
  $("#sugg").innerHTML = top.map((t) =>
    `<button type="button" class="chip" data-name="${esc(t.name)}" data-amt="${t.amount ?? ""}">${esc(t.name)}</button>`).join("");
}

const X_ICON = `<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
function itemHTML(e, { showDate = false, fill = false } = {}) {
  const c = CAT[e.cat] || CAT.other;
  const blank = e.amount == null;
  const sign = e.cat === "income" ? "+" : "";
  const sub = [c.label, showDate ? fmtDate(e.date) : ""].filter(Boolean).join(" · ");
  const am = blank && fill
    ? `<input class="fill-inp" data-fill="${e.id}" inputmode="decimal" placeholder="fill in" aria-label="${esc(e.name)} amount" />`
    : `<span class="am ${e.cat === "income" || e.amount < 0 ? "inc" : ""}">${blank ? "—" : sign + fmt(e.amount)}</span>`;
  return `<li class="item ${S.editing === e.id ? "editing" : ""}" data-edit="${e.id}">
    <span class="dot" style="background:${c.chip}"></span>
    <span class="nm"><b>${esc(e.name || c.label)}</b><small>${sub}</small></span>
    ${am}
    <button class="x" data-del="${e.id}" aria-label="Delete ${esc(e.name)}">${X_ICON}</button>
  </li>`;
}
function fmtDate(k) { const d = new Date(k + "T00:00:00"); return `${DOW[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`; }
const byNewest = (a, b) => (b.date || "").localeCompare(a.date || "") || (b.ts || 0) - (a.ts || 0);

function renderToday() {
  const t = todayKey();
  const list = S.entries.filter((e) => e.date === t && !e.tpl).sort(byNewest);
  $("#todayTitle").textContent = `Today · ${fmtDate(t)}`;
  $("#todayCount").textContent = list.length ? `${list.length} item${list.length > 1 ? "s" : ""}` : "";
  $("#listToday").innerHTML = list.length ? list.map((e) => itemHTML(e)).join("") : `<li class="empty">Nothing yet today.</li>`;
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

function renderMonth() {
  const m = S.view;
  const list = inMonth(m);
  const fixedish = list.filter((e) => !SPEND.has(e.cat))
    .sort((a, b) => ["income", "fixed", "saving"].indexOf(a.cat) - ["income", "fixed", "saving"].indexOf(b.cat) || (a.ts || 0) - (b.ts || 0));
  const blanks = fixedish.filter((e) => e.amount == null).length;
  $("#fixedTotal").textContent = `fixed ${fmt(sumBy(list, (e) => e.cat === "fixed"))}${blanks ? ` · ${blanks} to fill` : ""}`;
  $("#listFixed").innerHTML = fixedish.length ? fixedish.map((e) => itemHTML(e, { fill: true, showDate: !e.tpl })).join("")
    : `<li class="empty">No fixed costs or income for ${monthName(m)}.</li>`;

  const spend = list.filter((e) => SPEND.has(e.cat)).sort(byNewest);
  $("#monthCount").textContent = `${spend.length} items · ${fmt(sumBy(spend, () => true))}`;
  const days = new Map();
  spend.forEach((e) => { if (!days.has(e.date)) days.set(e.date, []); days.get(e.date).push(e); });
  $("#listMonth").innerHTML = spend.length ? [...days].map(([d, es]) => `
    <div class="day-h"><span>${fmtDate(d)}</span><span>${fmt(sumBy(es, () => true))}</span></div>
    <ul class="list">${es.map((e) => itemHTML(e)).join("")}</ul>`).join("")
    : `<p class="empty">No spending recorded in ${monthName(m)}.</p>`;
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
// Category colors tuned for the dark desk (validated: lightness band, CVD and contrast on #11141d).
const DKC = { food: "#ef5a5a", shopping: "#4a7dff", other: "#d15fc4", fixed: "#bb8f22", saving: "#2bb5a0", income: "#2bb5a0" };
const DK = { up: "#3ad08a", dn: "#ff5d66", amber: "#ffc53d", ink: "#e6e8ef", mute: "#7d8399", track: "#1b2030", line: "#2a3042" };
const kfmt = (n) => { const a = Math.abs(n); return (n < 0 ? "-" : "") + (a >= 1000 ? (a / 1000).toFixed(a >= 100000 ? 0 : 1).replace(/\.0$/, "") + "k" : String(Math.round(a))); };
const pct = (v, d = 0) => (Number.isFinite(v) ? (v * 100).toFixed(d) + "%" : "—");
const tone = (good) => (good ? "up" : "dn");

// Spending of one month, per day (1-based index - 1), and how many of its days have passed.
function monthSeries(m) {
  const st = monthStats(m), dim = st.dim, t = todayKey(), cur = monthOf(t);
  const daily = Array.from({ length: dim }, () => 0);
  st.list.forEach((e) => { if (SPEND.has(e.cat)) daily[Number(e.date.slice(8)) - 1] += amt(e); });
  const elapsed = m === cur ? Number(t.slice(8)) : m < cur ? dim : 0;
  return { st, dim, daily, elapsed, isCur: m === cur };
}

function renderInsights() {
  const m = S.view;
  const { st, dim, daily, elapsed, isCur } = monthSeries(m);
  const { pool, spend, income, fixed, saving } = st;
  const plan = pool > 0 ? pool / dim : 0;
  const burn = elapsed ? spend / elapsed : 0;
  const proj = elapsed ? burn * dim : 0;
  const pace = pool * (elapsed / dim);
  const paceD = pace - spend;                              // + under pace (good), - over
  const daysAfter = dim - elapsed;                         // days still to come after today
  const safe = isCur ? st.left / Math.max(1, daysAfter) : elapsed ? null : plan;
  const spendTx = st.list.filter((e) => SPEND.has(e.cat) && amt(e) > 0);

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
    ["Spent", fmt(spend, { dec: 0 }), `${pct(pool ? spend / pool : NaN)} of spendable · ${spendTx.length} txns`, ""],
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
  if (pool > 0) s += `<rect x="${l}" y="10" width="${x(pool) - l}" height="18" rx="4" fill="#232a3d"/>`;
  if (spend > 0) s += `<rect x="${l}" y="10" width="${Math.max(4, x(spend) - l)}" height="18" rx="4" fill="${over ? DK.dn : "#4a7dff"}"/>`;
  const tick = (v, col, label, anchor, dash) => `<line x1="${x(v)}" x2="${x(v)}" y1="4" y2="34" stroke="${col}" stroke-width="2" ${dash ? 'stroke-dasharray="3 3"' : ""}/>` +
    `<text class="ax" x="${x(v)}" y="50" text-anchor="${anchor}">${label}</text>`;
  if (elapsed && pool > 0) s += tick(pace, DK.amber, `pace ${kfmt(pace)}`, "middle");
  if (elapsed && proj > 0) s += tick(proj, DK.ink, `proj ${kfmt(proj)}`, proj > max * 0.85 ? "end" : "middle", true);
  s += `<text class="ax" x="${l}" y="50">0</text>`;
  if (pool > 0 && Math.abs(x(pool) - x(pace)) > 60 && Math.abs(x(pool) - x(proj)) > 60) s += `<text class="ax" x="${x(pool)}" y="50" text-anchor="end">${kfmt(pool)}</text>`;
  el.innerHTML = svgEl(w, h, s);
}

function drawDaily(el, daily, plan, m, elapsed) {
  const w = Math.max(280, el.clientWidth || 600), h = 190;
  const pad = { t: 10, r: 6, b: 20, l: 40 };
  const max = niceMax(Math.max(plan * 1.2, ...daily));
  const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
  const bw = iw / daily.length, bar = Math.max(2, Math.min(16, bw - 3));
  const y = (v) => pad.t + ih - (Math.max(0, v) / max) * ih;
  const today = todayKey();
  // 7-day trailing average, only for days that have passed
  const ma = daily.map((_, i) => { const a = daily.slice(Math.max(0, i - 6), i + 1); return a.reduce((p, v) => p + v, 0) / a.length; });
  let s = yGrid(w, h, pad, max);
  const items = [];
  daily.forEach((v, i) => {
    const day = i + 1, key = `${m}-${pad2(day)}`, x = pad.l + i * bw + (bw - bar) / 2;
    const over = plan > 0 && v > plan;
    if (v > 0) {
      const top = y(v), hh = pad.t + ih - top, r = Math.min(3, bar / 2, hh);
      s += `<path d="M${x},${pad.t + ih} V${top + r} Q${x},${top} ${x + r},${top} H${x + bar - r} Q${x + bar},${top} ${x + bar},${top + r} V${pad.t + ih} Z" fill="${over ? DK.dn : "#4a7dff"}"/>`;
    } else if (day <= elapsed) {
      s += `<rect x="${x}" y="${pad.t + ih - 2}" width="${bar}" height="2" fill="${DK.line}"/>`;
    }
    if (key === today) s += `<rect x="${pad.l + i * bw + 0.5}" y="${pad.t}" width="${bw - 1}" height="${ih}" fill="none" stroke="${DK.amber}" stroke-width="1" stroke-dasharray="2 3" rx="3"/>`;
    if (day === 1 || day % 5 === 0) s += `<text class="ax" x="${pad.l + i * bw + bw / 2}" y="${h - 5}" text-anchor="middle">${day}</text>`;
    s += `<rect class="hit" data-i="${i}" data-day="${key}" x="${pad.l + i * bw}" y="${pad.t}" width="${bw}" height="${ih}"/>`;
    items.push({ html: `${fmtDate(key)}<br><b>${fmt(v)}</b>${plan ? ` · ${over ? "over" : "within"} plan` : ""}${day <= elapsed ? `<br>7d avg ${fmt(ma[i], { dec: 0 })}` : ""}`, y: y(v) });
  });
  if (plan > 0) s += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${y(plan)}" y2="${y(plan)}" stroke="${DK.amber}" stroke-width="1.5" stroke-dasharray="5 4"/>`;
  if (elapsed > 1) s += `<polyline points="${ma.slice(0, elapsed).map((v, i) => `${pad.l + i * bw + bw / 2},${y(v)}`).join(" ")}" fill="none" stroke="${DK.ink}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  s += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${pad.t + ih}" y2="${pad.t + ih}" stroke="${DK.line}" stroke-width="1"/>`;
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
  $("#dkCats").innerHTML = `<thead><tr><th>Category</th><th></th><th>MTD</th><th>Share</th><th>/day</th><th>vs LM</th></tr></thead><tbody>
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
  S.entries.forEach((e) => { if (SPEND.has(e.cat) && e.date >= start && e.date <= end) sum[(new Date(e.date + "T00:00:00").getDay() + 6) % 7] += amt(e); });
  const avg = sum.map((v, i) => (cnt[i] ? v / cnt[i] : 0));
  const days = cnt.reduce((a, b) => a + b, 0);
  $("#dkDowMeta").textContent = `avg per day · ${days} days`;
  const w = Math.max(240, el.clientWidth || 360), h = 150, pad = { t: 10, r: 4, b: 20, l: 40 };
  const max = niceMax(Math.max(...avg)), iw = w - pad.l - pad.r, ih = h - pad.t - pad.b, bw = iw / 7, bar = Math.min(28, bw - 8);
  const top = avg.indexOf(Math.max(...avg));
  let s = yGrid(w, h, pad, max, 3);
  const items = [];
  avg.forEach((v, i) => {
    const x = pad.l + i * bw + (bw - bar) / 2, t = pad.t + ih - (v / max) * ih, hh = pad.t + ih - t, r = Math.min(3, hh);
    if (v > 0) s += `<path d="M${x},${pad.t + ih} V${t + r} Q${x},${t} ${x + r},${t} H${x + bar - r} Q${x + bar},${t} ${x + bar},${t + r} V${pad.t + ih} Z" fill="${i === top && v > 0 ? DK.amber : "#3a4560"}"/>`;
    s += `<text class="ax" x="${pad.l + i * bw + bw / 2}" y="${h - 5}" text-anchor="middle">${DOW[(i + 1) % 7]}</text>`;
    s += `<rect class="hit" data-i="${i}" x="${pad.l + i * bw}" y="${pad.t}" width="${bw}" height="${ih}"/>`;
    items.push({ html: `${DOW[(i + 1) % 7]}<br>avg <b>${fmt(v, { dec: 0 })}</b> · ${cnt[i]} days`, y: t });
  });
  s += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${pad.t + ih}" y2="${pad.t + ih}" stroke="${DK.line}"/>`;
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
  const months = Array.from({ length: 6 }, (_, i) => addMonths(m, -i));
  const vals = months.map((mm) => ({ mm, ...monthStats(mm) }));
  const maxSpend = Math.max(1, ...vals.map((v) => v.spend));
  $("#dkMonths").innerHTML = `<thead><tr><th>Month</th><th>Income</th><th>Fixed</th><th>Spend</th><th>Saved</th><th>Net</th></tr></thead><tbody>${
    vals.map((v) => `<tr class="${v.mm === m ? "on" : !(v.income || v.fixed || v.spend || v.saving) ? "nil" : ""}"><td>${monthName(v.mm, true)} ${v.mm.slice(2, 4)}</td><td>${kfmt(v.income)}</td><td>${kfmt(v.fixed)}</td>
      <td class="spark"><span style="width:${(v.spend / maxSpend) * 100}%"></span><em>${kfmt(v.spend)}</em></td><td>${kfmt(v.saving)}</td>
      <td class="${v.income || v.spend || v.fixed ? tone(v.left >= 0) : ""}">${kfmt(v.left)}</td></tr>`).join("")}</tbody>`;
}

function drawTop(list) {
  const g = new Map();
  const spend = list.filter((e) => SPEND.has(e.cat) && amt(e) > 0);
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

/* =========================================================
   Actions
   ========================================================= */
function selectCat(id) {
  S.cat = id;
  $("#fAmt").placeholder = SIGNED.has(id) ? "0 or -50" : "0";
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

  if (S.editing) {
    await S.store.update(S.editing, entry);
    toast("Saved");
    cancelEdit();
  } else {
    const id = uid();
    await S.store.put(id, { ...entry, ts: Date.now() });
    if (monthOf(date) !== S.view) await ensureSeeded(monthOf(date));
    toast(`${CAT[S.cat].label} ${fmt(entry.amount)} added`, "Undo", () => S.store.remove(id));
    $("#fName").value = ""; $("#fAmt").value = "";
    $("#fDate").value = todayKey();
    if (matchMedia("(pointer:fine)").matches) $("#fName").focus();
    else document.activeElement?.blur?.();
  }
}

function startEdit(id) {
  const e = S.entries.find((x) => x.id === id);
  if (!e) return;
  S.editing = id;
  selectCat(e.cat);
  $("#fName").value = e.name || "";
  $("#fAmt").value = e.amount ?? "";
  $("#fDate").value = e.date;
  $("#btnAdd").textContent = "Save";
  $("#btnCancelEdit").hidden = false;
  render();
  $(".add").scrollIntoView({ behavior: "smooth", block: "center" });
  $("#fAmt").focus();
}
function cancelEdit() {
  S.editing = null;
  $("#fName").value = ""; $("#fAmt").value = ""; $("#fDate").value = todayKey();
  $("#btnAdd").textContent = "Add";
  $("#btnCancelEdit").hidden = true;
  render();
}

async function del(id) {
  const e = S.entries.find((x) => x.id === id);
  if (!e) return;
  await S.store.remove(id);
  if (S.editing === id) cancelEdit();
  toast(`Deleted ${e.name}`, "Undo", () => S.store.put(id, e));
}

async function fill(id, val) {
  const v = parseAmount(val);
  if (!Number.isFinite(v)) return;
  const e = S.entries.find((x) => x.id === id);
  await S.store.update(id, { amount: e && SIGNED.has(e.cat) ? v : Math.abs(v) });
  toast("Saved");
}

function shake(el) { el.animate([{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "translateX(0)" }], { duration: 220 }); }

let toastT;
function toast(msg, action, fn) {
  const t = $("#toast");
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action)}</button>` : ""}`;
  if (action) t.querySelector("button").onclick = () => { fn(); t.classList.remove("on"); };
  t.classList.add("on");
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove("on"), action ? 4500 : 1800);
}

/* ---------- Settings ---------- */
function openSheet() {
  $("#whoami").textContent = S.store.label();
  renderTpl(S.meta.template || []);
  $("#sheet").hidden = false; $("#sheetBg").hidden = false;
}
function closeSheet() { $("#sheet").hidden = true; $("#sheetBg").hidden = true; }
function renderTpl(rows) {
  $("#tplRows").innerHTML = rows.map((r) => `
    <div class="tpl-row">
      <select>${CATS.map((c) => `<option value="${c.id}" ${c.id === r.cat ? "selected" : ""}>${c.label}</option>`).join("")}</select>
      <input value="${esc(r.name)}" placeholder="name" />
      <input class="n" value="${r.amount ?? ""}" placeholder="blank" inputmode="decimal" />
      <button class="x" type="button" aria-label="Remove row">${X_ICON.replace("<svg", '<svg width="12" height="12" stroke="#15172e" stroke-width="3" fill="none"')}</button>
    </div>`).join("");
}
function readTpl() {
  return [...document.querySelectorAll(".tpl-row")].map((row) => {
    const [sel, name, n] = row.querySelectorAll("select,input");
    const v = parseAmount(n.value);
    return { cat: sel.value, name: name.value.trim(), amount: Number.isFinite(v) ? v : null };
  }).filter((r) => r.name);
}

async function exportCSV() {
  const all = await S.store.all();
  const rows = [["date", "category", "name", "amount"], ...all.sort((a, b) => (a.date || "").localeCompare(b.date || ""))
    .map((e) => [e.date, CAT[e.cat]?.label || e.cat, e.name, e.amount ?? ""])];
  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" }));
  a.download = `jote-pap-${todayKey()}.csv`;
  a.click();
}

/* =========================================================
   Wiring
   ========================================================= */
function wireUI() {
  $("#cats").addEventListener("click", (e) => { const b = e.target.closest("[data-cat]"); if (b) { selectCat(b.dataset.cat); $("#fName").focus(); } });
  $("#addForm").addEventListener("submit", submitForm);
  $("#fName").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("#fAmt").focus(); } });
  $("#sugg").addEventListener("click", (e) => {
    const b = e.target.closest("[data-name]"); if (!b) return;
    $("#fName").value = b.dataset.name;
    if (b.dataset.amt && !$("#fAmt").value) $("#fAmt").value = b.dataset.amt;
    $("#fAmt").focus(); $("#fAmt").select();
  });
  $("#btnCancelEdit").addEventListener("click", cancelEdit);

  document.addEventListener("click", (e) => {
    const d = e.target.closest("[data-del]");
    if (d) { e.stopPropagation(); return del(d.dataset.del); }
    if (e.target.closest(".fill-inp")) return;
    const it = e.target.closest("[data-edit]");
    if (it) startEdit(it.dataset.edit);
  });
  document.addEventListener("keydown", (e) => {
    if (e.target.matches?.(".fill-inp") && e.key === "Enter") { e.preventDefault(); fill(e.target.dataset.fill, e.target.value); }
    if (e.key === "Escape") { if (S.editing) cancelEdit(); closeSheet(); }
  });
  document.addEventListener("focusout", (e) => { if (e.target.matches?.(".fill-inp") && e.target.value) fill(e.target.dataset.fill, e.target.value); });

  $("#tabs").addEventListener("click", (e) => {
    const t = e.target.closest("[data-tab]"); if (!t) return;
    S.tab = t.dataset.tab; document.body.dataset.tab = S.tab;
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("on", b === t));
    if (S.tab === "insights") renderInsights();
  });

  const go = async (n) => { S.view = addMonths(S.view, n); render(); await S.store.watch(neededMonths()); await ensureSeeded(S.view); };
  $("#prevMonth").addEventListener("click", () => go(-1));
  $("#nextMonth").addEventListener("click", () => go(1));
  $("#monthLabel").addEventListener("click", () => { S.view = monthOf(todayKey()); render(); });

  $("#btnMenu").addEventListener("click", openSheet);
  $("#btnCloseSheet").addEventListener("click", closeSheet);
  $("#sheetBg").addEventListener("click", closeSheet);
  $("#tplRows").addEventListener("click", (e) => { const x = e.target.closest(".x"); if (x) x.closest(".tpl-row").remove(); });
  $("#btnTplAdd").addEventListener("click", () => renderTpl([...readTpl(), { cat: "fixed", name: "", amount: null }]));
  $("#btnTplSave").addEventListener("click", async () => { S.meta.template = readTpl(); await S.store.setMeta({ template: S.meta.template }); toast("Template saved"); });
  $("#btnTplApply").addEventListener("click", async () => {
    S.meta.template = readTpl(); await S.store.setMeta({ template: S.meta.template });
    const n = await ensureSeeded(S.view, true);
    toast(n ? `Added ${n} item${n > 1 ? "s" : ""} to ${monthName(S.view)}` : "Nothing missing");
  });
  $("#btnExport").addEventListener("click", exportCSV);
  $("#btnSignOut").addEventListener("click", async () => {
    localStorage.removeItem("jotepap.mode");
    if (fbAuth) await fbAuth.authM.signOut(fbAuth.auth);
    location.reload();
  });

  let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(renderInsights, 120); });
  $("#btnDayToday").addEventListener("click", () => { S.day = null; renderDay(); });

  // roll over at midnight / when returning to the app
  let lastDay = todayKey();
  const rollover = async () => {
    const t = todayKey();
    if (t !== lastDay) {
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

$("#btnGoogle").addEventListener("click", googleSignIn);
$("#btnLocal").addEventListener("click", startLocal);
boot().catch((e) => { console.error(e); showLogin(); $("#loginNote").textContent = "Could not load sign-in: " + e.message; });

if ("serviceWorker" in navigator && isSecureContext) navigator.serviceWorker.register("sw.js").catch(() => {});
