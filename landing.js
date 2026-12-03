// Landing page demo: a pretend phone that keeps adding entries, then starts over.
// Loaded only when the landing page is shown.
const $ = (s) => document.querySelector(s);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const baht = (n) => "฿" + Math.round(n).toLocaleString("en-US");
const COLORS = { food: "#ff3b3b", shopping: "#1f5bff", other: "#7a3fd8" };
const SCRIPT = [
  { c: "food", n: "coffee", a: 65 },
  { c: "shopping", n: "t-shirt", a: 190 },
  { c: "food", n: "noodles", a: 50 },
  { c: "other", n: "bus card", a: 40 },
];
const DAY = 420, MONTH = 8240;

export function runDemo() {
  const root = $("#landing"), phone = $(".ld-phone"), finger = $("#dmFinger");
  if (!phone || phone.dataset.on) return;
  phone.dataset.on = "1";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const alive = () => !root.hidden;
  let left = DAY, spent = 0, month = MONTH;

  const point = async (el, press = true) => {
    const p = phone.getBoundingClientRect(), r = el.getBoundingClientRect();
    finger.style.opacity = 1;
    finger.style.transform = `translate(${r.left - p.left + r.width / 2 - 15}px, ${r.top - p.top + r.height / 2 - 15}px)`;
    await wait(480);
    if (press) { finger.classList.remove("tap"); void finger.offsetWidth; finger.classList.add("tap"); await wait(220); }
  };
  const type = async (el, text) => {
    el.classList.add("typing"); el.textContent = "";
    for (const ch of text) { el.textContent += ch; await wait(85); }
    await wait(150); el.classList.remove("typing");
  };
  const count = async (el, from, to, fmt = baht) => {
    const steps = 14;
    for (let i = 1; i <= steps; i++) { el.textContent = fmt(from + (to - from) * (i / steps)); await wait(24); }
  };
  const paint = () => {
    $("#dmLeft").textContent = baht(left); $("#dmSpent").textContent = baht(spent); $("#dmMonth").textContent = baht(month);
    $("#dmLeft").style.color = left < 0 ? "#e5242b" : "";
    $("#dmBar").style.width = Math.min(100, (spent / DAY) * 100) + "%";
  };
  const addLi = (e) => {
    const li = document.createElement("li");
    li.innerHTML = `<i style="background:${COLORS[e.c]}"></i><span>${e.n}</span><b>${baht(e.a)}</b>`;
    $("#dmList").prepend(li);
  };

  if (reduce) { SCRIPT.slice(0, 3).forEach((e) => { addLi(e); left -= e.a; spent += e.a; month -= e.a; }); paint(); return; }

  (async function loop() {
    for (;;) {
      if (!alive()) return;
      left = DAY; spent = 0; month = MONTH; paint();
      for (const e of SCRIPT) {
        if (!alive()) return;
        const chip = $(`.dm-cats [data-c="${e.c}"]`);
        await point(chip);
        document.querySelectorAll(".dm-cats span").forEach((s) => s.classList.toggle("on", s === chip));
        await point($("#dmName"), false); await type($("#dmName"), e.n);
        await point($("#dmAmt"), false); await type($("#dmAmt"), String(e.a));
        await point($("#dmAdd"));
        $("#dmAdd").classList.add("press"); await wait(120); $("#dmAdd").classList.remove("press");
        $("#dmName").textContent = ""; $("#dmAmt").textContent = "";
        addLi(e);
        const L = $("#dmLeft");
        L.classList.remove("pop"); void L.offsetWidth; L.classList.add("pop");
        await Promise.all([
          count(L, left, left - e.a), count($("#dmSpent"), spent, spent + e.a), count($("#dmMonth"), month, month - e.a),
        ]);
        left -= e.a; spent += e.a; month -= e.a; paint();
        finger.style.opacity = 0;
        await wait(900);
      }
      await wait(1400);
      $("#dmList").classList.add("out"); await wait(450);
      $("#dmList").innerHTML = ""; $("#dmList").classList.remove("out");
      document.querySelectorAll(".dm-cats span").forEach((s) => s.classList.remove("on"));
      await wait(500);
    }
  })();
}
