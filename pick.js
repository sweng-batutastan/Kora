"use strict";
// Tam ekran model seçme. Sağa sola kaydırılır, üç grafik de aynı noktalardan oluşur ve biri ötekine dönüşür.
// Yazılar ve seçim app.js içinden gelir (KoraModels).
{
const K = window.KoraModels, IDS = Object.keys(K.all), LAST = IDS.length - 1;
// Noktaların rengi: [açık görünüm, koyu görünüm]
const TINT = { saga: [[0.1, 0.42, 0.9], [0.42, 0.7, 1]], odin: [[0.1, 0.1, 0.12], [0.93, 0.94, 1]], ragnarok: [[0.8, 0.25, 0.02], [1, 0.55, 0.24]] };
const root = document.documentElement, body = document.body, get = (id) => document.getElementById(id);
const page = get("pick"), canvas = page.firstElementChild, low = page.querySelector(".low"), use = get("use"), opener = get("model"), night = matchMedia("(prefers-color-scheme: dark)");
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const clampTo = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------- Yazılar ---------- */
const meter = (n) => { const d = make("dd"); d.setAttribute("aria-label", "5 üzerinden " + n); for (let i = 0; i < 5; i++) d.append(make("i", i < n ? "on" : "")); return d; };
const panels = IDS.map((id) => {
  const m = K.all[id], a = make("article"), d = make("dl");
  d.append(make("dt", "", "Hız"), meter(m.speed), make("dt", "", "Düşünme"), meter(m.think));
  a.dataset.model = id; a.append(make("h2", "", m.name), make("p", "", m.text), d);
  page.querySelector(".texts").append(a);
  return a;
});
const marks = IDS.map((id, i) => {
  const b = make("button"); b.type = "button"; b.setAttribute("aria-label", K.all[id].name); b.append(make("i"));
  b.addEventListener("click", () => go(i)); page.querySelector(".marks").append(b);
  return b.firstChild;
});

/* ---------- Noktalar (WebGL) ---------- */
const VS = `attribute vec4 a;uniform vec2 uRes,uC,uLook;uniform vec2 uEdge;uniform float uR,uT,uP,uPx;varying float vA;
const float PI=3.14159265;
// Saga: kıvrılarak akan bir şerit
vec4 saga(){float k=floor(a.x*22.)/21.*2.-1.,x=fract(a.y+uT*(.055+.02*a.z))*3.6-1.8,tw=x*1.5+uT*.55;
 float y=.34*sin(x*2.1-uT*.9)+k*.36*cos(tw),z=k*sin(tw);
 return vec4(x,y-uLook.y*.06*(1.+z),z,(1.-smoothstep(1.1,1.75,abs(x)))*(.62+.38*z));}
// Odin: bakan tek göz
vec4 odin(){float bl=pow(max(0.,sin(uT*.42+1.)),220.),op=1.-bl*.94;
 if(a.x<.5){float s=fract(a.y*7.13)<.5?-1.:1.,n=floor(a.x*2.*7.)/6.,x=(a.z*2.-1.)*(1.3+n*.14),c=1.-pow(abs(x)/(1.3+n*.14),2.);
  return vec4(x,s*(.66*op+n*.2)*pow(c,.86)*(s>0.?.86:1.)+sin(uT*.8+x*3.+n*4.)*.008,.1-n*.5,(1.-n*.82)*(.5+.5*c));}
 float n=floor((a.x-.5)*2.*12.)/11.,r=.2+n*.34,d=mod(n*11.,2.)<1.?1.:-1.,g=a.y*2.*PI+uT*d*(.3-.16*n)+n*.5;
 vec2 q=vec2(cos(g),sin(g))*r*(1.+.012*sin(g*6.+uT*2.))+uLook*vec2(.2,.12);
 float lid=.64*op*pow(max(0.,1.-pow(abs(q.x)/1.3,2.)),.86);
 return vec4(q,.6-n*.5,step(abs(q.y),lid)*(1.-n*.5));}
// Ragnarok: güneşi yutan karanlık
vec4 rag(){if(a.x<.24){float g=a.y*2.*PI+uT*.25,r=.475+.03*a.z*a.z+.005*sin(g*5.-uT*2.);return vec4(cos(g)*r,sin(g)*r,.5,.5+.5*sin(g+2.2));}
 float f=fract(a.z+uT*.05),r=mix(1.75,.56,pow(f,.72)),g=a.y*2.*PI+2.4/r+uT*.42/r;
 vec3 q=vec3(cos(g)*r,0.,sin(g)*r);float ti=.3+uLook.y*.12;
 vec2 s=vec2(q.x,q.z*ti+(a.w-.5)*.05);float an=-.32+uLook.x*.1;s=mat2(cos(an),sin(an),-sin(an),cos(an))*s;
 float hid=q.z<0.?smoothstep(.45,.5,length(s)):1.;
 return vec4(s,q.z*.8,hid*smoothstep(0.,.18,f)*mix(.35,1.,f));}
void main(){float i=min(floor(uP),1.),f=uP-i;
 vec4 p=i<.5?saga():odin(),n=i<.5?odin():rag();
 float q=clamp(f*1.7-a.w*.7,0.,1.);q=q*q*(3.-2.*q);
 vec4 m=mix(p,n,q);float h=sin(q*PI);m.xy+=vec2(sin(a.w*41.+uT),cos(a.z*37.-uT))*h*.2;
 vec2 s=uC+m.xy*uR;gl_Position=vec4(s/uRes*2.-1.,0.,1.);gl_Position.y*=-1.;
 gl_PointSize=uPx*(2.5+m.z*1.1)*(1.+h*.25);vA=clamp(m.w,0.,1.)*smoothstep(uEdge.x,uEdge.y,s.x);}`;
const FS = `precision mediump float;uniform vec3 uCol;uniform float uA;varying float vA;
void main(){float d=length(gl_PointCoord-.5);float s=(1.-smoothstep(.3,.5,d))*vA*uA;gl_FragColor=vec4(uCol*s,s);}`;
const COUNT = 4600, NAMES = ["uRes", "uC", "uLook", "uEdge", "uR", "uT", "uP", "uPx", "uCol", "uA"];
let gl = null, U = {};
function setup() {
  const pr = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(pr, sh); }
  gl.bindAttribLocation(pr, 0, "a"); gl.linkProgram(pr); gl.useProgram(pr);
  U = {}; for (const n of NAMES) U[n] = gl.getUniformLocation(pr, n);
  const d = new Float32Array(COUNT * 4); let seed = 7;
  for (let i = 0; i < d.length; i++) { seed = (seed * 16807) % 2147483647; d[i] = seed / 2147483647; }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.enable(gl.BLEND);
}
canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
canvas.addEventListener("webglcontextrestored", setup);

