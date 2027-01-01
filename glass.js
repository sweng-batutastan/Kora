"use strict";
// Noktalı arka plan ve "liquid glass" (sıvı cam).
//
// Ana cam altta yazı çubuğudur, ayarlarda panele dönüşür.
// Arka plan ve cam aynı tuvale çizilir. Cam yalnızca kendi alanını boyar, bu yüzden hafiftir.
{
const root = document.documentElement, body = document.body;
const DEPTH = 14;  // camın kenardaki kalınlığı (piksel), artınca daha çok büker
const GLASS = 1.5; // kırma katsayısı, gerçek cam 1,5'tir
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const darkQuery = matchMedia("(prefers-color-scheme: dark)");

/* ---------- Çizim (WebGL) ---------- */
const HEAD = `precision highp float;
uniform vec2 uView,uTilt,uPtr,uLean;
uniform float uDpr,uAct,uDark,uDim;
uniform vec3 uBg;
// Nokta deseni. İki katman farklı hızda kayar, derinlik hissi verir.
// Nokta, eğimle birlikte yatan küçük bir çubuktur: düz tutunca yuvarlak görünür, ucu tabanından parlaktır.
float pin(vec2 c,vec2 l,float r){
  float t=clamp(dot(c,l)/(dot(l,l)+.0001),0.,1.);
  return (1.-smoothstep(r-.6,r+.6,length(c-l*t)))*mix(1.,.3+.7*t,min(1.,length(l)*.4));
}
float dots(vec2 p){
  // Jiroskop: zemin cihazın eğildiği yöne yatar, o taraf yakınlaşıp büyür
  float side=dot((p-uView*.5)/uView.y,uLean), grow=1.+side*.28;
  p=uView*.5+(p-uView*.5)/grow;
  vec2 d=p-uPtr;
  float f=exp(-dot(d,d)/33000.)*uAct;
  p-=d/(length(d)+1.)*f*9.;             // noktalar imleçten kaçar, 9 = ne kadar yükseldikleri
  vec2 a=(fract((p+uTilt*16.-uLean*38.)/25.)-.5)*25.;
  vec2 b=(fract((p+uTilt*38.-uLean*92.+vec2(9.,14.))/41.)-.5)*41.;
  float ra=1.25+f*.65, rb=.95+f*.35;
  float one=pin(a,uLean*8.,ra*grow);
  float two=pin(b,uLean*5.,rb*grow);
  return min(1.,max(one,two*.6)*(mix(.9,.26,uDark)*(1.+side*.9)+length(uLean)*.12*uDark+f*.42)*uDim);
}
vec2 place(){return vec2(gl_FragCoord.x,uView.y*uDpr-gl_FragCoord.y)/uDpr;}
`;
const GROUND = HEAD + "void main(){gl_FragColor=vec4(mix(uBg,vec3(1.),dots(place())),1.);}";
const PANE = HEAD + `uniform vec4 uBox;
uniform float uRad,uBev,uClear,uFade;
void main(){
  vec2 p=place(), c=p-uBox.xy-uBox.zw*.5, q=abs(c)-uBox.zw*.5+uRad;
  float sd=length(max(q,0.))+min(max(q.x,q.y),0.)-uRad;
  if(sd>.6)discard;
  vec2 n=(q.x>0.&&q.y>0.?normalize(q):(q.x>q.y?vec2(1.,0.):vec2(0.,1.)))*sign(c);
  // Gerçek camdaki gibi: yüzeyin eğimi bulunur, ışık Snell yasasıyla kırılır
  float e=clamp(1.+sd/uBev,0.,.995), q4=1.-e*e*e*e, th=atan(e*e*e/pow(q4,.75));
  float k=tan(th-asin(sin(th)/${GLASS.toFixed(2)}))*(uBev*pow(q4,.25)+${DEPTH}.);

  // Kenar ışığı: ışığa bakan köşe parlar, karşı köşe hafifçe yansıtır, imleç yaklaşınca kenar aydınlanır
  vec2 L=normalize(vec2(-.55,-.85)+uTilt*1.1), m=normalize(mix(n,normalize(c/uBox.zw+.0001),.68)), w=p-uPtr;
  float key=pow(max(dot(m,L),0.),3.), back=pow(max(-dot(m,L),0.),4.)*.6, near=exp(-dot(w,w)/15000.)*uAct;
  float lit=min(1.,.09+key+back+near*.75), line=exp(-pow((sd+.75)/.62,2.));
  float shine=clamp(line*lit+exp(min(sd,0.)/5.5)*(key*.3+back*.2+near*.24),0.,1.);
  float shade=line*(1.-lit)*(1.-uDark)*.3;

  // Geçirgenlik ayarı: ortanın altında cam dolgunlaşır, üstünde renk katmanı incelir
  float solid=max(0.,1.-uClear*2.), thin=max(0.,uClear*2.-1.);
  float amount=mix(.42,.17,uDark)*(1.-thin*.8);
  vec2 g=p-c*.05, o=-n*k;
  vec3 dt=vec3(dots(g+o*.975),dots(g+o),dots(g+o*1.025))*(1.-solid);
  vec3 under=mix(uBg,vec3(1.),dt);
  vec3 col=mix(under,mix(vec3(1.),vec3(.62,.64,.7),uDark),amount*.8);
  col=mix(col,vec3(1.),dt*.35*(1.-uDark*.6));
  col=mix(mix(col,vec3(.42,.47,.58),shade),vec3(1.),shine*.95);
  float a=(1.-smoothstep(-.6,.4,sd))*uFade;
  gl_FragColor=vec4(col*a,a);
}`;

const canvas = document.getElementById("bg");
const gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
let ground, pane;
function program(src, names) {
  const pr = gl.createProgram();
  for (const [type, s] of [[gl.VERTEX_SHADER, "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}"], [gl.FRAGMENT_SHADER, src]]) {
    const sh = gl.createShader(type); gl.shaderSource(sh, s); gl.compileShader(sh); gl.attachShader(pr, sh);
  }
  gl.bindAttribLocation(pr, 0, "a"); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
  const u = { pr };
  for (const n of names) u[n] = gl.getUniformLocation(pr, n);
  return u;
}
function setup() {
  const common = ["uView", "uTilt", "uLean", "uPtr", "uDpr", "uAct", "uDark", "uDim", "uBg"];
  ground = program(GROUND, common);
  pane = program(PANE, [...common, "uBox", "uRad", "uBev", "uClear", "uFade"]);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  return !!(ground && pane);
}
const on = !!gl && setup();
if (!on) root.classList.add("no-gl"); // çok eski cihazlarda düz görünüm
canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
canvas.addEventListener("webglcontextrestored", () => { setup(); kick(); });

/* ---------- Hareketin durumu: şimdiki değer, hedefe yumuşakça yaklaşır ---------- */
let dpr = 1, sharp = 2, dark = false, clear = 0.5, until = 0, raf = 0, last = 0;
const ptr = { x: -999, y: -999, tx: -999, ty: -999 }, tilt = { x: 0, y: 0, tx: 0, ty: 0 }; // imleç ve eğim
const lean = { x: 0, y: 0, tx: 0, ty: 0 }; // jiroskopla yatış, farede hep sıfır
const act = { v: 0, t: 0 }, dim = { v: 1, t: 1 }; // imleç etkisi, noktaların parlaklığı

function shared(u, soft) {
  gl.useProgram(u.pr);
  gl.uniform2f(u.uView, innerWidth, canvas.height / dpr); gl.uniform2f(u.uTilt, tilt.x, tilt.y); gl.uniform2f(u.uPtr, ptr.x, ptr.y); gl.uniform2f(u.uLean, lean.x, lean.y);
  gl.uniform1f(u.uDpr, dpr); gl.uniform1f(u.uAct, act.v); gl.uniform1f(u.uDark, dark ? 1 : 0); gl.uniform1f(u.uDim, dim.v * soft);
  gl.uniform3fv(u.uBg, dark ? [0, 0, 0] : [0.875, 0.875, 0.878]);
}

/* ---------- Ana cam ---------- */
// Boyu ya da yeri değişince eski hâlinden yenisine yaylanarak akar.
const off = [0, 0, 0, 0, 0], vel = [0, 0, 0, 0, 0]; // sol, üst, en, boy, köşe farkı
let seen = null, seenEl = null, fresh = true;
function glassBox(dt) {
  const el = document.querySelector(body.classList.contains("set") ? "#settings" : ".box"), r = el.getBoundingClientRect();
  const now = [r.left, r.top, r.width, r.height, Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, r.height / 2)];
  if (seen && !fresh && !reduce.matches && (el !== seenEl || Math.abs(now[2] - seen[2]) > 1 || Math.abs(now[3] - seen[3]) > 1)) for (let i = 0; i < 5; i++) off[i] += seen[i] - now[i];
  if (fresh || reduce.matches) off.fill(0), vel.fill(0);
  seen = now; seenEl = el; fresh = false;
  let moving = false;
  for (let i = 0; i < 5; i++) {
    for (let s = 0; s < 4; s++) { vel[i] += (-(i === 2 ? 210 : 260) * off[i] - 23 * vel[i]) * (dt / 4); off[i] += vel[i] * (dt / 4); }
    if (Math.abs(off[i]) > 0.2 || Math.abs(vel[i]) > 4) moving = true; else off[i] = vel[i] = 0;
  }
  return [now.map((v, i) => v + off[i]), moving];
}

