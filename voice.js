"use strict";
// Sesli konuşma ekranı ve sesle yazma.
// Konuşmada ses, uygulama ile Gemini Live arasında doğrudan akar. Giriş kodunu Kora'nın sunucusu verir (KoraTalk.start), kod tek kullanımlıktır.
// Kora'yı noktalardan oluşan bir küre temsil eder: dinlerken senin sesinle, konuşurken Kora'nın sesiyle dalgalanır.
{
const A = window.KoraTalk, K = window.KoraModels, root = document.documentElement, body = document.body, get = (id) => document.getElementById(id);
const page = get("talk"), canvas = page.firstElementChild, status = get("talk-state"), words = get("talk-words"), muteBtn = get("talk-mute"), opener = get("send");
const LIVE = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=";
const TRIES = 4;            // sunucudaki SES_MODELLERI sayısı, her biri bir öncekinden sade
const QUIET = 3 * 60_000;   // bu kadar süre kimse konuşmazsa görüşme kapanır
const ready = () => A.demo || !!(navigator.mediaDevices?.getUserMedia && window.AudioWorkletNode && window.WebSocket);
const MIC = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } };
const micError = (e) => (e?.name === "NotAllowedError" || e?.name === "SecurityError" ? "Mikrofon izni kapalı. Ayarlardan Kora'ya mikrofon izni ver, sonra tekrar dene." : e?.name === "NotFoundError" ? "Bu cihazda mikrofon bulunamadı." : "Mikrofon açılamadı. Başka bir uygulama kullanıyor olabilir.");
const toB64 = (buf) => { const b = new Uint8Array(buf); let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return btoa(s); };
const fromB64 = (t) => { const s = atob(t), b = new Uint8Array(s.length & ~1); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); return b.buffer; };
const Ctx = window.AudioContext || window.webkitAudioContext;

/* ---------- Küre (WebGL) ---------- */
const VS = `attribute vec4 a;uniform vec2 uRes,uC,uLean;uniform float uR,uT,uSpin,uIn,uOut,uThink,uForm,uMute,uPx;uniform vec3 uTint;varying vec4 vC;
vec4 per(vec4 x){return mod(((x*34.)+1.)*x,289.);}
float noise(vec3 v){vec3 i=floor(v+dot(v,vec3(1./3.))),x0=v-i+dot(i,vec3(1./6.)),g=step(x0.yzx,x0.xyz),l=1.-g,i1=min(g,l.zxy),i2=max(g,l.zxy);
 vec3 x1=x0-i1+1./6.,x2=x0-i2+1./3.,x3=x0-.5;i=mod(i,289.);
 vec4 p=per(per(per(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));
 vec4 j=p-49.*floor(p/49.),x_=floor(j/7.),x=(x_*2.+.5)/7.-1.,y=(floor(j-7.*x_)*2.+.5)/7.-1.,h=1.-abs(x)-abs(y);
 vec4 b0=vec4(x.xy,y.xy),b1=vec4(x.zw,y.zw),s0=floor(b0)*2.+1.,s1=floor(b1)*2.+1.,sh=-step(h,vec4(0.));
 vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy,a1=b1.xzyw+s1.xzyw*sh.zzww;
 vec3 g0=vec3(a0.xy,h.x),g1=vec3(a0.zw,h.y),g2=vec3(a1.xy,h.z),g3=vec3(a1.zw,h.w);
 vec4 n=1.79284291-.85373472*vec4(dot(g0,g0),dot(g1,g1),dot(g2,g2),dot(g3,g3));g0*=n.x;g1*=n.y;g2*=n.z;g3*=n.w;
 vec4 m=max(.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.);m*=m;
 return 42.*dot(m*m,vec4(dot(g0,x0),dot(g1,x1),dot(g2,x2),dot(g3,x3)));}
mat2 rot(float g){float c=cos(g),s=sin(g);return mat2(c,s,-s,c);}
void main(){vec3 d=a.xyz;
 d.xz=rot(uSpin+uThink*sin(d.y*5.+uT*.9)*.55)*d.xz;          // düşünürken katmanlar ayrı ayrı döner
 d.yz=rot(.32+uLean.y*.35)*d.yz;d.xz=rot(uLean.x*.35)*d.xz;
 float slow=noise(d*1.25+vec3(0.,uT*.22,uT*.12)),fine=noise(d*2.6+vec3(uT*.5,0.,-uT*.38));
 float ring=sin(acos(clamp(d.y,-1.,1.))*9.-uT*5.);           // konuşurken tepeden aşağı inen halkalar
 float lift=slow*(.045+uIn*.2+uOut*.24)+fine*(uIn*.17+uOut*.1)+ring*uOut*.055;
 float r=(1.+lift+uOut*.05-uThink*.09-uMute*.14)*mix(1.,.9+.1*a.w,.5);
 float q=clamp(uForm*1.6-a.w*.6,0.,1.);q=1.-pow(1.-q,3.);      // açılışta dağınık noktalar toplanır
 vec3 p=mix(d*(2.1+a.w*2.6)+vec3(0.,(a.w-.5)*1.6,0.),d*r,q);p.xy=rot((1.-q)*1.5)*p.xy;
 float w=1./(1.45-p.z*.34);vec2 s=uC+p.xy*w*1.45*uR;
 gl_Position=vec4(s/uRes*2.-1.,0.,1.);gl_Position.y*=-1.;
 float front=smoothstep(-1.,1.,p.z),crest=clamp(lift*4.5,0.,1.);
 gl_PointSize=uPx*(1.5+front*1.7+crest*1.3);
 vC=vec4(mix(vec3(.93,.95,1.),uTint,clamp(crest*1.1+uThink*.25,0.,.92)),(.1+front*front*.72+crest*.25)*mix(.35,1.,q)*(1.-uMute*.62));}`;
