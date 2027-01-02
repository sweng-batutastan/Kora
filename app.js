"use strict";
{
/* ---------- Ayarlar ---------- */
const CFG = window.KORA_CONFIG || {};
const URL_BASE = (CFG.supabaseUrl || "").trim().replace(/\/+$/, "");
const KEY = (CFG.supabaseKey || "").trim();
const DEMO = !URL_BASE || !KEY; // Supabase bağlı değilse deneme modu
const HISTORY = 20; // sunucuya gönderilen en fazla mesaj sayısı

// Kora'nın amacı belli olunca bu öneriler ona göre değişecek.
const IDEAS = [
  "Fotosentezi hiç bilmeyen birine anlat",
  "Ödevimi geç vereceğimi öğretmenime yaz",
  "Yarın üç sınavım var, bu akşamı planla",
];

const $ = (id) => document.getElementById(id);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
if (!Array.prototype.at) for (const C of [Array, String]) Object.defineProperty(C.prototype, "at", { value(i) { return this[i < 0 ? this.length + i : i]; }, writable: true, configurable: true }); // eski Android tarayıcıları
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const icon = (name) => {
  const ns = "http://www.w3.org/2000/svg", s = document.createElementNS(ns, "svg"), u = document.createElementNS(ns, "use");
  s.setAttribute("class", "i"); s.setAttribute("aria-hidden", "true"); u.setAttribute("href", "#" + name); s.append(u);
  return s;
};

/* ---------- Cihazda saklama ---------- */
const load = (k, d) => { try { return JSON.parse(localStorage.getItem("kora." + k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem("kora." + k, JSON.stringify(v)); } catch { /* depolama dolu ya da kapalı */ } };

let chats = load("chats", []); // [{id, title, at, msgs: [{role, text, error?}]}]
// Cevap gelirken uygulama kapandıysa soru cevapsız kalmasın, "Tekrar dene" çıksın
for (const c of chats) {
  const m = c.msgs.at(-1);
  if (m?.role === "user") c.msgs.push({ role: "assistant", text: "", error: "Cevap yarım kaldı." });
  else if (m?.live) { delete m.live; m.error = "Cevap yarım kaldı."; }
}

/* ---------- Görseller: tarayıcının büyük deposunda durur, sohbette yalnızca numarası yazar ---------- */
const pics = new Map(); // bu oturumda açılanlar
const shelf = new Promise((ok) => {
  try {
    const r = indexedDB.open("kora", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("pics");
    r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => ok(null);
  } catch { ok(null); }
});
const onShelf = async (mode, job) => {
  const db = await shelf; if (!db) return null;
  return new Promise((ok) => { try { const r = job(db.transaction("pics", mode).objectStore("pics")); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } });
};
const keepPic = (id, data) => { pics.set(id, data); return onShelf("readwrite", (s) => s.put(data, id)); };
const getPic = async (id) => { if (!pics.has(id)) { const d = await onShelf("readonly", (s) => s.get(id)); if (d) pics.set(id, d); } return pics.get(id) || null; };
// Silinen sohbetlerin ve yeniden çizilenlerin görselleri depoda kalmasın
const sweep = async () => {
  const used = new Set(chats.flatMap((c) => c.msgs.flatMap((m) => [m.pic?.id, ...(m.photos || [])])).filter(Boolean));
  for (const id of (await onShelf("readonly", (s) => s.getAllKeys())) || []) if (!used.has(id) && !shots.some((s) => s.id === id)) { pics.delete(id); onShelf("readwrite", (s) => s.delete(id)); }
};
let shots = []; // mesaj kutusunda bekleyen fotoğraflar: [{id, data}]
sweep();

/* ---------- Bellek: seninle ilgili notlar ve eski sohbetler, hepsi bu cihazda ---------- */
const MAX_FACTS = 30;
let facts = load("facts", []); // ["kısa cümle", ...]
const remembers = () => load("memory", true);
const same = (t) => t.toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const saveFacts = () => { save("facts", facts); drawFacts(); };
// Sözcüklerin ilk beş harfi karşılaştırılır, böylece "sınavım" ile "sınavda" eşleşir
const COMMON = new Set("benim|senin|bunun|şunun|için|gibi|daha|nasıl|nedir|neden|bana|sana|bunu|şunu|olan|olarak|kadar|sonra|önce|şimdi|hangi|biraz|lazım|istiy|yapar|misin|mısın|musun|eder|edebi|yapab|anlat|söyle|yardı|hakkı|veya|ile|ama|çok|bir|var|yok|the|and|what|with|this|that".split("|"));
const stems = (t) => new Set(same(t).split(" ").filter((w) => w.length > 3).map((w) => w.slice(0, 5)).filter((w) => !COMMON.has(w)));
const PAST = /(önceki|geçen|daha önce|eski|dün).{0,24}(sohbet|konuş|sor|söyle|yaz|yap)|konuşmuştuk|konuştuk|sormuştum|söylemiştim|yazmıştı|hatırl[ıa]/i;
// Soruyla ilgili eski sohbetlerden kısa parçalar seçer. Yapay zekâya hepsi değil yalnızca bunlar gider
function oldTalk(chat, text) {
  const others = chats.filter((c) => c !== chat && c.msgs.some((m) => m.text)).sort((a, b) => b.at - a.at).slice(0, 60);
  if (!others.length || !text) return "";
  const words = stems(text), asked = PAST.test(text), seen = new Map(), bags = others.map((c) => stems(c.title + " " + c.msgs.map((m) => m.text).join(" ").slice(0, 20000)));
  for (const b of bags) for (const w of words) if (b.has(w)) seen.set(w, (seen.get(w) || 0) + 1);
  const scored = others.map((c, i) => ({ c, n: [...words].filter((w) => bags[i].has(w)).length, s: [...words].reduce((n, w) => n + (bags[i].has(w) ? 1 / seen.get(w) : 0), 0) }));
  let pick = scored.filter((x) => x.n >= (asked ? 1 : 2)).sort((a, b) => b.n - a.n || b.s - a.s).slice(0, 2);
  if (asked && !pick.length) pick = scored.slice(0, 3);
  if (!pick.length) return "";
  const cut = (t, n) => { const s = plain(t).replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n) + "…" : s; };
  return pick.map(({ c }) => {
    // Sohbetin soruya en yakın sorusu ve cevabı
    const qs = c.msgs.map((m, i) => ({ m, a: c.msgs[i + 1], i })).filter((x) => x.m.role === "user" && x.m.text);
    const hit = (x) => { const b = stems(x.m.text + " " + (x.a?.text || "")); return [...words].filter((w) => b.has(w)).length; };
    const best = qs.map((x) => ({ ...x, n: hit(x) })).sort((a, b) => b.n - a.n || b.i - a.i)[0];
    return `${new Date(c.at).toLocaleDateString("tr-TR", { day: "numeric", month: "long" })}, "${c.title}"` + (best ? `\nKullanıcı: ${cut(best.m.text, 180)}\nKora: ${cut(best.a?.text || "", 320)}` : "");
  }).join("\n\n").slice(0, 1800);
}
function personal(chat) {
  const orders = load("orders", "").trim(), on = remembers(), ask = [...chat.msgs].reverse().find((m) => m.role === "user");
  return { ...(orders ? { emirler: orders } : {}), bellek: on ? facts.slice(0, MAX_FACTS) : false, ...(on ? { eskiler: oldTalk(chat, ask?.text || "") } : {}) };
}

let current = null;            // açık sohbet, yeni sohbette null
let running = null;            // süren cevap: {chat, msg, ctrl}
const saveChats = () => save("chats", chats);

/* ---------- Supabase oturumu: giriş yapmayan misafir (anonim) hesap kullanır ---------- */
let session = load("session", null); // {access, refresh, exp, user?: {name, email, by}}, user yalnızca giriş yapanda var
const setSession = (s) => { session = s; save("session", s); drawAccount(); };

class KoraError extends Error {}

// Oturumu kaydeder. Supabase isteği geri çevirirse null döner, sunucu sorununda hata verir.
async function authCall(path, body) {
  const res = await fetch(URL_BASE + "/auth/v1/" + path, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: KEY },
    body: JSON.stringify(body),
  });
  if (res.status >= 500 || res.status === 429) throw new KoraError("Oturum açılamadı. Biraz sonra tekrar dene.");
  const s = res.ok ? await res.json() : null;
  if (!s?.access_token) return null;
  const u = s.user, meta = u?.user_metadata || {};
  const user = u && !u.is_anonymous ? { name: String(meta.full_name || meta.name || meta.user_name || u.email || "Hesabın").slice(0, 80), email: u.email || "", by: session?.user?.by || "" } : undefined;
  setSession({ access: s.access_token, refresh: s.refresh_token, exp: Date.now() + (s.expires_in || 3600) * 1000, user });
  return session.access;
}

async function token() {
  if (session && session.exp - Date.now() > 60_000) return session.access;
  const fresh = session && (await authCall("token?grant_type=refresh_token", { refresh_token: session.refresh }));
  if (fresh) return fresh;
  if (session?.user) { // giriş yapmış biri fark etmeden misafire dönmesin
    leave();
    const out = new KoraError("Oturumun kapandı. Yeniden giriş yapabilir ya da misafir olarak devam edebilirsin."); out.login = true; throw out;
  }
  const t = await authCall("signup", {});
  if (!t) throw new KoraError("Oturum açılamadı. Biraz sonra tekrar dene.");
  return t;
}

/* ---------- Google ve GitHub ile giriş ----------
   Şifre Kora'ya hiç gelmez. Giriş sayfası tarayıcıda açılır, dönüşte gelen tek kullanımlık kod oturuma çevrilir.
   Kod, yalnızca bu cihazda duran gizli anahtarla (verifier) işe yarar. */
const BY = { google: "Google", github: "GitHub" };
const APP_LINK = "com.goldenwind.kora://giris"; // APK'ya dönüş adresi, AndroidManifest.xml içinde de yazar
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const loginNote = (t) => { $("login-note").textContent = t; $("login-note").hidden = !t; };

async function login(by) {
  loginNote("");
  try {
    // Supabase'de kapalıysa kullanıcı hata sayfasına gitmesin
    const res = await fetch(URL_BASE + "/auth/v1/settings", { headers: { apikey: KEY } });
    if (!res.ok) throw new Error();
    if (!(await res.json()).external?.[by]) { loginNote(BY[by] + " ile giriş henüz açılmadı."); return; }
    const secret = b64url(crypto.getRandomValues(new Uint8Array(32)));
    const hash = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret))));
    save("login", { secret, by, at: Date.now() });
    const q = new URLSearchParams({ provider: by, redirect_to: APK?.takeLogin ? APP_LINK : location.origin + location.pathname, code_challenge: hash, code_challenge_method: "s256" });
    if (by === "google") q.set("prompt", "select_account");
    if (APK) loginNote("Tarayıcıda giriş yap, sonra buraya dönersin.");
    location.href = URL_BASE + "/auth/v1/authorize?" + q; // APK bunu telefonun tarayıcısında açar
  } catch { loginNote("Bağlantı kurulamadı. Tekrar dene."); }
}

