// 拼音（表徵鷹架）
// - 第三關（pinyin: false）全部沒有拼音，除非玩家自己打開
// - 第一、二關所有中文對話、招牌、說明裡的中文都附拼音（<ruby>，標在字上方）
// - 點餐的「詞語卡」平常不附拼音；這一題答錯後才顯示（並記錄為表徵鷹架）
"use strict";

// 詞：先比對詞（處理變調、輕聲、破音字），比對不到再逐字查
const PY_WORDS = {
  歡迎: "huānyíng", 光臨: "guānglín", 華語城: "Huáyǔ Chéng", 夜市: "yèshì", 入口: "rùkǒu", 晚餐: "wǎncān",
  珍珠奶茶: "zhēnzhū nǎichá", 奶茶: "nǎichá", 珍珠: "zhēnzhū", 烤玉米: "kǎo yùmǐ", 玉米: "yùmǐ", 包子: "bāozi",
  雞排: "jīpái", 牛肉麵: "niúròu miàn", 糖葫蘆: "tánghúlu", 臭豆腐: "chòu dòufu",
  飲料店: "yǐnliào diàn", 飲料: "yǐnliào", 炸物店: "zháwù diàn", 麵店: "miàn diàn", 玉米店: "yùmǐ diàn",
  甜點店: "tiándiǎn diàn", 小吃店: "xiǎochī diàn", 早餐店: "zǎocān diàn", 豆漿店: "dòujiāng diàn", 豆漿: "dòujiāng", 早餐: "zǎocān",
  老闆: "lǎobǎn", 小安: "Xiǎo Ān", 我要: "wǒ yào", 我們: "wǒmen", 這裡: "zhèlǐ", 沒有: "méiyǒu", 可以: "kěyǐ",
  什麼: "shénme", 馬上: "mǎshàng", 好的: "hǎo de", 就好: "jiù hǎo", 零錢: "língqián", 謝謝: "xièxie",
  沒關係: "méi guānxi", 慢慢: "mànmàn", 今天: "jīntiān", 休息: "xiūxi", 還差: "hái chà",
  一杯: "yì bēi", 一根: "yì gēn", 一個: "yí ge", 一碗: "yì wǎn", 一塊: "yí kuài", 一串: "yí chuàn", 一盤: "yì pán",
  一次: "yí cì", 一攤: "yì tān", 一下: "yíxià", 不是: "bú shì", 不對: "bú duì", 不夠: "bú gòu",
  兩個: "liǎng ge", 三個: "sān ge", 五十: "wǔshí", 六十: "liùshí", 十六: "shíliù", 二十: "èrshí", 一百: "yìbǎi",
  // 第二、三關
  有問題: "yǒu wèntí", 一起: "yìqǐ", 天氣: "tiānqì", 朋友: "péngyou", 最後: "zuìhòu", 自己: "zìjǐ", 試試看: "shìshi kàn", 這次: "zhè cì", 哪一種: "nǎ yì zhǒng", 東西: "dōngxi", 覺得: "juéde", 樣子: "yàngzi", 小吃: "xiǎochī", 甜點: "tiándiǎn",
  八十: "bāshí", 七十: "qīshí", 三十: "sānshí", 一百二十: "yìbǎi èrshí", 一串糖葫蘆: "yí chuàn tánghúlu",
  好喝: "hǎohē", 剛炸: "gāng zhá", 熱騰騰: "rè téngténg", 香噴噴: "xiāng pēnpēn", 酸酸甜甜: "suānsuān tiántián",
};
const PY_CHARS = {
  歡: "huān", 迎: "yíng", 來: "lái", 到: "dào", 華: "huá", 語: "yǔ", 城: "chéng", 夜: "yè", 市: "shì", 我: "wǒ", 在: "zài",
  入: "rù", 口: "kǒu", 等: "děng", 你: "nǐ", 幫: "bāng", 把: "bǎ", 晚: "wǎn", 餐: "cān", 買: "mǎi", 回: "huí", 吧: "ba",
  兩: "liǎng", 杯: "bēi", 珍: "zhēn", 珠: "zhū", 奶: "nǎi", 茶: "chá", 想: "xiǎng", 吃: "chī", 烤: "kǎo", 玉: "yù", 米: "mǐ",
  一: "yī", 二: "èr", 三: "sān", 四: "sì", 五: "wǔ", 六: "liù", 十: "shí", 百: "bǎi", 根: "gēn", 就: "jiù", 好: "hǎo",
  包: "bāo", 子: "zi", 個: "gè", 塊: "kuài", 碗: "wǎn", 串: "chuàn", 盤: "pán", 的: "de", 馬: "mǎ", 上: "shàng",
  光: "guāng", 臨: "lín", 要: "yào", 什: "shén", 麼: "me", 呢: "ne", 們: "men", 這: "zhè", 裡: "lǐ", 沒: "méi", 有: "yǒu",
  賣: "mài", 喔: "o", 嗯: "ǹg", 可: "kě", 以: "yǐ", 再: "zài", 說: "shuō", 次: "cì", 嗎: "ma", 錢: "qián", 還: "hái",
  不: "bù", 夠: "gòu", 太: "tài", 多: "duō", 了: "le", 零: "líng", 找: "zhǎo", 謝: "xiè", 慢: "màn", 關: "guān", 係: "xi",
  都: "dōu", 對: "duì", 哇: "wa", 攤: "tān", 今: "jīn", 天: "tiān", 休: "xiū", 息: "xi", 換: "huàn", 是: "shì",
  麵: "miàn", 店: "diàn", 飲: "yǐn", 料: "liào", 炸: "zhá", 物: "wù", 甜: "tián", 點: "diǎn", 小: "xiǎo", 早: "zǎo",
  收: "shōu", 您: "nín", 元: "yuán", 老: "lǎo", 闆: "bǎn", 安: "ān", 雞: "jī", 排: "pái", 牛: "niú", 肉: "ròu",
  糖: "táng", 葫: "hú", 蘆: "lu", 臭: "chòu", 豆: "dòu", 腐: "fu", 剛: "gāng", 騰: "téng", 熱: "rè", 香: "xiāng",
  噴: "pēn", 漿: "jiāng", 酸: "suān", 又: "yòu", 脆: "cuì", 喝: "hē", 差: "chà", 和: "hé", 室: "shì", 友: "yǒu",
  餓: "è", 冷: "lěng", 七: "qī", 八: "bā", 拼: "pīn", 音: "yīn", 試: "shì", 看: "kàn", 先: "xiān", 算: "suàn", 最: "zuì", 後: "hòu", 也: "yě", 店: "diàn", 開: "kāi", 它: "tā",
};
const PY_WORD_LIST = Object.keys(PY_WORDS).sort((a, b) => b.length - a.length);
const PY_MISSING = new Set(); // 除錯用：字典裡沒有的中文字
const isHan = (c) => /[㐀-鿿]/.test(c);