/* ---------- Kare döngüsü: yalnızca sayfa açıkken çalışır ---------- */
let open = false, at = 1, pos = 1, vel = 0, shown = -1, drag = null, raf = 0, last = 0, T = 20, sharp = 2, slow = 0;
const look = { x: 0, y: 0, tx: 0, ty: 0 };
function frame(now) {
  raf = 0;
  if (page.hidden || document.hidden) { last = 0; return; }
  raf = requestAnimationFrame(frame);
  const gap = last ? now - last : 16, dt = Math.min(gap, 34) / 1000, still = K.still(); last = now;
  // Cihaz zorlanıyorsa çözünürlük kendiliğinden düşer
  slow = gap > 24 && gap < 200 ? slow + 1 : Math.max(0, slow - 0.5);
  if (slow > 12 && sharp > 1) { sharp = Math.max(1, sharp - 0.5); slow = 0; }
  if (!still) T += dt;
  if (!drag) {
    if (still) { pos = at; vel = 0; }
    else for (let i = 0; i < 4; i++) { vel += ((190 * (at - pos) - 25 * vel) * dt) / 4; pos += (vel * dt) / 4; }
  }
  const G = window.KoraGlass;
  if (G?.hasGyro()) { const l = G.lean(); look.tx = l.tx; look.ty = l.ty; }
  const ease = 1 - Math.pow(0.93, dt * 60);
  look.x += (look.tx - look.x) * ease; look.y += (look.ty - look.y) * ease;
  const W = innerWidth, H = innerHeight, p = clampTo(pos, 0, LAST), over = pos - p, wide = W >= 900 && W >= H, flat = !wide && H <= 480 && W >= 600, beside = wide || flat;
  panels.forEach((a, i) => { const d = i - pos, near = Math.abs(d); a.style.opacity = Math.max(0, 1 - near * 1.6); a.style.transform = `translateX(${d * (beside ? 180 : W * 0.55)}px)`; a.style.visibility = near < 0.63 ? "" : "hidden"; });
  marks.forEach((m, i) => { const k = Math.max(0, 1 - Math.abs(i - p)); m.style.width = 8 + k * 12 + "px"; m.style.opacity = 0.28 + k * 0.72; });
  if (Math.round(p) !== shown) { if (shown >= 0) K.tap(); shown = Math.round(p); label(); }
  if (!gl || gl.isContextLost()) return;
  const q = Math.min(devicePixelRatio || 1, sharp, Math.max(1, Math.sqrt(2.6e6 / (W * H)))), w = Math.round(W * q), h = Math.round(H * q);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  const t = root.dataset.theme, dark = t ? t === "dark" : night.matches, room = H - low.offsetHeight;
  const i = Math.min(LAST - 1, Math.floor(p)), f = p - i, A = TINT[IDS[i]][+dark], B = TINT[IDS[i + 1]][+dark];
  const R = beside ? Math.min(W * 0.27, H * 0.42) : Math.min(W * 0.44, room * 0.52), cx = beside ? W * 0.7 : W / 2, cy = beside ? H * 0.5 : Math.max(R * 0.8, room * 0.53);
  gl.blendFunc(gl.ONE, dark ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
  gl.uniform2f(U.uRes, W, H); gl.uniform2f(U.uC, cx - over * W * 0.25, cy); gl.uniform2f(U.uLook, look.x, look.y);
  // Yatay ekranda yazıların üstüne gelen noktalar söner
  gl.uniform2f(U.uEdge, wide ? W * 0.06 + 330 : flat ? W * 0.4 : -2000, wide ? W * 0.06 + 560 : flat ? W * 0.56 : -1000);
  gl.uniform1f(U.uR, R); gl.uniform1f(U.uT, T); gl.uniform1f(U.uP, p); gl.uniform1f(U.uPx, q * clampTo(R / 190, 1, 1.35));
  gl.uniform3f(U.uCol, ...A.map((v, k) => v + (B[k] - v) * f)); gl.uniform1f(U.uA, dark ? 0.8 : 0.85);
  gl.drawArrays(gl.POINTS, 0, COUNT);
}
const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };
document.addEventListener("visibilitychange", wake);
function label() {
  const now = IDS[shown] === K.get();
  use.classList.toggle("now", now); use.textContent = now ? "Seçili" : K.all[IDS[shown]].use;
  if (now) use.insertAdjacentHTML("afterbegin", '<svg class="i" aria-hidden="true"><use href="#i-ok"/></svg>');
  panels.forEach((a, i) => a.setAttribute("aria-hidden", String(i !== shown)));
}
const go = (i) => { at = clampTo(i, 0, LAST); };

