// 華語城市大冒險：遊戲引擎（七種動態鷹架、DDA、後設認知、事件紀錄）＋介面
"use strict";

// 教師模式：網址加上 ?teacher=1 才顯示教師儀表板、模擬玩家與全部紀錄管理；一般玩家看不到
const TEACHER = new URLSearchParams(location.search).get("teacher") === "1";

// name：教師儀表板用（中文）；en：玩家看到的卡片標題（英文，不用術語）
const SC = {
  cognitive: { name: "認知", en: "💡 Let's understand it", help: "Explanations", color: "#2563eb" },
  procedural: { name: "程序", en: "🧭 What to do next", help: "Step-by-step guide", color: "#0891b2" },
  strategic: { name: "策略", en: "🔄 Try another way", help: "Strategy cards", color: "#7c3aed" },
  metacognitive: { name: "後設認知", en: "🤔 Check yourself", help: "Check-yourself reminders", color: "#db2777" },
  affective: { name: "情意／動機", en: "💪 Take it easy", help: "Encouragement", color: "#ea580c" },
  social: { name: "同儕／社會", en: "👥 Think with Xiao An", help: "Talking with Xiao An", color: "#16a34a" },
  representational: { name: "工具／表徵", en: "📇 Tools", help: "Measure Word Book / pinyin", color: "#b45309" },
};
const ERR_EN = { concept: "Not quite", relation: "Check how the information fits together", careless: "Careless mistake", guess: "That was very fast — it looks like a guess" };
const TOOL_EN = { measure: "📇 Measure Word Book", direction: "🧭 Direction Book", map: "🗺️ MRT map", budget: "💰 Budget bar", blocks: "🧩 Sentence blocks" };
// 玩家介面的英文（關卡有 en 就用 en）
function lvName(l) { return (l.en && l.en.name) || l.name; }
function lvShort(l) { return (l.en && l.en.short) || l.short; }
function stepName(L, i) { return (L.en && L.en.steps && L.en.steps[i]) || L.steps[i]; }
// 卡片優先順序：情意 > 認知 > 程序 > 策略 > 同儕 > 後設認知（工具／表徵直接展開側邊工具，不佔卡片名額）
const SC_ORDER = ["affective", "cognitive", "procedural", "strategic", "social", "metacognitive"];
const SUPPORT_NAMES = { 4: "完整支持", 3: "部分支持", 2: "最低支持", 1: "自主完成" };
const ERR_NAMES = { concept: "概念錯誤", relation: "關係型錯誤（路線／預算）", careless: "計算或粗心", guess: "作答過快（疑似猜測）" };
const TOOL_NAMES = { measure: "📇 量詞圖鑑", direction: "🧭 方位圖鑑", map: "🗺️ 路線圖", budget: "💰 預算條", blocks: "🧩 句型積木" };
const DDA_NAMES = { 3: "簡單（1 張量詞干擾卡）", 4: "標準（2 張量詞干擾卡）", 5: "困難（3 張量詞干擾卡）" };
const MAX_ATTEMPTS = 5;
const STORE_KEY = "gbl_events_all";

const QMAP = {};
LEVELS.forEach((l) => l.questions.forEach((q) => (QMAP[q.id] = q)));

let G = null;

// ───────────────────────── 基本工具 ─────────────────────────
function now() { return Date.now() + (G ? G.clockOffset : 0); }
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function pct(x) { return isFinite(x) ? Math.round(x * 100) + "%" : "—"; }
function lvDef() { return G.lv.def; }
// 語音：有 audio/<檔名>.mp3 就播音檔（TTSMaker 生成），沒有就用瀏覽器內建語音
let currentAudio = null;
function tts(text) {
  try { const u = new SpeechSynthesisUtterance(text); u.lang = "zh-TW"; u.rate = 0.85; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) { /* 瀏覽器不支援語音 */ }
}
function speak(text) {
  if (!text || (G && G.mode === "sim")) return;
  const key = typeof VOICE_BY_TEXT !== "undefined" && VOICE_BY_TEXT[text];
  if (!key || typeof Audio === "undefined") { tts(text); return; }
  try {
    if (currentAudio) currentAudio.pause();
    try { speechSynthesis.cancel(); } catch (e) { /* 忽略 */ }
    const a = new Audio(`audio/${key}.mp3`);
    currentAudio = a;
    let fell = false;
    const fallback = () => { if (!fell && currentAudio === a) { fell = true; tts(text); } };
    a.addEventListener("error", fallback);
    const p = a.play();
    if (p && p.catch) p.catch(fallback);
  } catch (e) { tts(text); }
}
function speakKey(key) { if (typeof VOICE !== "undefined" && VOICE[key]) speak(VOICE[key]); }

function newState(player, mode, profile) {
  return {
    player, mode, profile, clockOffset: 0, sessionId: "S" + Date.now().toString(36),
    screen: "plan", levelIdx: 0, lv: null, q: null,
    dda: 4, ddaCount: 0, hintLock: false, points: 100,
    support: { cognitive: 4, procedural: 4, strategic: 4, metacognitive: 4, affective: 4, social: 4, representational: 4 },
    runs: {}, withheld: {}, strategy: "keyword",
    consecutiveWrong: 0, noCheckStreak: 0, stratFail: 0, relationErrs: {}, indepStreak: 0,
    attemptsLog: [], qLog: [], events: [], traces: [], watches: [], cards: [],
    cardSeq: 0, traceSeq: 0, lastAction: Date.now(), npcSay: "", flash: "", showDash: TEACHER, simDelay: 500,
  };
}

// ───────────────────────── 事件紀錄 ─────────────────────────
function log(event, data = {}) {
  const t = now();
  const e = {
    event, player: G.player, session: G.sessionId, mode: G.mode,
    level: G.lv ? G.lv.def.id : null, qid: G.q ? G.q.def.id : null,
    t, time: new Date(t).toISOString(), ...data,
  };
  G.events.push(e);
  try {
    const all = JSON.parse(localStorage.getItem(STORE_KEY) || "[]");
    all.push(e);
    localStorage.setItem(STORE_KEY, JSON.stringify(all));
  } catch (err) { /* localStorage 不可用時只保留本次紀錄 */ }
  return e;
}

function addTrace(o) {
  const tr = { id: ++G.traceSeq, t: now(), level: G.lv?.def.id, qid: G.q?.def.id, response: "—", decision: "", ...o };
  G.traces.push(tr);
  return tr;
}
function trace(id) { return G.traces.find((t) => t.id === id); }

// ───────────────────────── 遊戲流程 ─────────────────────────
function startGame(player, mode, profile, levelIdx) {
  G = newState(player || "P01", mode || "play", profile || null);
  if (window.SIM && mode === "sim") G.simDelay = SIM.delay;
  setupLevel(levelIdx || 0);
  renderAll();
}

function setupLevel(idx) {
  G.levelIdx = idx;
  const def = LEVELS[idx];
  G.lv = {
    def, run: (G.runs[def.id] = (G.runs[def.id] || 0) + 1), pinyinOn: false, aStart: G.attemptsLog.length, queue: [], pos: 0, done: {}, currentSub: null, spent: 0, toolboxOpen: !def.subtasks,
    stats: { start: now(), hints: 0, helps: 0, errors: 0, submits: 0, correctSubmits: 0, questions: 0, firstTry: 0, scaffolds: 0 },
  };
  G.toolsOpen = new Set();
  G.toolAuto = new Set();
  G.toolGlow = null;
  G.toolReopen = {};
  G.cards = [];
  G.q = null;
  G.world = null; // 每一關的地圖狀態重新開始
  G.npcSay = def.intro;
  G.screen = "plan";
  // 關卡越後面，一開始的支持越少（之後仍依表現升降）
  if (def.supportCap) Object.keys(G.support).forEach((k) => {
    const from = G.support[k];
    if (from <= def.supportCap) return;
    G.support[k] = def.supportCap;
    log("scaffold_adjusted", { scaffold: k, from, to: def.supportCap, reason: `進入第 ${def.id} 關，主動支持減少` });
  });
}

function submitPlan(p) {
  const def = lvDef();
  G.strategy = p.strategy;
  G.lv.plan = p;
  log("level_start", { run: G.lv.run, pinyin: def.pinyin !== false, difficulty: G.dda, regulation: def.regulation, goal: p.goal, strategy: p.strategy, predicted_difficulty: p.predict });
  log("strategy_selected", { strategy: p.strategy, source: "plan_card" });
  if (def.subtasks) { G.screen = "board"; G.npcSay = "先想一想：你要先做哪一件事？"; }
  else { G.lv.queue = def.questions.map((q) => q.id); G.lv.pos = 0; loadQuestion(G.lv.queue[0]); }
  renderAll();
}

function selectSubtask(key) {
  const sub = lvDef().subtasks.find((s) => s.key === key);
  if (!sub || G.lv.done[key]) return;
  log("task_selected", { subtask: key, order: Object.keys(G.lv.done).length + 1 });
  G.lv.currentSub = key;
  G.lv.queue = sub.qids.slice();
  G.lv.pos = 0;
  loadQuestion(G.lv.queue[0]);
  renderAll();
}

function loadQuestion(qid) {
  const def = QMAP[qid];
  const transfer = !!lvDef().transfer;
  let options = null, tokens = null;
  if (def.type === "choice") {
    const correct = def.options.filter((o) => def.answer.includes(o.v));
    const wrong = def.options.filter((o) => !def.answer.includes(o.v));
    const n = transfer ? def.options.length : G.dda;
    // 找店：哪幾間營業由訂單決定（def.open），不受 DDA 影響
    options = def.kind === "find" ? def.options.filter((o) => !def.open || def.open.includes(o.v)) : shuffle(correct.concat(wrong.slice(0, Math.max(1, n - correct.length))));
  } else if (def.type === "order") {
    tokens = def.tokens.slice();
    if (G.dda >= 5 && def.distractor) tokens.push(def.distractor);
    // 量詞干擾卡：簡單 1 張、標準 2 張、困難 3 張
    if (def.distractors) tokens.push(...def.distractors.slice(0, G.dda - 2));
    do { tokens = shuffle(tokens); } while (tokens.join("") === def.answer && tokens.length > 1);
  }
  G.q = {
    def, options, tokens, picked: [], sel: null, paid: [], attempts: 0, start: now(), lastSubmit: now(),
    hints: 0, hintTexts: [], scaffoldTypes: new Set(), checked: false, everChecked: false, uncertain: false,
    struck: new Set(), highlighted: false, procHighlight: false, done: false, failed: false, affCount: 0,
    idleThr: false, idle60: false, feedback: null, askHintReason: false, lockFirst: false,
  };
  G.cards = [];
  G.lastAction = now();
  fadeAutoTools();
  if (def.npcLine) G.npcSay = def.npcLine;
  G.screen = "question";
}