const FS = `precision mediump float;varying vec4 vC;void main(){float d=length(gl_PointCoord-.5),s=(1.-smoothstep(.28,.5,d))*vC.a;gl_FragColor=vec4(vC.rgb*s,s);}`;
const COUNT = 4200, NAMES = ["uRes", "uC", "uLean", "uR", "uT", "uSpin", "uIn", "uOut", "uThink", "uForm", "uMute", "uPx", "uTint"];
let gl = null, U = {};
function setup() {
  const pr = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(pr, sh); }
  gl.bindAttribLocation(pr, 0, "a"); gl.linkProgram(pr); gl.useProgram(pr);
  U = {}; for (const n of NAMES) U[n] = gl.getUniformLocation(pr, n);
  // Noktalar küreye eşit aralıklarla, ayçiçeği çekirdekleri gibi dizilir
  const d = new Float32Array(COUNT * 4); let seed = 11;
  for (let i = 0; i < COUNT; i++) { const y = 1 - ((i + 0.5) / COUNT) * 2, r = Math.sqrt(1 - y * y), g = i * 2.39996323; seed = (seed * 16807) % 2147483647; d.set([Math.cos(g) * r, y, Math.sin(g) * r, seed / 2147483647], i * 4); }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
}
canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
canvas.addEventListener("webglcontextrestored", setup);