/* ---------- Kaydırma ---------- */
page.addEventListener("pointerdown", (e) => {
  if (e.button || drag || e.target.closest("button")) return;
  drag = { id: e.pointerId, x: e.clientX, p: pos, lx: e.clientX, t: e.timeStamp, v: 0 };
  try { page.setPointerCapture(e.pointerId); } catch { /* parmak çoktan kalktı */ }
});
page.addEventListener("pointermove", (e) => {
  look.tx = (e.clientX / innerWidth) * 2 - 1; look.ty = (e.clientY / innerHeight) * 2 - 1;
  if (!drag || e.pointerId !== drag.id) return;
  const span = Math.min(innerWidth * 0.8, 520); let n = drag.p - (e.clientX - drag.x) / span;
  if (n < 0) n *= 0.3; if (n > LAST) n = LAST + (n - LAST) * 0.3; // uçlarda lastik gibi direnir
  pos = n;
  drag.v = 0.6 * drag.v + 0.4 * (((drag.lx - e.clientX) / span / Math.max(1, e.timeStamp - drag.t)) * 1000); drag.lx = e.clientX; drag.t = e.timeStamp;
});
const drop = (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const v = e.timeStamp - drag.t > 90 ? 0 : drag.v, from = Math.round(drag.p);
  vel = v; drag = null;
  go(Math.abs(v) > 0.7 ? clampTo(v > 0 ? Math.floor(pos) + 1 : Math.ceil(pos) - 1, from - 1, from + 1) : Math.round(pos));
  if (e.pointerType !== "mouse") look.tx = look.ty = 0;
};
page.addEventListener("pointerup", drop); page.addEventListener("pointercancel", drop);
let wheel = 0;
page.addEventListener("wheel", (e) => {
  const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
  if (Math.abs(d) < 12 || Date.now() - wheel < 520) return;
  wheel = Date.now(); go(at + Math.sign(d));
}, { passive: true });
page.addEventListener("keydown", (e) => {
  if (e.key === "ArrowRight") go(at + 1); else if (e.key === "ArrowLeft") go(at - 1);
  else if (e.key === "Tab") { // odak bu sayfada kalsın
    const all = page.querySelectorAll("button"), end = e.shiftKey ? all[0] : all[all.length - 1];
    if (document.activeElement === end) { e.preventDefault(); (e.shiftKey ? all[all.length - 1] : all[0]).focus(); }
  }
});

