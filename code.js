"use strict";
/* Kod kutusu: renklendirme, dosya adı ve Kora'nın yazdığı kodu uygulama içinde çalıştırma */
{
const get = (id) => document.getElementById(id);
const NAMES = { js: "JavaScript", ts: "TypeScript", py: "Python", html: "HTML", css: "CSS", json: "JSON", java: "Java", c: "C", cpp: "C++", cs: "C#", sh: "Terminal", sql: "SQL", kt: "Kotlin", swift: "Swift", php: "PHP", go: "Go", rs: "Rust", rb: "Ruby", xml: "XML", svg: "SVG", yaml: "YAML", md: "Markdown", ino: "Arduino", lua: "Lua", dart: "Dart" };
const SAME = { javascript: "js", jsx: "js", mjs: "js", node: "js", typescript: "ts", tsx: "ts", python: "py", python3: "py", htm: "html", "c++": "cpp", "c#": "cs", csharp: "cs", bash: "sh", shell: "sh", zsh: "sh", console: "sh", powershell: "sh", kotlin: "kt", golang: "go", rust: "rs", ruby: "rb", yml: "yaml", markdown: "md", arduino: "ino" };
const WORDS = "abstract|and|as|assert|async|await|bool|boolean|break|byte|case|catch|char|class|const|continue|def|default|del|delete|do|double|elif|else|enum|except|export|extends|false|False|final|finally|float|fn|for|foreach|from|func|function|fun|global|if|implements|import|in|include|instanceof|int|interface|is|lambda|let|long|loop|match|mut|new|nil|None|not|null|or|override|package|pass|private|protected|pub|public|raise|return|self|static|str|string|struct|super|switch|template|this|throw|throws|true|True|try|type|typedef|typeof|undefined|unsigned|use|using|val|var|void|when|while|with|yield";
const SQL = "select|from|where|insert|into|values|update|set|delete|create|table|drop|alter|join|left|right|inner|outer|on|group|by|order|having|limit|and|or|not|null|primary|key|as|distinct|union|in|like";
const STR = "\"(?:\\\\.|[^\"\\\\\\n])*\"?|'(?:\\\\.|[^'\\\\\\n])*'?", NUM = "\\b(?:0x[\\da-fA-F]+|\\d[\\d_]*(?:\\.\\d+)?)\\b";
// Sıra önemli: yorum, yazı, sayı, anahtar sözcük, işlev adı
const rules = (comment, string, words, flags) => new RegExp(`(${comment})|(${string})|(${NUM})|\\b(${words})\\b|([A-Za-z_]\\w*)(?=\\s*\\()`, "g" + flags);
const SLASH = "\\/\\*[\\s\\S]*?(?:\\*\\/|$)|\\/\\/[^\\n]*", HASH = "#[^\\n]*";
function rule(lang) {
  if (lang === "py") return rules(HASH, `"""[\\s\\S]*?(?:"""|$)|'{3}[\\s\\S]*?(?:'{3}|$)|${STR}`, WORDS, "");
  if (["sh", "yaml", "rb"].includes(lang)) return rules(HASH, STR, WORDS, "");
  if (lang === "sql") return rules("--[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/", STR, SQL, "i");
  if (lang === "css") return rules("\\/\\*[\\s\\S]*?(?:\\*\\/|$)", STR + "|#[\\da-fA-F]{3,8}\\b", "@[\\w-]+|[\\w-]+(?=\\s*:)", "");
  return rules(SLASH, STR + "|`(?:\\\\.|[^`\\\\])*`?", WORDS, "");
}
const span = (cls, text) => { const s = document.createElement("span"); s.className = cls; s.textContent = text; return s; };
function plain(out, text, lang) {
  const re = rule(lang); let at = 0, m;
  while ((m = re.exec(text))) {
    if (!m[0]) { re.lastIndex++; continue; }
    if (m.index > at) out.push(text.slice(at, m.index));
    out.push(span(m[1] ? "c-note" : m[2] ? "c-text" : m[3] ? "c-num" : m[4] ? "c-word" : "c-name", m[0]));
    at = re.lastIndex;
  }
  out.push(text.slice(at));
}
function markup(out, text) {
  const re = /(<!--[\s\S]*?(?:-->|$))|(<(script|style)\b[^>]*>)([\s\S]*?)(?=<\/\3|$)|(<\/?[A-Za-z!][^>]*>?)/gi; let at = 0, m;
  const tag = (t) => { const r = /("[^"]*"?|'[^']*'?)|(<\/?[\w!-]+|\/?>)|([\w:@-]+)(?==)/g; let i = 0, k; while ((k = r.exec(t))) { if (k.index > i) out.push(t.slice(i, k.index)); out.push(span(k[1] ? "c-text" : k[2] ? "c-word" : "c-name", k[0])); i = r.lastIndex; } out.push(t.slice(i)); };
  while ((m = re.exec(text))) {
    if (m.index > at) out.push(text.slice(at, m.index));
    if (m[1]) out.push(span("c-note", m[1])); else if (m[2]) { tag(m[2]); plain(out, m[4], m[3].toLowerCase() === "style" ? "css" : "js"); } else tag(m[5]);
    at = re.lastIndex;
  }
  out.push(text.slice(at));
}
const langOf = (raw, text) => {
  const l = (raw || "").toLowerCase(), k = SAME[l] || l;
  return k || (/^\s*(<!doctype html|<html)/i.test(text) ? "html" : "");
};
function paint(code, lang) {
  const text = code.textContent;
  if (!lang || !NAMES[lang] || lang === "md" || text.length > 60000) return;
  const out = [];
  if (["html", "xml", "svg"].includes(lang)) markup(out, text); else plain(out, text, lang);
  code.replaceChildren(...out);
}

/* ---------- Çalıştırma ---------- */
const runnable = (lang, text) => lang === "html" || lang === "svg" || (lang === "js" && !/\brequire\s*\(|^\s*import\s|\bprocess\.|\bDeno\./m.test(text));
const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:";
// Kapalı kutuda çalışan kodun hatasını dışarı bildirir, localStorage yerine geçici bir depo verir
const SHIM = `(function(){var P=parent,n=0,say=function(t){if(n++<5)P.postMessage({koraHata:String(t).slice(0,400)},"*")};
addEventListener("error",function(e){if(e.message)say(e.message+(e.lineno&&__LINE__!==null?" (satır "+(e.lineno+__LINE__)+")":""))});
addEventListener("unhandledrejection",function(e){say(e.reason&&e.reason.message||e.reason)});
try{Object.defineProperty(window,"KoraAndroid",{value:undefined})}catch(e){try{window.KoraAndroid=undefined}catch(x){}}
function S(){var m=new Map();return{getItem:function(k){k=String(k);return m.has(k)?m.get(k):null},setItem:function(k,v){m.set(String(k),String(v))},removeItem:function(k){m.delete(String(k))},clear:function(){m.clear()},key:function(i){return Array.from(m.keys())[i]||null},get length(){return m.size}}}
["localStorage","sessionStorage"].forEach(function(k){try{Object.defineProperty(window,k,{value:S(),configurable:true})}catch(e){}})})();`;
const CONSOLE = `<body style="margin:0;background:#fff;color:#111"><pre id="kora-out" style="margin:0;padding:20px;font:15px/1.6 ui-monospace,Menlo,monospace;white-space:pre-wrap;overflow-wrap:anywhere"></pre><script>(function(){var o=document.getElementById("kora-out"),n=0,f=function(x){try{return typeof x==="string"?x:x instanceof Error?String(x):typeof x==="object"?JSON.stringify(x,null,1):String(x)}catch(e){return String(x)}};["log","info","warn","error","debug"].forEach(function(k){console[k]=function(){if(n++<2000)o.append(Array.prototype.map.call(arguments,f).join(" ")+"\\n")}})})()<\/script>`;
function page(lang, text, mates) {
  let body = text;
  if (lang === "svg") body = `<body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#fff">${text}`;
  else if (lang === "js") body = CONSOLE + "<script>\n" + text.replace(/<\/script/gi, "<\\/script") + "\n<\/script>";
  else {
    // Kod üç ayrı kutuda geldiyse CSS ve JavaScript sayfaya eklenir
    if (/<link[^>]+href=["'][^"':]+\.css/i.test(text)) body = mates.filter((m) => m.lang === "css").map((m) => `<style>${m.text}</style>`).join("") + body;
    if (/<script[^>]+src=["'][^"':]+\.js/i.test(text)) body += mates.filter((m) => m.lang === "js").map((m) => `<script>${m.text.replace(/<\/script/gi, "<\\/script")}<\/script>`).join("");
  }
  const type = body.match(/^\s*<!doctype[^>]*>/i), rest = type ? body.slice(type[0].length) : body;
  const head = `<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}">${/name=["']?viewport/i.test(text) ? "" : '<meta name="viewport" content="width=device-width,initial-scale=1">'}<script>`;
  // Tarayıcı satırı script etiketinden başlayarak sayar. Birden çok script varsa hangisi olduğu bilinmez, satır yazılmaz
  const tags = [...text.matchAll(/<script\b[^>]*>/gi)];
  const line = lang === "js" ? -1 : tags.length === 1 && body.includes(text) ? text.slice(0, tags[0].index + tags[0][0].length).split("\n").length - 1 : null;
  return head + SHIM.replace(/__LINE__/g, String(line)) + "<\/script>" + rest;
}
const view = get("run"), box = get("run-box"), err = get("run-err");
let doc = "", frame = null, back = null, mend = null;
function start() {
  err.hidden = true; box.replaceChildren();
  const f = frame = document.createElement("iframe");
  f.setAttribute("sandbox", "allow-scripts allow-modals"); f.title = "Kodun sonucu"; f.src = "run.html";
  f.addEventListener("load", () => { if (frame === f) { f.contentWindow.postMessage(doc, "*"); f.focus(); } }, { once: true });
  box.append(f);
}
addEventListener("message", (e) => {
  if (!frame || e.source !== frame.contentWindow || typeof e.data?.koraHata !== "string") return;
  err.hidden = false; err.firstElementChild.textContent = e.data.koraHata.slice(0, 400);
});
function hide() {
  if (view.hidden) return false;
  view.hidden = true; frame = null; box.replaceChildren(); document.body.classList.remove("running"); back?.focus({ preventScroll: true });
  window.KoraGlass?.kick(300); return true;
}
function run(lang, text, mates, onFix) {
  doc = page(lang, text, mates); mend = onFix; back = document.activeElement;
  view.hidden = false; document.body.classList.add("running"); start(); get("run-close").focus({ preventScroll: true });
}
get("run-close").addEventListener("click", hide);
get("run-again").addEventListener("click", start);
get("run-fix").addEventListener("click", () => { const t = err.firstElementChild.textContent, go = mend; hide(); go?.(t); });
window.KoraCode = { langOf, paint, runnable, run, hide, name: (l) => NAMES[l] || l || "Kod", file: (l) => "kora-kod." + (NAMES[l] ? l : "txt") };
}
