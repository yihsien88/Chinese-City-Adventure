// 夜市的走動式場景（三關共用）：地圖、角色移動、攤位互動、點餐與付錢介面
// alt()：給備用的捷運關（備用關卡/…/mrt.js）接手用的接口，目前沒有載入，一律回傳 null
// 題目判斷、鷹架、DDA、事件紀錄仍然全部交給 app.js 的同一套引擎。
"use strict";

const WORLD = { W: 1280, H: 720, x0: 50, x1: 1230, y0: 318, y1: 440, speed: 320 };
// 攤位位置：row 0 = 上排（背靠牆），row 1 = 下排
const LAYOUT = {
  tea: { x: 200, row: 0 }, chicken: { x: 500, row: 0 }, noodle: { x: 800, row: 0 }, corn: { x: 1100, row: 0 },
  tanghulu: { x: 420, row: 1 }, tofu: { x: 700, row: 1 }, bun: { x: 980, row: 1 },
};
const XIAOAN = { x: 90, y: 430 };
const ROW_TOP = [118, 478];
const COINS = [1, 5, 10, 50, 100];
const COIN_SETS = { 3: [10, 50, 100], 4: [5, 10, 50, 100], 5: [1, 5, 10, 50, 100] };
const KEYMAP = { ArrowUp: "up", w: "up", W: "up", ArrowDown: "down", s: "down", S: "down", ArrowLeft: "left", a: "left", A: "left", ArrowRight: "right", d: "right", D: "right" };

// ───────── 圖片 ─────────
const IMG = {};
function img(name) {
  if (typeof Image === "undefined") return null;
  if (!IMG[name]) { const i = new Image(); i.src = `assets/${name}.png`; IMG[name] = i; }
  return IMG[name];
}
function ready(i) { return i && i.complete && i.naturalWidth > 0; }

// ───────── 狀態 ─────────
function alt() { return G && G.lv && window.MRT && lvDef().world === "mrt" ? MRT : null; }
function W() {
  if (!G.world) G.world = { x: 165, y: 430, target: null, tx: null, ty: null, face: 0, moving: false, anim: 0, keys: new Set(), bag: [], found: {}, stall: null, called: {}, start: now(), path: [], trail: [], seen: {}, scene: null };
  return G.world;
}
function stallPoint(key) { const L = LAYOUT[key]; return { x: L.x, y: L.row === 0 ? WORLD.y0 : WORLD.y1 }; }
function stallRect(key) { const L = LAYOUT[key]; return { x: L.x - 80, y: ROW_TOP[L.row], w: 160, h: 160 }; }

function canMove() {
  if (!G || !G.lv || !lvDef().world) return false;
  if (alt()) return alt().canMove();
  if (G.screen === "market") return true;
  return G.screen === "question" && G.q && G.q.def.kind === "find" && !G.q.done;
}
function isClosed(key) {
  const q = G.q;
  if (!q) return false;
  if (q.def.open && !q.def.open.includes(key)) return true;
  return q.def.kind === "find" && q.struck.has(key);
}
function nearest() {
  if (alt()) return alt().nearest();
  const w = W();
  let best = null, bd = 95;
  if (G.screen === "market" || G.screen === "question") {
    const d = Math.hypot(w.x - XIAOAN.x, w.y - XIAOAN.y);
    if (d < bd) { best = "xiaoan"; bd = d; }
  }
  for (const k of Object.keys(LAYOUT)) {
    const p = stallPoint(k), d = Math.hypot(w.x - p.x, w.y - p.y);
    if (d < bd) { best = k; bd = d; }
  }
  return best;
}

// ───────── 互動 ─────────
function worldInteract(key) {
  if (!G) return;
  if (alt()) { alt().interact(key); return; }
  if (key === "xiaoan") {
    if (G.screen === "market") { deliverToXiaoan(); return; }
    G.flash = "Xiao An: \"Come back when you have bought everything!\"";
    renderAll();
    return;
  }
  const q = G.q;
  if (G.screen !== "question" || !q || q.def.kind !== "find" || q.done) return;
  if (isClosed(key)) { G.flash = `The ${STALL[key].shopEn} is closed today. Try another shop.`; speakKey("xiaoan_closed"); G.lastAction = now(); renderAll(); return; }
  q.sel = key;
  submitAnswer();
}