const now = { in: 0, out: 0, think: 0, form: 0, mute: 0 }, heard = { in: 0, out: 0 }; // now: ekrandaki, heard: son duyulan ses düzeyi
let raf = 0, last = 0, T = 0, spin = 0, sharp = 2, slow = 0, tint = [1, 1, 1];
function frame(t) {
  raf = 0;
  if (page.hidden || document.hidden) { last = 0; return; }
  raf = requestAnimationFrame(frame);
  const gap = last ? t - last : 16, dt = Math.min(gap, 50) / 1000, still = K.still(); last = t;
  slow = gap > 24 && gap < 200 ? slow + 1 : Math.max(0, slow - 0.5); // cihaz zorlanıyorsa çözünürlük düşer
  if (slow > 12 && sharp > 1) { sharp = Math.max(1, sharp - 0.5); slow = 0; }
  const to = (k, v, up, down = up) => { now[k] += (v - now[k]) * (1 - Math.exp(-dt * (v > now[k] ? up : down))); };
  const loud = (v, k) => Math.min(1, Math.pow(Math.max(0, v - 0.006) * k, 0.7)) * (still ? 0.35 : 1);
  to("in", state === "listen" && !muted ? loud(heard.in, 6) : 0, 16, 5); to("out", state === "speak" ? loud(heard.out, 5) : 0, 18, 6);
  to("think", state === "think" || state === "connect" ? 1 : 0, 4); to("form", open ? 1 : 0, still ? 60 : 1.7, 5); to("mute", muted || state === "error" ? 1 : 0, 6);
  T += dt * (still ? 0.15 : 0.7 + now.out * 1.5 + now.in); spin += dt * (still ? 0.03 : 0.16 + now.think * 0.5 + now.out * 0.25);
  if (!gl || gl.isContextLost()) return;
  const W = innerWidth, H = innerHeight, q = Math.min(devicePixelRatio || 1, sharp, Math.max(1, Math.sqrt(2.6e6 / (W * H)))), w = Math.round(W * q), h = Math.round(H * q);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const flat = H <= 480 && W > H, R = flat ? H * 0.3 : Math.min(W * 0.34, H * 0.22), l = window.KoraGlass?.hasGyro() ? window.KoraGlass.lean() : { x: 0, y: 0 };
  gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform2f(U.uRes, W, H); gl.uniform2f(U.uC, flat ? W * 0.28 : W / 2, flat ? H * 0.48 : H * 0.39); gl.uniform2f(U.uLean, l.x, l.y);
  for (const [n, v] of [["uR", R], ["uT", T], ["uSpin", spin], ["uIn", now.in], ["uOut", now.out], ["uThink", now.think], ["uForm", now.form], ["uMute", now.mute], ["uPx", q * Math.max(1, Math.min(1.5, R / 150))]]) gl.uniform1f(U[n], v);
  gl.uniform3fv(U.uTint, tint);
  gl.drawArrays(gl.POINTS, 0, COUNT);
}
const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };

/* ---------- Ekranın durumu ---------- */
let open = false, muted = false, state = "connect", anim = null, spot = "";
const SAY = { connect: "Bağlanıyorum", listen: "Dinliyorum", think: "Düşünüyorum", speak: "", error: "" };
function setState(s, text) {
  state = s;
  const t = text ?? (muted && s !== "speak" && s !== "error" ? "Mikrofon kapalı" : s === "speak" ? "Kesmek için konuş ya da küreye dokun" : s === "think" && call?.searching ? "İnternette arıyorum" : SAY[s]);
  if (status.textContent !== t) status.textContent = t;
  page.dataset.state = s; get("talk-again").hidden = s !== "error";
}
// Yalnızca son cümleler görünür, uzun cevap ekranı doldurmaz
function caption(text, mine) {
  text = text.replace(/\s+/g, " ").trim();
  if (text.length > 170) { const cut = text.slice(-170), at = cut.search(/[.!?…]\s/); text = at >= 0 && at < 110 ? cut.slice(at + 2) : "…" + cut.slice(cut.indexOf(" ") + 1); }
  words.textContent = text; words.classList.toggle("mine", !!mine);
}
function setMuted(on) {
  muted = on; muteBtn.setAttribute("aria-pressed", String(on)); muteBtn.setAttribute("aria-label", on ? "Mikrofonu aç" : "Mikrofonu kapat");
  muteBtn.querySelector("use").setAttribute("href", on ? "#i-mic-off" : "#i-mic"); heard.in = 0;
  if (on && call?.ws?.readyState === 1 && call.live) call.ws.send('{"realtimeInput":{"audioStreamEnd":true}}');
  setState(state, state === "error" ? status.textContent : undefined);
}