// 自動打開的工具只陪玩家完成那一題：進入下一題就收起來，按鈕閃一下提醒「需要時可以自己打開」
// （玩家自己打開的工具不收，尊重玩家的選擇）
function fadeAutoTools() {
  if (!G.toolAuto || !G.toolAuto.size) return;
  for (const t of G.toolAuto) {
    if (!G.toolsOpen.has(t)) continue;
    G.toolsOpen.delete(t);
    G.toolGlow = { tool: t, until: now() + 6000 };
    log("tool_closed", { tool: t, auto: true, reason: "next_question_fade" });
    log("scaffold_adjusted", { scaffold: "representational", tool: t, from: "自動打開", to: "收起（按鈕提示）", reason: "進入下一題，讓玩家先自己試" });
    addTrace({ observe: "進入下一題", diagnose: "需要確認不靠工具是否也會", scaffold: `工具／表徵：${TOOL_NAMES[t]}自動收起，按鈕閃爍提示`, response: "—", decision: "再用錯就重新打開；玩家自己打開記為主動求助" });
  }
  G.toolAuto.clear();
}
function toolGlow(t) { return G.toolGlow && G.toolGlow.tool === t && now() < G.toolGlow.until && !G.toolsOpen.has(t); }

function nextQuestion() {
  const lv = G.lv;
  lv.pos++;
  if (lv.pos < lv.queue.length) { loadQuestion(lv.queue[lv.pos]); }
  else if (lvDef().subtasks) {
    lv.done[lv.currentSub] = true;
    lv.currentSub = null;
    G.q = null;
    G.cards = [];
    if (lvDef().subtasks.every((s) => lv.done[s.key])) G.screen = "diary";
    else { G.screen = "board"; G.npcSay = "完成一項了！接下來要做哪一件？"; }
  } else if (lvDef().world === true) { G.q = null; G.cards = []; G.screen = "market"; G.npcSay = "都買好了嗎？回來找我吧！"; }
  else { G.q = null; G.cards = []; G.screen = "diary"; if (lvDef().world) G.npcSay = "動物園到了！謝謝你帶路！"; }
  renderAll();
}

// 第一關：買齊之後回去找小安
function deliverToXiaoan() {
  if (G.screen !== "market") return;
  log("peer_or_npc_interaction", { with: "室友小安", phase: "deliver", bag: G.world ? G.world.bag.slice() : [] });
  G.screen = "diary";
  G.npcSay = "哇，都買對了，謝謝你！";
  renderAll();
}

function submitDiary(d) {
  log("reflection_submitted", { hardest_step: d.hard, most_helpful: d.help, next_time: d.next, text: d.text });
  levelComplete();
  G.screen = "levelEnd";
  renderAll();
}

function levelComplete() {
  const s = G.lv.stats, def = lvDef();
  const accuracy = s.submits ? s.correctSubmits / s.submits : 0;
  const independence = s.questions ? s.firstTry / s.questions : 0;
  let pass = def.transfer ? independence >= def.passRule.accuracy : accuracy >= def.passRule.accuracy;
  if (def.budget && G.lv.spent > def.budget) pass = false;
  if (def.pinyin === false && G.lv.pinyinOn) pass = false; // 第三關要在沒有拼音的情況下完成
  G.lv.summary = { accuracy, independence, pass, duration: Math.round((now() - s.start) / 1000), ...s };
  log("level_complete", {
    run: G.lv.run, pinyin_turned_on: def.pinyin === false ? G.lv.pinyinOn : undefined, result: pass ? "pass" : "not_yet", duration_s: G.lv.summary.duration, hints: s.hints, help_requests: s.helps,
    errors: s.errors, scaffolds: s.scaffolds, accuracy: +accuracy.toFixed(3), independence: +independence.toFixed(3),
    spent: def.budget ? G.lv.spent : undefined, support_levels: { ...G.support }, difficulty: G.dda,
  });
}

// 第二關結束：準備好挑戰沒有拼音的第三關了嗎？
// 看點餐（量詞）和付錢的正確率，不看找店（找錯店還是要回去點餐）；系統只建議，由玩家決定
function readiness() {
  const a = G.attemptsLog.slice(G.lv.aStart).filter((x) => x.level === lvDef().id && QMAP[x.qid].kind !== "find");
  const acc = a.length ? a.filter((x) => x.correct).length / a.length : 0;
  const hints = G.lv.stats.hints;
  return { acc, hints, ready: acc >= 0.8 && hints <= 2 };
}
function chooseChallenge(choice) {
  const r = readiness();
  log("challenge_decision", { recommended: r.ready ? "challenge" : "practice", choice, order_pay_accuracy: +r.acc.toFixed(2), hints: r.hints });
  addTrace({ observe: `點餐與付錢正確率 ${pct(r.acc)}、提示 ${r.hints} 次`, diagnose: r.ready ? "已準備好不靠拼音" : "還需要練習", scaffold: r.ready ? "建議挑戰沒有拼音的第三關" : "建議再練習一次第二關", response: choice === "challenge" ? "玩家選擇挑戰" : "玩家選擇再練習", decision: "系統建議、玩家決定" });
  if (choice === "challenge") nextLevel(); else replayLevel();
}
function replayLevel() { setupLevel(G.levelIdx); renderAll(); }

// 第三關：玩家覺得太難時，可以自己把拼音打開（再按一次關掉）
function togglePinyin() {
  const L = G.lv;
  L.pinyinNow = !L.pinyinNow;
  if (L.pinyinNow) L.pinyinOn = true;
  log("pinyin_mode", { to: L.pinyinNow ? "on" : "off", initiated: "player", errors: L.stats.errors });
  if (L.pinyinNow) addTrace({ observe: `第三關錯 ${L.stats.errors} 次後，玩家自己打開拼音`, diagnose: "還需要拼音支持", scaffold: "工具／表徵：恢復拼音（玩家選擇）", response: "玩家主動求助", decision: "這次不算沒有拼音過關，可以再挑戰" });
  if (L.pinyinNow && G.q) G.q.scaffoldTypes.add("representational");
  G.lastAction = now();
  renderAll();
}
function canTogglePinyin() { return lvDef().pinyin === false && (G.lv.pinyinOn || G.lv.stats.errors >= 2 || G.lv.gaveUp); }

function nextLevel() {
  if (G.levelIdx + 1 >= LEVELS.length) { G.screen = "end"; renderAll(); return; }
  setupLevel(G.levelIdx + 1);
  renderAll();
}

// ───────────────────────── 作答與回饋 ─────────────────────────
function submitAnswer() {
  const q = G.q;
  if (!q || q.done) return;
  const def = q.def;
  let value;
  if (def.type === "choice") value = q.sel;
  else if (def.type === "pay") value = q.paid.length ? String(q.paid.reduce((a, b) => a + b, 0)) : "";
  else value = q.picked.map((i) => q.tokens[i]).join("");
  if (!value) { G.flash = { choice: "Choose an answer first.", pay: "Take some money out of your wallet first.", order: "Put the word cards into a sentence first." }[def.type]; renderAll(); return; }

  const rt = Math.max(0.1, (now() - q.lastSubmit) / 1000);
  const correct = def.type === "choice" ? def.answer.includes(value) : def.type === "pay" ? +value === def.amount : value === def.answer;
  q.attempts++;
  let errType = null;
  if (!correct) {
    if (rt < 2) errType = "guess";
    else if (def.type === "choice") errType = (def.options.find((o) => o.v === value) || {}).err || "concept";
    else if (def.errOf) errType = def.errOf(+value);
    else errType = "concept";
  }
  const st = G.lv.stats;
  st.submits++;
  if (correct) st.correctSubmits++; else st.errors++;

  log("answer_submitted", {
    answer: value, correct, rt_s: +rt.toFixed(1), attempt: q.attempts, hints_before: q.hints,
    checked: q.checked, uncertain: q.uncertain, strategy: G.strategy, difficulty: G.dda,
  });
  if (!correct && def.kind && def.type === "order" && window.pyOnError) pyOnError(def);
  G.attemptsLog.push({ qid: def.id, level: lvDef().id, concept: def.concept, correct, errType, rt, checked: q.checked });
  if (!correct) log("error_made", { error_type: errType, concept: def.concept, step: lvDef().steps[def.step], error_count: q.attempts });

  // 更新各項計數
  G.consecutiveWrong = correct ? 0 : G.consecutiveWrong + 1;
  G.noCheckStreak = q.checked ? 0 : G.noCheckStreak + 1;
  G.stratFail = correct ? 0 : G.stratFail + 1;
  if (!correct && errType === "relation") G.relationErrs[def.tool || "none"] = (G.relationErrs[def.tool || "none"] || 0) + 1;
  q.everChecked = q.everChecked || q.checked;
  q.checked = false;
  q.lastSubmit = now();
  G.lastAction = now();

  evaluateWatches(correct);

  if (correct) {
    q.done = true;
    const opt = def.type === "choice" ? def.options.find((o) => o.v === value) : null;
    if (opt && opt.price && lvDef().budget) G.lv.spent += opt.price;
    if (def.kind) worldSuccess(def);
    q.feedback = { ok: true, msg: def.kind ? worldOkText(def) : "Correct! " + (def.explain && !lvDef().transfer ? "　" + def.explain.pos : "") };
    finishQuestion();
  } else if (q.attempts >= MAX_ATTEMPTS) {
    q.done = true; q.failed = true;
    if (def.kind) worldSuccess(def);
    const ans = def.type === "choice" ? def.options.find((o) => def.answer.includes(o.v)).t : def.type === "pay" ? def.amount + " NT$" : def.answer;
    q.feedback = { ok: false, msg: `You tried ${MAX_ATTEMPTS} times. The answer is 「${ans}」. This one goes to your review list.` };
    G.watches.filter((w) => w.qid === def.id && w.status === "pending").forEach((w) => markIneffective(w));
    finishQuestion();
  } else {
    q.feedback = { ok: false, msg: feedbackText(errType, def), react: def.react ? def.react(def.type === "pay" ? +value : value) : null };
    if (def.type === "order") q.picked = q.lockFirst ? q.picked.slice(0, 1) : [];
    if (def.type === "pay") q.paid = [];
    runRules("answer", { rt, errType, value });
  }
  renderAll();
}