function worldTeleport(key) {
  if (alt()) { alt().teleport(key); return; }
  const w = W();
  const p = key === "xiaoan" ? { x: XIAOAN.x + 60, y: XIAOAN.y } : stallPoint(key);
  w.x = p.x; w.y = p.y; w.target = null; w.tx = null;
}

let loopRunning = false;
function worldGo(key) {
  if (!G || !canMove()) return;
  if (G.mode === "sim" || !loopRunning) { worldTeleport(key); worldInteract(key); return; }
  const w = W();
  const p = key === "xiaoan" ? { x: XIAOAN.x + 60, y: XIAOAN.y } : stallPoint(key);
  w.target = key; w.tx = p.x; w.ty = p.y;
}

function worldSuccess(def) {
  if (alt()) { alt().success(def); return; }
  const w = W();
  if (def.kind === "find") w.found[def.task] = true, (w.stall = def.answer[0]);
  if (def.kind === "pay") {
    G.lv.spent += def.amount;
    w.bag.push({ food: def.food, qty: def.qty, task: def.task });
  }
}
function worldOkText(def) {
  if (alt()) return def.ok;
  const s = STALL[def.kind === "pay" ? def.food : def.kind === "find" ? def.answer[0] : W().stall];
  if (def.kind === "find") return "老闆：「歡迎光臨！要什麼呢？」";
  if (def.kind === "order") return `老闆：「好的，${def.answer.slice(2)}，馬上來！」`;
  return `老闆：「收您 ${def.amount} 元，謝謝！」　🛍️ ${s.name} ×${def.qty} is in your bag.`;
}

function coinsFor(amount) {
  const out = [];
  for (const c of [100, 50, 10, 5, 1]) while (amount >= c) { out.push(c); amount -= c; }
  return out;
}
function moneyLeft() { return (lvDef().wallet || 0) - G.lv.spent; }
function payAdd(c) {
  const q = G.q;
  if (!q || q.done) return;
  const sum = q.paid.reduce((a, b) => a + b, 0);
  if (sum + c > moneyLeft()) G.flash = "You don't have that much money left.";
  else q.paid.push(c);
  G.lastAction = now();
  renderAll();
}