// Giriş sayfasından dönüş: adresin sonunda ?code=... ya da ?error=... vardır
async function finishLogin(address) {
  let q; try { q = new URL(address).searchParams; } catch { return; }
  const code = q.get("code"), wait = load("login", null);
  if ((!code && !q.get("error")) || !wait || Date.now() - wait.at > 15 * 60_000) return; // bu cihazdan başlatılmamış giriş yok sayılır
  save("login", null);
  openSettings();
  if (!code) { loginNote(q.get("error") === "access_denied" ? "Giriş tamamlanmadı." : "Giriş yapılamadı. Tekrar dene."); return; }
  loginNote("Giriş yapılıyor");
  const before = session;
  try {
    if (!(await authCall("token?grant_type=pkce", { auth_code: code, code_verifier: wait.secret })) || !session.user) throw new KoraError("Giriş yapılamadı. Tekrar dene.");
    if (before && !before.user) save("guest", before); // çıkış yapınca aynı misafir hesabına dönülür
    session.user.by = wait.by; setSession(session); loginNote(""); tap();
  } catch (e) { loginNote(e instanceof KoraError ? e.message : "Bağlantı kurulamadı. Tekrar dene."); }
}

const leave = () => { const guest = load("guest", null); save("guest", null); setSession(guest); };

/* ---------- Cevap alma ---------- */
const DEMO_TEXT = "Bu örnek bir cevap, çünkü yapay zekâ henüz bağlı değil.\n\nBağlandığında cevaplar burada **satır satır** görünecek:\n\n- Listeler böyle durur\n- Uzun cevapları durdurabilirsin\n- Cevabı kopyalayabilirsin";

const BUSY = /yoğunum/;
// Yapay zekâ yoğunsa ya da hiç cevap vermezse, kullanıcıya hata göstermeden bir kez daha dener
async function ask(messages, signal, onText, extra) {
  let any = false;
  const pass = (t) => { if (typeof t === "string" || t.resim || t.hatirla || t.unut) any = true; onText(t); };
  try { await askOnce(messages, signal, pass, extra); }
  catch (e) {
    if (any || signal.aborted || !(e.again || (e instanceof KoraError && BUSY.test(e.message)))) throw e;
    await new Promise((r) => setTimeout(r, 1500));
    if (signal.aborted) throw new DOMException("", "AbortError");
    await askOnce(messages, signal, pass, extra);
  }
}
const WAIT = { ragnarok: 90000, odin: 50000, saga: 40000 }; // bu kadar süre tek harf gelmezse bağlantı kopmuş sayılır
async function askOnce(messages, outer, onText, extra) {
  const ctrl = new AbortController(), signal = ctrl.signal, stop = () => ctrl.abort();
  let late = false, clock = 0;
  const tick = () => { clearTimeout(clock); clock = setTimeout(() => { late = true; stop(); }, WAIT[load("model", "odin")] || WAIT.odin); };
  outer.addEventListener("abort", stop); tick();
  try { await request(messages, signal, (t) => { tick(); onText(t); }, extra); }
  catch (e) {
    if (!late) throw e;
    const slow = new KoraError("Cevap gelmedi. Biraz sonra tekrar dene."); slow.again = true; throw slow;
  } finally { clearTimeout(clock); outer.removeEventListener("abort", stop); }
}

async function request(messages, signal, onText, extra) {
  if (DEMO) {
    for (const part of DEMO_TEXT.match(/\S+\s*/g)) {
      await new Promise((r) => setTimeout(r, 45));
      if (signal.aborted) throw new DOMException("", "AbortError");
      onText(part);
    }
    return;
  }
  const send = async () => fetch(URL_BASE + "/functions/v1/chat", {
    method: "POST",
    headers: { "content-type": "application/json", apikey: KEY, authorization: "Bearer " + (await token()) },
    body: JSON.stringify({ messages, uzunluk: load("length", "normal"), model: load("model", "odin"), gorsel: true, latex: true, ...extra }),
    signal,
  });
  let res = await send();
  if (res.status === 401) { // oturum sunucuda silinmiş olabilir, bir kez yenile
    if (session?.user) session.exp = 0; else session = null;
    res = await send();
  }
  if (!res.ok) {
    const j = await res.json().catch(() => null);
    const no = new KoraError(j?.error || "Şu an cevap veremiyorum. Biraz sonra tekrar dene."); no.login = j?.giris === true; throw no;
  }
  // Sunucu her satırda bir JSON gönderir: {gordum: fotoğraf sayısı}, {t: "metin"}, {ara: "sorgu"}, {kaynak: [adresler]}, {ciz: true}, {resim, tarif}, {error: "..."} ya da {done: true}
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = "", done = false, seen = !messages.some((m) => m.foto);
  for (;;) {
    const { value, done: end } = await reader.read();
    buf += end ? dec.decode() : dec.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop();
    for (const line of lines) {
      if (!line) continue;
      const m = JSON.parse(line);
      if (m.error) throw new KoraError(m.error);
      if (m.gordum) { seen = true; onText(m); continue; }
      if (!seen) throw new KoraError("Fotoğrafa bakabilmem için sunucudaki kodun yenilenmesi gerekiyor.");
      if (m.t) onText(m.t);
      if (m.ara || m.kaynak || m.ciz || m.resim || m.hatirla || m.unut) onText(m); // internette arıyor, kaynakları buldu, çiziyor ya da görsel hazır
      if (m.done) done = true;
    }
    if (end) break;
  }
  if (!done) throw new KoraError("Bağlantı koptu, cevap yarım kaldı.");
}

/* ---------- Metni güvenli biçimde gösterme (HTML çalıştırmaz) ---------- */
// Formüller LaTeX ile gelir ve KaTeX ile çizilir. Kopyalarken, sesli okurken ve KaTeX yüklenene kadar düz yazıya çevrilir: $x^2$ → x²
const SIGNS = { times: "×", cdot: "·", div: "÷", pm: "±", leq: "≤", le: "≤", geq: "≥", ge: "≥", neq: "≠", ne: "≠", approx: "≈", infty: "∞", pi: "π", alpha: "α", beta: "β", gamma: "γ", theta: "θ", lambda: "λ", mu: "μ", sigma: "σ", omega: "ω", Omega: "Ω", phi: "φ", rho: "ρ", epsilon: "ε", Delta: "Δ", delta: "δ", Sigma: "Σ", sum: "∑", int: "∫", to: "→", rightarrow: "→", Rightarrow: "⇒", circ: "°", degree: "°", ldots: "…", dots: "…", in: "∈", cup: "∪", cap: "∩", quad: " ", qquad: " " };
const UP = { 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹", "+": "⁺", "-": "⁻", n: "ⁿ", x: "ˣ", "(": "⁽", ")": "⁾" }, LOW = { 0: "₀", 1: "₁", 2: "₂", 3: "₃", 4: "₄", 5: "₅", 6: "₆", 7: "₇", 8: "₈", 9: "₉", "+": "₊", "-": "₋", n: "ₙ", x: "ₓ", i: "ᵢ" };
const small = (map, mark) => (_, a, b) => { const t = a ?? b; return [...t].every((c) => own(map, c)) ? [...t].map((c) => map[c]).join("") : mark + (t.length > 1 ? `(${t})` : t); };
const wrap = (t) => (/^[\p{L}\p{N}.,]+$/u.test(t) ? t : `(${t})`);
function formula(t) {
  if (t.includes("\\begin")) return t; // matris gibi düz yazıya sığmayanlar LaTeX olarak kalır
  t = t.replace(/([\^_])\{(\w)\}/g, "$1$2");
  for (let i = 0; i < 4; i++) t = t.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}(\s*[A-Za-z(])?/g, (_, a, b, next) => (next ? `(${wrap(a)}/${wrap(b)})${next}` : `${wrap(a)}/${wrap(b)}`)).replace(/\\sqrt\s*\{([^{}]*)\}/g, (_, a) => "√" + wrap(a)).replace(/\\(?:text|mathrm|mathbf|operatorname|ce)\s*\{([^{}]*)\}/g, "$1").replace(/\\xrightarrow\s*\{([^{}]*)\}/g, "—$1→");
  return t.replace(/\^\{?\\circ\}?/g, "°").replace(/\\(?:left|right)\b/g, "").replace(/\\([A-Za-z]+)/g, (_, w) => (own(SIGNS, w) ? SIGNS[w] : w)).replace(/\\[,;:! ]/g, " ")
    .replace(/\^(?:\{([^{}]*)\}|(\S))/g, small(UP, "^")).replace(/_(?:\{([^{}]*)\}|(\S))/g, small(LOW, "_")).replace(/\\([{}%$])/g, "$1").trim();
}
// Metindeki her formül için fn(latex, ayrı satırda mı) çağırır, kod kutularına dokunmaz
const MATH = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)|\\\$|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(\\begin\{(equation|align|aligned|alignat|gather|split|cases|array|[bpvBV]?matrix)\*?\}[\s\S]*?\\end\{\6\*?\})|\$(?!\s)((?:\\.|[^$\n\\])+?)(?<!\s)\$(?!\d)|\\(times|cdot|div|pm|approx|leq|geq|neq|rightarrow)(?![A-Za-z])/g;
// Para tutarı ("$5 ve 10$") formül sanılmasın: içinde LaTeX işareti yoksa ve düz sözcük varsa formül değildir
const isMath = (t) => /[\\^_=]/.test(t) || !/\s/.test(t) || !/(?:^|[^\p{L}])\p{L}{2,}/u.test(t) || /^[^\d].*[-+*/<>]/.test(t);
// Dolar arasına alınmamış tek komut (15 \times 2) yalnızca işarete çevrilir
const eachMath = (t, fn) => (/[$\\]/.test(t) ? t.replace(MATH, (all, code, a, b, c, env, _, d, sign) => {
  if (code) return code;
  if (sign) return SIGNS[sign];
  if (all === "\\$") return "$";
  if (d != null) return isMath(d) ? fn(d, false, all) : all;
  return c != null ? fn(c, false, all) : fn(a ?? b ?? env, true, all);
}) : t);
const maths = (t) => eachMath(t, (tex, _, all) => (tex.includes("\\begin") ? all : formula(tex)));