function ruby(word, py) { return `<ruby>${esc(word)}<rt>${esc(py)}</rt></ruby>`; }

// 這一關現在要不要顯示拼音
function pyOff() { return !!(G && G.lv && lvDef().pinyin === false && !G.lv.pinyinNow); }

// 把一段文字（中文對話、或夾著中文詞的英文說明）的中文全部附上拼音
function pyText(text) {
  const s = String(text ?? "");
  if (pyOff()) return esc(s);
  let out = "", i = 0;
  while (i < s.length) {
    if (!isHan(s[i])) {
      let j = i;
      while (j < s.length && !isHan(s[j])) j++;
      out += esc(s.slice(i, j));
      i = j;
      continue;
    }
    const w = PY_WORD_LIST.find((x) => s.startsWith(x, i));
    if (w) { out += ruby(w, PY_WORDS[w]); i += w.length; continue; }
    const c = s[i];
    if (PY_CHARS[c]) out += ruby(c, PY_CHARS[c]);
    else { PY_MISSING.add(c); out += esc(c); }
    i++;
  }
  return out;
}
function pyOf(word) {
  if (PY_WORDS[word]) return PY_WORDS[word];
  return [...word].map((c) => PY_CHARS[c] || "").join(" ").trim();
}
// 詞語卡：show 為 true 才附拼音
function pyWord(word, show) { return show && !pyOff() ? ruby(word, pyOf(word)) : esc(word); }

// 點餐答錯：這一題的詞語卡開始顯示拼音（表徵鷹架，每題記錄一次）
function pyOnError(def) {
  const q = G.q;
  if (!q || q.pinyinOn || pyOff()) return;
  q.pinyinOn = true;
  G.pinyinShown = (G.pinyinShown || 0) + 1;
  if (q.scaffoldTypes) q.scaffoldTypes.add("representational");
  log("scaffold_shown", { scaffold: "representational", tool: "pinyin", reason: "點餐答錯，詞語卡顯示拼音", diagnosis: "可能不確定詞語的讀音", support_level: G.support.representational });
  addTrace({ observe: "點餐（量詞）答錯", diagnose: "可能認不出詞語卡的讀音", scaffold: "工具／表徵：詞語卡顯示拼音", response: "—", decision: "這一題剩下的作答都附拼音" });
}

function pinyinStatus() {
  if (!G || !G.lv || !lvDef().world) return "—";
  if (lvDef().pinyin === false) return G.lv.pinyinNow ? "玩家自己打開" : "關閉（第三關）";
  return `對話常駐；字卡答錯才顯示（已 ${G.pinyinShown || 0} 次）`;
}
window.pyText = pyText;
window.pyOf = pyOf;
window.pyOff = pyOff;
window.pyOnError = pyOnError;
window.pinyinStatus = pinyinStatus;