/* ---------- Açılış ve kapanış: düğme büyüyüp ekran olur, seçince düğmeye döner ---------- */
const FULL = "inset(0px 0px 0px 0px round 0px)";
let anim = null, spot = "";
function show() {
  if (open) return;
  if (!gl) { gl = canvas.getContext("webgl", { alpha: true, antialias: false, depth: false, stencil: false }); if (gl) setup(); }
  const r = opener.getBoundingClientRect();
  spot = `inset(${Math.max(0, r.top)}px ${Math.max(0, innerWidth - r.right)}px ${Math.max(0, innerHeight - r.bottom)}px ${Math.max(0, r.left)}px round 20px)`;
  open = true; at = pos = Math.max(0, IDS.indexOf(K.get())); vel = 0; shown = -1; drag = null; look.tx = look.ty = 0;
  page.hidden = false; body.classList.add("picking"); wake();
  anim?.cancel();
  anim = page.animate([{ clipPath: spot, opacity: 0.4 }, { opacity: 1, offset: 0.2 }, { clipPath: FULL, opacity: 1 }], { duration: K.still() ? 1 : 560, easing: "cubic-bezier(.3,.9,.2,1)" });
  anim.onfinish = () => { if (open) body.classList.add("picked"); };
  use.focus({ preventScroll: true });
}
// Ekran açıkken cihaz döndüyse düğmenin yeri de değişmiştir
addEventListener("resize", () => { if (open) spot = ""; });
function hide() {
  if (!open) return false;
  open = false; body.classList.remove("picking", "picked"); window.KoraGlass?.kick(600);
  anim?.cancel();
  anim = page.animate([{ clipPath: FULL, opacity: 1 }, { opacity: 1, offset: spot ? 0.75 : 0 }, { clipPath: spot || FULL, opacity: 0 }], { duration: K.still() ? 1 : 420, easing: "cubic-bezier(.4,0,.1,1)", fill: "forwards" });
  anim.onfinish = () => { if (open) return; page.hidden = true; anim.cancel(); opener.focus({ preventScroll: true }); };
  return true;
}
get("pick-close").addEventListener("click", hide);
use.addEventListener("click", () => { K.set(IDS[shown]); label(); setTimeout(hide, K.still() ? 0 : 160); });
window.KoraPick = { show, hide };
}