// KaTeX ilk formülde yüklenir, sonra bekleyen formüller yerinde çizilir
let katexLoad = null;
function needKatex() {
  return katexLoad ||= new Promise((ok, no) => {
    const css = el("link"), js = el("script");
    css.rel = "stylesheet"; css.href = "katex.css"; js.src = "katex.js";
    let left = 2; const one = () => { if (!--left) ok(); };
    css.onload = js.onload = one; css.onerror = js.onerror = no;
    document.head.append(css, js);
  }).then(() => {
    const end = nearEnd();
    for (const n of document.querySelectorAll(".tex.wait")) drawTex(n, n.tex, n.classList.contains("big"));
    if (end) toEnd();
  }, () => { katexLoad = null; });
}
const drawn = new Map(); // cevap yazılırken aynı formül her karede baştan hesaplanmasın
function drawTex(node, tex, big) {
  const key = (big ? "1" : "0") + tex;
  let made = drawn.get(key);
  if (!made) {
    made = el("span");
    // Türkçe ondalık virgülün ardına boşluk girmesin (3,14), satırlara numara konmasın
    const src = tex.replace(/\n\s*\n/g, "\n").replace(/\\(begin|end)\{(align|gather|equation|alignat)\}/g, "\\$1{$2*}").replace(/(?<![\d,])(\d+),(\d+)(?![\d,])/g, "$1{,}$2");
    try { window.katex.render(src, made, { displayMode: big, throwOnError: true, strict: "ignore", maxSize: 20, maxExpand: 300 }); }
    catch { made.textContent = formula(tex); } // yazımı bozuk formül düz yazı kalır
    if (drawn.size > 300) drawn.clear();
    drawn.set(key, made);
  }
  node.classList.remove("wait");
  node.replaceChildren(...made.cloneNode(true).childNodes);
}
function texNode({ tex, big }) {
  const n = el("span", big ? "tex big" : "tex");
  if (window.katex) drawTex(n, tex, big);
  else { n.tex = tex; n.classList.add("wait"); n.textContent = formula(tex); needKatex(); }
  return n;
}
// Formüller satırlara bölünmeden önce metinden çıkarılır, yerlerine \uE000sıra\uE001 konur
let held = [];
function lift(text) {
  held = [];
  return eachMath(text.replace(/[\uE000\uE001]/g, ""), (tex, big) => `\uE000${held.push({ tex: tex.trim(), big: big || /\\begin\{(?:align|gather|equation|split|cases|array)/.test(tex) }) - 1}\uE001`);
}
function words(parent, text) {
  text.split(/\uE000(\d+)\uE001/).forEach((t, i) => { if (i % 2) parent.append(texNode(held[t])); else if (t) parent.append(t); });
}
// Ayrı satırdaki formül zaten satır atlatır, ardına bir de boş satır eklenmez
const newline = (e) => { if (!e.lastChild?.classList?.contains("big")) e.append(el("br")); };

