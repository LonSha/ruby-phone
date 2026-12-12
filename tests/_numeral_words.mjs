// tests/_numeral_words.mjs — 「文档里的门数」唯一解析实现（v4.218.1）
//
// ── 它治什么（缺口）──────────────────────────────────────────────
//   同一个事实（`npm run check` 串了几道门）被**两处判据各写了一份解析**：
//     · tests/system-v3190.test.mjs 的 C4（认中文数字，且要求紧贴「道子门」）
//     · tests/system-v4100.test.mjs 的 B2（只认中文数字）
//   于是 CONTEXT.md 写「26 道子门」（阿拉伯数字 + 一个空格）时，两处**都**报红，
//   而它们报的是「找不到门数量词 / 必须写成二十六道」—— 真源 26 道、文档也写 26，
//   **两侧本来一致，是判据读不出来**。这正是本仓反复治理的形态：
//   判据自身的表达力不足，伪装成「被测对象不一致」。
//
// ── 口径（不是放宽，是同宽）──────────────────────────────────────
//   1 数字的**书写形式**（阿拉伯 / 中文）、以及数字与量词之间的**空格**都不是判据要管的事
//     —— 它们都不参与运行，改一个空格不该红。
//   2 但**数量**必须与真源一致：读出几就读几，读出与真源不符仍然红；
//     两种写法都出现且互相矛盾（「26 道 / 二十五道」）时**也红**（不许挑一个看得顺的）。
//   3 读不出任何数量词 ⇒ 报「找不到」，不许静默通过、也不许当 0。
//
//   本模块**只解析，不判定**：判据各自的断言文本与失败信息仍留在各自的文件里，
//   这样「谁红了、为什么红」还能从测试名直接读到。
const CN_DIGIT = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const CN_CLASS = '[一二三四五六七八九十]';   // 只用于拼正则，本身不含数字字面量
/** 中文数字（0..99）的书写形；超出范围如实返回 null，由调用方报容量不足。 */
export function cnNumeral(n) {
  if (!Number.isInteger(n) || n < 0) return null;
  if (n < 10) return CN_DIGIT[n];
  if (n < 20) return '十' + (n % 10 ? CN_DIGIT[n % 10] : '');
  if (n < 100) return CN_DIGIT[Math.floor(n / 10)] + '十' + (n % 10 ? CN_DIGIT[n % 10] : '');
  return null;
}
const CN_RE = /([一二三四五六七八九十]+)\s*道\s*子?\s*门/g;
const AR_RE = /(\d+)\s*道\s*子?\s*门/g;
/**
 * 从一段文本里把**所有**「N 道（子）门」的数量读出来。
 * @returns {{ values: number[], raw: string[] }} values 为出现过的数量（去重保序）
 */
export function readGateCounts(text) {
  const src = String(text || '');
  const values = [];
  const raw = [];
  const push = (v, r) => {
    if (!Number.isFinite(v)) return;
    raw.push(r);
    if (values.indexOf(v) < 0) values.push(v);
  };
  let m;
  CN_RE.lastIndex = 0;
  while ((m = CN_RE.exec(src))) push(cnToInt(m[1]), m[1] + '道子门');
  AR_RE.lastIndex = 0;
  while ((m = AR_RE.exec(src))) push(Number(m[1]), m[1] + '道子门');
  return { values: values, raw: raw };
}
/** 纯中文数字串 → 整数（支持 0..99；「二十六」/「十六」/「六」/「十」）。 */
export function cnToInt(s) {
  const t = String(s || '');
  if (!t) return NaN;
  if (/^\d+$/.test(t)) return Number(t);
  const at = t.indexOf('十');
  if (at < 0) {
    const i = CN_DIGIT.indexOf(t);
    return i >= 0 ? i : NaN;
  }
  const hi = t.slice(0, at);
  const lo = t.slice(at + 1);
  const h = hi === '' ? 1 : CN_DIGIT.indexOf(hi);
  const l = lo === '' ? 0 : CN_DIGIT.indexOf(lo);
  if (h < 0 || l < 0) return NaN;
  return h * 10 + l;
}