/* ---------- Görüşme ---------- */
let call = null; // {ctx, stream, mic, speaker, ws, live, turn, ...}
function fail(text) {
  if (call) { const c = call; commit(c, true); drop(c); }
  caption(""); setState("error", text);
}
function drop(c) { // sesi ve bağlantıyı kapatır
  c.over = true; clearInterval(c.clock); clearTimeout(c.slow);
  if (c.ws) { c.ws.onmessage = c.ws.onclose = c.ws.onerror = null; c.ws.close(); }
  for (const t of c.stream?.getTracks() || []) t.stop();
  c.ctx?.close().catch(() => {});
  c.lock?.release?.().catch(() => {}); A.awake(false);
  if (call === c) call = null;
}
// Biten söz sırası sohbete yazılır. Cevapsız kalan söz bir sonrakiyle birleşir
function commit(c, end) {
  const t = c.turn, mine = t.mine.replace(/\s+/g, " ").trim(), hers = t.hers.replace(/\s+/g, " ").trim();
  if (hers) { A.add(mine || "(Sesli mesaj)", hers, t); c.turn = { mine: "", hers: "", done: false }; }
  else if (end) c.turn = { mine: "", hers: "", done: false };
}
async function start() {
  const c = (call = { turn: { mine: "", hers: "", done: false }, wait: [], tries: 0, heardAt: Date.now(), voiced: 0, quiet: 0, playing: false, deaf: false });
  const gone = () => c.over || call !== c;
  setState("connect"); caption("");
  if (A.demo) { show(c); return; }
  try {
    c.ctx = new Ctx({ latencyHint: "interactive" }); c.ctx.resume(); // dokunuşun içinde açılmalı, yoksa iPhone sesi vermez
    c.stream = await navigator.mediaDevices.getUserMedia(MIC);
  } catch (e) { if (!gone()) fail(micError(e)); else for (const t of c.stream?.getTracks() || []) t.stop(); return; }
  if (gone()) { for (const t of c.stream.getTracks()) t.stop(); return; }
  try {
    await c.ctx.audioWorklet.addModule("mic.js");
    if (gone()) return;
    c.mic = new AudioWorkletNode(c.ctx, "kora-mic", { numberOfOutputs: 1 }); c.ctx.createMediaStreamSource(c.stream).connect(c.mic); c.mic.connect(c.ctx.destination); // mikrofon düğümü hoparlöre sessizlik verir, yalnızca çalışsın diye bağlanır
    c.speaker = new AudioWorkletNode(c.ctx, "kora-speaker", { numberOfInputs: 0, outputChannelCount: [2] }); c.speaker.connect(c.ctx.destination);
  } catch { if (!gone()) fail("Ses bu cihazda açılamadı."); return; }
  c.ctx.onstatechange = () => { if (!gone() && c.ctx.state !== "running" && !document.hidden) c.ctx.resume().catch(() => {}); };
  c.stream.getTracks()[0].onended = () => { if (!gone()) fail("Mikrofon kapandı."); };
  c.mic.port.onmessage = ({ data }) => { if (!gone()) onMic(c, data); };
  c.speaker.port.onmessage = ({ data }) => {
    if (gone()) return;
    if (data.level != null) heard.out = data.level;
    if (data.end) { c.playing = false; heard.out = 0; if (state === "speak") { c.thinkAt = Date.now(); setState(c.turn.done && !c.pending ? "listen" : "think"); } if (c.leaving) connect(c); }
  };
  A.awake(true); navigator.wakeLock?.request("screen").then((l) => { if (gone()) l.release(); else c.lock = l; }).catch(() => {});
  c.clock = setInterval(() => { if (Date.now() - c.heardAt > QUIET && !c.playing) fail("Uzun süre ses gelmedi, konuşmayı kapattım."); }, 5000);
  connect(c);
}
async function connect(c) {
  const old = c.ws; c.live = false; c.leaving = false;
  if (old) { old.onmessage = old.onclose = old.onerror = null; old.close(); commit(c); }
  let code;
  try { code = await A.start(c.tries); }
  catch (e) { if (c.over) return; if (e.next && ++c.tries < TRIES) return connect(c); fail(e.message); return; }
  if (c.over) return;
  const ws = (c.ws = new WebSocket(LIVE + encodeURIComponent(code.kod))); ws.binaryType = "arraybuffer";
  clearTimeout(c.slow); c.slow = setTimeout(() => ws.onclose?.({ code: 0, reason: "süre" }), 9000);
  ws.onopen = () => ws.send(JSON.stringify({ setup: { model: "models/" + code.model } })); // asıl ayarlar kodun içinde kilitli
  ws.onmessage = ({ data }) => { let m; try { m = JSON.parse(typeof data === "string" ? data : new TextDecoder().decode(data)); } catch { return; } onServer(c, m); };
  ws.onclose = (e) => {
    clearTimeout(c.slow); if (c.over) return;
    console.warn("Ses bağlantısı kapandı:", e.code, e.reason || "");
    const was = c.live; c.live = false; ws.onclose = ws.onmessage = null; ws.close();
    if (navigator.onLine === false) return fail("İnternet bağlantın yok gibi görünüyor.");
    if (was && Date.now() - c.liveAt > 15_000) { c.tries = 0; setState("connect"); return connect(c); } // süresi dolan bağlantı, konuşma kaldığı yerden sürer
    if (++c.tries < TRIES) return connect(c);
    fail(/quota|exhaust|limit/i.test(e.reason || "") ? "Bugünkü ses hakkı doldu. Yazarak devam edebiliriz." : "Ses bağlantısı kurulamadı. Biraz sonra tekrar dene.");
  };
  ws.onerror = () => {};
}
const sendAudio = (c, pcm) => c.ws.send(JSON.stringify({ realtimeInput: { audio: { data: toB64(pcm), mimeType: "audio/pcm;rate=16000" } } }));
function onMic(c, { pcm, level }) {
  if (muted) return;
  heard.in = level;
  // Kora konuşurken hoparlörden sızan hafif ses, söz kesme sanılmasın
  if (c.playing && level < 0.015) pcm = new ArrayBuffer(pcm.byteLength);
  if (level > 0.02) { c.voiced++; c.quiet = 0; c.heardAt = Date.now(); } else c.quiet++;
  // Sen sustuktan yarım saniye sonra "düşünüyorum" görünür (her parça 40 ms)
  if (state === "listen" && c.live && c.voiced > 6 && c.quiet === 14) { setState("think"); c.thinkAt = Date.now(); c.voiced = 0; }
  else if (c.quiet > 60) c.voiced = 0;
  if (state === "think" && !c.working && (c.voiced > 6 || Date.now() - c.thinkAt > (c.pending ? 20_000 : 7000))) { c.pending = 0; setState("listen"); }
  if (c.live && c.ws.readyState === 1) sendAudio(c, pcm);
  else { c.wait.push(pcm); if (c.wait.length > 100) c.wait.shift(); } // bağlanırken söylenen son 4 saniye kaybolmaz
}
function onServer(c, m) {
  if (m.setupComplete) {
    clearTimeout(c.slow); c.live = true; c.liveAt = Date.now(); c.playing || setState("listen");
    for (const p of c.wait.splice(0)) sendAudio(c, p);
    return;
  }
  for (const f of m.toolCall?.functionCalls || []) useTool(c, f);
  if (m.goAway) { if (c.playing) c.leaving = true; else { setState("connect"); connect(c); } return; } // bağlantının süresi doluyor, yenisine geçilir
  const s = m.serverContent; if (!s) return;
  if (s.interactionStatus) c.working = s.interactionStatus === "IN_PROGRESS";
  if (s.inputTranscription?.text) {
    if (c.turn.done) commit(c);
    c.turn.mine += s.inputTranscription.text; if (!c.turn.hers) caption(c.turn.mine, true);
  }
  if (s.interrupted) { c.pending = 0; c.speaker.port.postMessage("clear"); c.deaf = false; c.turn.done = true; if (c.turn.hers && !/[.!?…]\s*$/.test(c.turn.hers)) c.turn.hers = c.turn.hers.trimEnd() + "…"; if (state === "speak") setState("listen"); return; }
  for (const p of s.modelTurn?.parts || []) {
    if (!p.inlineData?.data || p.thought || c.deaf) continue;
    if (c.turn.done && c.turn.hers) c.turn.hers = c.turn.hers.trimEnd() + " "; // araçtan sonra gelen cevap aynı sıranın devamıdır
    c.turn.done = false; c.pending = 0; c.playing = true; c.heardAt = Date.now(); c.voiced = 0;
    c.speaker.port.postMessage(fromB64(p.inlineData.data)); if (state !== "speak") { setState("speak"); A.tap(); }
  }
  if (s.outputTranscription?.text && !c.deaf) { c.turn.hers += s.outputTranscription.text; caption(c.turn.hers); }
  if (s.turnComplete) { c.turn.done = true; c.deaf = false; c.working = false; if (!c.playing && state !== "error") setState(c.pending ? "think" : "listen"); }
}
// Kora konuşurken internette arayabilir ve belleğe not alabilir
async function useTool(c, f) {
  const ws = c.ws, turn = c.turn; let out = { hata: "Bu araç yok" };
  c.pending = c.thinkAt = Date.now(); // asıl cevap araç bittikten sonra ayrı gelir
  // Model aracın adını bazen yanlış yazıyor (internet_ara), bu yüzden ada değil gönderdiği alana bakılır
  if (f.args?.sorgu) {
    c.searching = true; if (state !== "speak") setState("think");
    try { const r = await A.search(String(f.args.sorgu)); out = { sonuclar: r.sonuc || "Sonuç çıkmadı" }; turn.links = r.kaynak; }
    catch { out = { hata: "Arama şu an çalışmıyor. Bunu söyle ve bildiğin kadarıyla cevapla." }; }
    c.searching = false; if (state === "think") setState("think");
  } else if (f.args?.bilgi) { const kept = A.keep(String(f.args.bilgi)); if (kept) turn.kept = [kept]; out = kept ? { sonuc: "Belleğe yazıldı" } : { hata: "Bu bilgi belleğe yazılmadı" }; }
  if (!c.over && c.ws === ws && ws.readyState === 1) ws.send(JSON.stringify({ toolResponse: { functionResponses: [{ id: f.id, name: f.name, response: out }] } }));
}
// Küreye dokununca Kora susar, cevabın kalanı duyulmaz
canvas.addEventListener("click", () => { const c = call; if (!c?.playing || state !== "speak") return; c.speaker?.port.postMessage("clear"); c.deaf = !c.turn.done; A.tap(); setState("listen"); });

