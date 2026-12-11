// 模擬玩家：自動重現五種玩家的歷程，供成果展示截圖
// 機器人和真人走的是同一套遊戲引擎（submitAnswer、respondCard、tickIdle…），只是自動作答。
"use strict";

const SIM = {
  delay: 450,
  running: false,
  token: 0,
  PROFILES: {
    A: { name: "A 概念困難型", desc: "量詞反覆錯誤 → 認知＋工具／表徵鷹架", stopAfter: 1,
      diary: { help: "認知鷹架", next: "先打開工具看一看", text: "量詞要看東西裝在什麼裡面。" } },
    B: { name: "B 程序／策略困難型", desc: "卡在步驟、一直只付一份的錢 → 程序＋策略鷹架", startLevel: 1, stopAfter: 2,
      diary: { help: "策略鷹架", next: "先想好順序再開始", text: "先聽一個多少錢，再算總共。" } },
    C: { name: "C 低投入／挫折型", desc: "連續失敗、亂點、閒置 → 情意＋同儕鷹架", stopAfter: 1,
      diary: { help: "同儕／社會鷹架", next: "不懂就早點求助", text: "一次只想一件事就不會那麼緊張。" } },
    D: { name: "D 高自主型", desc: "主動計畫、檢查 → 鷹架淡出、挑戰沒有拼音的第三關", stopAfter: 3,
      diary: { help: "都沒有用到", next: "送出前先檢查", text: "先找關鍵字再檢查，正確率很高。" } },
    E: { name: "E 提示依賴型（任務六案例）", desc: "答得快但靠提示答對 → DDA 維持難度、啟用提示鎖", stopAfter: 2,
      diary: { help: "提示", next: "不懂就早點求助", text: "提示很好用。" } },
  },

  stop() { SIM.running = false; SIM.token++; },

  async run(key, delay) {
    SIM.stop();
    const token = ++SIM.token;
    SIM.running = true;
    SIM.delay = delay ?? 450;
    const P = SIM.PROFILES[key];
    startGame("SIM-" + key, "sim", key);
    if (P.startLevel) { setupLevel(P.startLevel); renderAll(); }
    const mem = { n: 0 };
    while (SIM.running && token === SIM.token && G && G.mode === "sim") {
      await new Promise((r) => setTimeout(r, SIM.delay));
      if (token !== SIM.token || !G) return;
      let finished = false;
      try { finished = SIM.step(key, P, mem); } catch (e) { console.error(e); finished = true; }
      if (finished) break;
    }
    if (token === SIM.token) SIM.running = false;
    if (G) renderAll();
  },

  step(key, P, mem) {
    const L = G.lv.def;
    switch (G.screen) {
      case "plan":
        submitPlan({ goal: L.goals[0], strategy: L.strategies[0].v, predict: L.predicts[key === "D" ? 3 : 1] || L.predicts[0] });
        return false;
      case "board": {
        const next = L.subtasks.find((s) => !G.lv.done[s.key]);
        selectSubtask(next.key);
        return false;
      }
      case "question":
        if (G.cards.length) { SIM.card(key, G.cards[0], mem); return false; }
        if (G.q.done) { nextQuestion(); return false; }
        SIM.act[key](mem);
        return false;
      case "market":
        worldGo("xiaoan");
        return false;
      case "diary":
        submitDiary({ hard: L.steps[key === "B" ? 1 : key === "A" ? 1 : 0], help: P.diary.help, next: P.diary.next, text: P.diary.text });
        return false;
      case "levelEnd":
        if (L.id >= P.stopAfter) return true;
        if (L.readyGate) chooseChallenge("challenge"); else nextLevel();
        return false;
      default:
        return true;
    }
  },

  // 作答：rt 為模擬作答秒數，check 為送出前是否主動檢查
  submit({ correct, rt, check = false, prefer = null, fixed = null }) {
    const q = G.q, def = q.def;
    if (check) doSelfCheck("player");
    if (def.type === "choice") {
      const live = q.options.filter((o) => !q.struck.has(o.v));
      let o;
      if (correct) o = live.find((x) => def.answer.includes(x.v));
      else {
        const wrong = live.filter((x) => !def.answer.includes(x.v));
        o = wrong.find((x) => x.v === fixed) || wrong.find((x) => x.err === prefer) || wrong[0];
      }
      q.sel = o.v;
      if (def.kind) worldTeleport(o.v); // 走動式關卡：角色直接走到選的地點
    } else if (def.type === "pay") {
      // 付錢：答錯時付「一份的錢」（粗心）或聽錯的數字（概念）
      const wrong = def.qty > 1 && prefer !== "concept" ? def.unit : def.amount === 60 && def.unit === 60 ? 16 : def.qty > 1 ? def.unit : def.amount - 10;
      q.paid = coinsFor(correct ? def.amount : wrong);
    } else {
      const used = new Set();
      const seq = def.tokens.map((t) => { const i = q.tokens.findIndex((x, k) => x === t && !used.has(k)); used.add(i); return i; });
      const di = (def.distractors || []).map((d) => q.tokens.indexOf(d)).find((i) => i >= 0);
      if (!correct && prefer === "concept" && di !== undefined && def.measure) seq[def.tokens.indexOf(def.measure)] = di; // 量詞用錯
      else if (!correct) [seq[0], seq[1]] = [seq[1], seq[0]];
      q.picked = seq;
    }
    G.clockOffset += rt * 1000; // 模擬時鐘前進作答秒數，讓關卡耗時接近真實
    q.lastSubmit = now() - rt * 1000;
    submitAnswer();
  },

  idle(seconds) {
    G.clockOffset += seconds * 1000;
    tickIdle();
    renderAll();
  },

  act: {
    // A：量詞概念不懂，得到認知鷹架（講解＋反例＋小檢查）與量詞圖卡後才學會
    A(mem) {
      const def = G.q.def;
      mem.n++;
      if (def.concept === "量詞" && !mem.learned) SIM.submit({ correct: false, rt: 10, check: mem.n % 2 === 0, prefer: "concept" });
      else SIM.submit({ correct: true, rt: 9, check: mem.n % 2 === 0 });
    },
    // B：聽得懂、量詞也會，但一開始停住不知道下一步；付錢時一直用同一個錯誤方法（只付一份的錢）
    B(mem) {
      const def = G.q.def;
      if (def.id === "L2-1-1" && !mem.idled) { mem.idled = true; SIM.idle(50); return; }
      if (def.id === "L2-1-3" && !mem.stratOK) { SIM.submit({ correct: false, rt: 9, check: true }); return; }
      SIM.submit({ correct: true, rt: 8, check: true });
    },
    // C：先慢慢答錯，接著亂點（1.5 秒）、休息不理會，閒置 70 秒；得到情意＋同儕支持後重新投入
    C(mem) {
      if (!mem.engaged) {
        if (mem.n === 0) { mem.n++; SIM.submit({ correct: false, rt: 12, prefer: "concept" }); return; }
        if (mem.n < 3) { mem.n++; SIM.submit({ correct: false, rt: 1.5 }); return; }
        if (!mem.idled) { mem.idled = true; SIM.idle(70); return; }
      }
      SIM.submit({ correct: true, rt: 10, check: true });
    },
    // D：主動檢查、幾乎不需要提示
    D() { SIM.submit({ correct: true, rt: 7, check: true }); },
    // E：每題一開始就連按提示，看完提示才作答；提示鎖啟用後只好先猜一次
    E() {
      const q = G.q;
      if (G.hintLock && q.attempts === 0) { SIM.submit({ correct: false, rt: 3 }); return; }
      if (q.hints < 2) { requestHint("不知道怎麼解"); renderAll(); return; }
      SIM.submit({ correct: true, rt: 4, check: true });
    },
  },

  card(key, c, mem) {
    switch (c.type) {
      case "diagnose": respondCard(c.id, "pick", { choice: key === "B" ? "step" : key === "C" ? "tired" : "unclear" }); break;
      case "cognitive": respondCard(c.id, c.level >= 4 ? "check" : "ok", { choice: "pos" }); mem.learned = true; break;
      case "procedural": respondCard(c.id, "ok"); break;
      case "strategic": {
        const s = G.lv.def.strategies.find((x) => x.v === (key === "B" ? "plan" : "cards"));
        respondCard(c.id, "pick", { strategy: s.v, reason: "原本的方法一直錯" });
        mem.stratOK = true;
        break;
      }
      case "metacognitive": respondCard(c.id, "check"); break;
      case "affective":
        if (key === "C" && !mem.rested) { mem.rested = true; respondCard(c.id, "rest"); }
        else respondCard(c.id, "small");
        break;
      case "social":
        if (c.step === 1) respondCard(c.id, "reason", { reason: "我是用猜的" });
        else { respondCard(c.id, "adopt"); mem.engaged = true; }
        break;
    }
  },
};
window.SIM = SIM;
