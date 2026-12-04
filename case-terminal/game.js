/* Case Terminal: a full-screen, keyboard-driven text game over this repository's tickets.
 *
 * It reads the same public files the repository ships (game/tickets.json, game/menus/, the ticket folders,
 * enrichment/, game/debriefs/) and never changes them. Everything taken from those files is inserted as text
 * (textContent / text nodes), never as HTML: the logs deliberately contain hostile strings.
 * Progress (notes, pinned rows, hints, your call) is kept only in this browser's localStorage.
 */
"use strict";
(() => {
  // where the case files are: the page says (meta data-root); default is the folder above (inside the dataset repo).
  // On the arcade site the terminal reads them from /dfir-case-game/, the same web address, so the CSP allows it.
  const meta = (n) => { const m = document.querySelector(`meta[name="${n}"]`); return m ? m.content : ""; };
  const ROOT = new URL(meta("data-root") || "../", location.href);
  const NIGHT_SHIFT = meta("night-shift") || "https://hsiawen-hull.github.io/arcade/night-shift/";
  const $screen = document.getElementById("screen");
  const $keys = document.getElementById("keys");
  const $crumb = document.getElementById("crumb");
  const $status = document.getElementById("status");

  // ---------------------------------------------------------------- small helpers
  function el(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k === "style") e.style.cssText = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : String(v));
    }
    for (const c of kids.flat(Infinity)) {
      if (c === null || c === undefined || c === false) continue;
      e.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return e;
  }
  const store = {
    get(k, d) { try { const v = localStorage.getItem("dcg:" + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("dcg:" + k, JSON.stringify(v)); } catch (e) { /* private mode: keep going */ } },
  };
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const cache = new Map();
  function url(path, base) { return new URL(path, base || ROOT); }
  async function getText(u) {
    const k = String(u);
    if (!cache.has(k)) cache.set(k, fetch(k, { credentials: "omit" }).then(r => {
      if (!r.ok) throw new Error(r.status + " " + k);
      return r.text();
    }));
    return cache.get(k);
  }
  async function getJSON(u) { return JSON.parse(await getText(u)); }
  async function getBytes(u) {
    const r = await fetch(String(u), { credentials: "omit" });
    if (!r.ok) throw new Error(r.status + " " + u);
    return new Uint8Array(await r.arrayBuffer());
  }
  function inRepo(u) { return u.origin === ROOT.origin && u.pathname.startsWith(ROOT.pathname); }

  // ---------------------------------------------------------------- theme
  const theme = store.get("theme", "terminal");
  if (theme === "paper") document.documentElement.dataset.theme = "paper";
  function toggleTheme() {
    const now = document.documentElement.dataset.theme === "paper" ? "terminal" : "paper";
    if (now === "paper") document.documentElement.dataset.theme = "paper"; else delete document.documentElement.dataset.theme;
    store.set("theme", now);
  }

  // ---------------------------------------------------------------- screen stack
  const stack = [];
  function push(s) { stack.push(s); show(); }
  function pop() { if (stack.length > 1) { stack.pop(); show(); } }
  function replace(s) { stack.pop(); stack.push(s); show(); }
  function cur() { return stack[stack.length - 1]; }
  function show() {
    const s = cur();
    $crumb.textContent = "HARBORVIEW SOC · " + (s.crumb || "CASE TERMINAL");
    $status.textContent = s.status ? s.status() : "";
    $screen.replaceChildren();
    s.mount($screen);
    renderKeys();
    requestAnimationFrame(() => { if (s.layout) s.layout(); });
  }
  function renderKeys() {
    const s = cur();
    const ks = (s.keys ? s.keys() : []).concat(stack.length > 1 ? [["Esc", "back", () => s.back ? s.back() : pop()]] : []);
    $keys.replaceChildren(...ks.map(([k, label, fn]) =>
      el("button", { type: "button", onclick: (e) => { e.preventDefault(); fn(); } }, el("b", { text: k }), " " + label)));
  }
  window.addEventListener("resize", () => { const s = cur(); if (s && s.layout) s.layout(); });
  document.addEventListener("keydown", (e) => {
    const s = cur();
    const typing = e.target.matches && e.target.matches("input, textarea");
    if (typing && e.key !== "Escape" && !(e.key === "Enter" && (e.ctrlKey || e.metaKey))) return;
    if (s.key && s.key(e)) { e.preventDefault(); return; }
    if (e.key === "Escape" || (e.key === "Backspace" && !typing)) { e.preventDefault(); s.back ? s.back() : pop(); }
  });

  // footer buttons for a menu screen (they also make the game usable on a touch screen)
  function navKeys(getMenu, enterLabel) {
    const k = (key) => () => { const m = getMenu(); if (m) m.key({ key }); };
    return [["▲", "up", k("ArrowUp")], ["▼", "down", k("ArrowDown")], ["Enter", enterLabel || "select", k("Enter")]];
  }

  // ---------------------------------------------------------------- menu: highlighted bar, paged, no scrollbar
  function Menu(items, opts) {
    opts = opts || {};
    const ul = el("ul", { class: "menu", role: "listbox" });
    const m = { el: ul, items, sel: 0, cap: 1 };
    const selectable = (i) => items[i] && !items[i].sep;
    m.sel = items.findIndex((x, i) => selectable(i));
    if (opts.start !== undefined && selectable(opts.start)) m.sel = opts.start;
    function draw() {
      ul.replaceChildren(...items.map((it, i) => {
        const li = el("li", { class: [it.sep ? "sep" : "", it.done ? "done" : "", i === m.sel ? "sel" : ""].join(" ").trim(),
          role: it.sep ? "presentation" : "option", "aria-selected": i === m.sel ? "true" : "false",
          onclick: () => { if (selectable(i)) { m.sel = i; draw(); changed(); activate(); } } },
        it.label);
        return li;
      }));
      // show one page of items around the selection; never a scrollbar
      const first = ul.firstElementChild;
      const h = first ? first.getBoundingClientRect().height || 22 : 22;
      m.cap = Math.max(1, Math.floor(ul.clientHeight / h) || items.length);
      const start = Math.floor(Math.max(0, m.sel) / m.cap) * m.cap;
      [...ul.children].forEach((li, i) => { li.hidden = i < start || i >= start + m.cap; });
      if (opts.pager) {
        const pages = Math.ceil(items.length / m.cap);
        opts.pager.textContent = pages > 1 ? `page ${Math.floor(start / m.cap) + 1} of ${pages}` : "";
      }
    }
    function changed() { if (opts.onChange) opts.onChange(items[m.sel], m.sel); }
    function activate() { const it = items[m.sel]; if (it && it.action) it.action(it); }
    function move(d) {
      let i = m.sel;
      for (let n = 0; n < items.length; n++) {
        i = clamp(i + d, 0, items.length - 1);
        if (selectable(i)) break;
      }
      if (selectable(i) && i !== m.sel) { m.sel = i; draw(); changed(); }
    }
    m.draw = draw;
    m.key = (e) => {
      if (e.key === "ArrowDown" || e.key === "j") { move(1); return true; }
      if (e.key === "ArrowUp" || e.key === "k") { move(-1); return true; }
      if (e.key === "PageDown") { move(m.cap); return true; }
      if (e.key === "PageUp") { move(-m.cap); return true; }
      if (e.key === "Home") { m.sel = -1; move(1); return true; }
      if (e.key === "Enter") { activate(); return true; }
      if (/^[1-9]$/.test(e.key)) {
        const numbered = items.map((it, i) => i).filter(selectable);
        const i = numbered[Number(e.key) - 1];
        if (i !== undefined) { m.sel = i; draw(); changed(); activate(); return true; }
      }
      return false;
    };
    m.current = () => items[m.sel];
    m.changed = changed;
    return m;
  }

  // ---------------------------------------------------------------- pane: content moves a page at a time
  function Pane(content, pagerEl) {
    const inner = el("div", { class: "inner" }, content);
    const box = el("div", { class: "pane" }, inner);
    const p = { el: box, off: 0 };
    function lineH() { return parseFloat(getComputedStyle(box).lineHeight) || 22; }
    function upd() {
      const max = Math.max(0, inner.scrollHeight - box.clientHeight);
      p.off = clamp(p.off, 0, max);
      inner.style.transform = `translateY(${-p.off}px)`;
      if (pagerEl) {
        const step = Math.max(1, box.clientHeight - lineH());
        const pages = max > 0 ? Math.ceil(max / step) + 1 : 1;
        pagerEl.textContent = pages > 1 ? `page ${Math.min(pages, Math.round(p.off / step) + 1)} of ${pages} · PgDn/PgUp` : "";
      }
    }
    p.layout = upd;
    p.page = (d) => { p.off += d * Math.max(1, box.clientHeight - lineH()); upd(); };
    p.top = () => { p.off = 0; upd(); };
    p.set = (node) => { inner.replaceChildren(node); p.off = 0; upd(); };
    p.key = (e) => {
      if (e.key === "PageDown" || e.key === " ") { p.page(1); return true; }
      if (e.key === "PageUp") { p.page(-1); return true; }
      return false;
    };
    return p;
  }

  // ---------------------------------------------------------------- data: game files
  let TICKETS = null, SOURCES = null;
  async function tickets() { return TICKETS || (TICKETS = await getJSON(url("game/tickets.json"))); }
  async function sources() { return SOURCES || (SOURCES = await getJSON(url("game/log-sources.json"))); }
  const menuOf = (tid) => getJSON(url(`game/menus/${tid}.json`));
  const debriefOf = (tid) => getJSON(url(`game/debriefs/${tid}.json`));

  // the ticket page holds the sections; read its text only (DOMParser never runs scripts)
  async function ticketSections(t) {
    const html = await getText(url(`${t.folder}/ticket-${t.ticket}.html`));
    // only the text is used; drop style blocks first so the parse doesn't trip this page's style policy
    const doc = new DOMParser().parseFromString(html.replace(/<style[\s\S]*?<\/style>/gi, ""), "text/html");
    const out = {};
    let curH = null;
    const card = [...doc.querySelectorAll(".card")][1];
    if (!card) return out;
    for (const n of card.children) {
      if (n.tagName === "H2") { curH = n.textContent.trim(); out[curH] = []; continue; }
      if (!curH) continue;
      if (n.tagName === "P") out[curH].push({ t: "p", text: n.textContent.trim() });
      else if (n.tagName === "OL" || n.tagName === "UL")
        [...n.children].forEach((li, i) => out[curH].push({ t: n.tagName === "OL" ? `${i + 1}.` : "-", text: li.textContent.trim() }));
      else if (n.tagName === "BLOCKQUOTE") out[curH].push({ t: "q", text: n.textContent.trim() });
    }
    return out;
  }
  // break a long run of sentences into short paragraphs (two sentences each) so it reads with line breaks
  function paras(text, per) {
    per = per || 2;
    // split only where a sentence ends AND a space follows, so "1.6 s" and "198.18.17.88" stay whole
    const sents = String(text || "").split(/(?<=[.!?]["')\]]*)\s+/).filter(Boolean);
    const out = [];
    for (let i = 0; i < sents.length; i += per) out.push(el("p", { text: sents.slice(i, i + per).join(" ").trim() }));
    return out;
  }
  function blocks(list) {
    return (list || []).map(b => b.t === "p" ? el("p", { text: b.text })
      : b.t === "q" ? el("p", { class: "dim", text: "“" + b.text + "”" })
      : el("div", { class: "item" }, el("span", { class: "num", text: b.t === "-" ? "•" : b.t }), el("span", { text: b.text })));
  }

  // ---------------------------------------------------------------- log parsing (all output is plain strings)
  function parseCSV(t) {
    const rows = []; let row = [], f = "", q = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === ",") { row.push(f); f = ""; }
      else if (c === "\n") { row.push(f); rows.push(row); row = []; f = ""; }
      else if (c !== "\r") f += c;
    }
    if (f !== "" || row.length) { row.push(f); rows.push(row); }
    return rows;
  }
  const show_ = (v) => v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  function fromObjects(objs) {
    const cols = [];
    for (const o of objs.slice(0, 500)) for (const k of Object.keys(o)) if (!cols.includes(k)) cols.push(k);
    return { cols, rows: objs.map(o => cols.map(c => show_(o[c]))) };
  }
  function flatten(o, pre, out) {
    out = out || [];
    if (o && typeof o === "object") {
      for (const [k, v] of Object.entries(o)) flatten(v, pre ? (Array.isArray(o) ? `${pre}[${k}]` : `${pre}.${k}`) : k, out);
    } else out.push([pre, show_(o)]);
    return out;
  }
  function parseLog(text) {
    const lines = text.split(/\r?\n/).filter(l => l.length);
    const fields = lines.find(l => l.startsWith("#Fields:"));
    if (fields) {   // IIS W3C: the #Fields line names the columns (it can differ between files)
      const cols = fields.slice(8).trim().split(/\s+/);
      return { cols, rows: lines.filter(l => !l.startsWith("#")).map(l => l.split(" ")), note: "Columns come from this file's #Fields line." };
    }
    const apache = /^(\S+) (\S+) (\S+) \[([^\]]+)\] "((?:[^"\\]|\\.)*)" (\d{3}) (\S+) "((?:[^"\\]|\\.)*)" "((?:[^"\\]|\\.)*)"/;
    if (lines.length && apache.test(lines[0])) {
      const cols = ["client", "ident", "user", "time", "request", "status", "bytes", "referrer", "user_agent"];
      return { cols, rows: lines.map(l => { const m = l.match(apache); return m ? m.slice(1) : [l, "", "", "", "", "", "", "", ""]; }) };
    }
    const kvRe = /(\w+)=("([^"]*)"|\S+)/g;
    if (lines.length && (lines[0].match(kvRe) || []).length >= 3) {   // key=value (firewall)
      const objs = lines.map(l => { const o = {}; for (const m of l.matchAll(kvRe)) o[m[1]] = m[3] !== undefined ? m[3] : m[2]; return o; });
      return fromObjects(objs);
    }
    return { cols: ["line"], rows: lines.map(l => [l]) };
  }
  function pdfStrings(bytes) {
    const out = []; let run = "";
    for (const b of bytes) {
      if (b >= 32 && b < 127) run += String.fromCharCode(b);
      else { if (run.length >= 4) out.push(run); run = ""; }
    }
    if (run.length >= 4) out.push(run);
    return out.join("\n");
  }
  async function loadFile(fileUrl) {
    const name = fileUrl.pathname.split("/").pop().toLowerCase();
    if (name.endsWith(".pdf")) return { kind: "text", text: pdfStrings(await getBytes(fileUrl)),
      banner: "Shown as the PDF's readable text only. It is never opened as a document, and links in it don't work here." };
    const text = await getText(fileUrl);
    if (name.endsWith(".csv")) { const r = parseCSV(text); return { kind: "table", cols: r[0] || [], rows: r.slice(1) }; }
    if (name.endsWith(".jsonl")) return { kind: "table", ...fromObjects(text.split("\n").filter(Boolean).map(l => { try { return JSON.parse(l); } catch (e) { return { line: l }; } })) };
    if (name.endsWith(".json")) { let o; try { o = JSON.parse(text); } catch (e) { o = { text }; } return { kind: "table", cols: ["field", "value"], rows: flatten(o) }; }
    if (name.endsWith(".log")) return { kind: "table", ...parseLog(text) };
    return { kind: "text", text, banner: name.endsWith(".eml") ? "An email, shown as plain text. Links in it don't work here." : "" };
  }

  // ---------------------------------------------------------------- per-ticket progress (this browser only)
  function progress(tid) { return store.get("t:" + tid, { pins: [], notes: "", hint: { step: 0, rung: 0 }, call: null }); }
  function save(tid, p) { store.set("t:" + tid, p); }

  // ================================================================ screens
  function Title() {
    let menu;
    return {
      crumb: "CASE TERMINAL",
      mount(root) {
        const logo = el("div", { class: "logo hide-narrow", text:
          "  ___   _   ___ ___   _____ ___ ___ __  __ ___ _  _   _   _    \n" +
          " / __| /_\\ / __| __| |_   _| __| _ \\  \\/  |_ _| \\| | /_\\ | |   \n" +
          "| (__ / _ \\\\__ \\ _|    | | | _||   / |\\/| || || .` |/ _ \\| |__ \n" +
          " \\___/_/ \\_\\___/___|   |_| |___|_|_\\_|  |_|___|_|\\_/_/ \\_\\____|" });
        menu = Menu([
          { label: "Start a case", action: () => push(TicketList()) },
          { label: "How to play", action: () => push(TextScreen("HOW TO PLAY", howTo())) },
          { label: "Log guide: what each kind of log is", action: () => push(Guide()) },
          { label: "Switch colours (terminal / paper)", action: () => { toggleTheme(); } },
          { label: "About these cases", action: () => push(TextScreen("ABOUT", about())) },
          { label: "Play Night Shift (the arcade defence game)", action: () => { location.href = new URL(NIGHT_SHIFT, location.href).href; } },
          { label: "Back to the arcade menu", action: () => { location.href = new URL("../", new URL(NIGHT_SHIFT, location.href)).href; } },
        ]);
        root.append(logo,
          el("p", { class: "dim", text: "Fifteen security tickets from a made-up organisation. Pull the logs, work out what happened, make your call, then see how an analyst would work it." }),
          el("div", { class: "box fill" }, menu.el));
      },
      layout() { menu.draw(); },
      keys: () => navKeys(() => menu),
      key: (e) => menu.key(e),
    };
  }
  function howTo() {
    return [
      el("h2", { text: "Moving around" }),
      el("p", { text: "Arrow keys move the highlight. Enter selects. Esc goes back. Number keys pick a menu line directly. PgDn and PgUp turn the page. On a phone, tap a line, and use the buttons at the bottom." }),
      el("h2", { text: "Working a case" }),
      el("div", { class: "item" }, el("span", { class: "num", text: "1." }), el("span", { text: "Read the briefing: what happened, and what you need to find out." })),
      el("div", { class: "item" }, el("span", { class: "num", text: "2." }), el("span", { text: "Pull a log. Each one says what it is, when it helps, and where you'd find it at work." })),
      el("div", { class: "item" }, el("span", { class: "num", text: "3." }), el("span", { text: "In a log, press / to filter rows, Enter to see a whole row, and n to pin a row to your case board." })),
      el("div", { class: "item" }, el("span", { class: "num", text: "4." }), el("span", { text: "Stuck? Take a hint. Each hint gives one more step, never the answer." })),
      el("div", { class: "item" }, el("span", { class: "num", text: "5." }), el("span", { text: "Make your call: what happened, the rows that support it, and how sure you are. Then read the debrief." })),
      el("h2", { text: "Good habits" }),
      el("p", { text: "Check each file's time zone before comparing times. A row shows what was recorded, nothing more: if something isn't in the logs, it may not have happened, or it may not have been recorded." }),
      el("p", { text: "Your notes and pinned rows stay in this browser only." }),
    ];
  }
  function about() {
    return [
      el("p", { text: "Everything here is invented: the organisation, the people, the websites, the codes and phone numbers. The IP addresses come from ranges set aside for testing, so no real network has used them." }),
      el("p", { text: "The lookups are laid out like real services (AbuseIPDB, GreyNoise, VirusTotal and others), but every value was made up for these cases. They say nothing about any real address, website, file or company." }),
      el("p", { text: "Treat every file as evidence. Some of it is deliberately hostile, so this game shows it as plain text only and never opens links or documents." }),
      el("p", { text: "Each debrief contains the answer. Open it only after you've made your call." }),
      el("p", { class: "dim", text: "The same cases can be played with an AI agent, or worked by hand: see the repository's README." }),
    ];
  }
  function TextScreen(title, nodes) {
    let pane; const pager = el("div", { class: "pager" });
    return {
      crumb: title,
      mount(root) { pane = Pane(el("div", {}, nodes), pager); root.append(el("h1", { text: title }), el("div", { class: "box fill" }, pane.el), pager); },
      layout() { pane.layout(); },
      keys: () => [["PgDn", "next page", () => pane.page(1)], ["PgUp", "previous", () => pane.page(-1)]],
      key: (e) => pane.key(e),
    };
  }

  function TicketList() {
    let menu; const pager = el("div", { class: "pager" }); const detail = el("div");
    return {
      crumb: "CHOOSE A CASE",
      mount(root) {
        root.append(el("h1", { text: "Choose a case" }));
        const wrap = el("div", { class: "split" });
        const left = el("div", { class: "col" }); const right = el("div", { class: "col box" }, detail);
        wrap.append(left, right); root.append(wrap);
        tickets().then(ts => {
          menu = Menu(ts.map(t => {
            const p = progress(t.ticket);
            return { label: `${t.ticket.slice(-4)}  ${t.title}`, done: !!p.call, t, action: () => push(Case(t)) };
          }), { pager, onChange: (it) => describe(it.t) });
          left.append(el("div", { class: "box fill" }, menu.el), pager);
          menu.draw(); menu.changed();
        }).catch(fail);
        function describe(t) {
          const p = progress(t.ticket);
          detail.replaceChildren(el("h2", { text: t.ticket }), el("p", { text: t.title }),
            el("p", { class: "dim", text: p.call ? "You've made your call on this one. The debrief is open to you." :
              (p.pins.length || p.notes) ? `In progress: ${p.pins.length} pinned row(s).` : "Not started." }));
        }
      },
      layout() { if (menu) menu.draw(); },
      keys: () => navKeys(() => menu, "open"),
      key: (e) => menu ? menu.key(e) : false,
    };
  }

  function Case(t) {
    let menu, pane; const pager = el("div", { class: "pager" });
    const tid = t.ticket;
    let secs = null;
    function preview(it) {
      if (!pane) return;
      const p = progress(tid);
      const parts = {
        brief: () => secs ? [el("h2", { text: "What happened" }), blocks(secs["What happened"]),
          el("h2", { text: "What you need to find out" }), blocks(secs["What you need to find out"]),
          secs["Before you start"] ? [el("h2", { text: "Before you start" }), blocks(secs["Before you start"])] : null]
          : el("p", { class: "dim", text: "Loading…" }),
        logs: () => [el("p", { text: "Choose which records to look at. Each one tells you what it is, when it helps, and where you'd find it at work." })],
        board: () => [el("p", { text: `Your pinned rows (${p.pins.length}) and notes.` })],
        hint: () => [el("p", { text: "One more step of the way an analyst would work it. Never the answer." })],
        call: () => [el("p", { text: p.call ? "You've made your call. You can change it before you read the debrief again." :
          "Say what happened, which rows support it, and how sure you are. Then the debrief opens." })],
        debrief: () => [el("p", { text: "How an analyst works this case, step by step, with the timeline and the evidence." })],
      };
      pane.set(el("div", {}, (parts[it.id] || (() => []))()));
    }
    return {
      crumb: tid,
      status: () => t.title,
      mount(root) {
        const p = progress(tid);
        const items = [
          { id: "brief", label: "Briefing", action: () => push(TextScreen(tid + " · BRIEFING", secs ? [
            el("h2", { text: "What happened" }), blocks(secs["What happened"]),
            el("h2", { text: "What you need to find out" }), blocks(secs["What you need to find out"]),
            secs["Before you start"] ? [el("h2", { text: "Before you start" }), blocks(secs["Before you start"])] : null] : [])) },
          { id: "logs", label: "Pull a log", action: () => push(Sources(t)) },
          { id: "board", label: `Case board (${p.pins.length} pinned)`, action: () => push(Board(t)) },
          { id: "hint", label: "Hint", action: () => push(Hint(t)) },
          { sep: true, label: "──────────" },
          { id: "call", label: p.call ? "Change my call" : "Make my call", action: () => push(Call(t)) },
        ];
        if (p.call) items.push({ id: "debrief", label: "Read the debrief", action: () => push(Debrief(t)) });
        const mpager = el("div", { class: "pager" });
        menu = Menu(items, { onChange: preview, pager: mpager });
        pane = Pane(el("div"), pager);
        root.append(el("h1", { text: t.title }),
          el("div", { class: "split" },
            el("div", { class: "col" }, el("div", { class: "box fill" }, menu.el), mpager),
            el("div", { class: "col" }, el("div", { class: "box fill" }, pane.el), pager)));
        ticketSections(t).then(s => { secs = s; preview(menu.current()); }).catch(fail);
      },
      layout() { menu.draw(); pane.layout(); preview(menu.current()); },
      keys: () => navKeys(() => menu, "select").concat([
        ["PgDn", "page", () => pane.page(1)]]),
      key: (e) => menu.key(e) || pane.key(e),
    };
  }

  function sourceDetail(src, cat, extra) {
    const c = (cat.sources || {})[src.id] || {};
    const part = (title, text) => text ? [el("h3", { text: title }), paras(text)] : null;
    return el("div", {},
      el("h2", { text: src.name }),
      el("p", { text: src.plain || c.plain || "" }),
      part("Use it when", c.why),
      part("Watch out for", c.watch),
      part("In this case", src.here),
      c.where ? [el("h3", { text: "Where you'd find it at work" }),
        el("p", { class: "dim", text: c.where + (c.table && c.table !== "n/a" ? ` (searchable as ${c.table})` : "") })] : null,
      extra || null);
  }

  function Sources(t) {
    let menu, pane; const pager = el("div", { class: "pager" }); const tid = t.ticket;
    let data = null, cat = null;
    return {
      crumb: tid + " · PULL A LOG",
      mount(root) {
        pane = Pane(el("p", { class: "dim", text: "Loading…" }), pager);
        const left = el("div", { class: "col" });
        root.append(el("h1", { text: "Pull a log" }), el("p", { class: "dim", text: "At work, these logs live in admin websites (portals), and analysts search them as tables of records, one row per event." }),
          el("div", { class: "split" }, left,
            el("div", { class: "col" }, el("div", { class: "box fill" }, pane.el), pager)));
        Promise.all([menuOf(tid), sources()]).then(([m, c]) => {
          data = m; cat = c;
          const items = m.sources.map(s => ({ label: s.name, s, action: () => openSource(t, s, cat) }));
          if (m.not_collected && m.not_collected.length) {
            items.push({ sep: true, label: "──────────" });
            items.push({ label: "Ask for something not listed", nc: true, action: () => push(NotCollected(t, m.not_collected)) });
          }
          menu = Menu(items, { onChange: (it) => pane.set(it.nc ? el("p", { text: "Records you might want that weren't collected for this case, and why." }) : sourceDetail(it.s, cat)) });
          left.append(el("div", { class: "box fill" }, menu.el));
          menu.draw(); menu.changed();
        }).catch(fail);
      },
      layout() { if (menu) { menu.draw(); } pane.layout(); },
      keys: () => navKeys(() => menu, "pull").concat([
        ["PgDn", "more about it", () => pane.page(1)]]),
      key: (e) => (menu && menu.key(e)) || pane.key(e),
    };
  }
  function openSource(t, s, cat) {
    const base = url(t.folder + "/");
    const files = s.files.map(f => ({ f, u: url(f, base) })).filter(x => inRepo(x.u));
    if (files.length === 1) push(Viewer(t, s, files[0]));
    else push(FilePick(t, s, files, cat));
  }
  function FilePick(t, s, files, cat) {
    let menu;
    return {
      crumb: t.ticket + " · " + s.name.toUpperCase(),
      mount(root) {
        menu = Menu(files.map(x => ({ label: x.f.replace(/^\.\.\/\.\.\//, ""), action: () => push(Viewer(t, s, x)) })));
        root.append(el("h1", { text: s.name }), el("p", { class: "dim", text: s.here || "" }),
          el("div", { class: "box fill" }, menu.el));
      },
      layout() { menu.draw(); },
      keys: () => navKeys(() => menu, "open"),
      key: (e) => menu.key(e),
    };
  }
  function NotCollected(t, list) {
    let menu, pane; const pager = el("div", { class: "pager" });
    return {
      crumb: t.ticket + " · NOT COLLECTED",
      mount(root) {
        pane = Pane(el("div"), pager);
        menu = Menu(list.map(x => ({ label: x.name, x })), { onChange: (it) => pane.set(el("div", {}, el("h2", { text: it.x.name }), el("p", { text: it.x.why }))) });
        root.append(el("h1", { text: "Not collected for this case" }),
          el("div", { class: "split" }, el("div", { class: "col box" }, menu.el), el("div", { class: "col" }, el("div", { class: "box fill" }, pane.el), pager)));
        menu.changed();
      },
      layout() { menu.draw(); pane.layout(); },
      keys: () => navKeys(() => menu, "select"),
      key: (e) => menu.key(e) || pane.key(e),
    };
  }

  // ---------------------------------------------------------------- the log viewer: paged rows, sideways columns
  function Viewer(t, s, file) {
    const tid = t.ticket;
    const name = file.f.split("/").pop();
    let data = null, idx = [], sel = 0, col0 = 0, perPage = 10, ncols = 4, filter = "", onlyTicket = true;
    let body, tableWrap, bar, info, pane, filterBox;
    const pager = el("div", { class: "pager" });
    function rowKey(i) { return name + "#" + i; }
    function pinned() { return new Set(progress(tid).pins.map(p => p.key)); }
    function apply() {
      const f = filter.toLowerCase();
      const tcol = data.cols.indexOf("ticket");
      idx = data.rows.map((r, i) => i).filter(i => {
        const r = data.rows[i];
        if (onlyTicket && tcol >= 0 && r[tcol] !== tid) return false;
        return !f || r.join(" ").toLowerCase().includes(f);
      });
      sel = clamp(sel, 0, Math.max(0, idx.length - 1));
    }
    function draw() {
      if (!data || data.kind !== "table") return;
      const h = tableWrap.clientHeight;
      const rowH = 21;
      perPage = Math.max(1, Math.floor((h - rowH - 4) / rowH));
      ncols = Math.max(1, Math.min(data.cols.length, Math.floor(tableWrap.clientWidth / 170)));
      col0 = clamp(col0, 0, Math.max(0, data.cols.length - ncols));
      const start = Math.floor(sel / perPage) * perPage;
      const pins = pinned();
      const cols = data.cols.slice(col0, col0 + ncols);
      const thead = el("tr", {}, cols.map(c => el("th", { title: c, text: c })));
      const rows = idx.slice(start, start + perPage).map((ri, k) =>
        el("tr", { class: [start + k === sel ? "sel" : "", pins.has(rowKey(ri)) ? "pinned" : ""].join(" ").trim(),
          onclick: () => { if (sel === start + k) openRow(); else { sel = start + k; draw(); } } },
        data.rows[ri].slice(col0, col0 + ncols).map(v => el("td", { title: v, text: v }))));
      tableWrap.replaceChildren(el("table", { class: "tbl" }, el("thead", {}, thead), el("tbody", {}, rows)));
      const pages = Math.max(1, Math.ceil(idx.length / perPage));
      info.textContent = `${idx.length} of ${data.rows.length} rows` + (filter ? ` matching “${filter}”` : "") +
        (data.cols.includes("ticket") ? (onlyTicket ? " · this case's rows only (t: show all)" : " · all cases' rows (t: this case only)") : "") +
        ` · columns ${col0 + 1}–${Math.min(col0 + ncols, data.cols.length)} of ${data.cols.length}` +
        ` · page ${Math.floor(sel / perPage) + 1} of ${pages}`;
    }
    function openRow() {
      if (!idx.length) return;
      const ri = idx[sel];
      push(RowDetail(t, name, data.cols, data.rows[ri], rowKey(ri)));
    }
    function pin() {
      if (!idx.length) return;
      const ri = idx[sel]; const p = progress(tid); const k = rowKey(ri);
      const at = p.pins.findIndex(x => x.key === k);
      if (at >= 0) p.pins.splice(at, 1);
      else p.pins.push({ key: k, file: name, source: s.name, cols: data.cols, row: data.rows[ri] });
      save(tid, p); draw();
    }
    function askFilter() {
      filterBox.hidden = false; const inp = filterBox.querySelector("input"); inp.value = filter; inp.focus(); inp.select();
    }
    return {
      crumb: tid + " · " + name,
      mount(root) {
        info = el("span"); bar = el("div", { class: "bar" }, info);
        const inp = el("input", { type: "text", placeholder: "Filter: type words to keep matching rows, then Enter (empty = all rows)", "aria-label": "Filter rows" });
        inp.addEventListener("keydown", (e) => {
          if (e.key === "Enter") { filter = inp.value.trim(); filterBox.hidden = true; inp.blur(); sel = 0; apply(); draw(); e.preventDefault(); e.stopPropagation(); }
          else if (e.key === "Escape") { filterBox.hidden = true; inp.blur(); e.preventDefault(); e.stopPropagation(); }
        });
        filterBox = el("div", { hidden: true }, inp);
        tableWrap = el("div", { class: "clip" });
        const head = el("div", {}, el("h1", { text: s.name + " · " + name }),
          s.here ? el("p", { class: "dim", text: s.here }) : null);
        root.append(head, filterBox, el("div", { class: "box fill" }, tableWrap), bar);
        tableWrap.append(el("p", { class: "dim", text: "Loading…" }));
        loadFile(file.u).then(d => {
          data = d;
          if (d.kind === "text") {
            pane = Pane(el("div", { class: "pre", text: d.text }), pager);
            tableWrap.replaceChildren(d.banner ? el("p", { class: "warn", text: d.banner }) : "", pane.el);
            bar.replaceChildren(pager);
            pane.layout();
            renderKeys();
          } else { if (d.note) head.append(el("p", { class: "dim", text: d.note })); apply(); draw(); renderKeys(); }
        }).catch(fail);
      },
      layout() { if (pane) pane.layout(); else draw(); },
      keys: () => data && data.kind === "text"
        ? [["PgDn", "next page", () => pane.page(1)], ["PgUp", "previous", () => pane.page(-1)]]
        : [["↑↓", "row", () => { sel = clamp(sel + 1, 0, idx.length - 1); draw(); }], ["PgDn", "page", () => { sel = clamp(sel + perPage, 0, idx.length - 1); draw(); }],
           ["←→", "columns", () => { col0 += 1; draw(); }], ["/", "filter", askFilter], ["Enter", "whole row", openRow], ["n", "pin to board", pin]]
          .concat(data && data.cols.includes("ticket") ? [["t", "this case / all", () => { onlyTicket = !onlyTicket; sel = 0; apply(); draw(); }]] : []),
      key(e) {
        if (!data) return false;
        if (data.kind === "text") return pane.key(e);
        const k = e.key;
        if (k === "ArrowDown" || k === "j") { sel = clamp(sel + 1, 0, idx.length - 1); draw(); return true; }
        if (k === "ArrowUp" || k === "k") { sel = clamp(sel - 1, 0, idx.length - 1); draw(); return true; }
        if (k === "PageDown" || k === " ") { sel = clamp(sel + perPage, 0, idx.length - 1); draw(); return true; }
        if (k === "PageUp") { sel = clamp(sel - perPage, 0, idx.length - 1); draw(); return true; }
        if (k === "Home") { sel = 0; draw(); return true; }
        if (k === "End") { sel = Math.max(0, idx.length - 1); draw(); return true; }
        if (k === "ArrowRight" || k === "l") { col0 += 1; draw(); return true; }
        if (k === "ArrowLeft" || k === "h") { col0 -= 1; draw(); return true; }
        if (k === "/") { askFilter(); return true; }
        if (k === "Enter") { openRow(); return true; }
        if (k === "n") { pin(); return true; }
        if (k === "t" && data.cols.includes("ticket")) { onlyTicket = !onlyTicket; sel = 0; apply(); draw(); return true; }
        return false;
      },
    };
  }
  function RowDetail(t, name, cols, row, key) {
    let pane; const pager = el("div", { class: "pager" });
    return {
      crumb: t.ticket + " · " + name + " · ROW",
      mount(root) {
        const kv = el("div", { class: "kv" }, cols.map((c, i) => [el("div", { class: "k", text: c }), el("div", { class: "v", text: row[i] === "" ? "—" : row[i] })]));
        pane = Pane(kv, pager);
        root.append(el("h1", { text: "One row of " + name }), el("p", { class: "dim", text: "Every column of this row. Values are shown as plain text." }),
          el("div", { class: "box fill" }, pane.el), pager);
      },
      layout() { pane.layout(); },
      keys: () => [["PgDn", "next page", () => pane.page(1)], ["n", "pin to board", () => togglePin()]],
      key(e) { if (e.key === "n") { togglePin(); return true; } return pane.key(e); },
    };
    function togglePin() {
      const p = progress(t.ticket); const at = p.pins.findIndex(x => x.key === key);
      if (at >= 0) p.pins.splice(at, 1); else p.pins.push({ key, file: name, source: name, cols, row });
      save(t.ticket, p); $status.textContent = at >= 0 ? "Unpinned." : "Pinned to your case board.";
    }
  }
  function pinLabel(p) {
    const tcol = p.cols.findIndex(c => /^(TimeGenerated|Timestamp|TimeCreated|time|date|CreationTime|Date\/Time)$/i.test(c));
    const when = tcol >= 0 ? p.row[tcol] : "";
    const rest = p.row.filter((v, i) => i !== tcol && v).slice(0, 3).join(" · ");
    return `${p.file}  ${when}  ${rest}`;
  }

  function Board(t) {
    let menu, notes; const tid = t.ticket;
    return {
      crumb: tid + " · CASE BOARD",
      mount(root) {
        const p = progress(tid);
        const items = p.pins.length ? p.pins.map(x => ({ label: pinLabel(x), x, action: () => push(RowDetail(t, x.file, x.cols, x.row, x.key)) }))
          : [{ label: "(nothing pinned yet: in a log, press n on a row)", sep: true }];
        menu = Menu(items);
        notes = el("textarea", { rows: 6, "aria-label": "Your notes", placeholder: "Your notes: what you've found, what's still open, your idea of what happened." });
        notes.value = p.notes || "";
        notes.addEventListener("input", () => { const q = progress(tid); q.notes = notes.value; save(tid, q); });
        root.append(el("h1", { text: "Case board" }),
          el("div", { class: "split" },
            el("div", { class: "col" }, el("h3", { text: "Pinned rows" }), el("div", { class: "box fill" }, menu.el)),
            el("div", { class: "col" }, el("h3", { text: "Notes" }), notes,
              el("p", { class: "dim", text: "Notes and pins are saved in this browser only. Press Esc to leave the notes box." }))));
      },
      layout() { menu.draw(); },
      keys: () => navKeys(() => menu, "open row").concat([
        ["d", "unpin", () => unpin()], ["e", "edit notes", () => notes.focus()]]),
      key(e) {
        if (e.target === notes) { if (e.key === "Escape") { notes.blur(); return true; } return false; }
        if (e.key === "d") { unpin(); return true; }
        if (e.key === "e") { notes.focus(); return true; }
        return menu.key(e);
      },
    };
    function unpin() {
      const it = menu.current(); if (!it || !it.x) return;
      const p = progress(tid); p.pins = p.pins.filter(x => x.key !== it.x.key); save(tid, p); replace(Board(t));
    }
  }

  function Hint(t) {
    const tid = t.ticket; let box;
    return {
      crumb: tid + " · HINT",
      mount(root) {
        box = el("div", { class: "box clip" }, el("p", { class: "dim", text: "Loading…" }));
        root.append(el("h1", { text: "Hint" }), box);
        Promise.all([debriefOf(tid), sources()]).then(([d, cat]) => {
          const steps = d.reasoning || [];
          const p = progress(tid);
          const h = p.hint || { step: 0, rung: 0 };
          const shown = [];
          for (let i = 0; i <= Math.min(h.step, steps.length - 1); i++) {
            const st = steps[i];
            const rung = i < h.step ? 1 : h.rung;
            const where = ((cat.sources || {})[st.looked_at] || {}).name || st.looked_at;
            shown.push(el("p", {}, el("span", { class: "dim", text: `Step ${i + 1}. ` }), st.question));
            if (rung >= 1) shown.push(el("p", {}, el("span", { class: "dim", text: "        Where to look: " }), where));
          }
          box.replaceChildren(...shown,
            h.step >= steps.length - 1 && h.rung >= 1
              ? el("p", { class: "dim", text: "That's every step. The rest is in the rows: when you're ready, make your call." })
              : el("p", { class: "dim", text: "Press Enter for the next hint." }));
        }).catch(fail);
      },
      keys: () => [["Enter", "next hint", next]],
      key(e) { if (e.key === "Enter") { next(); return true; } return false; },
    };
    function next() {
      debriefOf(tid).then(d => {
        const n = (d.reasoning || []).length; const p = progress(tid); const h = p.hint || { step: 0, rung: 0 };
        if (h.rung === 0) h.rung = 1; else if (h.step < n - 1) { h.step += 1; h.rung = 0; }
        p.hint = h; save(tid, p); replace(Hint(t));
      });
    }
  }

  function Call(t) {
    const tid = t.ticket; let verdict, surer, next_, conf = null;
    return {
      crumb: tid + " · MAKE YOUR CALL",
      mount(root) {
        const p = progress(tid); const c = p.call || {};
        conf = c.conf || null;
        verdict = el("textarea", { rows: 3, "aria-label": "Your call", placeholder: "What happened, or didn't? For each person, computer or address involved: harmed, not harmed, or can't tell yet." });
        surer = el("textarea", { rows: 2, "aria-label": "What would make you surer", placeholder: "What the records can't show, and what you'd ask for to be surer." });
        next_ = el("textarea", { rows: 2, "aria-label": "What you'd do next", placeholder: "What you'd tell the owner to do next. What you would NOT block, and why." });
        verdict.value = c.verdict || ""; surer.value = c.surer || ""; next_.value = c.next || "";
        const choices = el("div", { class: "choices" }, ["Sure", "Fairly sure", "Not sure yet"].map(x =>
          el("span", { class: x === conf ? "sel" : "", onclick: (e) => { conf = x; [...choices.children].forEach(s => s.classList.toggle("sel", s.textContent === x)); } }, x)));
        root.append(el("h1", { text: "Make your call" }),
          el("div", { class: "box clip" },
            el("label", { text: "Your call" }), verdict,
            el("label", { text: "How sure are you?" }), choices,
            el("label", { text: "What would make you surer" }), surer,
            el("label", { text: "What you'd do next" }), next_,
            el("p", { class: "dim", text: `Your ${p.pins.length} pinned row(s) go with your call as evidence. Ctrl+Enter (or the button) to save it and open the debrief.` })));
        verdict.focus();
      },
      keys: () => [["Ctrl+Enter", "save and open the debrief", submit]],
      key(e) { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { submit(); return true; } if (e.key === "Escape" && e.target.matches("textarea")) { e.target.blur(); return true; } return false; },
    };
    function submit() {
      if (!verdict.value.trim()) { verdict.focus(); $status.textContent = "Write your call first."; return; }
      const p = progress(tid);
      p.call = { verdict: verdict.value.trim(), surer: surer.value.trim(), next: next_.value.trim(), conf, at: new Date().toISOString() };
      save(tid, p);
      replace(Debrief(t));
    }
  }

  function Debrief(t) {
    const tid = t.ticket; let tab = 0, pane, tabs, d = null, cat = null;
    const pager = el("div", { class: "pager" });
    const names = ["Your call", "Verdict", "How an analyst works it", "Timeline", "The evidence", "What could mislead you", "Easy mistakes", "What to do next", "The main lesson"];
    const srcName = (id) => ((cat && cat.sources || {})[id] || {}).name || id;
    function content(i) {
      const p = progress(tid);
      switch (i) {
        case 0: {
          const c = p.call || {};
          return [el("h2", { text: "What you said" }), el("p", { class: "pre", text: c.verdict || "(no call yet)" }),
            c.conf ? el("p", {}, el("span", { class: "dim", text: "How sure: " }), c.conf) : null,
            c.surer ? [el("h3", { text: "What would make you surer" }), el("p", { class: "pre", text: c.surer })] : null,
            c.next ? [el("h3", { text: "What you'd do next" }), el("p", { class: "pre", text: c.next })] : null,
            el("h3", { text: `Your pinned rows (${p.pins.length})` }), p.pins.map(x => el("p", { class: "dim", text: pinLabel(x) })),
            el("p", { class: "dim", text: "→ Press the right arrow to compare with the verdict." })];
        }
        case 1: return [el("h3", { text: "Verdict" }), el("p", { text: d.verdict }), el("h3", { text: "What happened" }), paras(d.summary)];
        case 2: return d.reasoning.map((r, n) => el("div", { class: "step" },
          el("h3", { text: `${n + 1}. ${r.question}` }),
          el("div", { class: "lines" },
            el("span", { class: "lab", text: "Checked" }), el("span", { text: srcName(r.looked_at) }),
            el("span", { class: "lab", text: "Found" }), el("span", { text: r.found }),
            el("span", { class: "lab", text: "Which means" }), el("span", { text: r.so }))));
        case 3: return d.timeline.map(e => el("div", { class: "tl" },
          el("span", { class: "mono", text: (e.t || "").replace("T", " ").replace("Z", " UTC") + (e.approx ? " ≈" : "") }),
          el("span", {}, e.what, el("span", { class: "src", text: srcName(e.source) }))));
        case 4: return d.evidence.map(e => el("div", { class: "step" }, el("h3", { text: e.claim }),
          el("div", { class: "lines" },
            el("span", { class: "lab", text: "Where" }), el("span", { text: srcName(e.source) + (e.file ? " · " + e.file : "") }),
            el("span", { class: "lab", text: "How to find it" }), el("span", { text: e.how }),
            el("span", { class: "lab", text: "Why it matters" }), el("span", { text: e.proves }))));
        case 5: return [el("div", { class: "step" }, el("h3", { text: d.decoy.what }), el("div", { class: "lines" },
          el("span", { class: "lab", text: "Why it misleads" }), el("span", { text: d.decoy.why_misleading }),
          el("span", { class: "lab", text: "How to tell" }), el("span", { text: d.decoy.how_ruled_out })))];
        case 6: return d.traps.map(x => el("div", { class: "item" }, el("span", { class: "num", text: "•" }), el("span", { text: x })));
        case 7: return d.next_steps.map((x, n) => el("div", { class: "item" }, el("span", { class: "num", text: `${n + 1}.` }), el("span", { text: x })));
        case 8: return [paras(d.lesson),
          el("p", { class: "dim" }, "The full visual debrief, with the timeline by lane: ",
            el("a", { href: url(`game/debriefs/${tid}.html`).href, target: "_blank", rel: "noopener noreferrer", text: "open it in a new tab" }), ".")];
      }
      return [];
    }
    function drawTab() {
      [...tabs.children].forEach((s, i) => s.classList.toggle("sel", i === tab));
      pane.set(el("div", {}, content(tab)));
    }
    return {
      crumb: tid + " · DEBRIEF",
      status: () => "Spoilers",
      mount(root) {
        tabs = el("div", { class: "tabs" }, names.map((n, i) => el("span", { onclick: () => { tab = i; drawTab(); } }, n)));
        pane = Pane(el("p", { class: "dim", text: "Loading…" }), pager);
        root.append(el("h1", { text: "Debrief: " + t.title }), tabs,
          el("div", { class: "box fill" }, pane.el), pager);
        Promise.all([debriefOf(tid), sources()]).then(([dd, c]) => { d = dd; cat = c; drawTab(); }).catch(fail);
      },
      layout() { pane.layout(); },
      keys: () => [["←→", "section", () => { tab = (tab + 1) % names.length; if (d) drawTab(); }], ["PgDn", "page", () => pane.page(1)], ["PgUp", "page back", () => pane.page(-1)]],
      key(e) {
        if (!d) return false;
        if (e.key === "ArrowRight" || e.key === "l") { tab = Math.min(names.length - 1, tab + 1); drawTab(); return true; }
        if (e.key === "ArrowLeft" || e.key === "h") { tab = Math.max(0, tab - 1); drawTab(); return true; }
        if (/^[1-9]$/.test(e.key)) { tab = Number(e.key) - 1; drawTab(); return true; }
        return pane.key(e);
      },
    };
  }

  function Guide() {
    let menu, pane; const pager = el("div", { class: "pager" }); const mpager = el("div", { class: "pager" });
    return {
      crumb: "LOG GUIDE",
      mount(root) {
        pane = Pane(el("p", { class: "dim", text: "Loading…" }), pager);
        const left = el("div", { class: "col" });
        root.append(el("h1", { text: "Log guide" }), el("p", { class: "dim", text: "What each kind of log is, when it helps, what catches people out, and where you'd find it at work. No spoilers." }),
          el("div", { class: "split" }, left, el("div", { class: "col" }, el("div", { class: "box fill" }, pane.el), pager)));
        sources().then(cat => {
          const items = [];
          for (const fam of cat.families) {
            items.push({ sep: true, label: "── " + fam });
            for (const [id, s] of Object.entries(cat.sources)) if (s.family === fam) items.push({ label: s.name, s: { id, name: s.name, plain: s.plain } });
          }
          menu = Menu(items, { pager: mpager, onChange: (it) => pane.set(sourceDetail(it.s, cat)) });
          left.append(el("div", { class: "box fill" }, menu.el), mpager);
          menu.draw(); menu.changed();
        }).catch(fail);
      },
      layout() { if (menu) menu.draw(); pane.layout(); },
      keys: () => navKeys(() => menu, "select").concat([["PgDn", "page", () => pane.page(1)]]),
      key: (e) => (menu && menu.key(e)) || pane.key(e),
    };
  }

  function fail(err) {
    $screen.replaceChildren(el("h1", { text: "Couldn't load that" }),
      el("p", { text: "This game reads the case files over the web. Open it from a web server (for example GitHub Pages), not straight from your disk." }),
      el("p", { class: "dim", text: String(err && err.message || err) }));
  }

  push(Title());
})();