function feedbackText(errType, def) {
  if (lvDef().transfer) return "Not correct. Think again.";
  if (errType === "guess") return `${ERR_EN.guess}. Listen and read carefully before you answer.`;
  if (def.kind) {
    const dir = { find: "Think about what kind of shop sells it.", order: "Think about the measure word and the word order.", pay: "Count the money again.",
      ask: "Think about the word order.", walk: "Think about which corner, and which way to turn.", platform: "Look at the MRT map: the color of the line and where the train is going.",
      transfer: "Look at the MRT map: where do the two lines meet?", place: "Think about the position word." }[def.kind];
    return `${ERR_EN[errType]}. ${dir}`;
  }
  const dir = {
    concept: "Think about what the key word means and how it is used.",
    relation: "Look at how the pieces of information connect — use the map or add up the total.",
    careless: "Do it again slowly and check the numbers.",
  }[errType];
  return `${ERR_EN[errType]}. ${dir}`;
}

function finishQuestion() {
  const q = G.q;
  const firstTry = q.attempts === 1 && !q.failed && q.hints === 0 && q.scaffoldTypes.size === 0;
  q.firstTry = firstTry;
  G.qLog.push({ qid: q.def.id, level: lvDef().id, run: G.lv.run, firstTry, failed: q.failed, hints: q.hints, attempts: q.attempts, scaffolds: [...q.scaffoldTypes], checked: q.everChecked });
  G.lv.stats.questions++;
  if (firstTry) G.lv.stats.firstTry++;
  G.cards = [];
  if (!lvDef().transfer) { fadeCheck(); independentFade(); dda(); }
}

// ───────────────────────── 鷹架成效追蹤與淡出 ─────────────────────────
function evaluateWatches(correct) {
  const q = G.q;
  G.watches.filter((w) => w.qid === q.def.id && w.status === "pending").forEach((w) => {
    const tr = trace(w.traceId);
    if (correct && w.adopted === false) {
      // 玩家沒有採用這張鷹架卡，答對要歸功於後續的支持，不算這張卡有效
      w.status = "superseded";
      log("scaffold_response", { scaffold: w.type, adopted: false, improved: null });
      if (tr) { tr.response = "玩家未採用此鷹架"; tr.decision = "不列入成效；由後續鷹架接手"; }
    } else if (correct) {
      w.status = "effective";
      log("scaffold_response", { scaffold: w.type, adopted: true, improved: true });
      if (tr) { tr.response = "玩家採用後答對"; tr.decision = "有效 → 開始追蹤淡出（需連續 3 題不需要此鷹架就答對）"; }
    } else markIneffective(w);
  });
}

function markIneffective(w) {
  w.status = "ineffective";
  log("scaffold_response", { scaffold: w.type, adopted: w.adopted !== false, improved: false });
  const tr = trace(w.traceId);
  const from = G.support[w.type];
  if (from < 4) {
    G.support[w.type] = from + 1;
    log("scaffold_adjusted", { scaffold: w.type, from, to: from + 1, reason: "鷹架無效，提高支持等級" });
  }
  if (tr) { tr.response = "提供鷹架後仍答錯"; tr.decision = from < 4 ? `無效 → 支持等級 ${from}→${from + 1}，重新診斷` : "無效 → 重新診斷，改用其他鷹架"; }
}

function fadeCheck() {
  const q = G.q;
  const fadedTypes = new Map();
  G.watches.filter((w) => w.status === "effective" && w.qid !== q.def.id).forEach((w) => {
    const clean = q.attempts === 1 && !q.failed && q.hints === 0 && !q.scaffoldTypes.has(w.type);
    w.clean = clean ? w.clean + 1 : 0;
    if (w.clean >= 3) {
      w.status = "faded";
      const tr = trace(w.traceId);
      if (fadedTypes.has(w.type)) { if (tr) tr.decision = fadedTypes.get(w.type); return; }
      const from = G.support[w.type];
      const to = Math.max(1, from - 1);
      G.support[w.type] = to;
      log("scaffold_adjusted", { scaffold: w.type, from, to, reason: "連續 3 題不需要此鷹架即答對" });
      const text = `有效 → 已淡出：${SUPPORT_NAMES[from]} → ${SUPPORT_NAMES[to]}`;
      fadedTypes.set(w.type, text);
      if (tr) tr.decision = text;
    }
  });
}

function independentFade() {
  const q = G.q;
  if (q.firstTry && q.everChecked) G.indepStreak++;
  else if (!q.firstTry) G.indepStreak = 0;
  if (G.indepStreak < 5) return;
  G.indepStreak = 0;
  const changed = [];
  ["procedural", "metacognitive", "cognitive", "representational"].forEach((t) => {
    if (G.support[t] > 1) {
      const from = G.support[t];
      G.support[t] = from - 1;
      changed.push(`${SC[t].name} ${from}→${from - 1}`);
      log("scaffold_adjusted", { scaffold: t, from, to: from - 1, reason: "連續 5 題無提示答對且主動檢查" });
    }
  });
  if (changed.length) addTrace({ observe: "連續 5 題無提示答對，而且每題都主動檢查", diagnose: "能獨立完成並自我監控", scaffold: "淡出固定鷹架：" + changed.join("、"), response: "—", decision: "交由 DDA 評估是否提高挑戰" });
}

// ───────────────────────── 動態難度調整（DDA） ─────────────────────────
function dda() {
  G.ddaCount++;
  if (G.ddaCount < 5) return;
  G.ddaCount = 0;
  const recent = G.qLog.slice(-5);
  const noHintAcc = recent.filter((r) => r.firstTry).length / recent.length;
  const solved = recent.filter((r) => !r.failed);
  const hintDep = solved.length ? solved.filter((r) => r.hints > 0).length / solved.length : 0;
  const from = G.dda;
  let decision = "maintain", reason = `近 5 題無提示正確率 ${pct(noHintAcc)}，落在適當挑戰範圍`;
  if (noHintAcc >= 0.85 && G.dda < 5) { G.dda++; decision = "raise"; reason = `近 5 題無提示正確率 ${pct(noHintAcc)}，挑戰太簡單`; }
  else if (noHintAcc < 0.4 && hintDep >= 0.6) {
    decision = "maintain"; reason = `無提示正確率 ${pct(noHintAcc)}，但提示依賴度 ${pct(hintDep)}：問題是依賴提示，不是難度`;
    if (!G.hintLock) {
      G.hintLock = true;
      addTrace({ observe: `無提示正確率 ${pct(noHintAcc)}、提示依賴度 ${pct(hintDep)}`, diagnose: "提示依賴（後設認知監控不足）", scaffold: "後設認知：提示鎖（須先自己作答一次才能開提示）", response: "—", decision: "DDA 維持難度，不因提示答對而升級" });
      log("scaffold_shown", { scaffold: "metacognitive", reason: "提示依賴度過高，啟用提示鎖", support_level: G.support.metacognitive, trigger: "dda" });
    }
  } else if (noHintAcc < 0.4 && G.dda > 3) { G.dda--; decision = "lower"; reason = `近 5 題無提示正確率 ${pct(noHintAcc)}，挑戰太難`; }
  if (G.hintLock && noHintAcc >= 0.6) { G.hintLock = false; reason += "；無提示正確率已回升，解除提示鎖"; }
  log("dda_change", { from, to: G.dda, decision, reason, no_hint_accuracy: +noHintAcc.toFixed(2), hint_dependence: +hintDep.toFixed(2) });
  if (decision !== "maintain") addTrace({ observe: `近 5 題無提示正確率 ${pct(noHintAcc)}`, diagnose: decision === "raise" ? "挑戰低於能力" : "挑戰高於能力", scaffold: `DDA：${DDA_NAMES[from]} → ${DDA_NAMES[G.dda]}`, response: "—", decision: "難度與鷹架分開調整" });
}

// ───────────────────────── 鷹架決策規則（if–then） ─────────────────────────
function runRules(trigger, info = {}) {
  const q = G.q, def = q.def, L = lvDef();
  if (L.transfer) return;
  const cands = [];
  const has = (t) => cands.some((c) => c.type === t);

  if (trigger === "giveup") cands.push({ type: "affective", reason: "玩家按下「放棄」", diag: "挫折、動機下降" });
  if (trigger === "idle60") cands.push({ type: "affective", reason: `閒置 ${info.seconds} 秒沒有操作`, diag: "可能失去投入" });
  if (trigger === "answer") {
    if (G.consecutiveWrong >= 3 && info.rt < 2) cands.push({ type: "affective", reason: `連續答錯 ${G.consecutiveWrong} 次，最後一次只用 ${info.rt.toFixed(1)} 秒`, diag: "挫折、疑似亂點" });
    const conceptErrs = G.attemptsLog.slice(-5).filter((a) => !a.correct && a.errType === "concept" && a.concept === def.concept);
    if (conceptErrs.length >= 2) cands.push({ type: "cognitive", reason: `「${def.concept}」在最近 5 次作答中錯了 ${conceptErrs.length} 次`, diag: "概念理解不足" });
    if (G.stratFail >= 3) cands.push({ type: "strategic", reason: `使用「${stratName(G.strategy)}」連續失敗 ${G.stratFail} 次，沒有換方法`, diag: "策略無效" });
    if (def.discussable && q.scaffoldTypes.size >= 2 && !q.scaffoldTypes.has("social")) cands.push({ type: "social", reason: `這一題已經用了 ${q.scaffoldTypes.size} 種鷹架仍答錯`, diag: "需要不同觀點" });
    if (G.noCheckStreak >= 3) cands.push({ type: "metacognitive", reason: `連續 ${G.noCheckStreak} 次沒有檢查就送出`, diag: "自我監控不足" });
    // 第一關：量詞用錯 1 次就自動打開量詞圖鑑（工具／表徵鷹架）
    if (def.isMeasureErr && def.isMeasureErr(info.value) && !G.toolsOpen.has("measure") && L.tools.includes("measure"))
      openTool("measure", true, "量詞用錯 1 次", "需要量詞的具體表徵");
    // 第二關：方位詞用錯 1 次就打開方位圖鑑
    if (def.openOnErr && !G.toolsOpen.has(def.openOnErr)) openTool(def.openOnErr, true, "方位詞用錯 1 次", "需要方位的具體表徵");
    if (def.tool && def.tool !== "measure" && (G.relationErrs[def.tool] || 0) >= 2 && !G.toolsOpen.has(def.tool) && L.tools.includes(def.tool)) {
      G.relationErrs[def.tool] = 0;
      openTool(def.tool, true, `關係型錯誤出現 2 次（${def.concept}）`, "資訊關係太抽象");
    }
  }
  let list = cands;
  if (has("affective")) {
    if (q.affCount >= 1 && !q.scaffoldTypes.has("social")) list.push({ type: "social", reason: "情意鷹架出現後仍未重新投入", diag: "需要陪伴與不同觀點" });
    list = list.filter((c) => ["affective", "cognitive", "social"].includes(c.type));
  }
  list.sort((a, b) => SC_ORDER.indexOf(a.type) - SC_ORDER.indexOf(b.type));
  const seen = new Set(G.cards.map((c) => c.type));
  let shown = 0;
  for (const c of list) {
    if (shown >= 2 || seen.has(c.type)) continue;
    seen.add(c.type);
    if (showScaffold(c, trigger)) shown++;
  }
}

