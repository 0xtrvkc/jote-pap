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

/* ---------- Insights ---------- */
function renderInsights() {
  const m = S.view;
  const st = monthStats(m);
  const kpis = [
    ["Income", st.income, CAT.income.chip],
    ["Fixed", st.fixed, CAT.fixed.chip],
    ["Spent", st.spend, CAT.food.chip],
    ["Saved", st.saving, CAT.saving.chip],
    ["Left", st.left, "#ffffff"],
  ];
  $("#kpis").innerHTML = kpis.map(([k, v, c]) =>
    `<div class="kpi"><div class="k"><i style="background:${c}"></i>${k}</div><div class="v">${fmt(v, { dec: 0 })}</div></div>`).join("");

  // daily series
  const dim = st.dim;
  const daily = Array.from({ length: dim }, () => 0);
  st.list.forEach((e) => { if (SPEND.has(e.cat)) daily[Number(e.date.slice(8)) - 1] += amt(e); });
  const plan = st.pool > 0 ? st.pool / dim : 0;
  const isNow = m === monthOf(todayKey());
  const lastDay = isNow ? Number(todayKey().slice(8)) : m < monthOf(todayKey()) ? dim : 0;

  drawDaily($("#chDaily"), daily, plan, m);
  drawCum($("#chCum"), daily, st.pool, lastDay, m);
  drawCats(st);
  drawTop(st.list);
  drawMonths(m);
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

function drawDaily(el, daily, plan, m) {
  const w = Math.max(280, el.clientWidth || 600), h = 200;
  const pad = { t: 12, r: 8, b: 22, l: 44 };
  const max = niceMax(Math.max(plan * 1.15, ...daily));
  const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
  const bw = iw / daily.length;
  const bar = Math.max(2, Math.min(18, bw - 2));
  const y = (v) => pad.t + ih - (v / max) * ih;
  let s = yGrid(w, h, pad, max);
  const items = [];
  daily.forEach((v, i) => {
    const x = pad.l + i * bw + (bw - bar) / 2;
    const over = plan > 0 && v > plan;
    if (v > 0) {
      const top = y(v), hh = pad.t + ih - top, r = Math.min(4, bar / 2, hh);
      s += `<path d="M${x},${pad.t + ih} V${top + r} Q${x},${top} ${x + r},${top} H${x + bar - r} Q${x + bar},${top} ${x + bar},${top + r} V${pad.t + ih} Z" fill="${over ? "#e5242b" : "#1f5bff"}"/>`;
    }
    const day = i + 1;
    if (day === 1 || day % 5 === 0) s += `<text class="ax" x="${pad.l + i * bw + bw / 2}" y="${h - 6}" text-anchor="middle">${day}</text>`;
    s += `<rect class="hit" data-i="${i}" x="${pad.l + i * bw}" y="${pad.t}" width="${bw}" height="${ih}"/>`;
    items.push({ html: `${fmtDate(`${m}-${pad2(day)}`)}<br><b>${fmt(v)}</b>${plan ? (over ? " · over" : " · within") + " budget" : ""}`, y: y(Math.max(v, 0)) });
  });
  if (plan > 0) s += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${y(plan)}" y2="${y(plan)}" stroke="#15172e" stroke-width="2"/>`;
  s += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${pad.t + ih}" y2="${pad.t + ih}" stroke="#15172e" stroke-width="1.5"/>`;
  el.innerHTML = svgEl(w, h, s);
  attachTip(el, items);
}
const pad2 = pad;

function drawCum(el, daily, pool, lastDay, m) {
  const w = Math.max(260, el.clientWidth || 400), h = 190;
  const pad = { t: 12, r: 10, b: 22, l: 46 };
  const dim = daily.length;
  const cum = []; daily.reduce((a, v, i) => (cum[i] = a + v), 0);
  const max = niceMax(Math.max(pool, cum[dim - 1] || 0));
  const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
  const x = (i) => pad.l + (i / (dim - 1)) * iw;
  const y = (v) => pad.t + ih - (v / max) * ih;
  let s = yGrid(w, h, pad, max);
  if (pool > 0) s += `<line x1="${x(0)}" y1="${y(pool / dim)}" x2="${x(dim - 1)}" y2="${y(pool)}" stroke="#15172e" stroke-width="2" stroke-dasharray="5 4"/>`;
  if (lastDay > 0) {
    const pts = cum.slice(0, lastDay).map((v, i) => `${x(i)},${y(v)}`).join(" ");
    s += `<polyline points="${pts}" fill="none" stroke="#e5242b" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
    const lx = x(lastDay - 1), ly = y(cum[lastDay - 1]);
    s += `<circle cx="${lx}" cy="${ly}" r="5" fill="#e5242b" stroke="#fff" stroke-width="2"/>`;
  }
  s += `<line class="xh" x1="0" x2="0" y1="${pad.t}" y2="${pad.t + ih}" stroke="#15172e" stroke-width="1" opacity="0"/>`;
  [1, 10, 20, dim].forEach((d) => (s += `<text class="ax" x="${x(d - 1)}" y="${h - 6}" text-anchor="middle">${d}</text>`));
  const items = [];
  const step = iw / (dim - 1);
  for (let i = 0; i < dim; i++) {
    s += `<rect class="hit" data-i="${i}" x="${x(i) - step / 2}" y="${pad.t}" width="${step}" height="${ih}"/>`;
    const planV = (pool / dim) * (i + 1);
    items.push({
      html: `${fmtDate(`${m}-${pad2(i + 1)}`)}<br>spent <b>${i < lastDay ? fmt(cum[i], { dec: 0 }) : "—"}</b> · plan ${fmt(planV, { dec: 0 })}`,
      y: y(i < lastDay ? cum[i] : planV),
      onShow: () => { const l = el.querySelector(".xh"); l.setAttribute("x1", x(i)); l.setAttribute("x2", x(i)); l.setAttribute("opacity", ".35"); },
    });
  }
  items.onHide = () => el.querySelector(".xh")?.setAttribute("opacity", "0");
  el.innerHTML = svgEl(w, h, s);
  attachTip(el, items);
}

function drawCats(st) {
  const rows = ["food", "shopping", "other", "fixed", "saving"].map((id) => ({ c: CAT[id], v: sumBy(st.list, (e) => e.cat === id) }));
  const total = rows.reduce((a, r) => a + r.v, 0);
  const max = Math.max(1, ...rows.map((r) => r.v));
  $("#chCats").innerHTML = rows.map((r) => `
    <div class="catbar">
      <span class="lbl"><i style="background:${r.c.color}"></i>${r.c.label}</span>
      <span class="trk"><span class="fil" style="width:${Math.max(0, r.v / max) * 100}%;background:${r.c.color}"></span></span>
      <span class="val">${fmt(r.v, { dec: 0 })}<small>${total ? Math.round((r.v / total) * 100) : 0}%</small></span>
    </div>`).join("") + (st.income ? `<p class="muted small">Income this month ${fmt(st.income, { dec: 0 })}</p>` : "");
}

function drawTop(list) {
  const g = new Map();
  list.filter((e) => SPEND.has(e.cat) && amt(e) > 0).forEach((e) => {
    const k = (e.name || CAT[e.cat].label).trim().toLowerCase();
    const t = g.get(k) || { name: (e.name || CAT[e.cat].label).trim(), v: 0, n: 0 };
    t.v += amt(e); t.n++; g.set(k, t);
  });
  const top = [...g.values()].sort((a, b) => b.v - a.v).slice(0, 8);
  $("#topItems").innerHTML = top.length
    ? top.map((t) => `<li><span>${esc(t.name)} <small>×${t.n}</small></span><b>${fmt(t.v, { dec: 0 })}</b></li>`).join("")
    : `<p class="empty">No spending yet.</p>`;
}

function drawMonths(m) {
  const el = $("#chMonths");
  const months = Array.from({ length: 6 }, (_, i) => addMonths(m, i - 5));
  const vals = months.map((mm) => monthStats(mm));
  const w = Math.max(260, el.clientWidth || 400), h = 190;
  const pad = { t: 12, r: 8, b: 22, l: 46 };
  const max = niceMax(Math.max(...vals.map((v) => v.spend)));
  const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
  const bw = iw / 6, bar = Math.min(36, bw - 12);
  let s = yGrid(w, h, pad, max);
  const items = [];
  vals.forEach((v, i) => {
    const x = pad.l + i * bw + (bw - bar) / 2;
    const hh = (v.spend / max) * ih, top = pad.t + ih - hh, r = Math.min(4, hh);
    if (v.spend > 0) s += `<path d="M${x},${pad.t + ih} V${top + r} Q${x},${top} ${x + r},${top} H${x + bar - r} Q${x + bar},${top} ${x + bar},${top + r} V${pad.t + ih} Z" fill="${months[i] === m ? "#1f5bff" : "#9db4ff"}"/>`;
    s += `<text class="ax" x="${pad.l + i * bw + bw / 2}" y="${h - 6}" text-anchor="middle">${monthName(months[i], true)}</text>`;
    s += `<rect class="hit" data-i="${i}" x="${pad.l + i * bw}" y="${pad.t}" width="${bw}" height="${ih}"/>`;
    items.push({ html: `${monthName(months[i])}<br>spent <b>${fmt(v.spend, { dec: 0 })}</b> · fixed ${fmt(v.fixed, { dec: 0 })}`, y: top });
  });
  s += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${pad.t + ih}" y2="${pad.t + ih}" stroke="#15172e" stroke-width="1.5"/>`;
  el.innerHTML = svgEl(w, h, s);
  attachTip(el, items);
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
  // roll over at midnight / when returning to the app
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState !== "visible") return;
    await S.store.watch(neededMonths());
    await ensureSeeded(monthOf(todayKey()));
    if (!$("#fAmt").value) $("#fDate").value = todayKey();
    render();
  });
}

$("#btnGoogle").addEventListener("click", googleSignIn);
$("#btnLocal").addEventListener("click", startLocal);
boot().catch((e) => { console.error(e); showLogin(); $("#loginNote").textContent = "Could not load sign-in: " + e.message; });

if ("serviceWorker" in navigator && isSecureContext) navigator.serviceWorker.register("sw.js").catch(() => {});