function draw(box, fade) {
  gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
  gl.viewport(0, 0, canvas.width, canvas.height);
  shared(ground, 1); gl.drawArrays(gl.TRIANGLES, 0, 3);
  drop(box, fade, body.classList.contains("set") ? 0.25 : 0.75, dim.v);
}
function drop(box, fade, soft, light) {
  let [x, y, w, h, rad] = box;
  if (w < 4 || h < 4 || fade < 0.01) return;
  rad = Math.max(0, Math.min(rad, w / 2, h / 2));
  gl.enable(gl.BLEND); gl.enable(gl.SCISSOR_TEST);
  gl.scissor(Math.floor((x - 1) * dpr), Math.floor(canvas.height - (y + h + 1) * dpr), Math.ceil((w + 2) * dpr), Math.ceil((h + 2) * dpr));
  shared(pane, clear < 0.5 ? soft : soft + (1 - soft) * (clear - 0.5));
  gl.uniform1f(pane.uDim, light * (clear < 0.5 ? soft : soft + (1 - soft) * (clear - 0.5)));
  gl.uniform4f(pane.uBox, x, y, w, h); gl.uniform1f(pane.uRad, rad); gl.uniform1f(pane.uBev, Math.min(h > 120 ? 28 : 20, h / 2));
  gl.uniform1f(pane.uClear, clear); gl.uniform1f(pane.uFade, fade);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

/* ---------- Kare döngüsü ---------- */
let slow = 0;
function frame(now) {
  raf = 0;
  if (document.hidden || body.classList.contains("picked")) { last = 0; return; } // model ekranı üstünü tamamen kapatıyorsa çizme
  const gap = last ? now - last : 16, dt = Math.min(gap, 34) / 1000;
  last = now;
  // Telefon zorlanıyorsa çözünürlük kendiliğinden düşer
  slow = gap > 24 && gap < 200 ? slow + 1 : Math.max(0, slow - 0.5);
  if (slow > 12 && sharp > 1) { sharp = Math.max(1, sharp - 0.5); slow = 0; size(); }
  let rest = 0;
  const ease = (o, k, tk, s) => { const d = o[tk] - o[k]; o[k] += d * (1 - Math.pow(1 - s, dt * 60)); rest = Math.max(rest, Math.abs(d)); };
  ease(tilt, "x", "tx", 0.09); ease(tilt, "y", "ty", 0.09); ease(lean, "x", "tx", 0.14); ease(lean, "y", "ty", 0.14); ease(act, "v", "t", 0.08);
  dim.t = body.classList.contains("home") || body.classList.contains("set") ? 1 : 0.3; ease(dim, "v", "t", 0.08);
  const far = rest; rest = 0;
  ease(ptr, "x", "tx", 0.16); ease(ptr, "y", "ty", 0.16);
  const menu = window.koraMenu?.(dt) || { p: 0, moving: false }; // menünün yayı app.js içinde
  let moving = false;
  if (on) { const [box, m] = glassBox(dt); moving = m; draw(box, 1 - menu.p * 0.65); }
  if (far > 0.002 || (rest > 0.3 && act.v > 0.01) || moving || menu.moving || now < until) raf = requestAnimationFrame(frame);
  else last = 0;
}
// Çizimi uyandırır. Hiçbir şey kıpırdamıyorsa çizim durur, pil harcamaz.
function kick(ms = 0) {
  until = Math.max(until, performance.now() + ms);
  if (!raf) raf = requestAnimationFrame(frame);
}
function size() {
  // Büyük tablet ekranında çizilecek nokta sayısı sınırlanır, yoksa pil boşa gider
  dpr = Math.min(devicePixelRatio || 1, sharp, Math.max(1, Math.sqrt(2.6e6 / (innerWidth * innerHeight))));
  const W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
}
function measure() {
  size();
  const t = root.dataset.theme;
  dark = t ? t === "dark" : darkQuery.matches;
  kick(60);
}
addEventListener("resize", () => { fresh = true; measure(); });
darkQuery.addEventListener("change", measure);
document.addEventListener("visibilitychange", () => kick());
const ro = new ResizeObserver(() => kick());
for (const e of document.querySelectorAll(".box, #main > *")) ro.observe(e); // yerleşim kayarsa cam da kaysın

/* ---------- Bilgisayar: fare. Telefon: jiroskop (yoksa parmak) ---------- */
let enabled = !reduce.matches, gyro = false;
const clamp = (v) => Math.max(-1, Math.min(1, v));
addEventListener("pointermove", (e) => {
  if (!enabled || (gyro && e.pointerType !== "mouse")) return;
  if (act.v < 0.02) { ptr.x = e.clientX; ptr.y = e.clientY; }
  ptr.tx = e.clientX; ptr.ty = e.clientY; act.t = 1;
  if (!gyro) { tilt.tx = clamp((e.clientX / innerWidth) * 2 - 1); tilt.ty = clamp((e.clientY / innerHeight) * 2 - 1); }
  kick();
}, { passive: true });
const leave = () => { if (gyro) return; act.t = 0; tilt.tx = tilt.ty = 0; kick(); };
root.addEventListener("pointerleave", leave);
for (const n of ["pointerup", "pointercancel"]) addEventListener(n, (e) => { if (e.pointerType !== "mouse") leave(); });

let base = null;
function onTilt(e) {
  if (e.beta == null || e.gamma == null) return;
  // Telefon yan çevrilince eksenler de döner
  const a = ((screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI) / 180;
  const x = e.gamma * Math.cos(a) + e.beta * Math.sin(a), y = e.beta * Math.cos(a) - e.gamma * Math.sin(a);
  if (!base || Math.abs(x - base.x) > 60 || Math.abs(y - base.y) > 60) base = { x, y };
  base.x += (x - base.x) * 0.0015; base.y += (y - base.y) * 0.0015; // nasıl tutarsan orası orta kabul edilir
  if (!gyro) { gyro = true; act.t = 0; dispatchEvent(new Event("kora-motion")); }
  const nx = clamp((x - base.x) / 22), ny = clamp((y - base.y) / 22);
  if (Math.abs(nx - lean.tx) + Math.abs(ny - lean.ty) < 0.012) return; // eldeki titreşimi yok say
  lean.tx = nx; lean.ty = ny; // fareden farklı: hiçbir nokta yükselmez, hepsi eğilen yöne yatar
  tilt.tx = nx * 0.35; tilt.ty = ny * 0.35; // camın ışığı da hafifçe kayar
  kick();
}
const touch = matchMedia("(pointer: coarse)").matches && "DeviceOrientationEvent" in window;
const needsAsk = touch && typeof DeviceOrientationEvent.requestPermission === "function"; // iPhone izin ister, Android çoğunlukla istemez
const listen = () => { removeEventListener("deviceorientation", onTilt); if (enabled) addEventListener("deviceorientation", onTilt); };
if (touch) listen();

window.KoraGlass = {
  kick, measure, needsAsk,
  hasGyro: () => gyro,
  lean: () => lean,
  // iPhone jiroskop iznini yalnızca bir dokunuştan sonra sorabiliyor
  async ask() {
    try { if ((await DeviceOrientationEvent.requestPermission()) !== "granted") return false; } catch { return false; }
    listen();
    return true;
  },
  setClear(v) { clear = clamp(v); kick(); },
  setMotion(v) {
    enabled = v;
    if (touch) listen();
    if (!v) { removeEventListener("deviceorientation", onTilt); gyro = false; base = null; act.t = 0; tilt.tx = tilt.ty = lean.tx = lean.ty = 0; }
    kick();
  },
};
measure();
}