function stratName(v) {
  const all = LEVELS.flatMap((l) => l.strategies);
  return (all.find((s) => s.v === v) || { t: v }).t.replace(/（.*$/, "");
}

function showScaffold(c, trigger) {
  const q = G.q, def = q.def;
  if (G.support[c.type] === 1 && trigger !== "player") { // 玩家自己要求的一定給
    G.withheld[c.type] = (G.withheld[c.type] || 0) + 1;
    if (G.withheld[c.type] < 2) {
      log("scaffold_withheld", { scaffold: c.type, reason: c.reason });
      addTrace({ observe: c.reason, diagnose: c.diag, scaffold: `${SC[c.type].name}：已淡出，不主動提供（保留求助）`, response: "—", decision: "同樣的困難再出現一次就重新提供" });
      return false;
    }
    G.support[c.type] = 2;
    G.withheld[c.type] = 0;
    log("scaffold_adjusted", { scaffold: c.type, from: 1, to: 2, reason: "淡出後同樣困難再次出現" });
  }
  const level = G.support[c.type];
  const card = { id: ++G.cardSeq, type: c.type, level, reason: c.reason, step: 1, flip: Math.random() < 0.5 };
  G.cards.push(card);
  q.scaffoldTypes.add(c.type);
  if (c.type === "affective") { q.affCount++; if (lvDef().world) speakKey(lvDef().world === "mrt" ? "l2_cheer" : "vendor_cheer"); }
  if (c.type === "procedural") q.procHighlight = true;
  if (c.type === "social" && def.guide) speak(def.guide.say);
  if (c.type === "strategic") G.stratFail = 0;
  if (c.type === "metacognitive") G.noCheckStreak = 0;
  G.lv.stats.scaffolds++;
  log("scaffold_shown", { scaffold: c.type, reason: c.reason, diagnosis: c.diag, support_level: level, trigger });
  const tr = addTrace({ observe: c.reason, diagnose: c.diag, scaffold: `${SC[c.type].name}（${SUPPORT_NAMES[level]}）`, response: "等待玩家反應…" });
  card.traceId = tr.id;
  G.watches.push({ type: c.type, qid: def.id, traceId: tr.id, cardId: card.id, status: "pending", clean: 0, adopted: null });
  if (c.type === "cognitive" && def.tool === "measure" && lvDef().tools.includes("measure")) openTool("measure", true, "搭配認知鷹架：提供量詞圖卡", "需要具體表徵");
  return true;
}

function openTool(tool, auto, reason, diag) {
  if (G.toolsOpen.has(tool)) return;
  if (!G.toolAuto) G.toolAuto = new Set();
  if (lvDef().oneTool) { G.toolsOpen.clear(); G.toolAuto.clear(); }
  G.toolsOpen.add(tool);
  if (lvDef().subtasks) G.lv.toolboxOpen = true;
  const q = G.q;
  // before_answer：玩家在這一題作答前就自己打開（主動求助，自我調節的證據）
  log("tool_opened", { tool, auto, before_answer: q ? q.attempts === 0 : null });
  if (!auto) { G.toolAuto.delete(tool); return; }
  G.toolAuto.add(tool);
  G.toolReopen = G.toolReopen || {};
  const again = (G.toolReopen[tool] = (G.toolReopen[tool] || 0) + 1) > 1;
  if (again) reason += "（收起後再次用錯，重新打開）";
  G.lv.stats.scaffolds++;
  if (q) q.scaffoldTypes.add("representational");
  log("scaffold_shown", { scaffold: "representational", reason, diagnosis: diag, support_level: G.support.representational, tool, reopen: again });
  const tr = addTrace({ observe: reason, diagnose: diag, scaffold: `工具／表徵：自動展開${TOOL_NAMES[tool]}`, response: "等待玩家反應…" });
  if (q) G.watches.push({ type: "representational", qid: q.def.id, traceId: tr.id, status: "pending", clean: 0, adopted: null });
}

// ───────────────────────── 停滯偵測與困難診斷 ─────────────────────────
function tickIdle() {
  if (!G || G.screen !== "question" || !G.q || G.q.done || G.cards.length) { updateIdleDisplay(); return; }
  const q = G.q, L = lvDef();
  const idle = (now() - G.lastAction) / 1000;
  updateIdleDisplay();
  if (L.transfer) return;
  if (idle >= 60 && !q.idle60) {
    q.idle60 = true; q.idleThr = true;
    log("affect_signal", { signal: "idle", seconds: Math.round(idle) });
    runRules("idle60", { seconds: Math.round(idle) });
    renderAll();
  } else if (idle >= L.idleSeconds && !q.idleThr) {
    q.idleThr = true;
    log("stall_detected", { seconds: Math.round(idle) });
    G.cards.push({ id: ++G.cardSeq, type: "diagnose", seconds: Math.round(idle) });
    renderAll();
  }
}

const DIAG_CHOICES = {
  unclear: { label: "① 看不懂題目", en: "I don't understand the task", type: "cognitive", diag: "不理解題目或概念" },
  step: { label: "② 不知道下一步要做什麼", en: "I don't know what to do next", type: "procedural", diag: "程序順序不清楚" },
  how: { label: "③ 不知道怎麼解", en: "I don't know how to solve it", type: "strategic", diag: "缺少解題策略" },
  tired: { label: "④ 有點累、不想玩了", en: "I'm tired / I don't feel like playing", type: "affective", diag: "動機下降" },
};

function resolveDiagnosis(card, choice) {
  const q = G.q;
  const c = DIAG_CHOICES[choice];
  const conceptErr = G.attemptsLog.filter((a) => a.qid === q.def.id && !a.correct && a.errType === "concept").length;
  let type = c.type, diag = c.diag, evidence = "行為資料與自評一致";
  if (choice === "step" && conceptErr >= 1) { type = "cognitive"; diag = "自評是步驟問題，但資料顯示有概念錯誤"; evidence = `本題已有 ${conceptErr} 次概念錯誤`; }
  log("diagnosis_made", { self_report: choice, evidence, result: type, stall_s: card.seconds });
  G.cards = G.cards.filter((x) => x.id !== card.id);
  showScaffold({ type, reason: `停滯 ${card.seconds} 秒；玩家自評「${c.label.slice(2)}」（${evidence}）`, diag }, "stall");
}

// ───────────────────────── 玩家操作 ─────────────────────────
function doSelfCheck(source) {
  const q = G.q;
  if (!q || q.done) return;
  q.checked = true;
  if (!(q.def.kind && q.def.type === "choice")) q.highlighted = true; // 用走的回答時，檢查＝再聽一次，不直接標出關鍵字
  log("self_check", { action: q.def.audio ? "replay_audio" : "review_keywords", source });
  if (q.def.audio) speak(q.def.audio);
  G.lastAction = now();
}

function requestHint(reason) {
  const q = G.q, L = lvDef(), def = q.def;
  if (!q || q.done) return;
  G.lastAction = now();
  if (L.transfer) {
    if (q.hints >= 1) { G.flash = "You can ask for help only once."; return; }
    q.hints++; G.lv.stats.helps++; G.lv.stats.hints++;
    q.hintTexts.push(def.hints[0]);
    log("hint_used", { tier: 1, initiated: "player", mode: "help_request", reason });
    return;
  }
  if (G.hintLock && q.attempts === 0) { G.flash = "🔒 Hint lock: try answering once by yourself, then you can open a hint."; log("hint_blocked", { reason: "hint_lock" }); return; }
  if (q.hints >= def.hints.length) { G.flash = "No more hints for this one."; return; }
  const cost = L.hintCost || 0;
  if (cost && G.points < cost) { G.flash = "Not enough travel points. Try checking by yourself or opening a tool."; return; }
  G.points -= cost;
  q.hints++; G.lv.stats.hints++;
  q.hintTexts.push(def.hints[q.hints - 1]);
  log("hint_used", { tier: q.hints, initiated: "player", reason, cost });
}

function giveUp() {
  const q = G.q;
  if (!q || q.done) return;
  log("affect_signal", { signal: "give_up" });
  G.lv.gaveUp = true;
  G.lastAction = now();
  if (lvDef().transfer) {
    q.done = true; q.failed = true; q.attempts = Math.max(1, q.attempts);
    q.feedback = { ok: false, msg: "Skipped." };
    finishQuestion();
    return;
  }
  runRules("giveup");
}

function smallGoal() {
  const q = G.q, def = q.def;
  if (def.type === "pay") {
    // 先付一份的錢，剩下的自己算
    q.paid = coinsFor(def.unit);
    q.smallPaid = true;
  } else if (def.type === "choice") {
    const wrong = q.options.filter((o) => !def.answer.includes(o.v) && !q.struck.has(o.v));
    if (wrong.length <= 1) q.highlighted = true; // 只開兩間店時不能再刪，改標關鍵字
    wrong.slice(1).forEach((o) => q.struck.add(o.v));
  } else {
    const first = def.tokens[0];
    const idx = q.tokens.indexOf(first);
    q.picked = [idx];
    q.lockFirst = true;
  }
}

function applyStrategy(s) {
  const q = G.q;
  if (s === "keyword") q.highlighted = true;
  else if (s === "eliminate") {
    if (q.def.type === "choice") {
      const w = q.options.filter((o) => !q.def.answer.includes(o.v) && !q.struck.has(o.v));
      if (w.length > 1) q.struck.add(w[0].v); else q.highlighted = true;
    } else q.highlighted = true;
  } else if (s === "map") openTool("map", false);
  else if (s === "cards") openTool("measure", false);
  else if (s === "plan") { q.procHighlight = true; q.planTip = true; }
}

