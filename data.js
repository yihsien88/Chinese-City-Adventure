// 華語城市大冒險：關卡與題目資料（三關都在夜市）
// 第一關 入門：訂單 1、2 只開兩間店，訂單 3 全部營業
// 第二關 挑戰：新的食物，全部營業，可以找小安討論
// 第三關 進階：全部沒有拼音，保留量詞圖鑑、提示和語音
// 原本的捷運、生日派對、診所關卡備份在專案的「備用關卡」資料夾
// err：錯誤類型 concept（概念）/ careless（粗心、計算）；concept：知識點標籤（認知鷹架用來判斷「同一概念重複錯誤」）

// 夜市的攤位（圖片放在 assets/，檔名 stall_<key>.png、food_<key>.png）
// shop：招牌上寫的是「店的種類」，不是商品名稱 → 玩家要想「這個東西在哪一種店買」
// 玩家是外籍生：介面、提示用英文（en）；對話、招牌、詞語卡是中文（附拼音）
const STALLS = [
  { key: "tea", name: "珍珠奶茶", en: "bubble tea", shop: "飲料店", shopEn: "drink shop", measure: "杯", price: 50, vendor: 2, call: "來喔！好喝的珍珠奶茶！" },
  { key: "chicken", name: "雞排", en: "fried chicken cutlet", shop: "炸物店", shopEn: "fried food shop", measure: "塊", price: 80, vendor: 1, call: "雞排！剛炸好的雞排！" },
  { key: "noodle", name: "牛肉麵", en: "beef noodle soup", shop: "麵店", shopEn: "noodle shop", measure: "碗", price: 120, vendor: 3, call: "牛肉麵，熱騰騰的牛肉麵！" },
  { key: "corn", name: "烤玉米", en: "grilled corn", shop: "玉米店", shopEn: "corn shop", measure: "根", price: 60, vendor: 1, call: "烤玉米！香噴噴的烤玉米！" },
  { key: "tanghulu", name: "糖葫蘆", en: "candied fruit on a stick", shop: "甜點店", shopEn: "dessert shop", measure: "串", price: 30, vendor: 2, call: "糖葫蘆，酸酸甜甜！" },
  { key: "tofu", name: "臭豆腐", en: "stinky tofu", shop: "小吃店", shopEn: "snack shop", measure: "盤", price: 70, vendor: 3, call: "臭豆腐！又香又脆！" },
  { key: "bun", name: "包子", en: "steamed bun", shop: "豆漿店", shopEn: "soy milk shop", measure: "個", price: 20, vendor: 2, call: "包子！熱熱的包子！" },
];
const STALL = Object.fromEntries(STALLS.map((s) => [s.key, s]));
const MEASURE_EN = { 杯: "a drink in a cup", 碗: "soup, noodles or rice in a bowl", 個: "a general measure word (round things, buns)", 根: "something long and thin", 塊: "a flat piece", 串: "things on a stick", 盤: "food on a plate" };
// 量詞圖鑑：不放通用量詞「個」
const MEASURE_BOOK = ["杯", "碗", "根", "塊", "串", "盤"];
const NUM_ZH = { 1: "一", 2: "兩", 3: "三", 4: "四" };