// Supabase bağlı değilken ekranın nasıl göründüğünü gösterir
function show(c) {
  const steps = [["connect", 1400], ["listen", 3600, "Yarın sınavım var, biraz heyecanlıyım", true], ["think", 1500], ["speak", 5600, "Heyecanlanman çok doğal. İstersen on dakikada konuların üstünden birlikte geçelim, sonra da erken yat."]];
  let i = 0, at = Date.now();
  setState("connect");
  c.clock = setInterval(() => {
    const t = (Date.now() - at) / 1000, [name, ms, text, mine] = steps[i], wave = Math.max(0, Math.sin(t * 7.3) * 0.5 + Math.sin(t * 3.1 + 1) * 0.35 + 0.3) * 0.16;
    heard.in = name === "listen" && !muted ? wave : 0; heard.out = name === "speak" ? wave : 0; c.playing = name === "speak";
    if (text) caption(text.split(" ").slice(0, 1 + Math.floor((t * 1000 / ms) * 1.25 * text.split(" ").length)).join(" "), mine);
    if (t * 1000 < ms) return;
    i = i === 3 ? 1 : i + 1; at = Date.now(); setState(steps[i][0], i === 1 ? "Örnek gösterim, ses bağlı değil" : undefined);
  }, 50);
}

/* ---------- Açılış ve kapanış ---------- */
const FULL = "inset(0px 0px 0px 0px round 0px)";
function showPage() {
  if (open || !ready()) return;
  if (!gl) { gl = canvas.getContext("webgl", { alpha: true, antialias: false, depth: false, stencil: false }); if (gl) setup(); }
  const r = opener.getBoundingClientRect(), rgb = getComputedStyle(get("talk-tint")).color.match(/[\d.]+/g) || [255, 255, 255];
  tint = rgb.slice(0, 3).map((v) => 0.12 + (v / 255) * 0.95); // vurgu rengi, siyah zeminde parlasın diye biraz açılır
  spot = `inset(${Math.max(0, r.top)}px ${Math.max(0, innerWidth - r.right)}px ${Math.max(0, innerHeight - r.bottom)}px ${Math.max(0, r.left)}px round 20px)`;
  open = true; now.form = now.in = now.out = now.mute = 0; now.think = 1; heard.in = heard.out = 0;
  page.hidden = false; body.classList.add("picking"); A.bars(true); wake(); setMuted(false);
  anim?.cancel();
  anim = page.animate([{ clipPath: spot, opacity: 0.4 }, { opacity: 1, offset: 0.2 }, { clipPath: FULL, opacity: 1 }], { duration: K.still() ? 1 : 620, easing: "cubic-bezier(.3,.9,.2,1)" });
  anim.onfinish = () => { if (open) body.classList.add("picked"); };
  get("talk-end").focus({ preventScroll: true });
  start();
}
function hide() {
  if (!open) return false;
  if (call) { const c = call; commit(c, true); drop(c); }
  open = false; A.done(); body.classList.remove("picking", "picked"); window.KoraGlass?.kick(600); A.bars(false);
  anim?.cancel();
  anim = page.animate([{ clipPath: FULL, opacity: 1 }, { opacity: 1, offset: 0.7 }, { clipPath: spot || FULL, opacity: 0 }], { duration: K.still() ? 1 : 420, easing: "cubic-bezier(.4,0,.1,1)", fill: "forwards" });
  anim.onfinish = () => { if (open) return; page.hidden = true; anim.cancel(); opener.focus({ preventScroll: true }); };
  return true;
}
get("talk-end").addEventListener("click", hide);
get("talk-again").addEventListener("click", start);
muteBtn.addEventListener("click", () => { setMuted(!muted); A.tap(); });
addEventListener("resize", () => { if (open) spot = ""; });
page.addEventListener("keydown", (e) => {
  if (e.key !== "Tab") return; // odak bu ekranda kalsın
  const all = [...page.querySelectorAll("button")].filter((b) => b.offsetParent), end = e.shiftKey ? all[0] : all.at(-1);
  if (document.activeElement === end) { e.preventDefault(); (e.shiftKey ? all.at(-1) : all[0]).focus(); }
});

