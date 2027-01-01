"use strict";
// Sitedeki model bölümü: yana kaydırdıkça aynı noktalar Saga'dan Odin'e, oradan Ragnarok'a dönüşür.
{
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
const COUNT = 4600, UNIFORMS = ["uRes", "uC", "uLook", "uEdge", "uR", "uT", "uP", "uPx", "uCol", "uA"];
const TINT = [[0.42, 0.7, 1], [0.93, 0.94, 1], [1, 0.55, 0.24]];   // noktalar
const GROUND = [[3, 20, 54], [10, 10, 12], [38, 11, 2]];            // bölümün zemini
const box = document.getElementById("modeller"), canvas = box.querySelector("canvas"), rail = box.querySelector(".rail"), pages = [...rail.children], tabs = [...box.querySelectorAll(".tabs button")], prev = document.getElementById("prev"), next = document.getElementById("next");
const LAST = pages.length - 1, calm = matchMedia("(prefers-reduced-motion:reduce)"), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, f) => a.map((v, k) => v + (b[k] - v) * f);

let gl = null, U = {};
function setup() {
  const pr = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(pr, sh); }
  gl.bindAttribLocation(pr, 0, "a"); gl.linkProgram(pr); gl.useProgram(pr);
  U = {}; for (const n of UNIFORMS) U[n] = gl.getUniformLocation(pr, n);
  const d = new Float32Array(COUNT * 4); let seed = 7;
  for (let i = 0; i < d.length; i++) { seed = (seed * 16807) % 2147483647; d[i] = seed / 2147483647; }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
}
canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
canvas.addEventListener("webglcontextrestored", () => { setup(); wake(); });

let pos = 0, shown = -1, seen = false, raf = 0, last = 0, T = 20, sharp = 2, slow = 0;
const look = { x: 0, y: 0, tx: 0, ty: 0 };
const where = () => clamp(rail.scrollLeft / Math.max(1, rail.clientWidth), 0, LAST);
function frame(now) {
  raf = 0;
  if (!seen || document.hidden) { last = 0; return; }
  const gap = last ? now - last : 16, dt = Math.min(gap, 34) / 1000, to = where(); last = now;
  // Cihaz zorlanıyorsa çözünürlük kendiliğinden düşer
  slow = gap > 24 && gap < 200 ? slow + 1 : Math.max(0, slow - 0.5);
  if (slow > 12 && sharp > 1) { sharp = Math.max(1, sharp - 0.5); slow = 0; }
  if (calm.matches) pos = to; else { T += dt; pos += (to - pos) * (1 - Math.pow(0.82, dt * 60)); if (Math.abs(to - pos) < 0.0005) pos = to; }
  const ease = 1 - Math.pow(0.93, dt * 60);
  look.x += (look.tx - look.x) * ease; look.y += (look.ty - look.y) * ease;
  const W = box.clientWidth, H = canvas.clientHeight, i = Math.min(LAST - 1, Math.floor(pos)), f = pos - i;
  box.style.backgroundColor = `rgb(${mix(GROUND[i], GROUND[i + 1], f).map(Math.round)})`;
  // Dev isimler sayfadan yavaş kayar, noktaların arkasında kalır
  pages.forEach((p, k) => { const d = k - to; p.firstElementChild.style.transform = calm.matches ? "" : `translate3d(${-d * W * 0.26}px,0,0)`; p.firstElementChild.style.opacity = clamp(1 - Math.abs(d), 0, 1); p.lastElementChild.style.opacity = clamp(1.25 - Math.abs(d) * 2, 0, 1); });
  const n = Math.round(to);
  if (n !== shown) { shown = n; tabs.forEach((b, k) => b.setAttribute("aria-current", String(k === n))); prev.disabled = !n; next.disabled = n === LAST; pages.forEach((p, k) => { p.lastElementChild.inert = k !== n; }); }
  if (gl && !gl.isContextLost()) {
    const q = Math.min(devicePixelRatio || 1, sharp, Math.max(1, Math.sqrt(2.6e6 / (W * H)))), w = Math.round(W * q), h = Math.round(H * q), R = Math.min(W * 0.43, H * 0.46);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(U.uRes, W, H); gl.uniform2f(U.uC, W >= 900 ? W * (0.62 + 0.075 * Math.max(0, 1 - Math.abs(pos - 1))) : W / 2, H / 2); gl.uniform2f(U.uLook, look.x, look.y); gl.uniform2f(U.uEdge, -2000, -1000);
    gl.uniform1f(U.uR, R); gl.uniform1f(U.uT, T); gl.uniform1f(U.uP, pos); gl.uniform1f(U.uPx, q * clamp(R / 190, 1, 1.5));
    gl.uniform3f(U.uCol, ...mix(TINT[i], TINT[i + 1], f)); gl.uniform1f(U.uA, 0.85);
    gl.drawArrays(gl.POINTS, 0, COUNT);
  }
  if (!calm.matches || pos !== to) wake();
}
const wake = () => { if (!raf && seen) raf = requestAnimationFrame(frame); };
new IntersectionObserver((e) => {
  seen = e[e.length - 1].isIntersecting;
  if (seen && !gl) { gl = canvas.getContext("webgl", { alpha: true, antialias: false, depth: false, stencil: false }); if (gl) setup(); }
  wake();
}, { rootMargin: "100px" }).observe(box);
document.addEventListener("visibilitychange", wake); rail.addEventListener("scroll", wake, { passive: true });
addEventListener("resize", () => { const n = Math.max(0, shown); rail.scrollTo({ left: n * rail.clientWidth, behavior: "instant" }); wake(); });

const go = (n) => rail.scrollTo({ left: clamp(n, 0, LAST) * rail.clientWidth, behavior: calm.matches ? "auto" : "smooth" });
tabs.forEach((b, k) => b.addEventListener("click", () => go(k)));
prev.addEventListener("click", () => go(shown - 1)); next.addEventListener("click", () => go(shown + 1));
rail.addEventListener("keydown", (e) => { const s = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (s) { e.preventDefault(); go(shown + s); } });

// Parmakla kaydırma tarayıcının kendisinden gelir, fareyle tutup çekme burada
let drag = null;
rail.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse" && !e.button && !e.target.closest("a, .ans, .ask")) { drag = { x: e.clientX, at: rail.scrollLeft, n: shown }; rail.setPointerCapture(e.pointerId); rail.classList.add("held"); e.preventDefault(); rail.focus({ preventScroll: true }); } });
rail.addEventListener("pointermove", (e) => { if (drag) rail.scrollLeft = drag.at - (e.clientX - drag.x); });
const drop = (e) => { if (!drag) return; const d = drag.x - e.clientX, n = drag.n; drag = null; go(Math.abs(d) > 60 ? n + Math.sign(d) : n); setTimeout(() => { if (!drag) rail.classList.remove("held"); }, calm.matches ? 0 : 600); };
rail.addEventListener("pointerup", drop); rail.addEventListener("pointercancel", drop);
box.addEventListener("pointermove", (e) => { if (calm.matches) return; const r = box.getBoundingClientRect(); look.tx = ((e.clientX - r.left) / r.width) * 2 - 1; look.ty = clamp(((e.clientY - r.top) / canvas.clientHeight) * 2 - 1, -1, 1); });
}