// 一筆訂單 = 找攤位（聽力＋店的種類）＋點餐（量詞）＋付錢（算錢）三個步驟
// o.open：有營業的店（沒寫＝全部營業）
const GUIDE = {
  find: { say: "你覺得這是哪一種東西？", opts: [["飲料", "A drink"], ["熱的食物", "Hot food"], ["甜的東西", "Something sweet"], ["不確定", "I'm not sure"]] },
  order: { say: "你覺得它是什麼樣子？", opts: [["裝在杯子、碗、盤子裡", "In a cup, bowl or plate"], ["長長的", "Long and thin"], ["一片或一串", "A flat piece, or on a stick"], ["不確定", "I'm not sure"]] },
  pay: { say: "你覺得要先算什麼？", opts: [["一個多少錢", "The price for one"], ["要買幾個", "How many to buy"], ["不確定", "I'm not sure"]] },
};
function marketOrder(lv, n, o) {
  const s = STALL[o.stall], task = "訂單" + "一二三"[n - 1];
  const num = NUM_ZH[o.qty], total = s.price * o.qty;
  const others = STALLS.filter((x) => x.key !== o.stall);
  const wrongShop = STALL[o.wrongShop];
  const isMeasureErr = (v) => o.wrongMeasures.some((x) => String(v).includes(x));
  const base = { task, taskEn: `Order ${n}`, open: o.open || null, discussable: lv === 2 };
  return [
    { ...base, id: `L${lv}-${n}-1`, guide: GUIDE.find, step: 0, kind: "find", type: "choice", concept: "詞彙-食物",
      npcLine: "",
      audio: o.voice,
      prompt: `Xiao An wants ${s.name}. Which shop sells it? Walk there and press Space (or click the shop).`,
      keywords: [s.name],
      options: [{ v: s.key, t: s.shop }].concat(shuffleFixed(others, n).map((x) => ({ v: x.key, t: x.shop, err: "concept" }))),
      answer: [s.key],
      hints: o.findHints,
      explain: { text: `${s.name} (${s.en}) is sold at the ${s.shop} (${s.shopEn}).`, pos: `✅ ${s.name} → ${s.shop}`, neg: `❌ ${s.name} → ${wrongShop.shop}` },
      react: (v) => `老闆：「我們是${STALL[v].shop}，沒有賣${s.name}喔！」`,
      peer: `I think about what ${s.name} is first. Is it a drink, a snack, or something people eat for breakfast? Then I look for that kind of shop.`,
      tool: "measure" },
    { ...base, id: `L${lv}-${n}-2`, guide: GUIDE.order, step: 1, kind: "order", type: "order", concept: "量詞",
      npcLine: "老闆：「歡迎光臨！要什麼呢？」",
      audio: o.voice,
      prompt: `Tell the vendor your order. Xiao An wants: ${s.name} ×${o.qty}`,
      keywords: [s.name],
      tokens: ["我要", num, s.measure, s.name], measure: s.measure, order: n,
      distractors: o.wrongMeasures, isMeasureErr,
      answer: `我要${num}${s.measure}${s.name}`, okLine: `好的，${num}${s.measure}${s.name}，馬上來！`,
      hints: ["Pattern: 我要 + number + measure word + thing.", `${s.name} is ${MEASURE_EN[s.measure]}.`, `Answer: 我要${num}${s.measure}${s.name}.`],
      explain: { text: `In Chinese you put a measure word between the number and the thing. ${s.name} is ${MEASURE_EN[s.measure]}, so we use ${s.measure}.`,
        pos: `✅ ${num}${s.measure}${s.name}`, neg: `❌ ${num}${o.wrongMeasures[0]}${s.name} (${o.wrongMeasures[0]} is for ${MEASURE_EN[o.wrongMeasures[0]]})` },
      react: (v) => {
        const m = o.wrongMeasures.find((x) => v.includes(x));
        if (m) return `老闆：「${num}${m}${s.name}？${m}不對喔！」`;
        return "老闆：「嗯？可以再說一次嗎？」";
      },
      peer: "I think about the shape: is it a drink in a cup, something long and thin, or something in a bowl? That tells me the measure word.",
      tool: "measure" },
    { ...base, id: `L${lv}-${n}-3`, guide: GUIDE.pay, step: 2, kind: "pay", type: "pay", concept: "數字-價格",
      npcLine: `老闆：「${o.priceLine}」`,
      audio: o.priceLine,
      prompt: o.qty > 1
        ? `You are buying ${o.qty} ${s.measure}. Listen to the price for one. The vendor has no change, so pay the exact amount.`
        : "Listen to the price. The vendor has no change, so pay the exact amount.",
      keywords: [String(s.price)],
      unit: s.price, qty: o.qty, amount: total, food: s.key, order: n,
      hints: o.payHints,
      explain: { text: o.payExplain, pos: `✅ Pay ${total} NT$`, neg: o.payNeg },
      errOf: (v) => (v === s.price && o.qty > 1 ? "careless" : v >= total * 5 || o.confuse.includes(v) ? "concept" : "careless"),
      react: (v) => (v < total ? `老闆：「還差 ${total - v} 元喔！」` : `老闆：「太多了，我沒有零錢可以找喔！」`),
      peer: "I find the price for one, multiply by how many, then count my coins before I pay." },
  ];
}
// 固定順序的打亂（讓每筆訂單的休息攤位不一樣，但每次重玩都一樣）
function shuffleFixed(arr, k) { return arr.map((x, i) => [((i + 3) * (k + 5) * 7) % 11, x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); }

const LEVELS = [
  {
    id: 1,
    name: "第一關：夜市入門",
    short: "夜市入門",
    world: true,
    regulation: "外在調節",
    regulationNote: "小安和老闆會主動提醒你：先聽清楚，送出前再檢查一次。",
    npc: { name: "室友小安", icon: "🧑‍🎓" },
    intro: "歡迎來到華語城夜市！我在入口等你，幫我把晚餐買回來吧！",
    idleSeconds: 30,
    wallet: 250,
    passRule: { accuracy: 0.8, text: "買齊 3 筆訂單、回到小安身邊，整體正確率 ≥ 80%" },
    goals: ["3 筆訂單全部買對", "量詞都說對", "不用提示完成至少 2 筆訂單"],
    strategies: [
      { v: "keyword", t: "先聽關鍵字（東西的名字、數字）" },
      { v: "eliminate", t: "刪去法（先排除不可能的攤位、說法）" },
      { v: "cards", t: "先看量詞圖鑑再點餐" },
      { v: "plan", t: "一步一步來（先聽一個多少錢，再算總共）" },
    ],
    predicts: ["聽不懂食物的名字", "量詞（杯／根／個…）", "數字和價錢", "應該都不難"],
    steps: ["聽懂要買什麼、找到攤位", "用對量詞點餐", "付剛好的錢"],
    // 玩家看到的英文（紀錄仍用上面的中文，方便分析）
    en: {
      name: "Level 1: Night Market", short: "1 Night Market",
      passRule: "Buy all 3 orders, bring them back to Xiao An, and get at least 80% of your answers right.",
      goals: ["Get all 3 orders right", "Use every measure word correctly", "Finish at least 2 orders without hints"],
      strategies: { keyword: "Listen for key words first (the food name, numbers)", eliminate: "Cross things out (shops or sentences that can't be right)", cards: "Look at the Measure Word Book before ordering", plan: "Go step by step (price for one, then the total)" },
      predicts: ["Understanding the food names", "Measure words (杯 / 根 / 個…)", "Numbers and prices", "It should be easy"],
      steps: ["Find the right shop", "Order with the right measure word", "Pay the exact amount"],
    },
    tools: ["measure"],
    questions: [
      ...marketOrder(1, 1, { open: ["tea", "noodle"], stall: "tea", qty: 2, voice: "幫我買兩杯珍珠奶茶。", wrongMeasures: ["碗", "個", "根"], wrongShop: "noodle",
        findHints: ["珍珠奶茶 is a drink (bubble tea).", "Drinks are sold at a 飲料店 (drink shop).", "Go to the 飲料店."],
        priceLine: "一杯五十塊。", payHints: ["One 杯 costs 五十 (50). You need two.", "50 + 50 = ?", "Pay 100 NT$."],
        payExplain: "五十 = 50. Total = price for one × how many.", payNeg: "❌ 50 NT$ (that is the price for only one cup)", confuse: [15, 500] }),
      ...marketOrder(1, 2, { open: ["corn", "chicken"], stall: "corn", qty: 1, voice: "我想吃烤玉米，買一根就好。", wrongMeasures: ["杯", "塊", "個"], wrongShop: "chicken",
        findHints: ["烤玉米 = grilled corn.", "Look for a sign with 玉米 (corn) in it.", "Go to the 玉米店."],
        priceLine: "烤玉米一根六十。", payHints: ["Listen carefully: is it 六十 or 十六?", "六十 = 6 × 10 = 60.", "Pay 60 NT$."],
        payExplain: "六十 = 60, but 十六 = 16. The order of the numbers is different.", payNeg: "❌ 16 NT$ (heard 六十 as 十六)", confuse: [16, 600] }),
      ...marketOrder(1, 3, { stall: "bun", qty: 3, voice: "包子幫我買三個。", wrongMeasures: ["杯", "碗", "根"], wrongShop: "tanghulu",
        findHints: ["包子 = steamed bun.", "In Taiwan, a 豆漿店 (soy milk shop) sells breakfast: 豆漿 (soy milk) and 包子.", "Go to the 豆漿店."],
        priceLine: "一個二十塊。", payHints: ["One 個 costs 二十 (20). You need three.", "20 + 20 + 20 = ?", "Pay 60 NT$."],
        payExplain: "二十 = 20. Total = price for one × how many.", payNeg: "❌ 20 NT$ (you paid for only one bun)", confuse: [23, 200, 600] }),
    ],
  },
  {
    id: 2,
    name: "第二關：夜市挑戰",
    short: "夜市挑戰",
    world: true,
    askPeer: true,    // 可以隨時按「Ask Xiao An」討論（共同調節）
    supportCap: 3,    // 進入這一關時，各鷹架最多「部分支持」
    readyGate: true,  // 結束時建議要不要挑戰沒有拼音的第三關
    regulation: "共同調節",
    regulationNote: "小安可以和你一起討論，先問你的想法，再說自己的想法。",
    npc: { name: "室友小安", icon: "🧑‍🎓" },
    intro: "今天夜市的店都開了！有問題可以找我一起想！",
    idleSeconds: 45,
    wallet: 400,
    passRule: { accuracy: 0.8, text: "買齊 3 筆新訂單、回到小安身邊，整體正確率 ≥ 80%" },
    goals: ["3 筆訂單全部買對", "量詞都說對", "不用提示完成至少 2 筆訂單"],
    strategies: null, predicts: null, steps: null,
    en: {
      name: "Level 2: Busy Night Market", short: "2 Busy Market",
      passRule: "Buy all 3 new orders, bring them back to Xiao An, and get at least 80% of your answers right.",
      note: "New food today, and all the shops are open. Stuck? Press \"Ask Xiao An\" and think together.",
      goals: ["Get all 3 orders right", "Use every measure word correctly", "Finish at least 2 orders without hints"],
    },
    tools: ["measure"],
    questions: [
      ...marketOrder(2, 1, { stall: "chicken", qty: 2, voice: "我好餓！幫我買兩塊雞排。", wrongMeasures: ["碗", "杯", "根"], wrongShop: "noodle",
        findHints: ["雞排 = fried chicken cutlet.", "炸 means deep-fried. Look for a shop sign that starts with 炸.", "Go to the 炸物店."],
        priceLine: "一塊雞排八十元。", payHints: ["One 塊 costs 八十 (80). You need two.", "80 + 80 = ?", "Pay 160 NT$."],
        payExplain: "八十 = 80. Total = price for one × how many.", payNeg: "❌ 80 NT$ (that is the price for only one)", confuse: [18, 800] }),
      ...marketOrder(2, 2, { stall: "noodle", qty: 1, voice: "天氣好冷，我想吃一碗牛肉麵。", wrongMeasures: ["杯", "根", "串"], wrongShop: "tofu",
        findHints: ["牛肉麵 = beef noodle soup.", "Look for a sign with 麵 (noodles) in it.", "Go to the 麵店."],
        priceLine: "一碗一百二十元。", payHints: ["Listen for 百 (hundred) first, then the tens.", "一百二十 = 100 + 20.", "Pay 120 NT$."],
        payExplain: "一百 = 100, 二十 = 20. 一百二十 = 120.", payNeg: "❌ 102 NT$ (heard 二十 as 二)", confuse: [102, 20, 100] }),
      ...marketOrder(2, 3, { stall: "tanghulu", qty: 3, voice: "我還想吃甜的，買三串糖葫蘆吧！", wrongMeasures: ["塊", "碗", "杯"], wrongShop: "tea",
        findHints: ["糖葫蘆 = candied fruit on a stick.", "It is sweet. 甜 means sweet, and 甜點 means dessert.", "Go to the 甜點店."],
        priceLine: "一串三十元。", payHints: ["One 串 costs 三十 (30). You need three.", "30 + 30 + 30 = ?", "Pay 90 NT$."],
        payExplain: "三十 = 30. Total = price for one × how many.", payNeg: "❌ 30 NT$ (you paid for only one)", confuse: [13, 33, 300] }),
    ],
  },

  {
    id: 3,
    name: "第三關：夜市進階（沒有拼音）",
    short: "夜市進階",
    world: true,
    pinyin: false,    // 對話、招牌、詞語卡、圖鑑都沒有拼音；玩家可以自己選擇打開
    supportCap: 2,
    regulation: "自我調節",
    regulationNote: "沒有拼音，提醒也變少。自己決定什麼時候檢查、什麼時候打開量詞圖鑑。",
    npc: { name: "室友小安", icon: "🧑‍🎓" },
    intro: "這次沒有拼音，你自己試試看！",
    idleSeconds: 45,
    wallet: 600,
    passRule: { accuracy: 0.8, text: "在沒有拼音的情況下買齊 3 筆訂單，整體正確率 ≥ 80%" },
    goals: ["3 筆訂單全部買對", "不打開拼音完成", "自己檢查後再送出"],
    strategies: null, predicts: null, steps: null,
    en: {
      name: "Level 3: No Pinyin", short: "3 No Pinyin",
      passRule: "Buy all 3 orders without pinyin, and get at least 80% of your answers right.",
      note: "There is no pinyin in this level. You can still listen, use hints, and open the Measure Word Book.",
      goals: ["Get all 3 orders right", "Finish without turning pinyin on", "Check by myself before I answer"],
    },
    tools: ["measure"],
    questions: [
      ...marketOrder(3, 1, { stall: "tofu", qty: 2, voice: "臭豆腐好香喔！幫我買兩盤。", wrongMeasures: ["杯", "根", "串"], wrongShop: "bun",
        findHints: ["臭豆腐 = stinky tofu.", "It is a Taiwanese snack. 小吃 means snack.", "Go to the 小吃店."],
        priceLine: "一盤七十元。", payHints: ["One 盤 costs 七十 (70). You need two.", "70 + 70 = ?", "Pay 140 NT$."],
        payExplain: "七十 = 70. Total = price for one × how many.", payNeg: "❌ 70 NT$ (that is the price for only one plate)", confuse: [17, 700] }),
      ...marketOrder(3, 2, { stall: "corn", qty: 3, voice: "朋友也要來，烤玉米買三根。", wrongMeasures: ["杯", "塊", "碗"], wrongShop: "chicken",
        findHints: ["You bought 烤玉米 in Level 1. It is grilled corn.", "Look for a sign with 玉米 in it.", "Go to the 玉米店."],
        priceLine: "一根六十元。", payHints: ["One 根 costs 六十 (60). You need three.", "60 + 60 + 60 = ?", "Pay 180 NT$."],
        payExplain: "六十 = 60. Total = price for one × how many.", payNeg: "❌ 60 NT$ (that is the price for only one)", confuse: [16, 600] }),
      ...marketOrder(3, 3, { stall: "noodle", qty: 2, voice: "最後再買兩碗牛肉麵，我們一起吃！", wrongMeasures: ["塊", "杯", "根"], wrongShop: "tofu",
        findHints: ["You bought 牛肉麵 in Level 2. It is beef noodle soup.", "Look for a sign with 麵 in it.", "Go to the 麵店."],
        priceLine: "一碗一百二十元。", payHints: ["One 碗 costs 一百二十 (120). You need two.", "120 + 120 = ?", "Pay 240 NT$."],
        payExplain: "一百二十 = 120. Total = price for one × how many.", payNeg: "❌ 120 NT$ (that is the price for only one bowl)", confuse: [102, 204, 100] }),
    ],
  },
];
// 三關的步驟、策略、預測困難都相同
LEVELS.slice(1).forEach((l) => {
  ["strategies", "predicts", "steps"].forEach((k) => { l[k] = LEVELS[0][k]; l.en[k] = LEVELS[0].en[k]; });
});

const DIARY_NEXT = ["先聽關鍵字", "送出前先檢查", "先打開工具看一看", "不懂就早點求助", "先想好順序再開始"];
const DIARY_NEXT_EN = ["Listen for key words first", "Check before I answer", "Open the tools and take a look", "Ask for help early if I don't understand", "Plan the order before I start"];

// ───────── 語音台詞─────────
// 有音檔時播放 game/audio/<檔名>.mp3；沒有音檔就用瀏覽器內建語音念同一句。
// 檔名和台詞的對照表也整理在 game/audio/台詞清單.md，給組員用 TTSMaker 生成。
const VOICE = {
  xiaoan_intro: "歡迎來到華語城夜市！我在入口等你，幫我把晚餐買回來吧！",
  order1_voice: "幫我買兩杯珍珠奶茶。",
  order2_voice: "我想吃烤玉米，買一根就好。",
  order3_voice: "包子幫我買三個。",
  order1_price: "一杯五十塊。",
  order2_price: "烤玉米一根六十。",
  order3_price: "一個二十塊。",
  order1_ok: "好的，兩杯珍珠奶茶，馬上來！",
  order2_ok: "好的，一根烤玉米，馬上來！",
  order3_ok: "好的，三個包子，馬上來！",
  vendor_welcome: "歡迎光臨！要什麼呢？",
  vendor_wrong_stall: "我們這裡沒有賣這個喔！",
  vendor_again: "嗯？可以再說一次嗎？",
  vendor_short: "錢還不夠喔！",
  vendor_nochange: "太多了，我沒有零錢可以找喔！",
  vendor_thanks: "謝謝！歡迎再來！",
  vendor_cheer: "慢慢來，沒關係！",
  xiaoan_back: "都買好了嗎？回來找我吧！",
  xiaoan_thanks: "哇，都買對了，謝謝你！",
  xiaoan_closed: "這攤今天休息喔，換一攤吧。",
  l2_intro: LEVELS[1].intro,
  l3_intro: LEVELS[2].intro,
  guide_find: GUIDE.find.say,
  guide_order: GUIDE.order.say,
  guide_pay: GUIDE.pay.say,
};
// 第二、三關的訂單：l2_order1_voice（小安要什麼）、l2_order1_ok（點餐正確）、l2_order1_price（價錢）；同樣的句子只列一次
LEVELS.slice(1).forEach((l) => l.questions.forEach((q) => {
  const add = (k, text) => { if (!Object.values(VOICE).includes(text)) VOICE[k] = text; };
  const key = `l${l.id}_order${q.id.split("-")[1]}`;
  if (q.kind === "find") add(key + "_voice", q.audio);
  if (q.kind === "order") add(key + "_ok", q.okLine);
  if (q.kind === "pay") add(key + "_price", q.audio);
}));
STALLS.forEach((s) => { VOICE["call_" + s.key] = s.call; });
const VOICE_BY_TEXT = Object.fromEntries(Object.entries(VOICE).map(([k, v]) => [v, k]));