function respondCard(id, action, data = {}) {
  const card = G.cards.find((c) => c.id === id);
  if (!card) return;
  const q = G.q;
  const w = G.watches.find((x) => x.cardId === id);
  const close = () => { G.cards = G.cards.filter((c) => c.id !== id); };
  G.lastAction = now();
  // 每張卡右上角的 ✕：玩家可以直接關掉（記為未採用）
  if (action === "dismiss") {
    log("scaffold_response", { scaffold: card.type, action: "dismiss" });
    if (w) w.adopted = false;
    const tr = card.traceId && trace(card.traceId);
    if (tr && tr.response === "等待玩家反應…") tr.response = "玩家關閉了鷹架卡";
    close();
    renderAll();
    return;
  }
  switch (card.type) {
    case "diagnose":
      resolveDiagnosis(card, data.choice);
      break;
    case "cognitive":
      if (action === "check") {
        const ok = data.choice === "pos";
        log("scaffold_response", { scaffold: "cognitive", action: "check_question", correct: ok });
        if (!ok) { card.msg = "Not yet. Read the explanation again and find the correct one."; break; }
      } else log("scaffold_response", { scaffold: "cognitive", action: "understood" });
      if (w) w.adopted = true;
      close();
      break;
    case "procedural":
      log("scaffold_response", { scaffold: "procedural", action: "ack" });
      if (w) w.adopted = true;
      close();
      break;
    case "strategic": {
      const from = G.strategy;
      G.strategy = data.strategy;
      G.stratFail = 0;
      log("strategy_changed", { from, to: data.strategy, reason: data.reason, source: "strategy_card" });
      if (w) w.adopted = from !== data.strategy;
      applyStrategy(data.strategy);
      close();
      break;
    }
    case "metacognitive":
      log("scaffold_response", { scaffold: "metacognitive", action });
      if (action === "check") doSelfCheck("scaffold");
      if (w) w.adopted = action !== "continue";
      close();
      if (action === "switch") G.cards.push({ id: ++G.cardSeq, type: "strategic", level: G.support.strategic, reason: "玩家選擇換方法", step: 1 });
      if (action === "askpeer") showScaffold({ type: "social", reason: "玩家主動想問小安", diag: "需要不同觀點" }, "player");
      break;
    case "affective":
      log("scaffold_response", { scaffold: "affective", action });
      if (action === "small") smallGoal();
      if (w) w.adopted = action === "small";
      close();
      break;
    case "social":
      if (action === "reason") {
        card.step = 2;
        card.myReason = data.reason;
        log("peer_or_npc_interaction", { with: "室友小安", phase: "explain", content: data.reason });
      } else {
        const adopted = action === "adopt";
        log("peer_or_npc_interaction", { with: "室友小安", phase: "decide", adopted, suggestion: peerLine(q.def) });
        if (w) w.adopted = adopted;
        if (adopted) {
          q.highlighted = true;
          if (q.def.tool && lvDef().tools.includes(q.def.tool)) openTool(q.def.tool, false);
          if (q.affCount > 0) smallGoal();
        }
        close();
      }
      break;
  }
  renderAll();
}

function peerLine(def) {
  return def.peer || "I find the most important word first, then cross out the answers that can't be right, one by one.";
}