function inline(parent, text) {
  const re = /`([^`\n]+)`|\*\*([^\n]+?)\*\*|\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)|(?<![\p{L}\p{N}*])\*([^\s*][^*\n]*?)\*(?![\p{L}\p{N}*])/gu;
  let at = 0, m;
  while ((m = re.exec(text))) {
    words(parent, text.slice(at, m.index));
    const next = re.lastIndex;
    if (m[1]) parent.append(el("code", "", m[1]));
    else if (m[2] || m[5]) { const e = el(m[2] ? "strong" : "em"); inline(e, m[2] || m[5]); parent.append(e); }
    else {
      const a = el("a", "", m[3]);
      a.href = m[4]; a.target = "_blank"; a.rel = "noopener noreferrer";
      parent.append(a);
    }
    at = re.lastIndex = next;
  }
  words(parent, text.slice(at));
}

const cells = (line) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
const isRule = (line) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line) && line.includes("|");

function render(box, text, from = 0) {
  while (box.childNodes.length > from) box.lastChild.remove();
  let p = null, lists = [], pre = null, body = null, quote = null; // lists: iç içe listeler, [{node, indent}]
  const lines = lift(text).split("\n");
  const reset = () => { p = body = quote = null; lists = []; };
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n];
    const fence = line.match(/^\s*```\s*([\w+#.-]*)/);
    if (fence) {
      if (pre) pre = null;
      else { pre = el("code"); pre.dataset.lang = fence[1]; const w = el("pre"); w.append(pre); box.append(w); }
      reset();
      continue;
    }
    if (pre) { pre.append(line + "\n"); continue; }
    if (!line.trim()) { p = body = quote = null; continue; }
    const h = line.match(/^#{1,6}\s+(.*)/), li = line.match(/^(\s*)(?:[-*•]|(\d+)[.)])\s+(.*)/), q = line.match(/^\s*>\s?(.*)/);
    if (body && line.includes("|")) {
      const tr = el("tr"); for (const c of cells(line)) { const td = el("td"); inline(td, c); tr.append(td); } body.append(tr);
    } else if (line.includes("|") && isRule(lines[n + 1] || "")) {
      reset();
      const w = el("div", "table"), t = el("table"), head = el("thead"), tr = el("tr"); body = el("tbody");
      for (const c of cells(line)) { const th = el("th"); inline(th, c); tr.append(th); }
      head.append(tr); t.append(head, body); w.append(t); box.append(w); n++;
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      reset(); box.append(el("hr"));
    } else if (h) {
      reset(); const e = el("h3"); inline(e, h[1]); box.append(e);
    } else if (q) {
      if (!quote) { reset(); quote = el("blockquote"); box.append(quote); } else newline(quote);
      inline(quote, q[1]);
    } else if (li) {
      p = body = quote = null;
      const indent = li[1].length, tag = li[2] ? "OL" : "UL";
      while (lists.length > 1 && indent < lists.at(-1).indent) lists.pop();
      let top = lists.at(-1);
      if (!top || (indent > top.indent + 1 && top.node.lastChild) || top.node.tagName !== tag) {
        const node = el(tag); if (li[2]) node.start = +li[2];
        if (top && indent > top.indent + 1) top.node.lastChild.append(node);
        else { lists.pop(); (lists.at(-1)?.node.lastChild || box).append(node); }
        lists.push(top = { node, indent });
      }
      const e = el("li"); inline(e, li[3]); top.node.append(e);
    } else if (lists.length && /^\s{2,}/.test(line)) { // madde altındaki devam satırı
      const e = lists.at(-1).node.lastChild; newline(e); inline(e, line.trim());
    } else {
      lists = []; body = quote = null;
      if (p) newline(p); else { p = el("p"); box.append(p); }
      inline(p, line);
    }
  }
}

// Yazılmakta olan, henüz kapanmamış formülün başladığı yer (yoksa 0 döner)
function openMath(t) {
  const rest = t.replace(MATH, (all) => "\uE000".repeat(all.length)); // bitenler aynı uzunlukta örtülür
  const at = rest.search(/\$\$|\\\[|\\\(|\\begin\{|\\[a-z]*$|\$(?!\s)[^$\n]*[\\^_][^$\n]*$/);
  return at < 0 ? 0 : at + 1;
}

// Cevap yazılırken bitmiş paragraflara dokunulmaz, yalnızca süren bölüm yeniden çizilir.
// Uzun cevaplarda telefonun her karede bütün metni baştan kurmasını önler.
function renderLive(box, text, st) {
  let cutAt = text.lastIndexOf("\n\n");
  while (cutAt > st.at) {
    const next = text[cutAt + 2];
    if (next && !/[\s\-*•\d`>|]/.test(next) && (text.slice(st.at, cutAt).match(/^\s*```/gm) || []).length % 2 === 0 && !openMath(text.slice(st.at, cutAt))) {
      render(box, text.slice(st.at, cutAt), st.nodes);
      st.at = cutAt + 2; st.nodes = box.childNodes.length;
      break;
    }
    cutAt = text.lastIndexOf("\n\n", cutAt - 1);
  }
  render(box, text.slice(st.at), st.nodes);
}

/* ---------- Ekran ---------- */
const scroller = $("scroll");
const nearEnd = () => scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 90;
const toEnd = () => { scroller.scrollTop = scroller.scrollHeight; };

// Sesli okuma: telefonun kendi sesi, internet ve ücret gerekmez. Desteklemeyen cihazda düğme çıkmaz
const APK = window.KoraAndroid; // APK'nın sunduğu ek özellikler (MainActivity.java), tarayıcıda yoktur
const tap = () => { try { APK?.tap(); } catch { /* eski APK */ } }; // hafif titreşim
const voice = window.speechSynthesis;
let reading = null;
const hush = () => { if (APK?.hush) APK.hush(); else voice?.cancel(); reading?.(); reading = null; };
window.koraSpoken = () => { reading?.(); reading = null; }; // APK okumayı bitirince çağırır
const plain = (t) => t.replace(/```[\s\S]*?(```|$)/g, " ").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/^\s*\|?[\s:|-]+\|?\s*$/gm, "").replace(/[*`#>|]/g, " ").replace(/^\s*[-•]\s+/gm, "");
function speakButton(m) {
  if (APK?.canSpeak ? !APK.canSpeak() : !voice || !window.SpeechSynthesisUtterance) return [];
  const b = el("button"); b.type = "button";
  const show = (on) => { b.replaceChildren(icon(on ? "i-quiet" : "i-speak")); b.setAttribute("aria-label", on ? "Okumayı durdur" : "Sesli oku"); };
  show(false);
  b.addEventListener("click", () => {
    const mine = b.getAttribute("aria-label") !== "Sesli oku";
    hush();
    if (mine) return;
    const text = plain(maths(m.text)), lang = /[çğıöşüİ]/i.test(text) || !/\b(the|and|is|you|of)\b/i.test(text) ? "tr-TR" : "en-US";
    // Uzun metin cümle cümle okunur, bazı tarayıcılar uzun okumayı yarıda kesiyor
    const parts = text.match(/[^.!?\n]+[.!?]*/g)?.map((s) => s.trim()).filter(Boolean) || [];
    if (!parts.length) return;
    const stop = () => show(false);
    reading = stop; show(true);
    if (APK?.speak) { APK.speak(JSON.stringify(parts), lang); return; }
    parts.forEach((s, i) => {
      const u = new SpeechSynthesisUtterance(s); u.lang = lang;
      const v = voice.getVoices().find((x) => x.lang.replace("_", "-") === lang); if (v) u.voice = v;
      if (i === parts.length - 1) u.onend = () => { if (reading === stop) hush(); };
      u.onerror = () => { if (reading === stop) hush(); };
      voice.speak(u);
    });
  });
  return [b];
}

function copyButton(text, label) {
  const c = el("button"); c.type = "button";
  const show = (name, say) => { c.replaceChildren(icon(name)); c.setAttribute("aria-label", say); };
  show("i-copy", label);
  c.addEventListener("click", async () => {
    try { if (APK?.copy) APK.copy(text()); else await navigator.clipboard.writeText(text()); show("i-ok", "Kopyalandı"); tap(); } catch { c.textContent = "Kopyalanamadı"; }
    setTimeout(() => show("i-copy", label), 1500);
  });
  return c;
}

const tell = (b, name, say) => { b.replaceChildren(icon(name)); b.setAttribute("aria-label", say); };
// Görseli kaydeder: APK galeriye yazar, iPhone paylaşma ekranını açar, bilgisayar indirir
async function savePic(data) {
  const mime = data.slice(5, data.indexOf(";")), name = "kora-" + Date.now() + "." + mime.split("/")[1].replace("jpeg", "jpg");
  if (APK?.savePicture) return APK.savePicture(data.slice(data.indexOf(",") + 1), mime, name);
  const bytes = Uint8Array.from(atob(data.slice(data.indexOf(",") + 1)), (c) => c.charCodeAt(0));
  return giveFile(new File([bytes], name, { type: mime }));
}
async function saveText(text, name, lang) {
  name = name.replace(".", "-" + new Date().toTimeString().slice(0, 8).replace(/:/g, "") + ".");
  const mime = lang === "html" ? "text/html" : "application/octet-stream";
  if (APK) return APK.saveText ? APK.saveText(text, mime, name) : false;
  return giveFile(new File([text], name, { type: lang === "html" ? mime : "text/plain" }));
}
async function giveFile(file) {
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === "AbortError") return null; }
  }
  const a = el("a"), url = URL.createObjectURL(file); a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}
function picture(m, row) {
  const box = el("div", "pic"), img = el("img"); box.append(img);
  img.alt = m.pic.alt || "Kora'nın çizdiği görsel";
  getPic(m.pic.id).then((d) => {
    if (!d) { box.replaceChildren(el("p", "", "Görsel bu cihazda bulunamadı")); return; }
    img.src = d;
    if (m.fresh) { delete m.fresh; anim(img, [{ opacity: 0, filter: "blur(24px)", transform: "scale(1.06)" }, { opacity: 1, filter: "blur(0)", transform: "none" }], 900, "cubic-bezier(.2,.7,.2,1)"); }
  });
  row.append(box);
}
// Kullanıcının gönderdiği fotoğraflar
function photoRow(ids) {
  const box = el("div", "photos" + (ids.length === 1 ? " one" : ""));
  for (const id of ids) {
    const img = el("img"); img.alt = "Gönderdiğin fotoğraf"; box.append(img);
    getPic(id).then((d) => {
      if (!d) { img.replaceWith(el("p", "", "Fotoğraf bu cihazda bulunamadı")); return; }
      const stick = nearEnd(); img.onload = () => { if (stick) toEnd(); }; img.src = d;
    });
  }
  return box;
}
const savePicButton = (m) => saveButton("Görseli kaydet", async () => { const d = await getPic(m.pic.id); return d && savePic(d); });
function saveButton(label, job) {
  const b = el("button"); b.type = "button"; tell(b, "i-save", label);
  b.addEventListener("click", async () => {
    let ok = false;
    try { ok = await job(); } catch { /* kaydedilemedi */ }
    if (ok === null) return;
    if (ok) { tell(b, "i-ok", "Kaydedildi"); tap(); } else b.textContent = "Kaydedilemedi";
    setTimeout(() => tell(b, "i-save", label), 1800);
  });
  return b;
}

// Yazılmakta olan cevabın ekrandaki kısmı. Kapanmamış ** işareti görünmesin diye geçici olarak kapatılır.
function liveText(m) {
  let t = running?.msg === m ? m.text.slice(0, running.shown) : m.text;
  const open = openMath(t); if (open > 1) t = t.slice(0, open - 1).trimEnd(); // yarım formül ham hâliyle görünmesin
  if ((t.slice(t.lastIndexOf("\n") + 1).match(/\*\*/g) || []).length % 2) t = /\*\*\s*$/.test(t) ? t.replace(/\*\*\s*$/, "") : t.trimEnd() + "**";
  return t;
}
// İnternetten bulunan cevabın kaynakları: yalnızca site adları, dokununca tarayıcıda açılır
function linkRow(links) {
  const box = el("p", "links", "Kaynaklar"), seen = new Set();
  for (const url of links) {
    let u; try { u = new URL(url); } catch { continue; }
    const name = u.hostname.replace(/^www\./, "");
    if (u.protocol !== "https:" || seen.has(name)) continue;
    seen.add(name);
    const a = el("a", "", name); a.href = u.href; a.target = "_blank"; a.rel = "noopener noreferrer"; box.append(a);
  }
  return seen.size ? box : "";
}
function drawAnswer(row, m, live, last) {
  const part = live && liveText(m);
  if (part && row.live) { renderLive(row.live.body, part, row.live); return; }
  row.replaceChildren();
  const body = el("div", "body");
  row.append(body);
  row.live = part ? { body, at: 0, nodes: 0 } : null;
  if (row.live) renderLive(body, part, row.live);
  else if (!live && m.text) render(body, m.text);
  else if (live) { const d = el("p"); d.setAttribute("role", "status"); d.setAttribute("aria-label", "Kora yazıyor"); body.append(d); }
  body.classList.toggle("live", live); // sonunda logodaki imleç yanıp söner
  if (!live && m.pic) { if (!m.text) body.remove(); picture(m, row); }
  if (!live && m.text && m.links?.length) row.append(linkRow(m.links));
  if (m.error) { const e = el("p", "err", m.error); e.setAttribute("role", "alert"); row.append(e); }
  if (live) return;
  // Kod kutusu: dilin adı, çalıştırma, kaydetme ve kopyalama
  const C = window.KoraCode, codes = [...body.querySelectorAll("pre")].map((pre) => { const text = pre.textContent.trimEnd(); return { pre, text, lang: C.langOf(pre.firstChild.dataset.lang, text) }; });
  for (const { pre, text, lang } of codes) {
    const box = el("div", "code"), top = el("div", "code-top"); pre.replaceWith(box);
    C.paint(pre.firstChild, lang);
    top.append(el("span", "", C.name(lang)));
    if (C.runnable(lang, text)) {
      const r = el("button", "go-run"); r.type = "button"; r.append(icon("i-play"), "Çalıştır");
      r.addEventListener("click", () => { hush(); tap(); C.run(lang, text, codes, (e) => { if (!editing) submit("Kodu çalıştırınca şu hata çıktı, düzeltir misin?\n" + e); }); });
      top.append(r);
    }
    top.append(saveButton("Dosya olarak kaydet", () => saveText(text, C.file(lang), lang)), copyButton(() => text, "Kodu kopyala"));
    box.append(top, pre);
  }
  if (m.kept?.length) row.append(el("p", "kept", "Belleğe eklendi: " + m.kept.join(", ")));
  else if (m.forgot) row.append(el("p", "kept", "Bellekten silindi"));
  const acts = el("div", "acts");
  if (m.text) {
    acts.append(...speakButton(m));
    acts.prepend(copyButton(() => maths(m.text), "Kopyala"));
  }
  if (m.pic) acts.append(savePicButton(m));
  if (last) {
    const r = el("button", "", m.error ? "Tekrar dene" : null); r.type = "button";
    if (!m.error) { r.append(icon("i-again")); r.setAttribute("aria-label", m.pic ? "Yeniden çiz" : "Yeniden yaz"); }
    r.addEventListener("click", retry);
    acts.append(r);
    if (m.login && !session?.user) { const g = el("button", "", "Giriş yap"); g.type = "button"; g.addEventListener("click", openSettings); acts.prepend(g); }
  }
  row.append(acts);
}

function drawChat() {
  const msgs = current?.msgs || [];
  hush();
  $("title").textContent = current?.title || "Kora"; $("title").hidden = false; $("rename").hidden = true;
  document.body.classList.toggle("home", !msgs.length);
  $("input").placeholder = "Mesaj";
  $("msgs").replaceChildren(...msgs.map((m, i) => {
    if (m.role === "user") {
      const row = el("div", "mine");
      const sent = el("div", "sent");
      if (m.photos) sent.append(photoRow(m.photos));
      if (m.text) { const me = el("div", "me"); words(me, lift(m.text)); sent.append(me); }
      row.append(sent);
      if (i >= msgs.length - 2) { // yalnızca son soru düzenlenebilir
        const b = el("button", "icon"); b.type = "button"; b.append(icon("i-edit")); b.setAttribute("aria-label", "Mesajı düzenle");
        b.addEventListener("click", () => setEdit(true));
        row.append(b);
      }
      return row;
    }
    const row = el("div", "ai");
    drawAnswer(row, m, running?.msg === m, i === msgs.length - 1);
    return row;
  }));
  toEnd();
  drawList();
  drawSend();
  grow();
  glow();
}

function drawList() {
  const find = $("search").value.trim().toLocaleLowerCase("tr");
  $("search").hidden = chats.length < 6 && !find; // az sohbette aramaya gerek yok
  const has = (c) => !find || [c.title, ...c.msgs.map((m) => m.text)].some((t) => t.toLocaleLowerCase("tr").includes(find));
  const today = new Date().setHours(0, 0, 0, 0);
  const when = (at) => (at >= today ? "Bugün" : at >= today - 864e5 ? "Dün" : at >= today - 6 * 864e5 ? "Bu hafta" : "Daha eski");
  let group = "";
  const items = chats.filter(has).sort((a, b) => b.at - a.at).flatMap((c) => {
    const li = el("li");
    if (c === current) li.setAttribute("aria-current", "true");
    const open = el("button", "open", c.title); open.type = "button";
    open.addEventListener("click", () => { closeMenu(); showChat(c, 1); });
    const del = el("button", "del"); del.type = "button"; del.append(icon("i-trash"));
    del.setAttribute("aria-label", "Sil: " + c.title);
    del.addEventListener("click", () => {
      if (!del.classList.contains("sure")) { // ilk basışta sor, ikincide sil
        del.classList.add("sure"); del.textContent = "Sil";
        setTimeout(() => { if (del.isConnected) { del.classList.remove("sure"); del.replaceChildren(icon("i-trash")); } }, 3000);
        return;
      }
      if (running?.chat === c) running.ctrl.abort();
      chats = chats.filter((x) => x !== c); saveChats(); sweep();
      anim(li, [{ height: li.offsetHeight + "px", opacity: 1 }, { height: 0, opacity: 0, transform: "scale(.94)" }], 260, "ease-out").then(drawList);
      if (current === c) showChat(null);
    });
    li.append(open, del);
    if (when(c.at) === group) return [li];
    group = when(c.at);
    return [el("li", "when", group), li];
  });
  $("chats").replaceChildren(...(items.length || !find ? items : [el("li", "when", "Bulunamadı")]));
}

let canTalk = false; // voice.js yüklenince açılır
function drawSend() {
  document.body.classList.toggle("busy", !!running);
  const empty = !$("input").value.trim() && !shots.length, talk = canTalk && !running && !loading && empty && !editing; // boş kutuda gönder düğmesi sesli konuşmayı açar
  document.body.classList.toggle("talk", talk); document.body.classList.toggle("typed", !empty || !!running);
  $("send").disabled = !running && !talk && (loading > 0 || empty);
  $("send").setAttribute("aria-label", running ? "Durdur" : talk ? "Sesli konuş" : "Gönder");
}

/* ---------- iOS tarzı geçişler ---------- */
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const css = getComputedStyle(document.documentElement);
const SPRING = css.getPropertyValue("--spring").trim();
const glow = (ms) => window.KoraGlass?.kick(ms); // geçiş sürerken camlar da yeniden çizilsin
function anim(node, frames, ms, easing = SPRING, extra) {
  if (calm.matches || !node?.animate) return Promise.resolve();
  glow(ms + 50);
  let a;
  try { a = node.animate(frames, { duration: ms, easing, ...extra }); } catch { a = node.animate(frames, { duration: ms, easing: "ease-out", ...extra }); }
  return a.finished.catch(() => {});
}

// Sayfa değişimi: eskisi bulanıklaşıp çekilir, yenisi netleşerek gelir. Cam bu sırada yeni biçimine akar.
let turn = 0;
const parts = () => [...$("main").children].filter((n) => n.tagName !== "HEADER" && !n.classList.contains("foot") && n.offsetParent);
async function swap(change, side = 0) {
  const my = ++turn;
  await Promise.all(parts().map((n) => anim(n, [{ opacity: 1, filter: "blur(0)", transform: "none" }, { opacity: 0, filter: "blur(8px)", transform: `translateX(${-side * 20}px)` }], 120, "ease-in", { fill: "forwards" })));
  const stale = my !== turn;
  for (const n of $("main").children) n.getAnimations().forEach((a) => a.cancel());
  if (stale) return;
  change();
  for (const n of parts()) anim(n, [{ opacity: 0, filter: "blur(8px)", transform: `translateX(${side * 24}px)` }, { opacity: 1, filter: "blur(0)", transform: "none" }], 320);
}
const showChat = (chat, side = 0) => { if (editing) setEdit(false); hush(); current = chat; return swap(() => { setSettings(false); drawChat(); }, side); };

// Sohbet başlayınca ortadaki logo yukarı uçar ve başlıktaki yerine konar.
async function flyLogo(from) {
  const head = document.querySelector("header h1"), spot = head.querySelector(".logo"), to = spot.getBoundingClientRect();
  if (calm.matches || !from.width || !to.width) return;
  const fly = spot.cloneNode(true);
  fly.classList.add("fly");
  fly.style.cssText = `left:${from.left}px;top:${from.top}px;width:${from.width}px;height:${from.height}px`;
  document.body.append(fly);
  spot.style.visibility = "hidden";
  anim($("title"), [{ opacity: 0, transform: "translateX(-8px)" }, { opacity: 1, transform: "none" }], 320, SPRING, { delay: 420, fill: "backwards" });
  await anim(fly, [
    { transform: "none", easing: "ease-out" },
    { transform: "translateY(12px) scale(1.1,.94)", offset: 0.16, easing: "cubic-bezier(.5,0,.15,1)" }, // önce hafifçe çöker, sonra fırlar
    { transform: `translate(${to.left - from.left}px,${to.top - from.top}px) scale(${to.width / from.width})` },
  ], 620, "linear", { fill: "forwards" });
  spot.style.visibility = ""; fly.remove();
}

/* ---------- Mesaj gönderme ---------- */
async function answer(chat) {
  const history = chat.msgs.filter((m) => m.text || m.pic || m.photos).slice(-HISTORY)
    .map((m) => ({ role: m.role, photos: m.photos, content: [m.text, m.pic && "CIZ: " + m.pic.prompt].filter(Boolean).join("\n") })); // çizilen görselin tarifi gider, kendisi gitmez
  // Çok uzun sohbetlerde en eski mesajlar sunucuya gönderilmez.
  const size = () => history.reduce((n, m) => n + m.content.length, 0);
  while (history.length > 1 && (history[0].role !== "user" || size() > 38000)) history.shift();
  const msg = { role: "assistant", text: "", live: true };
  chat.msgs.push(msg);
  const run = (running = { chat, msg, ctrl: new AbortController(), shown: 0 });
  turn++; for (const n of $("main").children) n.getAnimations().forEach((a) => a.cancel());
  const from = document.body.classList.contains("home") && $("empty").querySelector(".logo").getBoundingClientRect();
  drawChat();
  if (from) flyLogo(from);
  const [mine, hers] = [...$("msgs").children].slice(-2);
  anim(mine, [{ opacity: 0, transform: "translateY(32px) scale(.94)" }, { opacity: 1, transform: "none" }], 420);
  anim(hers, [{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }], 360, SPRING, { delay: 100, fill: "backwards" });
  // Yazma efekti: sunucu metni büyük parçalar hâlinde, bazen tek seferde gönderir. Ekrana kelime kelime akar,
  // bekleyen metin çoksa hızlanır.
  let timer = 0, last = 0, due = 0, caught = null;
  let says = ""; // cevap başlamadan önceki durum yazısı
  const say = (t, cls) => {
    says = t;
    const d = !msg.text && current === chat && $("msgs").lastElementChild.querySelector("[role=status]");
    if (d) { const stick = nearEnd(); d.textContent = t; d.classList.add("think"); if (cls) d.classList.add(cls); if (stick) toEnd(); }
  };
  const waiting = setTimeout(() => { if (!says) say("Düşünüyorum"); }, 5000); // uzun sürerse takıldı sanılmasın
  const type = () => {
    timer = 0;
    const now = performance.now(), wait = msg.text.length - run.shown;
    due += Math.min(now - last, 1000) / 1000 * Math.max(90, wait / 2.2); last = now;
    let to = run.shown + Math.floor(due);
    if (calm.matches || to >= msg.text.length) to = msg.text.length;
    else { const gap = msg.text.lastIndexOf(" ", to), line = msg.text.lastIndexOf("\n", to); to = Math.max(run.shown, gap + 1, line + 1); }
    if (to > run.shown) {
      due = Math.max(0, due - (to - run.shown)); run.shown = to;
      if (current === chat && running === run) {
        const stick = nearEnd();
        drawAnswer($("msgs").lastElementChild, msg, true, true);
        if (stick) toEnd();
      }
    }
    if (run.shown < msg.text.length) timer = setTimeout(type, 33); else { due = 0; caught?.(); }
  };
  try {
    // Yalnızca en son gönderilen fotoğraflar gider, eskilerinin yerine not düşülür
    let room = MAX_PHOTOS;
    for (const h of [...history].reverse()) {
      if (h.photos) {
        const found = h.photos.length <= room ? (await Promise.all(h.photos.map(getPic))).filter(Boolean) : [];
        room = found.length ? room - found.length : 0;
        if (found.length) h.foto = found; else h.content = (h.content + "\n(Burada artık göremediğin bir fotoğraf vardı.)").trim();
      }
      delete h.photos;
    }
    if (run.ctrl.signal.aborted) throw new DOMException("", "AbortError");
    const sent = facts.slice(0, MAX_FACTS); // numaralar bu listeye göre gelir
    await ask(history, run.ctrl.signal, (t) => {
      if (t.hatirla || t.unut) {
        if (!remembers()) return;
        if (Array.isArray(t.unut)) { const gone = t.unut.map((n) => sent[n - 1]).filter(Boolean), had = facts.length; facts = facts.filter((f) => !gone.includes(f)); if (facts.length < had) msg.forgot = true; }
        if (Array.isArray(t.hatirla)) for (const f of t.hatirla) if (typeof f === "string" && f.trim() && !facts.some((x) => same(x) === same(f))) { facts.push(f.slice(0, 160)); (msg.kept = msg.kept || []).push(f.slice(0, 160)); }
        facts = facts.slice(-MAX_FACTS); saveFacts(); return;
      }
      if (t.gordum) { say("Fotoğrafa bakıyorum"); return; }
      if (t.ara) { say("İnternette arıyorum"); return; }
      if (t.ciz) { say("Çiziyorum", "drawing"); return; }
      if (t.resim) {
        if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(t.resim)) return;
        const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        msg.pic = { id, prompt: String(t.tarif || "").slice(0, 1500), alt: chat.msgs.at(-2)?.text.slice(0, 200) }; msg.fresh = true;
        keepPic(id, t.resim); return;
      }
      if (t.kaynak) { msg.links = t.kaynak.filter((u) => typeof u === "string").slice(0, 6); return; }
      msg.text += t; if (!timer) { last = performance.now(); timer = setTimeout(type, 0); } }, personal(chat));
    if (run.shown < msg.text.length) await new Promise((ok, no) => { caught = ok; run.ctrl.signal.addEventListener("abort", () => no(new DOMException("", "AbortError"))); });
    if (!msg.text && !msg.pic) msg.error = "Boş cevap geldi. Tekrar dene.";
  } catch (e) {
    if (e.name === "AbortError") { msg.text = msg.text.slice(0, run.shown); if (!msg.text && !msg.pic) msg.error = "Durduruldu."; }
    else if (!msg.pic || msg.text) { if (e.login) msg.login = true; msg.error = e instanceof KoraError ? e.message : navigator.onLine === false ? "İnternet bağlantın yok gibi görünüyor." : "Bağlantı kurulamadı. Tekrar dene."; }
  }
  clearTimeout(timer); clearTimeout(waiting); running = null; delete msg.live; const fresh = msg.fresh; delete msg.fresh;
  chat.at = Date.now();
  if (chats.includes(chat)) { saveChats(); sweep(); }
  if (fresh) msg.fresh = true; // açılış hareketi yalnızca bir kez
  if (current === chat) {
    const stick = nearEnd();
    drawAnswer($("msgs").lastElementChild, msg, false, true);
    if (stick) toEnd();
  }
  drawList();
  drawSend();
}

const titleOf = (text) => text.replace(/\s+/g, " ").trim().slice(0, 48);
let editing = false;
function setEdit(on) {
  if (on && (running || !current)) return;
  editing = on;
  document.body.classList.toggle("edit", on); $("editing").hidden = !on;
  const old = on && [...current.msgs].reverse().find((m) => m.role === "user");
  input.value = on ? old.text : load("draft", "");
  shots = []; drawShots();
  if (old?.photos) Promise.all(old.photos.map(async (id) => ({ id, data: await getPic(id) }))).then((l) => { if (editing && !shots.length) { shots = l.filter((s) => s.data); drawShots(); } });
  grow(); drawSend(); glow();
  if (on) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
}
$("edit-cancel").addEventListener("click", () => setEdit(false));

function submit(text) {
  text = text.trim();
  if ((!text && !shots.length) || running || loading) return;
  const mine = shots, title = titleOf(text) || "Fotoğraf";
  if (editing) { // düzenlenen soru ve eski cevabı gider, yenisi sorulur
    if (current.msgs.at(-1)?.role === "assistant") current.msgs.pop();
    const old = current.msgs.pop();
    if (!current.msgs.length && !current.named && current.title === (titleOf(old.text) || "Fotoğraf")) current.title = title;
    setEdit(false);
  }
  if (!current) {
    current = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title, at: 0, msgs: [] };
    chats.push(current);
  }
  for (const s of mine) keepPic(s.id, s.data);
  current.msgs.push({ role: "user", text, ...(mine.length ? { photos: mine.map((s) => s.id) } : {}) });
  shots = []; drawShots();
  current.at = Date.now();
  saveChats(); save("draft", ""); tap();
  $("input").value = ""; grow();
  answer(current);
}

function retry() {
  if (running || !current) return;
  if (editing) setEdit(false);
  if (current.msgs.at(-1)?.role === "assistant") current.msgs.pop();
  answer(current);
}

/* ---------- Fotoğraf ekleme: küçültülür, mesaj kutusunda bekler, gönderilince cihazda saklanır ---------- */
const MAX_PHOTOS = 3, PHOTO_SIDE = 1400;
let loading = 0;
let noteClock = 0;
const photoNote = (t) => { input.placeholder = t; clearTimeout(noteClock); noteClock = setTimeout(() => { input.placeholder = "Mesaj"; }, 3500); };
function drawShots() {
  const box = $("shots"); box.hidden = !shots.length;
  box.replaceChildren(...shots.map((s) => {
    const d = el("div", "shot"), img = el("img"), x = el("button"), dot = el("span");
    img.src = s.data; img.alt = "Eklenen fotoğraf"; x.type = "button"; x.setAttribute("aria-label", "Fotoğrafı çıkar"); dot.append(icon("i-x")); x.append(dot);
    x.addEventListener("click", () => { shots = shots.filter((o) => o !== s); drawShots(); });
    d.append(img, x); return d;
  }));
  drawSend(); glow();
}
async function shrink(file) {
  const url = URL.createObjectURL(file), img = new Image();
  try {
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
    const k = Math.min(1, PHOTO_SIDE / Math.max(img.naturalWidth, img.naturalHeight)), c = el("canvas"), g = c.getContext("2d");
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); // konum gibi gizli bilgiler de burada silinir
    return c.toDataURL("image/jpeg", 0.82);
  } finally { URL.revokeObjectURL(url); }
}
async function addPhotos(files) {
  const all = [...files].filter((f) => !f.type || f.type.startsWith("image/")), list = all.slice(0, Math.max(0, MAX_PHOTOS - shots.length - loading));
  if (list.length < all.length) photoNote("En çok " + MAX_PHOTOS + " fotoğraf");
  if (!list.length) return;
  loading += list.length; drawSend();
  for (const f of list) {
    try { shots.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), data: await shrink(f) }); }
    catch { photoNote("Bu fotoğraf açılamadı"); }
    loading--; drawShots();
    anim($("shots").lastElementChild, [{ opacity: 0, transform: "scale(.8)" }, { opacity: 1, transform: "none" }], 260);
  }
}
$("add-photo").addEventListener("click", () => $("files").click());
$("files").addEventListener("change", () => { addPhotos($("files").files); $("files").value = ""; });

const input = $("input");
input.addEventListener("paste", (e) => { const f = [...(e.clipboardData?.files || [])].filter((x) => x.type.startsWith("image/")); if (f.length) { e.preventDefault(); addPhotos(f); } });
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => { e.preventDefault(); if (e.dataTransfer?.files.length && !document.body.classList.contains("set")) addPhotos(e.dataTransfer.files); });
const grow = () => {
  input.style.height = "auto";  input.style.height = Math.min(input.scrollHeight, 160) + "px";
};
input.addEventListener("input", () => { grow(); drawSend(); if (!editing) save("draft", input.value); });
input.value = load("draft", ""); // gönderilmeden kapanan mesaj kaybolmasın
input.addEventListener("keydown", (e) => {
  // Bilgisayarda Enter gönderir, Shift+Enter alt satıra geçer. Telefonda Enter alt satırdır.
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing && matchMedia("(pointer:fine)").matches) { e.preventDefault(); if (!running) submit(input.value); }
});
$("form").addEventListener("submit", (e) => { e.preventDefault(); if (running) running.ctrl.abort(); else if (document.body.classList.contains("talk")) { closeMenu(); hush(); input.blur(); window.KoraVoice.show(); } else submit(input.value); });
$("ideas").append(...IDEAS.map((t) => { const b = el("button", "", t); b.type = "button"; b.addEventListener("click", () => { input.value = t; save("draft", t); grow(); drawSend(); input.focus(); }); return b; }));

/* ---------- Sohbetin adını değiştirme ve arama ---------- */
$("title").addEventListener("click", () => {
  if (!current) return;
  $("title").hidden = true; $("rename").hidden = false; $("rename").value = current.title; $("rename").focus(); $("rename").select();
});
const renamed = (keep) => {
  if ($("rename").hidden) return;
  const name = titleOf($("rename").value);
  $("rename").hidden = true; $("title").hidden = false;
  if (keep && name && current && name !== current.title) { current.title = name; current.named = true; saveChats(); $("title").textContent = name; drawList(); }
};
$("rename").addEventListener("blur", () => renamed(true));
$("rename").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); renamed(true); } else if (e.key === "Escape") { e.stopPropagation(); renamed(false); } });
$("search").addEventListener("input", drawList);

/* ---------- Uzun sohbette sona dön ---------- */
const ends = () => { $("down").classList.toggle("on", scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight > 240); };
scroller.addEventListener("scroll", ends, { passive: true });
$("down").addEventListener("click", () => scroller.scrollTo({ top: scroller.scrollHeight, behavior: calm.matches ? "auto" : "smooth" }));

// Uygulama arka plana atılırsa yazılmakta olan cevap kaybolmasın
addEventListener("pagehide", () => { hush(); if (running) saveChats(); });
document.addEventListener("visibilitychange", () => { if (document.hidden && running) saveChats(); });

/* ---------- Menü: parmağı izler, bırakınca yaylanır, yarı yolda tutulabilir ---------- */
const side = $("side"), main = $("main");
const wide = matchMedia("(min-width:900px)");
const slide = { p: 0, v: 0, t: 0, held: false };
// glass.js her karede çağırır, böylece sayfa ve cam aynı karede kayar
window.koraMenu = (dt) => {
  if (wide.matches) { if (slide.p) { slide.p = slide.v = slide.t = 0; paintMenu(); document.body.classList.remove("menu", "side-open"); } return { p: 0, moving: false }; }
  if (!slide.held) {
    if (calm.matches) { slide.p = slide.t; slide.v = 0; }
    for (let i = 0; i < 4; i++) { slide.v += (340 * (slide.t - slide.p) - 34 * slide.v) * (dt / 4); slide.p += slide.v * (dt / 4); }
    if (Math.abs(slide.t - slide.p) < 0.001 && Math.abs(slide.v) < 0.01) { slide.p = slide.t; slide.v = 0; }
  }
  paintMenu();
  return { p: Math.max(0, Math.min(1, slide.p)), moving: slide.held || slide.p !== slide.t };
};
let painted = 0;
function paintMenu() {
  if (slide.p === painted) return;
  painted = slide.p;
  document.body.classList.toggle("side-open", slide.p > 0.001);
  main.style.transform = slide.p ? `translate3d(${slide.p * side.offsetWidth}px,0,0)` : "";
  main.style.opacity = slide.p ? 1 - Math.max(0, Math.min(1, slide.p)) * 0.65 : "";
  side.style.opacity = slide.p ? Math.min(1, slide.p * 1.2) : "";
}
const setMenu = (on) => { if (wide.matches) return; slide.t = on ? 1 : 0; slide.held = false; document.body.classList.toggle("menu", on); glow(); };
const closeMenu = () => setMenu(false);
const newChat = () => { closeMenu(); if (current || document.body.classList.contains("set")) showChat(null, -1).then(() => input.focus()); else input.focus(); };
$("menu").addEventListener("click", (e) => { e.stopPropagation(); setMenu(true); });
main.addEventListener("click", () => { if (document.body.classList.contains("menu")) closeMenu(); });
$("new-side").addEventListener("click", newChat);
$("new-top").addEventListener("click", newChat);

let drag = null;
$("app").addEventListener("touchstart", (e) => {
  drag = null;
  if (wide.matches || e.touches.length > 1 || e.target.closest("pre, textarea, input, #model")) return;
  const t = e.touches[0];
  drag = { x: t.clientX, y: t.clientY, p: slide.p, w: side.offsetWidth, on: false, last: t.clientX, at: e.timeStamp, v: 0 };
}, { passive: true });
$("app").addEventListener("touchmove", (e) => {
  if (!drag) return;
  const t = e.touches[0], dx = t.clientX - drag.x, dy = t.clientY - drag.y;
  if (!drag.on) {
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; }
    if (Math.abs(dx) < 10 || (dx < 0 && drag.p < 0.01)) return;
    drag.on = slide.held = true; drag.x = t.clientX; drag.p = slide.p;
    return;
  }
  drag.v = (t.clientX - drag.last) / Math.max(1, e.timeStamp - drag.at); drag.last = t.clientX; drag.at = e.timeStamp;
  slide.p = Math.max(0, Math.min(1, drag.p + (t.clientX - drag.x) / drag.w)); glow();
}, { passive: true });
const endDrag = () => {
  if (drag?.on) { slide.v = (drag.v * 1000) / drag.w; setMenu(Math.abs(drag.v) > 0.3 ? drag.v > 0 : slide.p > 0.5); }
  drag = null;
};
$("app").addEventListener("touchend", endDrag); $("app").addEventListener("touchcancel", endDrag);

/* ---------- Ayarlar: yazı kutusunun camı panele dönüşür ---------- */
const settingsOpen = () => document.body.classList.contains("set");
const setSettings = (on) => { document.body.classList.toggle("set", on); $("settings").hidden = !on; if (on) $("wipe").hidden = !chats.length; else resetWipe(); };
const openSettings = () => { closeMenu(); if (!settingsOpen()) swap(() => { setSettings(true); $("settings").scrollTop = 0; $("close-settings").focus({ preventScroll: true }); }); };
const closeSettings = () => { if (settingsOpen()) showChat(current); };
$("open-settings").addEventListener("click", openSettings);
$("close-settings").addEventListener("click", closeSettings);
addEventListener("keydown", (e) => { if (e.key === "Escape") { if (window.KoraVoice?.hide() || window.KoraCode.hide() || window.KoraPick?.hide()) return; closeMenu(); if (editing) setEdit(false); else closeSettings(); } });
const resetWipe = () => { $("wipe").dataset.sure = ""; $("wipe").textContent = "Bütün sohbetleri sil"; };
$("wipe").addEventListener("click", () => {
  if (!$("wipe").dataset.sure) { $("wipe").dataset.sure = "1"; $("wipe").textContent = "Emin misin? Silmek için tekrar bas"; return; }
  running?.ctrl.abort();
  chats = []; saveChats(); sweep(); showChat(null);
});

/* ---------- Hesap: ayarların en üstünde, menüde de kısa yolu var ---------- */
function drawAccount() {
  const u = session?.user;
  $("account").hidden = $("open-account").hidden = DEMO;
  $("guest").hidden = !!u; $("member").hidden = !u;
  $("open-account-name").textContent = u ? u.name : "Giriş yap";
  if (!u) return;
  $("who").textContent = u.name;
  $("who-mail").textContent = [u.email !== u.name && u.email, BY[u.by] && BY[u.by] + " ile giriş yaptın"].filter(Boolean).join(", ");
  resetLeave();
}
const resetLeave = () => { $("erase").dataset.sure = ""; $("erase").textContent = "Hesabımı sil"; };
for (const b of document.querySelectorAll("[data-login]")) b.addEventListener("click", () => login(b.dataset.login));
$("open-account").addEventListener("click", openSettings);
$("logout").addEventListener("click", () => {
  const old = session; running?.ctrl.abort(); leave(); loginNote("");
  if (old) fetch(URL_BASE + "/auth/v1/logout?scope=local", { method: "POST", headers: { apikey: KEY, authorization: "Bearer " + old.access } }).catch(() => {});
});
$("erase").addEventListener("click", async () => {
  const b = $("erase");
  if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Emin misin? Silmek için tekrar bas"; return; }
  loginNote(""); b.disabled = true;
  try {
    const res = await fetch(URL_BASE + "/functions/v1/chat", { method: "POST", headers: { "content-type": "application/json", apikey: KEY, authorization: "Bearer " + (await token()) }, body: JSON.stringify({ hesap: "sil" }) });
    if (!res.ok || !(await res.json()).silindi) throw new Error();
    running?.ctrl.abort(); leave(); loginNote("Hesabın silindi. Sohbetlerin bu cihazda duruyor.");
  } catch { loginNote("Hesabın şu an silinemedi. Biraz sonra tekrar dene."); }
  b.disabled = false; resetLeave();
});
drawAccount();
if (!DEMO) {
  // APK girişten dönünce burayı çağırır. Uygulama o sırada kapanmışsa adres açılışta alınır
  window.koraLogin = () => { const a = APK?.takeLogin?.(); if (a) finishLogin(a); };
  window.koraLogin();
  if (/[?&](code|error)=/.test(location.search)) { const a = location.href; history.replaceState(null, "", location.pathname); finishLogin(a); }
}

const themeBtns = [...document.querySelectorAll("[data-theme-set]")];
const setTheme = (t) => {
  if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  themeBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.themeSet === t)));
  document.querySelector(".seg").style.setProperty("--i", themeBtns.findIndex((b) => b.dataset.themeSet === t));
  window.KoraGlass?.measure();
  bars();
};
// Telefonun üst çubuğu da seçilen görünüme uyar
const night = matchMedia("(prefers-color-scheme: dark)"), metas = [...document.querySelectorAll("meta[name=theme-color]")].map((m) => [m, m.content]);
let forceDark = false; // sesli konuşma ekranı her zaman siyahtır
const bars = () => {
  const t = forceDark ? "dark" : document.documentElement.dataset.theme, dark = t ? t === "dark" : night.matches;
  for (const [m, own] of metas) m.content = t ? (dark ? "#000000" : "#dfdfe0") : own;
  try { APK?.bars(dark); } catch { /* eski APK */ }
};
night.addEventListener?.("change", bars);
themeBtns.forEach((b) => b.addEventListener("click", () => { save("theme", b.dataset.themeSet); setTheme(b.dataset.themeSet); }));
setTheme(load("theme", ""));

// Vurgu rengi: renklerin kendisi style.css içinde
const ACCENTS = { blue: "Mavi", purple: "Mor", pink: "Pembe", orange: "Turuncu", yellow: "Sarı", green: "Yeşil", mono: "Siyah beyaz" };
const setAccent = (a) => {
  if (!own(ACCENTS, a)) a = "blue";
  document.documentElement.dataset.accent = a;
  $("accent-name").textContent = ACCENTS[a];
  for (const b of $("accents").children) b.setAttribute("aria-pressed", String(b.dataset.accent === a));
};
$("accents").append(...Object.entries(ACCENTS).map(([a, name]) => {
  const b = el("button"); b.type = "button"; b.dataset.accent = a; b.setAttribute("aria-label", name);
  b.addEventListener("click", () => { save("accent", a); setAccent(a); });
  return b;
}));
setAccent(load("accent", "blue"));

/* ---------- Model ----------
   Seçim her soruyla sunucuya gider. Orada her modelin ne kadar düşüneceği ve nasıl cevap vereceği yazar.
   Tam ekran seçme sayfası pick.js içinde. Hız ve düşünme 5 üzerinden. */
const MODELS = {
  saga: { name: "Saga", use: "Saga'yı seç", text: "Kısa sorular ve günlük işler için. Hemen cevap verir, lafı uzatmaz.", speed: 5, think: 1 },
  odin: { name: "Odin", use: "Odin'i seç", text: "Çoğu iş için. Gerektiği kadar düşünür, anlaşılır biçimde anlatır.", speed: 3, think: 3 },
  ragnarok: { name: "Ragnarok", use: "Ragnarok'u seç", text: "Zor işler için. Uzun düşünür, çözümü adım adım gösterir. Cevabı daha geç gelir.", speed: 1, think: 5 },
};
const model = () => { const m = load("model", "odin"); return own(MODELS, m) ? m : "odin"; };
const nameModel = () => { const n = MODELS[model()].name; $("model").firstElementChild.textContent = n; $("model").setAttribute("aria-label", "Model: " + n); };
nameModel();
window.KoraModels = { all: MODELS, get: model, set(m) { save("model", m); nameModel(); tap(); }, tap, still: () => calm.matches || !$("motion").checked };
$("model").addEventListener("click", () => { closeMenu(); input.blur(); window.KoraPick?.show(); });

// Cevap uzunluğu, sunucuya her soruyla birlikte gider
const lengths = [...document.querySelectorAll("[data-length]")];
const setLength = (v) => { lengths.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.length === v))); $("lengths").style.setProperty("--i", Math.max(0, lengths.findIndex((b) => b.dataset.length === v))); };
lengths.forEach((b) => b.addEventListener("click", () => { save("length", b.dataset.length); setLength(b.dataset.length); }));
setLength(load("length", "normal"));

/* ---------- Talimat ve bellek ayarları ---------- */
$("orders").value = load("orders", "");
$("orders").addEventListener("input", () => save("orders", $("orders").value));
$("memory").checked = remembers();
$("memory").addEventListener("change", () => { save("memory", $("memory").checked); drawFacts(); });
function drawFacts() {
  const box = $("known"); box.hidden = !remembers();
  if (!facts.length) { box.replaceChildren(); return; }
  const list = el("ul");
  list.append(...facts.map((f) => {
    const li = el("li"), x = el("button"); x.type = "button"; x.append(icon("i-x")); x.setAttribute("aria-label", "Unut: " + f);
    x.addEventListener("click", () => { facts = facts.filter((o) => o !== f); saveFacts(); });
    li.append(el("span", "", f), x); return li;
  }));
  box.replaceChildren(list);
}
drawFacts();

/* ---------- Ses: ekranı ve ses akışı voice.js içinde ---------- */
window.KoraTalk = {
  demo: DEMO, tap, hush, note: photoNote,
  bars: (on) => { forceDark = on; bars(); },
  awake: (on) => { try { APK?.awake?.(on); } catch { /* eski APK */ } }, // konuşurken ekran kapanmasın
  ready: () => { canTalk = window.KoraVoice.ready(); drawSend(); },
  // Tek kullanımlık giriş kodunu alır. deneme: kaçıncı ses modeli
  async start(deneme) {
    const { eskiler, ...own } = personal({ msgs: [] }), msgs = (current?.msgs || []).filter((m) => m.text).slice(-HISTORY).map((m) => ({ role: m.role, content: m.text.slice(0, 700) }));
    let res;
    try { res = await serverCall(() => ({ body: JSON.stringify({ sesli: true, deneme, messages: msgs, ...own }), type: "application/json" })); }
    catch (e) { throw e instanceof KoraError ? e : new KoraError("Bağlantı kurulamadı. Tekrar dene."); }
    const j = await res.json().catch(() => null);
    if (res.ok && j?.kod) return j;
    const e = new KoraError(res.status === 400 ? "Sesli konuşma için sunucudaki kodun yenilenmesi gerekiyor." : j?.error || "Sesli konuşma şu an açılamadı."); e.next = !!j?.neden; throw e;
  },
  // Konuşulanlar sohbete yazı olarak eklenir
  add(mine, hers, { links, kept } = {}) {
    mine = mine.replace(/\bCora\b/g, "Kora"); hers = hers.replace(/\bCora\b/g, "Kora");
    if (!current) { current = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: titleOf(mine === "(Sesli mesaj)" ? hers : mine), at: 0, msgs: [] }; chats.push(current); }
    current.msgs.push({ role: "user", text: mine.slice(0, 8000) }, { role: "assistant", text: hers, ...(links?.length ? { links: links.slice(0, 6) } : {}), ...(kept ? { kept } : {}) }); current.at = Date.now(); saveChats();
  },
  async search(sorgu) {
    const res = await serverCall(() => ({ body: JSON.stringify({ sesliArama: sorgu }), type: "application/json" }));
    if (!res.ok) throw new Error(); return res.json();
  },
  keep(t) {
    t = t.replace(/\s+/g, " ").trim().slice(0, 160);
    if (!remembers() || t.length < 3 || /\d[\d\s().-]{6,}\d|@|şifre|sifre|parola|password/i.test(t)) return null;
    if (!facts.some((x) => same(x) === same(t))) { facts.push(t); facts = facts.slice(-MAX_FACTS); saveFacts(); }
    return t;
  },
  done: () => drawChat(),
  async write(wav, signal) {
    if (DEMO) throw new KoraError("Deneme modunda sesle yazılamıyor");
    let res;
    try { res = await serverCall(() => ({ body: wav, type: "audio/wav" }), signal); } catch (e) { throw e instanceof KoraError ? e : new KoraError("Bağlantı kurulamadı"); }
    const j = await res.json().catch(() => null);
    if (!res.ok || typeof j?.metin !== "string") throw new KoraError(j?.error || "Ses yazıya çevrilemedi");
    return j.metin.replace(/\bCora\b/g, "Kora");
  },
  put(t) { const v = input.value.trimEnd(); input.value = (v ? v + " " + t : t).slice(0, 8000); if (!editing) save("draft", input.value); grow(); drawSend(); glow(); tap(); },
};
async function serverCall(make, signal) {
  const send = async () => { const { body, type } = make(); return fetch(URL_BASE + "/functions/v1/chat", { method: "POST", headers: { "content-type": type, apikey: KEY, authorization: "Bearer " + (await token()) }, body, signal }); };
  const res = await send();
  if (res.status !== 401) return res;
  if (session?.user) session.exp = 0; else session = null; // oturum sunucuda silinmiş olabilir, bir kez yenile
  return send();
}

/* ---------- Telefona ekleme ---------- */
const IN_APK = location.hostname === "appassets.androidplatform.net";
const INSTALLED = IN_APK || navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
if (!INSTALLED && IOS) {
  $("install-text").textContent = "Safari'de Paylaş düğmesine bas, listeden \"Ana Ekrana Ekle\"yi seç. Kora ana ekranında bir uygulama gibi açılır.";
  $("install").hidden = false;
}
let prompt = null;
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault(); prompt = e;
  $("install-text").textContent = "Kora'yı bu cihaza uygulama olarak ekleyebilirsin.";
  $("install-btn").hidden = $("install").hidden = false;
});
$("install-btn").addEventListener("click", () => { prompt?.prompt(); prompt = null; $("install").hidden = true; });
if ("serviceWorker" in navigator && !IN_APK) navigator.serviceWorker.register("sw.js").catch(() => {});

/* ---------- Hareketli arka plan ---------- */
addEventListener("load", () => {
  const G = window.KoraGlass, box = $("motion"), btn = $("gyro");
  if (!G) return;
  // Cam geçirgenliği: 0 dolgun, 50 normal, 100 neredeyse saydam
  const clear = $("clear");
  const setClear = () => { $("clear-val").textContent = "%" + clear.value; clear.style.setProperty("--v", clear.value / 100); G.setClear(clear.value / 100); };
  clear.value = load("clear", 50); setClear();
  clear.addEventListener("input", setClear);
  clear.addEventListener("change", () => save("clear", +clear.value));
  box.checked = load("motion", !calm.matches);
  G.setMotion(box.checked);
  const offer = () => { btn.hidden = !(G.needsAsk && box.checked && !G.hasGyro() && load("gyro", null) !== false); };
  const ask = async () => { save("gyro", await G.ask()); offer(); };
  box.addEventListener("change", () => { save("motion", box.checked); G.setMotion(box.checked); if (box.checked && G.needsAsk) ask(); else offer(); });
  btn.addEventListener("click", ask);
  addEventListener("kora-motion", () => { btn.hidden = true; });
  // Jiroskop bir saniyede kendiliğinden gelmediyse izin gerekiyordur (iPhone).
  // Daha önce izin verildiyse düğme çıkmaz, ilk dokunuşta yeniden bağlanır.
  setTimeout(() => {
    if (load("gyro", null) && G.needsAsk && box.checked && !G.hasGyro()) addEventListener("click", ask, { once: true });
    else offer();
  }, 1000);
});

/* ---------- Klavye açılınca yazı kutusu görünür kalsın ---------- */
const vv = window.visualViewport;
if (vv) {
  const fit = () => { if (vv.scale > 1.01) return; const stick = nearEnd(); document.documentElement.style.setProperty("--h", vv.height + "px"); scrollTo(0, 0); if (stick) toEnd(); };
  vv.addEventListener("resize", fit);
  fit();
}

// Android geri tuşu: önce açık menüyü ya da ayarları kapatır
window.koraBack = () => {
  if (window.KoraVoice?.hide()) return true;
  if (window.KoraCode.hide()) return true;
  if (window.KoraPick?.hide()) return true;
  if (document.body.classList.contains("menu")) { closeMenu(); return true; }
  if (editing) { setEdit(false); return true; }
  if (settingsOpen()) { closeSettings(); return true; }
  return false;
};

$("demo").hidden = !DEMO; $("note").hidden = DEMO; // deneme modunda uyarının yerini alır
drawChat();
}