// ───────── 遊戲迴圈 ─────────
function startLoop(canvas) {
  if (typeof requestAnimationFrame !== "function") return;
  loopRunning = true;
  let last = performance.now();
  const step = (t) => {
    if (!document.body.contains(canvas)) { loopRunning = false; return; }
    const dt = Math.min(0.25, (t - last) / 1000); // 電腦較慢、每秒格數少時，角色速度仍然一樣
    last = t;
    if (G && G.lv && lvDef().world) { update(dt); draw(canvas.getContext("2d")); }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function update(dt) {
  if (alt()) { alt().update(dt); return; }
  const w = W();
  w.moving = false;
  if (!canMove()) { w.keys.clear(); w.target = null; w.tx = null; return; }
  let vx = 0, vy = 0;
  if (w.keys.has("left")) vx -= 1;
  if (w.keys.has("right")) vx += 1;
  if (w.keys.has("up")) vy -= 1;
  if (w.keys.has("down")) vy += 1;
  if (vx || vy) { w.target = null; w.tx = null; }
  else if (w.tx !== null) {
    const dx = w.tx - w.x, dy = w.ty - w.y, d = Math.hypot(dx, dy);
    if (d < 6) {
      w.x = w.tx; w.y = w.ty; w.tx = null;
      const t = w.target; w.target = null;
      if (t) worldInteract(t);
      return;
    }
    vx = dx / d; vy = dy / d;
    if (WORLD.speed * dt >= d) { w.x = w.tx; w.y = w.ty; w.moving = true; return; } // 下一步就會到，避免走過頭
  }
  if (!vx && !vy) return;
  const n = Math.hypot(vx, vy);
  w.x = Math.max(WORLD.x0, Math.min(WORLD.x1, w.x + (vx / n) * WORLD.speed * dt));
  w.y = Math.max(WORLD.y0, Math.min(WORLD.y1, w.y + (vy / n) * WORLD.speed * dt));
  w.face = Math.abs(vx) > Math.abs(vy) ? (vx < 0 ? 1 : 2) : vy < 0 ? 3 : 0;
  w.moving = true;
  w.anim += dt;
  G.lastAction = now();
  // 走近攤位時老闆會叫賣（每題每攤一次）
  const q = G.q;
  if (q && q.def.kind === "find") {
    for (const k of Object.keys(LAYOUT)) {
      const p = stallPoint(k), id = q.def.id + ":" + k;
      if (!w.called[id] && !isClosed(k) && Math.hypot(w.x - p.x, w.y - p.y) < 120) { w.called[id] = true; speak(STALL[k].call); }
    }
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function label(ctx, text, x, y, opt = {}) {
  ctx.font = `bold ${opt.size || 22}px "Noto Sans TC","Microsoft JhengHei",sans-serif`;
  const tw = ctx.measureText(text).width + 22;
  ctx.fillStyle = opt.bg || "rgba(30,18,12,.82)";
  roundRect(ctx, x - tw / 2, y - 18, tw, 36, 10); ctx.fill();
  if (opt.border) { ctx.strokeStyle = opt.border; ctx.lineWidth = 3; ctx.stroke(); }
  ctx.fillStyle = opt.color || "#fff4e0"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + 1);
}

function draw(ctx) {
  if (alt()) { alt().draw(ctx); return; }
  const w = W(), t = performance.now() / 1000;
  ctx.imageSmoothingEnabled = false;
  const bg = img("bg_market");
  if (ready(bg)) ctx.drawImage(bg, 0, 0, WORLD.W, WORLD.H); else { ctx.fillStyle = "#6b4a3a"; ctx.fillRect(0, 0, WORLD.W, WORLD.H); }
  const near = canMove() ? nearest() : null;
  const drawStall = (k) => {
    const r = stallRect(k), s = STALL[k], closed = isClosed(k);
    const im = img("stall_" + k);
    if (ready(im)) ctx.drawImage(im, r.x, r.y, r.w, r.h); else { ctx.fillStyle = "#8b5a2b"; ctx.fillRect(r.x + 10, r.y + 20, r.w - 20, r.h - 30); }
    const v = img("vendor_" + s.vendor);
    if (ready(v) && !closed) ctx.drawImage(v, r.x + r.w - 6, r.y + 64, 64, 64);
    if (closed) { ctx.fillStyle = "rgba(10,8,20,.55)"; ctx.fillRect(r.x, r.y, r.w, r.h); }
    const ly = r.y + r.h + 4;
    // 招牌寫「店的種類」（飲料店、麵店…），不寫商品名稱；下面一行是拼音
    label(ctx, closed ? `${s.shop} · Closed` : `${s.shop}　$${s.price}`, r.x + r.w / 2, ly, { color: closed ? "#a99" : "#fff4e0", border: near === k ? "#ffd54a" : null });
    if (!closed && !pyOff()) label(ctx, pyOf(s.shop), r.x + r.w / 2, ly + 32, { size: 16, bg: "rgba(30,18,12,.65)", color: "#ffe9a8" });
    if (near === k && !closed) label(ctx, "Space / click: talk to the vendor", r.x + r.w / 2, LAYOUT[k].row === 0 ? r.y - 20 : r.y - 22, { size: 18, bg: "rgba(255,213,74,.95)", color: "#3a2410" });
  };
  ["tea", "chicken", "noodle", "corn"].forEach(drawStall);

  // 小安
  const xa = img("npc_xiaoan");
  if (ready(xa)) ctx.drawImage(xa, XIAOAN.x - 48, XIAOAN.y - 92, 96, 96);
  label(ctx, pyOff() ? "小安" : "小安 Xiǎo Ān", XIAOAN.x, XIAOAN.y + 24, { size: 18 });
  if (G.screen === "market") {
    const by = XIAOAN.y - 120 + Math.sin(t * 5) * 6;
    ctx.fillStyle = "#ffd54a"; ctx.beginPath(); ctx.moveTo(XIAOAN.x - 14, by); ctx.lineTo(XIAOAN.x + 14, by); ctx.lineTo(XIAOAN.x, by + 18); ctx.fill();
    if (near === "xiaoan") label(ctx, "Space / click: give it to Xiao An", XIAOAN.x + 70, XIAOAN.y + 62, { size: 18, bg: "rgba(255,213,74,.95)", color: "#3a2410" });
  }

  // 玩家
  const sheet = img("player_walk"), frame = w.moving ? Math.floor(w.anim * 8) % 2 : 0;
  const bob = w.moving ? Math.abs(Math.sin(w.anim * 12)) * 4 : 0;
  ctx.fillStyle = "rgba(0,0,0,.28)"; ctx.beginPath(); ctx.ellipse(w.x, w.y + 2, 26, 8, 0, 0, Math.PI * 2); ctx.fill();
  if (ready(sheet)) ctx.drawImage(sheet, frame * 48, w.face * 48, 48, 48, w.x - 48, w.y - 92 - bob, 96, 96);
  else { const p = img("player"); if (ready(p)) ctx.drawImage(p, w.x - 48, w.y - 92 - bob, 96, 96); }
  if (w.tx !== null) { ctx.strokeStyle = "rgba(255,213,74,.8)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(w.tx, w.ty, 14, 5, 0, 0, Math.PI * 2); ctx.stroke(); }

  ["tanghulu", "tofu", "bun"].forEach(drawStall);



  // 右上角：時間
  const sec = Math.max(0, Math.round((now() - w.start) / 1000));
  label(ctx, `⏱ ${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`, 1190, 30, { size: 22 });
}

// 不能走動時點地圖：說明原因
function blockedHint() {
  const q = G.q;
  if (alt() && G.screen === "question") return alt().blockedHint();
  if (G.screen === "plan") return "Finish the Mission Plan in the middle of the screen and press \"Let's go!\" to start walking.";
  if (G.screen === "diary") return "Finish your Travel Diary first.";
  if (G.screen === "levelEnd") return "Press the button in the middle to go to the next level.";
  if (q && q.done) return "Press \"Continue ▶\" in the dialog box.";
  if (q && q.def.kind === "order") return "You are ordering: build your sentence with the word cards, then press \"Say it\".";
  if (q && q.def.kind === "pay") return "You are paying: take the exact money from your wallet, then press \"Pay\".";
  return "Finish the dialog box in the middle first.";
}

// 畫面座標 → 地圖座標（全螢幕時畫布會等比例縮放置中）
function toWorld(ev, c) {
  const r = c.getBoundingClientRect();
  const sc = Math.min(r.width / WORLD.W, r.height / WORLD.H);
  const ox = r.left + (r.width - WORLD.W * sc) / 2, oy = r.top + (r.height - WORLD.H * sc) / 2;
  return { x: (ev.clientX - ox) / sc, y: (ev.clientY - oy) / sc };
}

function onCanvasClick(ev) {
  if (!G || G.mode === "sim") return;
  if (!canMove()) { G.flash = blockedHint(); renderAll(); return; }
  const { x, y } = toWorld(ev, ev.currentTarget);
  if (alt()) { alt().click(x, y); return; }
  if (Math.abs(x - XIAOAN.x) < 50 && y > XIAOAN.y - 100 && y < XIAOAN.y + 10) { worldGo("xiaoan"); return; }
  for (const k of Object.keys(LAYOUT)) {
    const s = stallRect(k);
    if (x >= s.x && x <= s.x + s.w + 50 && y >= s.y && y <= s.y + s.h + 24) { worldGo(k); return; }
  }
  const w = W();
  w.target = null;
  w.tx = Math.max(WORLD.x0, Math.min(WORLD.x1, x));
  w.ty = Math.max(WORLD.y0, Math.min(WORLD.y1, y));
}

document.addEventListener("keydown", (e) => {
  if (!G || G.mode === "sim" || !canMove()) return;
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  const k = KEYMAP[e.key];
  if (k) { W().keys.add(k); e.preventDefault(); return; }
  if (e.key === " " || e.key === "e" || e.key === "E" || e.key === "Enter") {
    const n = nearest();
    if (n) { e.preventDefault(); worldInteract(n); }
  }
});
document.addEventListener("keyup", (e) => { const k = KEYMAP[e.key]; if (k && G && G.world) G.world.keys.delete(k); });
window.addEventListener("blur", () => { if (G && G.world) G.world.keys.clear(); });

// 全螢幕
document.addEventListener("click", (e) => {
  const a = e.target.closest && e.target.closest('[data-act="fullscreen"]');
  if (!a) return;
  const box = document.getElementById("world");
  if (!box) return;
  if (document.fullscreenElement) document.exitFullscreen();
  else if (box.requestFullscreen) box.requestFullscreen().catch(() => { G.flash = "This browser can't go full screen."; renderAll(); });
});
document.addEventListener("fullscreenchange", () => { if (G && G.lv && lvDef().world) renderAll(); });

// ───────── 介面：全部放在遊戲畫面裡 ─────────
// #whud：地圖上的小資訊（關卡、錢包、購物清單、任務列、老闆的對話泡泡）
// #wstage：畫面中間的對話框，加上左邊的工具、右邊的鷹架卡
function renderWorld(el) {
  if (!document.getElementById("wc")) {
    el.innerHTML = `<div id="wtop"></div>
      <div class="world" id="world"><div class="wbox">
        <canvas id="wc" width="${WORLD.W}" height="${WORLD.H}"></canvas>
        <div id="whud"></div><div id="wstage"></div>
      </div></div>
      <p class="muted wtip">🎮 Arrow keys / WASD to walk, Space to talk. You can also click on the map. Press ⛶ (top right) for full screen.</p>`;
    const c = document.getElementById("wc");
    if (c.addEventListener) { c.addEventListener("click", onCanvasClick); startLoop(c); }
  }
  document.getElementById("wtop").innerHTML = headerHTML(true);
  document.getElementById("whud").innerHTML = hudHTML();
  document.getElementById("wstage").innerHTML = stageHTML();
  worldVoice();
}

function orderTasks() {
  const tasks = [];
  lvDef().questions.forEach((q) => { if (!tasks.includes(q.task)) tasks.push(q.task); });
  return tasks;
}

// 換階段時播放對應的語音，並讓遊戲畫面保持在視窗裡
function worldVoice() {
  const q = G.q, w = W();
  const view = [G.screen, q ? q.def.id : "", q ? q.attempts : "", q && q.done ? 1 : 0].join("|");
  if (w.lastView === view) return;
  const prev = w.lastView;
  w.lastView = view;
  if (G.mode === "sim") return;
  const box = document.getElementById("world");
  if (prev && box && box.scrollIntoView && !document.fullscreenElement) box.scrollIntoView({ behavior: "smooth", block: "nearest" });
  if (alt()) { alt().voice(prev); return; }
  if (G.screen === "plan") { if (!prev) speak(lvDef().intro); return; }
  if (G.screen === "market") { speakKey("xiaoan_back"); return; }
  if (G.screen === "diary") { speakKey("xiaoan_thanks"); return; }
  if (G.screen !== "question" || !q) return;
  const def = q.def;
  if (q.attempts === 0 && !q.done) { if (def.kind === "find" || def.kind === "pay") speak(def.audio); return; }
  if (!q.feedback) return;
  if (q.feedback.ok) { if (def.kind === "order") speak(def.okLine); else speakKey(def.kind === "find" ? "vendor_welcome" : "vendor_thanks"); }
  else if (!q.done) speakKey(def.kind === "find" ? "vendor_wrong_stall" : def.kind === "order" ? "vendor_again" : (q.feedback.react || "").includes("還差") ? "vendor_short" : "vendor_nochange");
}

function stepsChips(def, q) {
  const L = lvDef();
  return L.steps.map((st, i) => `<span class="chip ${i < def.step ? "ok" : i === def.step ? (q.procHighlight ? "next" : "cur") : ""}">${i < def.step ? "✔" : i + 1} ${esc(stepName(L, i))}</span>`).join("");
}
function hintsHTML(q) {
  const hints = q.hintTexts.map((h, i) => `<div class="hint">💡 Hint ${i + 1}: ${pyText(h)}</div>`).join("");
  return hints + hintAskHTML(q);
}
function helpButtons(q) {
  return `${canTogglePinyin() ? `<button class="btn tiny" data-act="pinyin">🔤 Turn pinyin ${G.lv.pinyinNow ? "off" : "on"}</button>` : ""}${lvDef().askPeer && !alt() ? '<button class="btn tiny" data-act="ask-xiaoan">💬 Ask Xiao An</button>' : ""}<button class="btn tiny ${q.uncertain ? "on" : ""}" data-act="uncertain">❓ Not sure</button>
    <button class="btn tiny" data-act="hint">💡 Hint${G.hintLock ? " 🔒" : ""}</button>
    <button class="btn tiny ghost" data-act="giveup">😮‍💨 Give up</button>`;
}

function hudHTML() {
  if (alt()) return alt().hud();
  const w = W(), L = lvDef(), q = G.q;
  const cur = q ? q.def.task : null;
  // 購物清單：Order 1: 珍珠奶茶（一開始就列出要買的東西；找到攤位後補上數量）
  const rows = orderTasks().map((task, i) => {
    const qs = L.questions.filter((x) => x.task === task);
    const find = qs.find((x) => x.kind === "find"), pay = qs.find((x) => x.kind === "pay");
    const s = STALL[find.answer[0]];
    const bought = w.bag.some((b) => b.task === task);
    const qty = w.found[task] || bought ? ` ×${pay.qty}` : "";
    const cls = bought ? "ok" : task === cur ? "cur" : "";
    return `<li class="${cls}"><span class="on">Order ${i + 1}:</span> ${pyText(s.name)}${qty}${bought ? " ✔" : ""}</li>`;
  }).join("");
  const bag = w.bag.map((b) => `<img src="assets/food_${b.food}.png" alt="" title="${esc(STALL[b.food].name)} ×${b.qty}">`).join("");
  const toolOn = G.toolsOpen && G.toolsOpen.has("measure");

  // 上方任務列：找攤位時（可以走動）顯示，可以收起
  let task = "";
  if (G.screen === "question" && q && q.def.kind === "find" && !q.done) {
    const err = q.feedback && !q.feedback.ok ? `<div class="err">${esc(q.feedback.msg)}</div>` : "";
    const min = G.taskMin && !q.hints;
    task = min
      ? `<button class="hud-task mini btn tiny" data-act="task-min">📱 Message from Xiao An ▾</button>`
      : `<div class="hud-task">
      <button class="tmin" data-act="task-min" title="Hide">▴ Hide</button>
      <div class="line"><img src="assets/npc_xiaoan.png" alt=""><span><b>📱 Voice message from Xiao An</b>${pyText(q.def.prompt)}</span></div>
      <div class="row"><button class="btn tiny ${q.checked ? "on" : ""}" data-act="check">🔊 Listen again${q.checked ? " ✓" : ""}</button>${helpButtons(q)}</div>
      ${q.highlighted ? `<div class="kw">Key words: <mark>${pyText(q.def.keywords.join("、"))}</mark></div>` : ""}
      ${hintsHTML(q)}${err}
    </div>`;
  } else if (G.screen === "market") {
    task = `<div class="hud-task"><div class="line"><img src="assets/npc_xiaoan.png" alt=""><span><b>Xiao An</b>${pyText(G.npcSay)}</span></div>
      <div class="row"><button class="btn tiny primary" data-act="go-xiaoan">Go back to Xiao An ▶</button></div></div>`;
  }

  // 走錯攤位：老闆的對話泡泡（中文＋拼音）
  let bubble = "";
  if (G.screen === "question" && q && q.def.kind === "find" && !q.done && q.feedback && !q.feedback.ok && q.sel && LAYOUT[q.sel]) {
    const Lk = LAYOUT[q.sel];
    const top = Lk.row ? ROW_TOP[1] : WORLD.y0 + 24;
    bubble = `<div class="hud-bubble ${Lk.row ? "" : "below"}" style="left:${(Lk.x / WORLD.W) * 100}%;top:${(top / WORLD.H) * 100}%">${pyText(q.feedback.react)}</div>`;
  }

  return `<div class="hud-tl"><span class="badge">${esc(lvName(L))}</span>
      <button class="btn tiny ${toolOn ? "on" : ""} ${toolGlow("measure") ? "glow" : ""}" data-act="tool" data-t="measure"><img src="assets/ui_book.png" alt="">Measure Words</button>${lvDef().pinyin === false ? `<span class="badge">${G.lv.pinyinNow ? "Pinyin on" : "No pinyin"}</span>` : ""}</div>
    <div class="hud-money"><span>💰 ${moneyLeft()} NT$</span><span class="bag"><img src="assets/ui_bag.png" alt="">${bag || "<small>Bag is empty</small>"}</span>
      <button class="btn tiny fs" data-act="fullscreen" title="Full screen">${document.fullscreenElement ? "⤢ Exit full screen" : "⛶ Full screen"}</button></div>
    <div class="hud-list"><b><img src="assets/ui_list.png" alt="">Shopping List</b><ul>${rows}</ul></div>
    ${task}${bubble}
    ${G.flash ? `<div class="hud-flash">${pyText(G.flash)}</div>` : ""}`;
}

function stageHTML() {
  const modal = modalHTML();
  // 圖鑑只在買東西時（走動、點餐、付錢）顯示，計畫卡／日記／結算時不擋畫面
  const tool = alt() ? alt().toolHTML() : G.toolsOpen && G.toolsOpen.has("measure") && ["question", "market"].includes(G.screen)
    ? `<div class="wtool">${toolPanel("measure")}<div class="row"><button class="btn tiny" data-act="tool" data-t="measure">Close book</button></div></div>` : "";
  const cards = G.cards.length && G.screen === "question" ? `<div class="wcards">${G.cards.map(cardHTML).join("")}</div>` : "";
  return `<div class="stage ${modal ? "has-modal" : ""} ${alt() ? "mrt in-" + alt().sceneKey() : ""}">${tool}${modal}${cards}</div>`;
}

function modalHTML() {
  const s = G.screen, q = G.q;
  if (s === "plan") return `<div class="modal">${planHTML()}</div>`;
  if (s === "diary") return `<div class="modal">${diaryHTML()}</div>`;
  if (s === "levelEnd") return `<div class="modal">${levelEndHTML()}</div>`;
  if (alt()) return alt().modal();
  if (s === "question" && q && (q.def.kind !== "find" || q.done)) return `<div class="modal">${dialogHTML()}</div>`;
  return "";
}

// 詞語卡排句子（第一關點餐、第二關問路共用）；詞語卡只有這一題答錯後才附拼音
function orderBodyHTML(q, extraBtn) {
  const py = !!q.pinyinOn;
  const placed = q.picked.map((i, k) => `<button class="tok placed" data-act="untok" data-k="${k}" ${q.done || (q.lockFirst && k === 0) ? "disabled" : ""}>${pyWord(q.tokens[i], py)}</button>`).join("");
  const pool = q.tokens.map((t, i) => (q.picked.includes(i) ? "" : `<button class="tok" data-act="tok" data-i="${i}" ${q.done ? "disabled" : ""}>${pyWord(t, py)}</button>`)).join("");
  return `<div class="sentence">${placed || '<span class="muted">Tap the word cards to build what you want to say</span>'}</div>
      ${q.done ? "" : `<div class="pool">${pool}</div>
      ${py || lvDef().pinyin === false ? "" : '<p class="muted tipline">Pinyin on the word cards appears if you make a mistake.</p>'}
      <div class="row"><button class="btn ghost tiny" data-act="reset-order">Reset</button>${extraBtn}</div>`}`;
}

// 和老闆說話的對話框（點餐、付錢、找到攤位）
// 老闆說的話一律附拼音；詞語卡只有這一題答錯後才附拼音
function dialogHTML() {
  const q = G.q, def = q.def;
  const s = STALL[def.kind === "find" ? def.answer[0] : W().stall];
  const bad = q.feedback && !q.feedback.ok;
  const say = bad && q.feedback.react ? q.feedback.react : q.feedback && q.feedback.ok ? q.feedback.msg : G.npcSay;

  let body = "";
  if (def.kind === "order") {
    body = `<p class="prompt">${pyText(def.prompt)}</p>${orderBodyHTML(q, `<button class="btn ghost tiny ${q.checked ? "on" : ""}" data-act="check">🔊 Listen to Xiao An again${q.checked ? " ✓" : ""}</button>`)}`;
  } else if (def.kind === "pay") {
    const sum = q.paid.reduce((a, b) => a + b, 0);
    const coins = COIN_SETS[G.dda] || COINS;
    body = `<p class="prompt">${pyText(def.prompt)}</p>
      <div class="pay">
        <div class="tray"><small>Money for the vendor</small><div class="coins">${q.paid.map((c, k) => `<button class="coin" data-act="uncoin" data-k="${k}" ${q.done ? "disabled" : ""}><img src="assets/money_${c}.png" alt=""><b>${c}</b></button>`).join("") || '<span class="muted">Tap the money in your wallet</span>'}</div><div class="sum">Total <b>${sum}</b> NT$</div></div>
        ${q.done ? "" : `<div class="wallet"><small>Wallet (${moneyLeft()} NT$ left)</small><div class="coins">${coins.map((c) => `<button class="coin" data-act="coin" data-c="${c}"><img src="assets/money_${c}.png" alt=""><b>${c}</b></button>`).join("")}</div>
        <div class="row"><button class="btn ghost tiny" data-act="coin-clear">Take it all back</button><button class="btn ghost tiny ${q.checked ? "on" : ""}" data-act="check">🔊 Hear the price again${q.checked ? " ✓" : ""}</button></div></div>`}
      </div>`;
  }

  const fb = (bad || q.failed) && q.feedback ? `<div class="feedback bad">${pyText(q.feedback.msg)}</div>` : "";
  const remind = !q.done && G.support.metacognitive >= 3 && def.kind !== "find" ? `<div class="remind">🧑‍🎓 Xiao An: "Check once before you answer!"</div>` : "";
  const submitLabel = { order: "🗣️ Say it", pay: "💵 Pay" }[def.kind];
  const controls = q.done
    ? `<div class="actions"><button class="btn primary" data-act="next">Continue ▶</button></div>`
    : `<div class="actions">${helpButtons(q)}<button class="btn primary" data-act="submit">${submitLabel}</button></div>`;

  return `<div class="dlg">
    <img class="portrait" src="assets/vendor_${s.vendor}.png" alt="">
    <div class="dlg-body">
      <div class="steps-row">${stepsChips(def, q)}</div>
      <b class="who">${pyText(s.shop + "老闆")} <small>(${esc(s.shopEn)} owner)</small></b>
      <p class="say ${bad ? "bad" : ""}">${pyText(say)}</p>
      ${body}${q.planTip && !q.done ? `<div class="hint">🧭 ${pyText(procDemo(def))}</div>` : ""}${hintsHTML(q)}${fb}${remind}
      ${controls}
    </div>
  </div>`;
}

window.renderWorld = renderWorld;