// ───────────────────────── 匯出 ─────────────────────────
function download(name, text, type) {
  const blob = new Blob([text], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function toCSV(events) {
  const keys = [];
  events.forEach((e) => Object.keys(e).forEach((k) => { if (!keys.includes(k)) keys.push(k); }));
  const cell = (v) => {
    if (v === undefined || v === null) return "";
    const s = typeof v === "object" ? JSON.stringify(v) : String(v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return "﻿" + [keys.join(","), ...events.map((e) => keys.map((k) => cell(e[k])).join(","))].join("\n");
}
function allEvents() { try { return JSON.parse(localStorage.getItem(STORE_KEY) || "[]"); } catch (e) { return G ? G.events : []; } }

// ───────────────────────── 介面：遊戲區 ─────────────────────────
function renderAll() { renderGame(); renderDash(); }

function renderGame() {
  const el = document.getElementById("game");
  if (!G) { el.innerHTML = titleHTML(); return; }
  const s = G.screen;
  if (lvDef().world && ["plan", "question", "market", "diary", "levelEnd"].includes(s) && window.renderWorld) { renderWorld(el); G.flash = ""; return; }
  let html = headerHTML();
  if (s === "plan") html += planHTML();
  else if (s === "board") html += boardHTML();
  else if (s === "question") html += questionHTML();
  else if (s === "diary") html += diaryHTML();
  else if (s === "levelEnd") html += levelEndHTML();
  else if (s === "end") html += endHTML();
  el.innerHTML = html;
  G.flash = "";
}

function titleHTML() {
  const sims = window.SIM ? Object.entries(SIM.PROFILES).map(([k, p]) => `<button class="btn sim" data-act="sim" data-key="${k}"><b>${esc(p.name)}</b><small>${esc(p.desc)}</small></button>`).join("") : "";
  return `
  <div class="title">
    <div class="logo">🏙️</div>
    <h1>Chinese City Adventure</h1>
    <p class="sub">華語城市大冒險　｜　Learn Chinese by living in the city</p>
    <div class="panel">
      <h3>Start the game</h3>
      <label>Player ID <input id="player-id" value="P01" maxlength="12"></label>
      <label>Start from <select id="start-level">${LEVELS.map((l, i) => `<option value="${i}">${esc(lvName(l))}</option>`).join("")}</select></label>
      <button class="btn primary" data-act="start">Start ▶</button>
      <p class="muted">Night Market → Busy Night Market → Night Market without pinyin</p>
    </div>
    ${TEACHER ? `<div class="panel">
      <h3>模擬玩家（成果展示用）</h3>
      <p class="muted">系統會自動扮演五種玩家，重現「觀察 → 診斷 → 鷹架 → 反應 → 調整」的歷程，右側儀表板可直接截圖。</p>
      <div class="sims">${sims}</div>
      <label>播放速度
        <select id="sim-speed"><option value="900">慢（方便截圖）</option><option value="450" selected>標準</option><option value="120">快</option></select>
      </label>
    </div>
    <div class="panel small">
      <button class="btn ghost" data-act="export-all-json">匯出所有紀錄（JSON）</button>
      <button class="btn ghost" data-act="export-all-csv">匯出所有紀錄（CSV）</button>
      <button class="btn ghost danger" data-act="clear">清除所有紀錄</button>
      <span class="muted">目前累積 ${allEvents().length} 筆事件</span>
    </div>` : ""}
  </div>`;
}

function headerHTML(topOnly) {
  const L = G.lv.def;
  const lvTabs = LEVELS.map((l, i) => `<span class="lvtab ${i === G.levelIdx ? "on" : i < G.levelIdx ? "past" : ""}">${esc(lvShort(l))}</span>`).join("");
  return `
  <div class="topbar">
    <button class="btn ghost tiny" data-act="home">⌂ Home</button>
    <div class="lvtabs">${lvTabs}</div>
    <div class="right">
      ${L.hintCost ? `<span class="pill">🎫 Travel points ${G.points}</span>` : ""}
      ${G.mode === "sim" ? `<span class="pill sim">🤖 模擬中：${esc(SIM.PROFILES[G.profile].name)}</span>` : ""}
      ${TEACHER ? `<button class="btn ghost tiny" data-act="toggle-dash">${G.showDash ? "隱藏" : "顯示"}儀表板</button>` : ""}
    </div>
  </div>${topOnly ? "" : `
  <div class="levelhead">
    <h2>${esc(lvName(L))}</h2>
  </div>`}`;
}

// 中文對話：第一關附拼音
function zh(s) { return lvDef().world && window.pyText ? pyText(s) : esc(s); }

function npcHTML() {
  const L = lvDef();
  const name = L.world ? `Xiao An <small>(your roommate)</small>` : esc(L.npc.name);
  return `<div class="npc"><div class="avatar">${L.world ? '<img src="assets/npc_xiaoan.png" alt="">' : L.npc.icon}</div><div class="bubble"><b>${name}</b>${zh(G.npcSay)}</div></div>`;
}

function planHTML() {
  const L = lvDef(), E = L.en || {};
  // 選項的 value 用中文（紀錄、分析用），畫面上顯示英文
  const opt = (arr, enArr) => arr.map((x, i) => {
    if (typeof x === "string") return `<option value="${esc(x)}">${esc((enArr && enArr[i]) || x)}</option>`;
    return `<option value="${x.v}">${esc((E.strategies && E.strategies[x.v]) || x.t)}</option>`;
  }).join("");
  return `${npcHTML()}
  <div class="card plan">
    <h3>📝 Mission Plan</h3>
    <div class="grid2">
      <label>My goal for this level<select id="plan-goal">${opt(L.goals, E.goals)}</select></label>
      <label>What I'll try first<select id="plan-strategy">${opt(L.strategies)}</select></label>
      <label>Where I might get stuck<select id="plan-predict">${opt(L.predicts, E.predicts)}</select></label>
    </div>
    ${E.note ? `<p class="note">📌 ${esc(E.note)}</p>` : ""}
    <p class="muted">To pass: ${esc(E.passRule || L.passRule.text)}</p>
    <button class="btn primary" data-act="plan-submit">Let's go!</button>
  </div>`;
}

function boardHTML() {
  const L = lvDef();
  const subs = L.subtasks.map((s) => `
    <button class="subtask ${G.lv.done[s.key] ? "done" : ""}" data-act="sub" data-key="${s.key}" ${G.lv.done[s.key] ? "disabled" : ""}>
      <span>${esc(s.name)}</span><small>${G.lv.done[s.key] ? "✅ Done" : s.qids.length + (s.qids.length > 1 ? " steps" : " step")}</small>
    </button>`).join("");
  return `${npcHTML()}
  <div class="card">
    <h3>🎉 Party task board <span class="muted">(you choose the order)</span></h3>
    <div class="subtasks">${subs}</div>
  </div>
  ${toolsHTML()}`;
}

function promptHTML(def, highlighted) {
  let t = esc(def.prompt);
  if (highlighted && def.keywords) def.keywords.forEach((k) => { t = t.split(esc(k)).join(`<mark>${esc(k)}</mark>`); });
  return t.replace(/\n/g, "<br>");
}

function hintAskHTML(q) {
  if (!q.askHintReason) return "";
  return `<div class="hintask">First, where are you stuck?
      ${[["看不懂題目", "I don't understand the task"], ["不知道下一步", "I don't know what to do next"], ["不知道怎麼解", "I don't know how to solve it"]].map(([v, t]) => `<button class="btn tiny" data-act="hint-reason" data-r="${v}">${t}</button>`).join("")}</div>`;
}

function questionHTML() {
  const q = G.q, def = q.def, L = lvDef();
  const idx = G.lv.pos + 1, total = G.lv.queue.length;
  const taskInfo = L.subtasks ? `${def.task} (${idx}/${total})` : `${def.task}　Question ${idx} / ${total}`;

  // 步驟清單（程序鷹架）：觸發或支持等級為完整時顯示
  let steps = "";
  const showSteps = !L.transfer && (L.id === 1 || q.procHighlight || G.support.procedural === 4);
  if (showSteps) {
    const lvl = G.support.procedural;
    const items = L.steps.map((s, i) => {
      const doneStep = L.subtasks ? !!G.lv.done[L.subtasks[i]?.key] : i < def.step;
      const cur = L.subtasks ? L.subtasks[i]?.key === G.lv.currentSub : i === def.step;
      if (q.procHighlight && lvl <= 2 && !cur) return "";
      return `<li class="${doneStep ? "ok" : ""} ${cur && q.procHighlight ? "next" : cur ? "cur" : ""}">${doneStep ? "✔" : cur ? "➜" : "○"} ${esc(stepName(L, i))}</li>`;
    }).join("");
    steps = `<div class="steps ${q.procHighlight ? "hl" : ""}"><b>Steps</b><ul>${items}</ul></div>`;
  }

  let answerArea = "";
  if (def.type === "choice") {
    answerArea = `<div class="options">${q.options.map((o) => {
      const struck = q.struck.has(o.v);
      return `<button class="opt ${q.sel === o.v ? "sel" : ""} ${struck ? "struck" : ""}" data-act="opt" data-v="${esc(o.v)}" ${struck || q.done ? "disabled" : ""}>${esc(o.t)}</button>`;
    }).join("")}</div>`;
  } else {
    const placed = q.picked.map((i, k) => `<button class="tok placed" data-act="untok" data-k="${k}" ${q.done || (q.lockFirst && k === 0) ? "disabled" : ""}>${esc(q.tokens[i])}</button>`).join("");
    const pool = q.tokens.map((t, i) => q.picked.includes(i) ? "" : `<button class="tok" data-act="tok" data-i="${i}" ${q.done ? "disabled" : ""}>${esc(t)}</button>`).join("");
    answerArea = `<div class="sentence">${placed || '<span class="muted">Tap the words below to build a sentence</span>'}</div><div class="pool">${pool}</div>
      ${q.done ? "" : '<button class="btn ghost tiny" data-act="reset-order">Reset</button>'}`;
  }

  const hints = q.hintTexts.map((h, i) => `<div class="hint">💡 ${L.transfer ? "Help" : "Hint " + (i + 1)}: ${esc(h)}</div>`).join("");
  const fb = q.feedback ? `<div class="feedback ${q.feedback.ok ? "ok" : "bad"}">${esc(q.feedback.msg)}</div>` : "";
  const hintLabel = L.transfer ? "🆘 Ask for help" : `💡 Hint${L.hintCost ? ` (${L.hintCost} pts)` : ""}${G.hintLock ? " 🔒" : ""}`;

  return `${npcHTML()}
  <div class="qwrap">
    ${steps}
    <div class="qmain">
      <div class="cards">${G.cards.map(cardHTML).join("")}</div>
      <div class="card question">
        <div class="qhead"><span class="task">${esc(taskInfo)}</span><span class="muted">Try ${q.attempts + 1}</span></div>
        <p class="prompt">${promptHTML(def, q.highlighted)}</p>
        ${def.audio ? `<button class="btn ghost tiny" data-act="speak">🔊 Play audio</button>` : ""}
        ${answerArea}
        ${hints}${hintAskHTML(q)}${fb}
        ${G.flash ? `<div class="flash">${esc(G.flash)}</div>` : ""}
        ${q.done ? `<div class="actions"><button class="btn primary" data-act="next">Next ▶</button></div>` : `
        <div class="meta">
          <button class="btn ghost tiny ${q.checked ? "on" : ""}" data-act="check">🔍 Check${q.checked ? " ✓" : ""}</button>
          <button class="btn ghost tiny ${q.uncertain ? "on" : ""}" data-act="uncertain">❓ Not sure</button>
        </div>
        <div class="actions">
          <button class="btn" data-act="hint">${hintLabel}</button>
          <button class="btn ghost" data-act="giveup">😮‍💨 Give up</button>
          <button class="btn primary" data-act="submit">Submit</button>
        </div>`}
      </div>
      ${toolsHTML()}
    </div>
  </div>`;
}

// 鷹架卡（玩家看的版本：英文、不用術語；觸發原因只放在教師儀表板）
function cardHTML(c) {
  const q = G.q, def = q.def, L = lvDef();
  const T = (s) => zh(s); // 英文說明裡夾的中文詞，第一關會附拼音
  const x = `<button class="sx" data-act="card" data-id="${c.id}" data-action="dismiss" title="Close">✕</button>`;
  const btn = (action, label, val = "", cls = "") => `<button class="btn tiny ${cls}" data-act="card" data-id="${c.id}" data-action="${action}" data-val="${esc(val)}">${label}</button>`;
  if (c.type === "diagnose") {
    return `<div class="scard diag"><div class="sh">🩺 Are you stuck? <small>(${c.seconds} s)</small>${x}</div>
      <p>Where are you stuck? Pick the closest one:</p>
      <div class="row">${Object.entries(DIAG_CHOICES).map(([k, v]) => btn("pick", esc(v.en), k)).join("")}</div></div>`;
  }
  const sc = SC[c.type];
  const head = `<div class="sh" style="background:${sc.color}">${sc.en}${x}</div>`;
  let body = "";
  switch (c.type) {
    case "cognitive": {
      const ex = def.explain || { text: "Read the task again and find the most important word." };
      const who = L.world ? "🧑‍🎓 Xiao An runs over: " : "";
      if (c.level >= 4) {
        const choices = c.flip ? [["neg", ex.neg], ["pos", ex.pos]] : [["pos", ex.pos], ["neg", ex.neg]];
        body = `<p>${who}${T(ex.text)}</p><p class="ex">${T(ex.pos)}<br>${T(ex.neg)}</p>
          <p><b>Quick check:</b> Which one is correct?</p><div class="row">${choices.map(([k, t]) => btn("check", T(checkLabel(t)), k)).join("")}</div>
          ${c.msg ? `<p class="warn">${esc(c.msg)}</p>` : ""}`;
      } else if (c.level === 3) body = `<p>${who}${T(ex.text)}</p><div class="row">${btn("ok", "Got it")}</div>`;
      else body = `<p>Key point: ${T(ex.pos)}</p><div class="row">${btn("ok", "OK")}</div>`;
      break;
    }
    case "procedural": {
      const cur = L.subtasks ? def.task : stepName(L, def.step);
      body = c.level >= 4
        ? `<p>You are on this step: <b>${esc(cur)}</b></p><p>How to do it: ${T(procDemo(def))}</p>`
        : c.level === 3 ? `<p>Next step: <b>${esc(cur)}</b> (see the step list)</p>` : `<p>Now: ${esc(cur)}</p>`;
      body += `<div class="row">${btn("ok", "OK, I know what to do")}</div>`;
      break;
    }
    case "strategic": {
      const strats = L.strategies;
      const sname = (s) => (L.en && L.en.strategies && L.en.strategies[s.v]) || s.t;
      body = `<p>The same way keeps not working. Want to try a different way?${c.level >= 3 ? " Pick a strategy and tell us why:" : ""}</p>
        <div class="strats">${strats.map((s) => {
          const cur = s.v === G.strategy;
          const pick = cur ? false : s === strats.find((y) => y.v !== G.strategy);
          return `<label class="strat"><input type="radio" name="strat-${c.id}" value="${s.v}" ${pick ? "checked" : ""}> ${esc(sname(s))}${cur ? ' <small class="muted">(what you use now)</small>' : ""}</label>`;
        }).join("")}</div>
        <label>Why? <select id="strat-reason-${c.id}"><option value="原本的方法一直錯">My way kept going wrong</option><option value="這個方法比較適合這種題目">This way fits this task better</option><option value="想試試看不一樣的做法">I want to try something new</option></select></label>
        <div class="row">${btn("pick", "Use this way")}</div>`;
      break;
    }
    case "metacognitive": {
      const peer = L.askPeer ? btn("askpeer", "Ask Xiao An") : "";
      const checkWord = L.world ? "🔊 Listen again" : "🔍 Check";
      body = c.level >= 3
        ? `<p>How do you know your answer is right? Press <b>${checkWord}</b> and find the key words before you answer.</p><p>Is your way working? Keep going, try another way${peer ? ", or ask someone" : ""}?</p>
           <div class="row">${btn("check", checkWord)}${btn("continue", "Keep going")}${btn("switch", "Try another way")}${peer}</div>`
        : `<p>Remember to check before you answer.</p><div class="row">${btn("check", checkWord)}${btn("continue", "OK")}</div>`;
      break;
    }
    case "affective": {
      const s = G.lv.stats;
      const doneQ = s.questions, total = L.subtasks ? L.questions.length : G.lv.queue.length;
      body = `${L.world === "mrt" ? `<p class="gift">🧑‍🎓 Xiao An: 「${T("慢慢來，沒關係，我們一起想！")}」</p>` : L.world ? `<p class="gift"><img src="assets/ui_sample.png" alt=""> The vendor gives you a free sample: 「${T("慢慢來，沒關係！")}」</p>` : ""}<p>💪 It's OK — everyone gets stuck when learning a new language! You've already done <b>${doneQ}</b> step${doneQ === 1 ? "" : "s"}. You can do this.</p>
        <div class="prog"><div style="width:${Math.round((doneQ / Math.max(1, total)) * 100)}%"></div></div>
        ${c.level >= 3 ? "<p>Want to do one small step first? I'll make it easier so you only need to think about one thing.</p>" : ""}
        <div class="row">${btn("small", "Do one small step", "", "primary")}${btn("rest", "Take a break first")}</div>`;
      break;
    }
    case "social": {
      if (c.step === 1 && def.guide) {
        body = `<p>🧑‍🎓 Xiao An: 「${T(def.guide.say)}」</p><div class="row">${def.guide.opts.map(([v, t]) => btn("reason", T(t), v)).join("")}</div>`;
      } else if (c.step === 1) {
        body = `<p>🧑‍🎓 Xiao An: "Let's figure it out together! How did you choose your answer?"</p>
          <div class="row">${[["我是用猜的", "I guessed"], ["我照題目的字面意思選", "I went by the words I know"], ["我覺得選項看起來很像", "The choices looked the same to me"]].map(([v, t]) => btn("reason", t, v)).join("")}</div>`;
      } else {
        const mine = { 我是用猜的: "I guessed", 我照題目的字面意思選: "I went by the words I know", 我覺得選項看起來很像: "The choices looked the same to me" }[c.myReason] || ((def.guide && def.guide.opts.find((o) => o[0] === c.myReason)) || [])[1] || c.myReason;
        body = `<p>You: "${T(mine)}"</p><p>🧑‍🎓 Xiao An: "${T(peerLine(def))}"</p><p>Do you want to try Xiao An's way, or keep yours?</p>
          <div class="row">${btn("adopt", "Try Xiao An's way", "", "primary")}${btn("keep", "Keep my way")}</div>`;
      }
      break;
    }
  }
  return `<div class="scard" style="border-color:${sc.color}">${head}${body}</div>`;
}

// 小檢查的選項：只取第一個例子，去掉 ✅❌ 與括號內的解釋（避免直接洩漏答案）
function checkLabel(t) {
  return t.replace(/^[✅❌]\s*/, "").split(/\s*[✅❌]\s*/)[0].replace(/（.*$/, "").replace(/\s*\(.*$/, "").trim();
}

function procDemo(def) {
  if (def.kind === "find") return "Press 🔊 Listen again → catch the food name → think: what kind of shop sells it? → read the shop signs → walk there and press Space.";
  if (def.kind === "order") return "Put 我要 first → then the number → then the measure word → the food name goes last.";
  if (def.kind === "pay") return "Listen to the price for one → multiply by how many → take the exact money from your wallet → pay.";
  if (def.kind === "ask") return "Start with 請問 → then say the place → ask the question at the end.";
  if (def.kind === "walk") return "Press 🔊 Listen again → catch which corner (第…個路口) → catch the turn (左轉 or 右轉) → walk there.";
  if (def.kind === "platform") return "Open 🗺️ MRT map → find 動物園站 → see which line meets the green line → walk to that line, going the right way (往…).";
  if (def.kind === "transfer") return "Open 🗺️ MRT map → follow the red line → find where it meets the green line → get off there.";
  if (def.kind === "place") return "Find the 便利商店 → catch the position word → walk to the building in that position.";
  if (def.type === "order") return "Find the word that starts the sentence (like 請問 or 你), then the place or time, and the verb and question word go last.";
  if (def.tool === "map") return "Find where you want to go on the map → see which line it is on → check if your station has that line.";
  if (def.audio) return "Press 🔊 to listen again → find the key words → then look at the choices.";
  return "Read the task → find the key words → cross out answers that can't be right → check, then submit.";
}

function toolsHTML() {
  const L = lvDef();
  if (!L.tools.length) return "";
  if (L.subtasks && !G.lv.toolboxOpen) return `<div class="toolbox closed"><button class="btn ghost tiny" data-act="toolbox">🧰 Open toolbox</button></div>`;
  const btns = L.tools.map((t) => `<button class="btn ghost tiny ${G.toolsOpen.has(t) ? "on" : ""} ${toolGlow(t) ? "glow" : ""}" data-act="tool" data-t="${t}">${TOOL_EN[t]}</button>`).join("");
  const panels = [...G.toolsOpen].filter((t) => L.tools.includes(t)).map(toolPanel).join("");
  return `<div class="toolbox"><div class="row"><b>🧰 Toolbox</b>${btns}</div>${panels}</div>`;
}

function toolPanel(t) {
  if (t === "measure") {
    // 量詞圖鑑：不放通用量詞「個」；量詞附拼音、英文說明，第一關附食物圖
    const book = typeof MEASURE_BOOK !== "undefined" ? MEASURE_BOOK : ["杯", "碗", "根", "塊", "串", "盤"];
    const food = (m) => (typeof STALLS !== "undefined" ? STALLS.filter((s) => s.measure === m) : []);
    const py = (m) => (window.pyText ? pyText(m) : esc(m));
    const cards = book.map((m) => {
      const f = food(m);
      const pics = lvDef().world && f.length ? f.map((s) => `<img src="assets/food_${s.key}.png" alt="">`).join("") : "";
      const ex = f.length ? ` e.g. ${f.map((s) => s.en).join(", ")}` : "";
      return `<div class="mcard"><span class="m">${py(m)}</span><span>${pics}</span><small>${esc(MEASURE_EN[m])}${esc(ex)}</small></div>`;
    }).join("");
    return `<div class="tool"><b>📇 Measure Word Book</b><p class="muted mnote">number + <b>measure word</b> + thing</p><div class="mgrid">${cards}</div></div>`;
  }
  if (t === "direction") return window.directionBookHTML ? directionBookHTML() : "";
  if (t === "map") return `<div class="tool"><b>🗺️ MRT map</b>${mapSVG()}</div>`;
  if (t === "budget") {
    const b = lvDef().budget || 500, sp = G.lv.spent;
    const drinkDone = G.lv.done && G.lv.done.drink;
    return `<div class="tool"><b>💰 Budget bar</b><div class="budget"><div class="spent" style="width:${Math.min(100, (sp / b) * 100)}%"></div>
      ${drinkDone ? "" : `<div class="reserve" style="left:${Math.min(100, (sp / b) * 100)}%;width:${(150 / b) * 100}%"></div>`}</div>
      <p class="muted">Spent ${sp} NT$　Left ${b - sp} NT$${drinkDone ? "" : "　(striped part: about 150 NT$ saved for 6 black teas)"}</p></div>`;
  }
  if (t === "blocks") {
    return `<div class="tool"><b>🧩 Sentence blocks</b><ul class="blocks">
      <li><span>請問</span>＋<span>place</span>＋<span>怎麼走</span>？</li>
      <li><span>請問</span>＋<span>place</span>＋<span>在哪裡</span>？</li>
      <li><span>who</span>＋<span>time</span>＋<span>verb</span>（你星期六下午有空嗎？）</li>
      <li><span>歡迎你來</span>＋<span>place</span>＋<span>參加</span>＋<span>event</span></li></ul></div>`;
  }
  return "";
}

function mapSVG() {
  const st = { 夜市站: [50, 135], 中央車站: [165, 135], 醫院站: [275, 135], 公園站: [375, 135], 大學站: [470, 135], 市政府站: [165, 45], 博物館站: [165, 225], 動物園站: [375, 45], 體育館站: [375, 225], 機場站: [50, 225] };
  const line = (names, color) => `<polyline points="${names.map((n) => st[n].join(",")).join(" ")}" fill="none" stroke="${color}" stroke-width="9" stroke-linecap="round"/>`;
  const dots = Object.entries(st).map(([n, [x, y]]) => {
    const hub = ["中央車站", "公園站", "夜市站"].includes(n);
    const py = window.pyOf ? pyOf(n) : "";
    return `<circle cx="${x}" cy="${y}" r="${hub ? 10 : 7}" fill="#fff" stroke="#334155" stroke-width="3"/>
      <text x="${x + 12}" y="${y - 21}" font-size="15" font-weight="700" fill="currentColor">${n}</text><text x="${x + 12}" y="${y - 9}" font-size="10" fill="#92400e">${py}</text>`;
  }).join("");
  const names = [["#dc2626", "紅線"], ["#2563eb", "藍線"], ["#16a34a", "綠線"], ["#92400e", "棕線"]]
    .map(([c, n], i) => `<rect x="${20 + i * 135}" y="252" width="16" height="9" fill="${c}"/><text x="${42 + i * 135}" y="262" font-size="13" fill="currentColor">${n} <tspan font-size="10" fill="#92400e">${window.pyOf ? pyOf(n) : ""}</tspan></text>`).join("");
  return `<svg viewBox="0 0 560 272" class="map" role="img" aria-label="MRT map">
    ${line(["夜市站", "中央車站", "醫院站", "公園站", "大學站"], "#dc2626")}
    ${line(["市政府站", "中央車站", "博物館站"], "#2563eb")}
    ${line(["動物園站", "公園站", "體育館站"], "#16a34a")}
    ${line(["夜市站", "機場站"], "#92400e")}
    ${dots}<text x="177" y="156" font-size="12" font-weight="700" fill="#b91c1c">★ start</text>${names}</svg>`;
}

function diaryHTML() {
  const L = lvDef();
  // value 是中文（紀錄用），畫面顯示英文
  const helps = [["都沒有用到", "I didn't need help"], ["提示", "Hints"], ...Object.values(SC).map((s) => [s.name + "鷹架", s.help])];
  return `${npcHTML()}
  <div class="card plan">
    <h3>📔 Travel Diary</h3>
    <div class="grid2">
      <label>Which step was the hardest?<select id="diary-hard">${L.steps.map((s, i) => `<option value="${esc(s)}">${esc(stepName(L, i))}</option>`).join("")}</select></label>
      <label>What helped you the most?<select id="diary-help">${helps.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join("")}</select></label>
      <label>Next level, I will first…<select id="diary-next">${DIARY_NEXT.map((s, i) => `<option value="${esc(s)}">${esc(DIARY_NEXT_EN[i] || s)}</option>`).join("")}</select></label>
    </div>
    <label class="full">A note to yourself (Chinese, English, or your own language)<textarea id="diary-text" rows="2"></textarea></label>
    <button class="btn primary" data-act="diary-submit">Done</button>
  </div>`;
}

function levelEndHTML() {
  const s = G.lv.summary, L = lvDef();
  const last = G.levelIdx + 1 >= LEVELS.length;
  return `<div class="card result">
    <h3>${s.pass ? "🏅 Level clear!" : "🙂 Finished — but not passed yet"}</h3>
    <p class="muted">To pass: ${esc((L.en && L.en.passRule) || L.passRule.text)}</p>
    <div class="stats">
      <div><b>${pct(s.accuracy)}</b><small>Correct answers</small></div>
      <div><b>${pct(s.independence)}</b><small>Done on your own</small></div>
      <div><b>${s.hints}</b><small>${L.transfer ? "Help used" : "Hints used"}</small></div>
      <div><b>${s.errors}</b><small>Mistakes</small></div>
      <div><b>${s.scaffolds}</b><small>Help cards</small></div>
      <div><b>${s.duration}s</b><small>Time</small></div>
      ${L.budget ? `<div><b>${G.lv.spent} NT$</b><small>Spent (budget ${L.budget})</small></div>` : ""}
    </div>
    ${levelEndActions(L, s, last)}
  </div>`;
}

function levelEndActions(L, s, last) {
  if (L.readyGate) {
    const r = readiness();
    const go = `<button class="btn ${r.ready ? "primary" : "ghost"}" data-act="challenge" data-v="challenge">Try without pinyin ▶</button>`;
    const again = `<button class="btn ${r.ready ? "ghost" : "primary"}" data-act="challenge" data-v="practice">Practice this level again</button>`;
    return `<div class="ready ${r.ready ? "yes" : ""}"><b>${r.ready ? "⭐ Ready to try without pinyin?" : "🙂 We suggest one more practice"}</b>
      <p>${r.ready ? "You ordered and paid well. The next level has no pinyin, but you keep the Measure Word Book, hints and audio." : "The next level has no pinyin. A little more practice with ordering and paying will help. You decide!"}</p>
      <div class="row">${r.ready ? go + again : again + go}</div></div>`;
  }
  const msg = L.pinyin === false && G.lv.pinyinOn ? '<p class="note">You turned pinyin on this time. When you are ready, try again without it!</p>' : "";
  return `${msg}<div class="row"><button class="btn primary" data-act="next-level">${last ? "See my results ▶" : "Next level ▶"}</button><button class="btn ghost" data-act="replay">Play this level again</button></div>`;
}

function endHTML() {
  const byLevel = LEVELS.map((l) => {
    const qs = G.qLog.filter((r) => r.level === l.id && r.run === G.runs[l.id]); // 重玩時看最後一次
    return { l, n: qs.length, ind: qs.length ? qs.filter((r) => r.firstTry).length / qs.length : NaN, hints: qs.reduce((a, r) => a + r.hints, 0) };
  });
  return `<div class="card result">
    <h3>🎓 Adventure complete!</h3>
    <table class="tbl"><tr><th>Level</th><th>Questions</th><th>Done on your own</th><th>Hints / help</th></tr>
    ${byLevel.map((r) => `<tr><td>${esc(lvName(r.l))}</td><td>${r.n}</td><td>${pct(r.ind)}</td><td>${r.hints}</td></tr>`).join("")}</table>
    <p class="muted">If "done on your own" goes up and hints go down level by level, you are learning to do it by yourself.</p>
    <p class="muted">Please export your record and send it to your teacher.</p>
    <div class="row"><button class="btn" data-act="export-json">Export my record (JSON)</button><button class="btn" data-act="export-csv">Export my record (CSV)</button><button class="btn ghost" data-act="home">Home</button></div>
  </div>`;
}

// ───────────────────────── 介面：教師儀表板 ─────────────────────────
function metrics() {
  const a = G.attemptsLog, ql = G.qLog;
  const acc = a.length ? a.filter((x) => x.correct).length / a.length : NaN;
  const noHint = ql.length ? ql.filter((r) => r.firstTry).length / ql.length : NaN;
  const solved = ql.filter((r) => !r.failed);
  const hintDep = solved.length ? solved.filter((r) => r.hints > 0).length / solved.length : NaN;
  const checkRate = ql.length ? ql.filter((r) => r.checked).length / ql.length : NaN;
  const errs = a.filter((x) => !x.correct);
  const repeat = errs.length ? errs.filter((x, i) => errs.slice(0, i).some((y) => y.concept === x.concept)).length / errs.length : NaN;
  return { acc, noHint, hintDep, checkRate, repeat, n: a.length };
}

function updateIdleDisplay() {
  const el = document.getElementById("idle-v");
  if (el && G && G.screen === "question") el.textContent = Math.round((now() - G.lastAction) / 1000) + " 秒";
}

function renderDash() {
  const el = document.getElementById("dash");
  if (!G || !G.showDash || !TEACHER) { el.innerHTML = ""; el.classList.add("hidden"); return; }
  el.classList.remove("hidden");
  const m = metrics();
  const bars = Object.entries(SC).map(([k, s]) => {
    const lv = G.support[k];
    return `<div class="sbar"><span class="sname" style="color:${s.color}">${s.name}</span>
      <span class="segs">${[1, 2, 3, 4].map((i) => `<i style="${i <= lv ? `background:${s.color}` : ""}"></i>`).join("")}</span><span class="slabel">${SUPPORT_NAMES[lv]}</span></div>`;
  }).join("");
  const traces = G.traces.slice(-6).reverse().map((t) => `
    <div class="trace"><div class="tq">L${t.level ?? "-"}｜${esc(t.qid || "")}</div>
      <div><span class="k">觀察</span>${esc(t.observe)}</div>
      <div><span class="k">診斷</span>${esc(t.diagnose)}</div>
      <div><span class="k">鷹架</span>${esc(t.scaffold)}</div>
      <div><span class="k">反應</span>${esc(t.response)}</div>
      ${t.decision ? `<div><span class="k">決策</span>${esc(t.decision)}</div>` : ""}</div>`).join("") || '<p class="muted">尚未觸發任何鷹架。</p>';
  const evs = G.events.slice(-14).reverse().map((e) => {
    const extra = e.scaffold ? SC[e.scaffold]?.name || e.scaffold : e.error_type ? ERR_NAMES[e.error_type] : e.correct !== undefined ? (e.correct ? "✔" : "✘") + ` ${e.rt_s}s` : e.decision || e.signal || e.tool || e.strategy || e.to || "";
    return `<div class="ev"><code>${esc(e.event)}</code> <span>${esc(typeof extra === "object" ? "" : extra)}</span></div>`;
  }).join("");
  el.innerHTML = `
    <h3>📊 教師儀表板 <small>${esc(G.player)}</small></h3>
    <div class="dgrid">
      <div><small>難度（DDA）</small><b>${DDA_NAMES[G.dda]}</b></div>
      <div><small>閒置時間</small><b id="idle-v">—</b></div>
      <div><small>作答正確率</small><b>${pct(m.acc)}</b></div>
      <div><small>無提示正確率</small><b>${pct(m.noHint)}</b></div>
      <div><small>提示依賴度</small><b>${pct(m.hintDep)}</b>${G.hintLock ? "<em>🔒 提示鎖</em>" : ""}</div>
      <div><small>主動檢查率</small><b>${pct(m.checkRate)}</b></div>
      <div><small>拼音支援</small><b>${window.pinyinStatus ? pinyinStatus() : "—"}</b></div>
      <div><small>重複錯誤率</small><b>${pct(m.repeat)}</b></div>
    </div>
    <h4>七種鷹架支持等級</h4>${bars}
    <h4>決策紀錄（觀察 → 診斷 → 鷹架 → 反應 → 決策）</h4>${traces}
    <h4>事件串流 <small>${G.events.length} 筆</small></h4><div class="evs">${evs}</div>
    <div class="row"><button class="btn tiny" data-act="export-json">匯出 JSON</button><button class="btn tiny" data-act="export-csv">匯出 CSV</button></div>`;
  updateIdleDisplay();
}

// ───────────────────────── 事件處理 ─────────────────────────
function val(id) { const e = document.getElementById(id); return e ? e.value : ""; }
function radio(name) { const e = document.querySelector(`input[name="${name}"]:checked`); return e ? e.value : ""; }

document.addEventListener("click", (ev) => {
  const a = ev.target.closest("[data-act]");
  if (!a || a.disabled) return;
  const act = a.dataset.act;
  if (G && G.mode === "sim" && !["toggle-dash", "home", "export-json", "export-csv", "speak"].includes(act)) return;
  const q = G && G.q;
  switch (act) {
    case "start": startGame(val("player-id").trim() || "P01", "play", null, +val("start-level") || 0); return;
    case "sim": if (TEACHER && window.SIM) SIM.run(a.dataset.key, +val("sim-speed") || 450); return;
    case "home": if (window.SIM) SIM.stop(); G = null; renderGame(); document.getElementById("dash").innerHTML = ""; return;
    case "clear": if (TEACHER && confirm("確定要清除這台電腦上所有遊戲紀錄嗎？此動作無法復原。")) { localStorage.removeItem(STORE_KEY); renderGame(); } return;
    case "export-all-json": download("gbl_events_all.json", JSON.stringify(allEvents(), null, 1), "application/json"); return;
    case "export-all-csv": download("gbl_events_all.csv", toCSV(allEvents()), "text/csv"); return;
    case "export-json": download(`gbl_events_${G.player}.json`, JSON.stringify(G.events, null, 1), "application/json"); return;
    case "export-csv": download(`gbl_events_${G.player}.csv`, toCSV(G.events), "text/csv"); return;
    case "toggle-dash": if (!TEACHER) return; G.showDash = !G.showDash; renderAll(); return;
    case "plan-submit": submitPlan({ goal: val("plan-goal"), strategy: val("plan-strategy"), predict: val("plan-predict") }); return;
    case "sub": selectSubtask(a.dataset.key); return;
    case "opt": q.sel = a.dataset.v; G.lastAction = now(); renderAll(); return;
    case "tok": q.picked.push(+a.dataset.i); G.lastAction = now(); renderAll(); return;
    case "untok": q.picked.splice(+a.dataset.k, 1); G.lastAction = now(); renderAll(); return;
    case "reset-order": q.picked = q.lockFirst ? q.picked.slice(0, 1) : []; renderAll(); return;
    case "submit": submitAnswer(); return;
    case "check": doSelfCheck("player"); renderAll(); return;
    case "uncertain": q.uncertain = !q.uncertain; log("self_check", { action: "mark_uncertain", value: q.uncertain }); G.lastAction = now(); renderAll(); return;
    case "hint":
      if (q.hints === 0 && !q.askHintReason && !(G.hintLock && q.attempts === 0)) { q.askHintReason = true; renderAll(); return; }
      requestHint("again"); renderAll(); return;
    case "hint-reason": q.askHintReason = false; requestHint(a.dataset.r); renderAll(); return;
    case "giveup": giveUp(); renderAll(); return;
    case "next": nextQuestion(); return;
    case "speak": if (q) speak(q.def.audio); return;
    case "tool": {
      const t = a.dataset.t;
      if (G.toolsOpen.has(t)) { G.toolsOpen.delete(t); if (G.toolAuto) G.toolAuto.delete(t); log("tool_closed", { tool: t, auto: false }); }
      else openTool(t, false);
      G.lastAction = now(); renderAll(); return;
    }
    case "toolbox": G.lv.toolboxOpen = true; log("tool_opened", { tool: "toolbox", auto: false }); renderAll(); return;
    case "card": {
      const id = +a.dataset.id, action = a.dataset.action;
      const data = { choice: a.dataset.val, reason: a.dataset.val };
      if (action === "pick" && G.cards.find((c) => c.id === id)?.type === "strategic") { data.strategy = radio(`strat-${id}`); data.reason = val(`strat-reason-${id}`); }
      respondCard(id, action, data);
      return;
    }
    case "coin": payAdd(+a.dataset.c); return;
    case "uncoin": q.paid.splice(+a.dataset.k, 1); G.lastAction = now(); renderAll(); return;
    case "coin-clear": q.paid = []; G.lastAction = now(); renderAll(); return;
    case "speak-order": speak(a.dataset.say); return;
    case "train-stay": if (window.MRT) MRT.stay(); return;
    case "ask-xiaoan":
      // 主動找小安討論（共同調節）：小安先問引導問題，不直接給答案
      if (!q || q.done || G.cards.some((c) => c.type === "social")) return;
      G.lv.stats.helps++;
      G.lastAction = now();
      showScaffold({ type: "social", reason: "玩家主動找小安討論", diag: "主動求助（共同調節）" }, "player");
      renderAll();
      return;
    case "go-xiaoan": worldGo("xiaoan"); return;
    case "task-min": G.taskMin = !G.taskMin; renderAll(); return;
    case "diary-submit": submitDiary({ hard: val("diary-hard"), help: val("diary-help"), next: val("diary-next"), text: val("diary-text") }); return;
    case "next-level": nextLevel(); return;
    case "replay": replayLevel(); return;
    case "challenge": chooseChallenge(a.dataset.v); return;
    case "pinyin": if (canTogglePinyin()) togglePinyin(); return;
  }
});


setInterval(tickIdle, 1000);
window.addEventListener("DOMContentLoaded", renderAll);
