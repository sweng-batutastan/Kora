"use strict";
// Menüden bir bölüme giderken noktalar büyüyüp ekranı o bölümün rengiyle kaplar, sonra küçülüp bölümü açar.
// Bir de tanıtım videosu: yalnızca ekrandayken oynar.
{
const calm = matchMedia("(prefers-reduced-motion:reduce)"), clamp = (v) => Math.max(0, Math.min(1, v));
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
let busy = false;

// 0'dan 1'e: kaplar. 1'den 2'ye: açar. Dalga (cx, cy) noktasından yayılır.
function paint(g, W, H, gap, f, cx, cy, color) {
  const far = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)), opening = f > 1, t = opening ? f - 1 : f;
  g.clearRect(0, 0, W, H); g.fillStyle = color; g.beginPath();
  for (let y = gap / 2; y < H + gap; y += gap) for (let x = gap / 2; x < W + gap; x += gap) {
    const k = ease(clamp(t * 1.8 - (Math.hypot(x - cx, y - cy) / far) * 0.8)), r = gap * 0.74 * (opening ? 1 - k : k);
    if (r > 0.3) { g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); }
  }
  g.fill();
}
const run = (ms, step) => new Promise((done) => { let t0 = 0; const tick = (now) => { t0 = t0 || now; const f = Math.min(1, (now - t0) / ms); step(f); if (f < 1) requestAnimationFrame(tick); else done(); }; requestAnimationFrame(tick); });

async function travel(to, hash, x, y) {
  busy = true;
  const W = innerWidth, H = innerHeight, q = Math.min(1.5, devicePixelRatio || 1), c = document.createElement("canvas"), g = c.getContext("2d"), gap = Math.max(30, Math.round(Math.min(W, H) / 14));
  const own = getComputedStyle(to).backgroundColor, page = getComputedStyle(document.body).backgroundColor;
  // Zeminle aynı renkteki bölüme giderken geçiş görünsün diye siyah kullanılır
  const color = own === "rgba(0, 0, 0, 0)" || own === page ? "#0a0a0a" : own;
  c.className = "wipe"; c.width = W * q; c.height = H * q; g.scale(q, q); document.body.append(c);
  try {
    await run(520, (f) => paint(g, W, H, gap, f, x, y, color));
    to.scrollIntoView({ behavior: "instant", block: "start" });
    if (location.hash !== hash) history.pushState(null, "", hash);
    to.tabIndex = -1; to.focus({ preventScroll: true });
    if (to.id === "tanitim") film.restart();
    await new Promise((r) => setTimeout(r, 60));
    const head = to.querySelector("h1, h2");
    if (head && head.animate) head.animate([{ transform: "translateY(48px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 900, delay: 120, easing: "cubic-bezier(.16,1,.3,1)", fill: "backwards" });
    await run(640, (f) => paint(g, W, H, gap, 1 + f, W / 2, H * 0.4, color));
  } finally { c.remove(); busy = false; }
}
for (const a of document.querySelectorAll('a[href^="#"]')) a.addEventListener("click", (e) => {
  const hash = a.getAttribute("href"), to = document.getElementById(hash.slice(1));
  if (!to || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if (calm.matches) { if (to.id === "tanitim") film.restart(); return; }
  e.preventDefault();
  if (busy || (to.id === "basla" && scrollY < 4)) return;
  const r = a.getBoundingClientRect(); travel(to, hash, r.left + r.width / 2, r.top + r.height / 2);
});

// Tanıtım videosu: dar ve dik ekranda dikey sürümü gelir, yaklaşmadan indirilmez
const film = (() => {
  const box = document.getElementById("tanitim"), v = box.querySelector("video"), b = box.querySelector("button"), tall = matchMedia("(max-width:700px) and (orientation:portrait)");
  let seen = false, stopped = calm.matches, name = "";
  const label = () => { b.setAttribute("aria-label", v.paused ? "Videoyu oynat" : "Videoyu durdur"); b.classList.toggle("paused", v.paused); };
  const still = () => { v.poster = name + ".jpg"; };
  const play = () => { const p = v.play(); if (p) p.catch((e) => { if (e.name === "NotAllowedError") { stopped = true; still(); label(); } }); };
  const load = () => { const n = tall.matches ? "tanitim-dikey" : "tanitim"; if (n === name) return; const at = name ? v.currentTime : 0; name = n; if (stopped) still(); v.src = n + ".mp4"; if (at) v.addEventListener("loadedmetadata", () => { v.currentTime = at; }, { once: true }); if (seen && !stopped) play(); };
  v.muted = true; v.addEventListener("play", label); v.addEventListener("pause", label); label();
  new IntersectionObserver((e, o) => { if (e[e.length - 1].isIntersecting) { load(); o.disconnect(); } }, { rootMargin: "800px" }).observe(box);
  new IntersectionObserver((e) => { seen = e[e.length - 1].isIntersecting; if (!name) return; if (seen && !stopped) play(); else v.pause(); }, { threshold: 0.2 }).observe(box);
  tall.addEventListener("change", () => { if (name) load(); });
  b.addEventListener("click", () => { stopped = !v.paused; if (stopped) v.pause(); else { load(); play(); } });
  return { restart() { load(); stopped = false; try { v.currentTime = 0; } catch { /* henüz yüklenmedi */ } play(); } };
})();
}