/* ---------- Sesle yazma: kaydeder, yazıya çevirir, mesaj kutusuna koyar ---------- */
const box = document.querySelector(".box"), bar = get("dictate"), dots = get("dict-dots"), time = get("dict-time"), MAX_REC = 115;
let rec = null;
const bars = Array.from({ length: 40 }, () => { const i = document.createElement("i"); dots.append(i); return i; });
function recDone() {
  const r = rec; rec = null; if (!r) return;
  clearInterval(r.clock); r.ctrl?.abort();
  for (const t of r.stream?.getTracks() || []) t.stop();
  r.ctx?.close().catch(() => {}); A.awake(false);
  box.classList.remove("rec"); bar.hidden = true; window.KoraGlass?.kick(200);
}
async function dictate() {
  if (rec || !ready()) return;
  A.hush();
  const r = (rec = { parts: [], peak: 0, n: 0, levels: [] });
  box.classList.add("rec"); bar.hidden = false; bar.classList.remove("busy"); time.textContent = "0:00"; for (const b of bars) b.style.transform = "";
  try {
    r.ctx = new Ctx(); r.ctx.resume();
    r.stream = await navigator.mediaDevices.getUserMedia(MIC);
    if (rec !== r) { for (const t of r.stream.getTracks()) t.stop(); return; }
    await r.ctx.audioWorklet.addModule("mic.js");
    if (rec !== r) return;
  } catch (e) { if (rec === r) { recDone(); A.note(r.stream ? "Ses bu cihazda açılamadı" : micError(e).split(".")[0]); } return; }
  const mic = new AudioWorkletNode(r.ctx, "kora-mic"); r.ctx.createMediaStreamSource(r.stream).connect(mic); mic.connect(r.ctx.destination);
  A.tap(); A.awake(true);
  mic.port.onmessage = ({ data }) => {
    if (rec !== r || r.sent) return;
    r.parts.push(data.pcm); if (data.level > 0.012) r.peak++;
    if (r.parts.length % 2 === 0) { r.levels.push(data.level); r.levels = r.levels.slice(-bars.length); const off = bars.length - r.levels.length; bars.forEach((b, i) => { b.style.transform = `scaleY(${1 + Math.min(1, (r.levels[i - off] || 0) * 7) * 6})`; }); }
    const s = Math.floor(r.parts.length * 0.04); time.textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
    if (s >= MAX_REC) finish();
  };
}
function wav(parts) {
  const size = parts.reduce((n, p) => n + p.byteLength, 0), out = new Uint8Array(44 + size), v = new DataView(out.buffer), text = (at, t) => { for (let i = 0; i < t.length; i++) out[at + i] = t.charCodeAt(i); };
  text(0, "RIFF"); v.setUint32(4, 36 + size, true); text(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); text(36, "data"); v.setUint32(40, size, true);
  let at = 44; for (const p of parts) { out.set(new Uint8Array(p), at); at += p.byteLength; }
  return out;
}
async function finish() {
  const r = rec; if (!r || r.sent) return;
  if (r.peak < 4) { recDone(); A.note("Ses duyulmadı"); return; } // sessiz kayıt gönderilmez
  r.sent = true; r.ctrl = new AbortController(); bar.classList.add("busy"); time.textContent = "Yazıyorum";
  for (const t of r.stream.getTracks()) t.stop();
  try { const t = await A.write(wav(r.parts), r.ctrl.signal); if (rec !== r) return; recDone(); if (t) A.put(t); else A.note("Ses anlaşılamadı"); }
  catch (e) { if (rec !== r) return; recDone(); A.note(e.message); }
}
get("dict-ok").addEventListener("click", finish);
get("dict-no").addEventListener("click", recDone);
get("mic").addEventListener("click", dictate);

document.addEventListener("visibilitychange", () => { if (document.hidden) { hide(); recDone(); } else wake(); }); // arka planda mikrofon açık kalmaz
addEventListener("pagehide", () => { hide(); recDone(); });
if (!ready() && !A.demo) get("mic").hidden = true;
window.KoraVoice = { show: showPage, hide: () => hide() || (rec ? (recDone(), true) : false), ready };
A.ready();
}
