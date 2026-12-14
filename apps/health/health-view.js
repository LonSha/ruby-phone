/**
 * Health view with BioTracker pregnancy, labor and race speed
 */
// [v2.41.0] 严重度中文名改由 medical-core 单一真源供给。
//   此前此处手写三连三元（mild/中/重/危重），与 medical-core 的
//   SEVERITY_LABELS 各写一份：新增一档严重度时两处必须同步改，漏一处即显示英文原文。
import { severityLabel } from './medical-core.js';
// [v2.58.0] 育种推演：异种繁殖三组只读推演（纯本地，零 LLM，不写状态）
import {
  calculateFertilizationPreview, calculateOffspringPreview, calculateDerivedInheritancePreview,
  calculateImplantationPreview, calculateRaceImplantationDays, getFetusInheritanceTag,
  getClutchSizeMeanByRace, getSpermDoseClutchMultiplier, getSpermDoseDifficultyBonus,
  getDerivedInheritanceSeed,
  DERIVED_TYPE_RACES, DERIVED_TYPE_FLUX_PROFILES, DERIVED_TYPE_METABOLISM_EXEMPTIONS,
} from './bio-propagation.js';
// [v2.60.0] 起名台 + 手术库：纯本地只读数据源（人名库 / 手术术式库），不写状态
import { nameLangs, nameStats, generateName } from './name-service.js';
import { surgeryChapters, surgeryByChapter, surgeryStats, surgerySummary } from './surgery-service.js';
/* [v4.99.6 · R11-X8] 生命体征曲线：健康 App 是它唯一的产品面。
 *   修前：手环的 historyLog 从 R10 起声明至今**全库零写入**，健康 App 只能显示
 *   「当前心率」这一个数 —— 「看这条曲线」在手机里从来没发生过。
 *   现在曲线由 config/device-face-bridge.js 的 bandSeriesOf 单一实现判定：
 *   点数够不够、可不可回溯，都由它算；本视图只负责把结论画成一条线。 */
import { bandSeriesOf, HEALTH_SERIES_MIN } from '../../config/device-face-bridge.js';

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function h(tag, attrs, html) {
  const a = attrs ? (" " + attrs) : "";
  return "<" + tag + a + ">" + (html || "") + "<" + "/" + tag + ">";
}

const FETUS_TAG_OPTIONS = [
  ["chimera", "嵌合体"],
  ["surrogacy", "代孕"],
  ["selfing", "自交"],
  ["identical", "同卵"],
  ["superfetation", "异期复孕"],
  ["nested", "孕中孕"],
];

function attr(name, val) {
  const q = String.fromCharCode(34);
  return name + "=" + q + val + q;
}

function cls(name) {
  return attr("class", name);
}

export class HealthView {
  constructor(app) {
    this.app = app;
    this.container = null;
  }


  render(container) {
    this.container = container;
    const data = this.app.data;
    const info = data.getPhaseInfo();
    const percent = Math.round(Math.max(0, Math.min(1, info.progress)) * 100);
    const races = data.knownRaces();
    const laborish = ["产兆前驱", "第一产程", "第二产程", "第三产程"].includes(info.phase);
    const pregnant = data.isPregnant || info.phase === "产后恢复" || laborish;
    const sliderMax = pregnant ? 42 : 28;
    const sliderVal = pregnant ? Math.max(0, Math.min(42, data.gestationWeeks)) : data.currentCycleDay;
    const sliderLabel = pregnant
      ? ("孕周 " + data.gestationWeeks + " / 足月折算 " + Math.round(info.pregnancyTotalDays / 7) + " 周")
      : ("周期第 " + data.currentCycleDay + " 天");
    let ringMain;
    if (pregnant && data.isPregnant) ringMain = "W" + data.gestationWeeks;
    else if (info.phase === "产后恢复") ringMain = "D" + Math.floor(data.stageDays);
    else ringMain = "Day " + data.currentCycleDay;
    const raceOpts = races.map((n) => {
      const sel = n === data.race ? " selected" : "";
      return h("option", attr("value", esc(n)) + sel, esc(n));
    }).join("");
    const fetusCards = (info.fetuses || []).map((f, i) => {
      const tags = new Set(f.tags || []);
      const tagBtns = FETUS_TAG_OPTIONS.map(([id, label]) => {
        const on = tags.has(id) ? " on" : "";
        return h("button", attr("type", "button") + " " + cls("hl-tag" + on) + " " + attr("data-fetus", i) + " " + attr("data-tag", id), esc(label));
      }).join("");
      const del = info.fetuses.length > 1
        ? h("button", attr("type", "button") + " " + cls("hl-mini") + " " + attr("data-del-fetus", i), "移除")
        : "";
      const genderInput = "<input " + attr("data-fgender", i) + " " + attr("value", esc(f.gender)) + " " + attr("maxlength", 8) + " />";
      const fatherInput = "<input " + attr("data-ffather", i) + " " + attr("value", esc(f.fathers)) + " " + attr("maxlength", 24) + " />";
      return h("div", cls("hl-fetus"),
        h("div", cls("hl-fetus-top"), h("strong", "", "第" + (i + 1) + "胎") + h("span", "", esc(f.embryoType || info.embryoType)) + del) +
        h("div", cls("hl-fetus-row"), h("label", "", "性别 " + genderInput) + h("label", "", "父源 " + fatherInput)) +
        h("div", cls("hl-tag-row"), tagBtns));
    }).join("");
    const notifyHtml = info.lastNotify ? h("p", cls("hl-notify"), esc(info.lastNotify)) : "";
    const icon = data.isPregnant ? "fa-baby" : "fa-droplet";
    const pregClass = data.isPregnant ? " active" : "";
    const pregLabel = data.isPregnant ? "解除妊娠" : "模拟受孕";
    const disabled = data.isPregnant ? "" : " disabled";
    const autoChecked = data.autoInject ? " checked" : "";
    const fetusSection = data.isPregnant
      ? h("div", cls("hl-controls-section"), h("div", cls("hl-section-title"), "胎儿 " + info.fetuses.length + " " + h("button", cls("hl-mini") + " " + attr("id", "hl-add-fetus"), "+加胎")) + fetusCards)
      : "";
    const ringStyle = "--ring-color: " + info.color + "; --ring-pct: " + percent + "%;";
    const iconHtml = "<i class=" + String.fromCharCode(34) + "fa-solid " + icon + " hl-droplet-icon" + String.fromCharCode(34) + " style=" + String.fromCharCode(34) + "color: " + info.color + ";" + String.fromCharCode(34) + "></i>";
    const badgeStyle = "background: " + info.color + "22; color: " + info.color + "; border: 1px solid " + info.color + "55;";
    const phaseStyle = "color: " + info.color + ";";
    const fertStyle = "color: " + info.color + ";";
    const header = h("header", cls("hl-header"),
      h("button", cls("hl-back-btn") + " " + attr("id", "hl-back-btn"), "<i class=" + String.fromCharCode(34) + "fa-solid fa-chevron-left" + String.fromCharCode(34) + "></i>") +
      h("h2", cls("hl-title"), "经期与身体健康") +
      h("div", cls("hl-spacer"), "")
    );
    const ring = h("div", cls("hl-ring-card"),
      h("div", cls("hl-ring-outer") + " " + attr("style", ringStyle),
        h("div", cls("hl-ring-inner"), iconHtml + h("span", cls("hl-ring-day"), esc(ringMain)) + h("span", cls("hl-ring-phase") + " " + attr("style", phaseStyle), esc(info.phase)))
      ) +
      h("div", cls("hl-badge-pill") + " " + attr("style", badgeStyle), esc(info.badge)) +
      notifyHtml
    );
    const cards = h("div", cls("hl-info-cards"),
      h("div", cls("hl-card"), h("div", cls("hl-card-label"), "受孕评估") + h("div", cls("hl-card-val") + " " + attr("style", fertStyle), esc(info.fertility))) +
      h("div", cls("hl-card"), h("div", cls("hl-card-label"), "体温 / 敏感") + h("div", cls("hl-card-val"), info.bodyTemp + "℃ · " + esc(info.arousalLevel))) +
      h("div", cls("hl-card full-width"), h("div", cls("hl-card-label"), "阶段体征") + h("div", cls("hl-card-desc"), esc(info.desc))) +
      h("div", cls("hl-card full-width"), h("div", cls("hl-card-label"), "种族 / 胚胎类型") + h("div", cls("hl-card-desc"), esc(info.race) + " · " + esc(info.embryoType) + " · 孕速 ×" + info.gestationSpeed.toFixed(2) + "<br>" + esc(info.embryoLore)))
    );
    const raceBox = h("div", cls("hl-controls-section"),
      h("div", cls("hl-section-title"), "种族与孕速") +
      h("label", cls("hl-select-row"), "母体种族" + h("select", attr("id", "hl-race"), raceOpts)) +
      h("div", cls("hl-slider-row"), h("span", cls("hl-slider-label"), "孕速修正 ×" + data.gestationModifier.toFixed(2)) +
        "<input type=" + String.fromCharCode(34) + "range" + String.fromCharCode(34) + " " + cls("hl-slider") + " " + attr("id", "hl-speed") + " min=" + String.fromCharCode(34) + "10" + String.fromCharCode(34) + " max=" + String.fromCharCode(34) + "400" + String.fromCharCode(34) + " " + attr("value", Math.round(data.gestationModifier * 100)) + " />")
    );
    const q = String.fromCharCode(34);
    const daySlider = h("div", cls("hl-slider-row"), h("span", cls("hl-slider-label"), esc(sliderLabel)) +
      "<input type=" + q + "range" + q + " " + cls("hl-slider") + " " + attr("id", "hl-day-slider") + " min=" + q + (pregnant ? 0 : 1) + q + " max=" + q + sliderMax + q + " " + attr("value", sliderVal) + " />");
    const stepBtns = h("div", cls("hl-btn-grid hl-btn-grid-4"),
      h("button", cls("hl-action-btn") + " " + attr("id", "hl-step-prev"), "前一天") +
      h("button", cls("hl-action-btn") + " " + attr("id", "hl-step-next"), "后一天") +
      h("button", cls("hl-action-btn") + " " + attr("id", "hl-hour-prev"), "-1h") +
      h("button", cls("hl-action-btn") + " " + attr("id", "hl-hour-next"), "+1h")
    );
    const pregBtns = h("div", cls("hl-btn-grid"),
      h("button", cls("hl-action-btn" + pregClass) + " " + attr("id", "hl-toggle-preg"), pregLabel) +
      h("button", cls("hl-action-btn") + " " + attr("id", "hl-start-labor") + disabled, "进入产兆") +
      h("button", cls("hl-action-btn") + " " + attr("id", "hl-finish-birth") + disabled, "完成分娩")
    );
    const controlBox = h("div", cls("hl-controls-section"), h("div", cls("hl-section-title"), "快速推演") + daySlider + stepBtns + pregBtns);
    const injectBox = h("div", cls("hl-inject-box"),
      h("div", cls("hl-inject-top"),
        h("span", cls("hl-inject-title"), "同步至大模型上下文") +
        h("label", cls("hl-inject-toggle"), "<input type=" + q + "checkbox" + q + " " + attr("id", "hl-auto-inject") + autoChecked + " /> 自动") +
        h("button", cls("hl-inject-now-btn") + " " + attr("id", "hl-inject-now"), "立即同步")
      ) +
      h("p", cls("hl-inject-hint"), "只注入阶段、孕周、产程与种族胚胎类型等事实体征，不请求模型演情感。")
    );
    const tab = data.healthTab || "cycle";
    const tabs = h("div", cls("hl-tabs"),
      h("button", cls("hl-tab" + (tab === "cycle" ? " on" : "")) + " " + attr("data-tab", "cycle"), "周期") +
      h("button", cls("hl-tab" + (tab === "needs" ? " on" : "")) + " " + attr("data-tab", "needs"), "体征") +
      h("button", cls("hl-tab" + (tab === "medical" ? " on" : "")) + " " + attr("data-tab", "medical"), "健康") +
      h("button", cls("hl-tab" + (tab === "family" ? " on" : "")) + " " + attr("data-tab", "family"), "家谱") +
      h("button", cls("hl-tab" + (tab === "breeding" ? " on" : "")) + " " + attr("data-tab", "breeding"), "育种")
    );
    const needCards = (data.describeNeeds() || []).map((row) => {
      return h("div", cls("hl-need"), h("div", cls("hl-need-top"), esc(row.label) + " " + row.value) + h("div", cls("hl-need-bar"), h("span", attr("style", "width:" + row.value + "%"), "")) + h("div", cls("hl-need-text"), esc(row.text)));
    }).join("");
    const needBox = h("div", cls("hl-controls-section"), h("div", cls("hl-section-title"), "五维体征（按小时累积）") + needCards +
      h("div", cls("hl-btn-grid"),
        h("button", cls("hl-action-btn") + " " + attr("data-need", "eat"), "进食") +
        h("button", cls("hl-action-btn") + " " + attr("data-need", "drink"), "饮水") +
        h("button", cls("hl-action-btn") + " " + attr("data-need", "void"), "如厕") +
        h("button", cls("hl-action-btn") + " " + attr("data-need", "wash"), "洗漱")
      )
    );
    const kids = (data.lineage?.births || []).map((child) => {
      return h("div", cls("hl-child"), h("div", cls("hl-child-top"), esc(child.name) + h("button", cls("hl-mini") + " " + attr("data-del-child", child.id), "移除")) + h("div", cls("hl-card-desc"), esc(child.gender + " · " + child.father + " · " + child.race)));
    }).join("") || h("div", cls("hl-card-desc"), "尚无子嗣记录。分娩完成后会自动登记。");
    // ---- [v2.60.0] 起名台（本地人名库，只读，不写状态）----
    const LANG_CN = { chinese: "中文", japanese: "日文", western: "西方" };
    const nl = this._nameLang || "chinese";
    const ng = this._nameGender || "female";
    const nst = nameStats();
    if (!this._lastName) this._lastName = generateName({ lang: nl, gender: ng });
    const nameResult = this._lastName;
    const nameLangOpts = nameLangs().map((l) => "<option value='" + esc(l) + "'" + (l === nl ? " selected" : "") + ">" + esc(LANG_CN[l] || l) + "</option>").join("");
    const namePoolText = nameLangs().map((l) => (LANG_CN[l] || l) + " 姓" + nst[l].surnames + "·女" + nst[l].female + "·男" + nst[l].male).join("  /  ");
    const nameBox = h("div", cls("hl-name-box"),
      h("div", cls("hl-section-title"), "起名台 · 本地人名库（只读）") +
      h("div", cls("hl-name-ctrl"),
        h("select", attr("id", "hl-name-lang"), nameLangOpts) +
        h("select", attr("id", "hl-name-gender"), "<option value='female'" + (ng === "female" ? " selected" : "") + ">女</option><option value='male'" + (ng === "male" ? " selected" : "") + ">男</option>") +
        "<input " + attr("id", "hl-name-surname") + " type='text' placeholder='固定姓(可空)'>" +
        h("button", cls("hl-mini") + " " + attr("id", "hl-name-gen"), "生成")
      ) +
      h("div", cls("hl-name-result"), esc(nameResult ? nameResult.full : "—") + (nameResult ? " <span class='hl-name-sub'>（" + esc(nameResult.surname) + " + " + esc(nameResult.given) + "）</span>" : "")) +
      h("div", cls("hl-name-foot"), esc(namePoolText))
    );
    const familyBox = h("div", cls("hl-controls-section"), h("div", cls("hl-section-title"), "子嗣 " + ((data.lineage && data.lineage.births && data.lineage.births.length) || 0) + " " + h("button", cls("hl-mini") + " " + attr("id", "hl-add-child"), "+登记")) + kids) + nameBox;
    // ---- 健康档案（medical） ----
    const medOv = data.illnessOverview ? data.illnessOverview() : { total: 0, active: 0, chronic: 0 };
    const sevCn = severityLabel;   // [v2.41.0] 单一真源（medical-core）
    const medConds = (data.conditions || []).length ? data.conditions.map((c) => {
      const sevTag = c.severity ? " <span class='hl-med-sev'>" + esc(sevCn(c.severity)) + "</span>" : "";
      const outTag = c.outcome === 'recovered' ? " <span class='hl-med-out'>已痊愈</span>" : (c.outcome === 'chronic' ? " <span class='hl-med-chr'>慢性</span>" : "");
      const expText = c.expiresAt ? " <span class='hl-med-exp'>" + esc(data.conditionLineText ? data.conditionLineText(c) : '') + "</span>" : "";
      return h("div", cls("hl-med-item"),
        h("div", cls("hl-med-top"), esc(c.name) + sevTag + outTag + h("button", cls("hl-mini") + " " + attr("data-del-med", c.id), "移除")) +
        h("div", cls("hl-card-desc"), esc((c.stage || '') + (c.desc ? ' — ' + c.desc : '')) + expText));
    }).join("") : h("div", cls("hl-card-desc"), "暂无病症记录。下方可从病症库中添加。");
    const catOptions = (data.illnessCategories || []).map(c => "<option value='" + esc(c.id) + "'>" + esc(c.label) + "</option>").join("");
    const medIllnessSel = h("div", cls("hl-med-add"), h("select", attr("id", "hl-med-cat"), catOptions) + h("select", attr("id", "hl-med-ill"), "<option value=''>选病症…</option>") + h("select", attr("id", "hl-med-sev"), "<option value=''>程度</option><option value='mild'>轻度</option><option value='moderate'>中度</option><option value='severe'>重度</option><option value='critical'>危重</option>") + h("button", cls("hl-mini") + " " + attr("id", "hl-add-med"), "添加"));
    const medicalBox = h("div", cls("hl-controls-section"), h("div", cls("hl-section-title"), "健康档案 · " + medOv.active + " 进行中 / " + medOv.total + " 条 " + h("button", cls("hl-mini") + " " + attr("id", "hl-adv-med"), "每日推进")) + medConds + h("div", cls("hl-section-title"), "添加病症") + medIllnessSel);
    // ---- [v2.60.0] 手术库（本地术式库，只读，不写状态）----
    const stt = surgeryStats();
    const chList = surgeryChapters();
    const sc = this._surgChapter && chList.some((x) => x.name === this._surgChapter) ? this._surgChapter : (chList[0] ? chList[0].name : "");
    const surgStatsLine = "共 " + stt.total + " 术式 / " + stt.chapters + " 章 · 一级 " + stt.byGrade[1] + " 二级 " + stt.byGrade[2] + " 三级 " + stt.byGrade[3] + " 四级 " + stt.byGrade[4] + " · 均值 " + stt.avgStageMinutes + " 分钟";
    const chOpts = chList.map((x) => "<option value='" + esc(x.name) + "'" + (x.name === sc ? " selected" : "") + ">" + esc(x.name) + "（" + x.count + "）</option>").join("");
    const openId = this._surgOpen || "";
    const surgItems = surgeryByChapter(sc).map((s) => {
      const sum = surgerySummary(s);
      const isSel = s.id === openId;
      const detail = isSel ? (
        h("div", cls("hl-surg-detail"),
          h("div", cls("hl-surg-stage"), (s.stages || []).map((st) => esc(st.name + " " + st.typicalMinutes + "m")).join(" → ")) +
          (s.complications && s.complications.length ? h("div", cls("hl-surg-comp"), "并发症：" + s.complications.map((c) => esc(c.name + "(" + c.whenDays + "d)")).join("、")) : "") +
          (s.note ? h("div", cls("hl-surg-note"), esc(s.note)) : "")
        )
      ) : "";
      return h("div", cls("hl-surg-item" + (isSel ? " on" : "")) + " " + attr("data-surg-id", s.id),
        h("div", cls("hl-surg-top"), esc(s.name) + " <span class='hl-surg-id'>" + esc(s.id) + "</span>") +
        h("div", cls("hl-card-desc"), esc(sum.gradeLabel + " · 麻醉 " + esc(s.anesthesia) + " · 恢复 " + sum.recoveryDays + "d · " + sum.stageMinutes + "min(" + sum.stageCount + "段)")) +
        detail
      );
    }).join("");
    const surgBox = h("div", cls("hl-surg-box"),
      h("div", cls("hl-section-title"), "手术库 · 本地术式库（只读）") +
      h("div", cls("hl-surg-ctrl"), h("select", attr("id", "hl-surg-ch"), chOpts)) +
      h("div", cls("hl-surg-foot"), esc(surgStatsLine)) +
      h("div", cls("hl-surg-list"), surgItems || h("div", cls("hl-card-desc"), "本章无术式。"))
    );
    let cycleBody = ring + cards + raceBox + controlBox + fetusSection + injectBox;
    /* [v4.99.6 · R11-X8] 生命体征曲线（产品面）：
     *   数据源 = 中枢的手环实例（`subsystems.smartBand.historyLog`），
     *   算不算「一条能看的曲线」由 bandSeriesOf 单一实现判定；本处**只画**。
     *   三态各不相同：点数够 = 真折线；点数不足 = 明写「不足 N 点」；
     *   读不到 = 明写读不到，且**不画一条空线冒充**（旧行为里这种情况连块都没有）。 */
    cycleBody = cycleBody + this._bandSection();
    // ---- 育种推演（breeding）----
    // [v2.58.0] 纯只读展示：用当前母体种族做蛋方，分别对「同种/跨种」推演三类结果。零 LLM、不写状态。
    const breedEgg = data.race || '人类';
    const breedSame = calculateOffspringPreview({ eggRace: breedEgg, spermRace: breedEgg });
    const breedCross = calculateOffspringPreview({ eggRace: breedEgg, spermRace: '精灵' });
    const breedFert = calculateFertilizationPreview({ eggRace: breedEgg, spermSources: [{ race: breedEgg, value: 20 }] });
    const breedDer = calculateDerivedInheritancePreview({ motherDerivedType: '修炼', fatherDerivedType: null, fetusRace: breedEgg, affinity: 0, passedDays: 200 });
    const breedImplant = calculateImplantationPreview({ cycleLength: 28, vitality: 100, elapsedDays: 6 });
    const breedImplantDays = calculateRaceImplantationDays(breedEgg);
    const breedNucleusTag = getFetusInheritanceTag(breedEgg, '精灵');
    const breedSeed = getDerivedInheritanceSeed('修炼', '修炼');
    const breedFluxCount = Object.keys(DERIVED_TYPE_FLUX_PROFILES || {}).length;
    const breedMetabolicExempt = Object.keys(DERIVED_TYPE_METABOLISM_EXEMPTIONS || {}).length;
    const breedCard = (title, rows) => h("div", cls("hl-breed-card"),
      h("div", cls("hl-section-title"), title) +
      rows.map((r) => h("div", cls("hl-breed-row"), h("span", cls("hl-breed-k"), esc(r.k)) + h("span", cls("hl-breed-v"), esc(r.v)))).join(""));
    const breedSameLine = breedSame.fetusRace === breedEgg
      ? "同种稳定 → 纯血后代 " + esc(breedSame.fetusRace)
      : "存在混血，后代 " + esc(breedSame.fetusRace);
    const breedBox = h("div", cls("hl-controls-section"),
      h("div", cls("hl-section-title"), "育种推演 · 母体 " + esc(breedEgg)),
      h("p", cls("hl-breed-hint"), "纯本地只读推演（移植自 BioTracker v0.9.9）：预测受精、后代与衍生遗传，可先「看一眼」再决定是否实操。") +
      breedCard("同种后代", [
        ["后代种族", breedSame.fetusRace],
        ["胚型", breedSame.embryoType],
        ["孕期", breedSame.gestationDays + " 天"],
        ["卵群均值", breedSame.clutchSizeMean + " (典型 " + breedSame.clutchRange.typical + ")"],
        ["胚型来源", breedSame.embryoTypeSource],
        ["结论", breedSameLine],
      ]) +
      breedCard("跨种推演（×精灵）", [
        ["混血后代", breedCross.fetusRace],
        ["胚型", breedCross.embryoType],
        ["孕期", breedCross.gestationDays + " 天"],
        ["卵群均值", breedCross.clutchSizeMean],
        ["核型标签", breedNucleusTag || "普通混血（双方核型一致）"],
      ]) +
      breedCard("受精窗口（精液20 · 1天）", [
        ["有效精源", breedFert.sources.length],
        ["受孕率", (breedFert.successChance * 100).toFixed(1) + "%"],
        ["失败率", (breedFert.failureChance * 100).toFixed(1) + "%"],
        ["精液倍率", getSpermDoseClutchMultiplier(20).toFixed(2) + "×"],
      ]) +
      breedCard("着床窗口", [
        ["种族着床天数", breedImplantDays.toFixed(1) + " 天"],
        ["已推进 / 需求", breedImplant.elapsedDays + " / " + breedImplant.requiredDays.toFixed(1) + " 天"],
        ["剩余", breedImplant.remainingDays.toFixed(1) + " 天"],
        ["已就绪", breedImplant.ready ? "是" : "否"],
      ]) +
      breedCard("衍生遗传（200天 · 母方修炼）", [
        ["方向", breedDer.direction > 0 ? "正向（母方）" : "负向（父方）"],
        ["激活类型", breedDer.activeDerivedType || "—"],
        ["进度", breedDer.nextProgress + " / ±" + 75],
        ["到判定线", breedDer.wholeDaysToInherit === null ? "—" : breedDer.wholeDaysToInherit + " 天"],
        ["越线继承", breedDer.inheritedType || "尚未继承"],
        ["同源亲和种子", "亲和 " + breedSeed.affinity + " / 进度 " + breedSeed.progress],
      ]) +
      h("div", cls("hl-breed-foot"), "可选衍生类型 " + DERIVED_TYPE_RACES.length + " 类（流变模型 " + breedFluxCount + " / 代谢豁免 " + breedMetabolicExempt + "）：修炼 / 魔导 / 妖怪 / 神祇 / 不死 / 血族 / 星际 / 机械 / 器灵 / 变异 / 序列 / 兽化")
    );
    const body = tab === "needs" ? needBox : (tab === "family" ? familyBox : tab === "medical" ? (medicalBox + surgBox) : tab === "breeding" ? breedBox : cycleBody);
    container.innerHTML = h("div", cls("hl-root"), header + tabs + h("main", cls("hl-body"), body + this._hpPassHtml()));
    this._bindEvents();
  }
  /**
   * [v4.99.6 · R11-X8] 生命体征曲线块。
   *   读数从哪来：中枢的手环实例（`window.VirtualPhone.subsystems.smartBand.historyLog`）。
   *   ★ 本方法**只画不判**：点数够不够、算不算可回溯，一律由 config/device-face-bridge.js
   *     的 bandSeriesOf 判（那里是单一实现）。视图自己再判一次就会长出第二份口径。
   *   ★ 读不到时**不画线**：画一条空线 = 把「读不到」粉饰成「心跳平稳」，是谎报。
   */
  _bandSection() {
    let read = null;
    try {
      const band = window.VirtualPhone?.subsystems?.smartBand;
      read = band ? { ok: true, why: '', band: { historyLog: band.historyLog || [] } }
        : { ok: false, why: 'no_domain' };
    } catch (e) {
      read = { ok: false, why: 'read_threw' };
    }
    const face = bandSeriesOf(read);
    const pts = face.points || [];
    /* 只有「点数够」才画折线；不足或读不到都不画，避免把缺数据画成平稳。 */
    let chart = h("div", cls("hl-band-empty"), esc(face.line));
    if (face.state === "ok") {
      const hr = pts.map((p) => p.hr);
      const lo = Math.min(...hr) - 5;
      const hi = Math.max(...hr) + 5;
      const span = Math.max(1, hi - lo);
      const W = 300, H = 68;
      const step = pts.length > 1 ? (W / (pts.length - 1)) : 0;
      const yOf = (v) => (H - ((v - lo) / span) * H).toFixed(2);
      const d = pts.map((p, i) => ((i === 0 ? "M" : "L") + (i * step).toFixed(2) + " " + yOf(p.hr))).join(" ");
      chart = h("div", cls("hl-band-chart"),
        "<svg viewBox=\"0 0 " + W + " " + H + "\" preserveAspectRatio=\"none\" class=\"hl-band-svg\" role=\"img\" aria-label=\"" + esc(face.line) + "\">" +
        "<polyline class=\"hl-band-line\" points=\"" + pts.map((p, i) => (i * step).toFixed(2) + "," + yOf(p.hr)).join(" ") + "\" />" +
        "<path class=\"hl-band-area\" d=\"" + d + " L" + W + " " + H + " L0 " + H + " Z\" />" +
        "</svg>" +
        h("div", cls("hl-band-axis"),
          h("span", "", esc(String(lo + 5) + " bpm")) +
          h("span", "", esc(String(hr[hr.length - 1]) + " bpm 最新")) +
          h("span", "", esc(String(hi - 5) + " bpm"))));
    }
    return h("div", cls("hl-controls-section hl-band-box"),
      h("div", cls("hl-section-title"), "生命体征曲线 · 手环（采样 " + face.count + " 点" +
        (face.enough ? "" : " / 需 " + HEALTH_SERIES_MIN + " 点") + "）") +
      chart +
      h("p", cls("hl-band-note"), esc(face.line + "；曲线与状态栏读数同源于中枢的手环实例。")));
  }
  _bindEvents() {
    const root = this.container;
    const data = this.app.data;
    const rerender = () => this.render(this.container);
    root.querySelector("#hl-back-btn")?.addEventListener("click", () => {
      window.dispatchEvent(new CustomEvent("phone:goHome"));
    });
    root.querySelector("#hl-day-slider")?.addEventListener("change", (e) => { data.setDay(e.target.value); rerender(); });
    root.querySelector("#hl-race")?.addEventListener("change", (e) => { data.setRace(e.target.value); rerender(); });
    root.querySelector("#hl-speed")?.addEventListener("change", (e) => { data.setGestationModifier(Number(e.target.value) / 100); rerender(); });
    root.querySelector("#hl-step-prev")?.addEventListener("click", () => { data.advanceDays(-1); rerender(); });
    root.querySelector("#hl-step-next")?.addEventListener("click", () => { data.advanceDays(1); rerender(); });
    root.querySelector("#hl-hour-prev")?.addEventListener("click", () => { data.advanceHours(-1); rerender(); });
    root.querySelector("#hl-hour-next")?.addEventListener("click", () => { data.advanceHours(1); rerender(); });
    root.querySelector("#hl-toggle-preg")?.addEventListener("click", () => {
      const next = !data.isPregnant;
      data.togglePregnancy(next, 4);
      window.toastr?.info(next ? "已切换至妊娠（第4周）" : "已恢复常规生理周期", "健康App");
      rerender();
    });
    root.querySelector("#hl-start-labor")?.addEventListener("click", () => { data.startLabor(); rerender(); });
    root.querySelector("#hl-finish-birth")?.addEventListener("click", () => { data.finishBirth({ surgical: true }); rerender(); });
    root.querySelector("#hl-add-fetus")?.addEventListener("click", () => { data.addFetus(); rerender(); });
    root.querySelector("#hl-auto-inject")?.addEventListener("change", (e) => { data.setAutoInject(e.target.checked); });
    root.querySelector("#hl-inject-now")?.addEventListener("click", () => {
      data.buildPromptDirective();
      window.toastr?.success("生理状态已准备，下一次生成时自动带入", "健康App");
    });
    root.querySelectorAll("[data-tab]").forEach((btn) => {
      btn.addEventListener("click", () => { data.setHealthTab(btn.getAttribute("data-tab")); rerender(); });
    });
    root.querySelectorAll("[data-need]").forEach((btn) => {
      btn.addEventListener("click", () => { data.applyNeed(btn.getAttribute("data-need")); rerender(); });
    });
    root.querySelector("#hl-add-child")?.addEventListener("click", () => { data.addChild(); rerender(); });
    root.querySelectorAll("[data-del-child]").forEach((btn) => {
      btn.addEventListener("click", () => { data.removeChild(btn.getAttribute("data-del-child")); rerender(); });
    });
    // ---- 健康档案事件 ----
    root.querySelector("#hl-med-cat")?.addEventListener("change", (e) => {
      const cat = e.target.value;
      const within = (data.searchIllness ? data.searchIllness("", cat) : []);
      const opts = within.map(i => "<option value='" + esc(i.name) + "'>" + esc(i.name) + "</option>").join("");
      const illSel = root.querySelector("#hl-med-ill");
      if (illSel) illSel.innerHTML = "<option value=''>选病症…</option>" + opts;
    });
    root.querySelector("#hl-add-med")?.addEventListener("click", () => {
      const nameVal = root.querySelector("#hl-med-ill")?.value;
      const sevVal = root.querySelector("#hl-med-sev")?.value;
      if (!nameVal) { window.toastr?.warning("请选择病症", "健康App"); return; }
      const added = data.addCondition(nameVal, sevVal || "");
      if (added) { window.toastr?.success("已添加「" + added.name + "」", "健康App"); rerender(); }
      else window.toastr?.error("添加失败，未知病症", "健康App");
    });
    root.querySelectorAll("[data-del-med]").forEach((btn) => {
      btn.addEventListener("click", () => { data.removeCondition(btn.getAttribute("data-del-med")); rerender(); });
    });
    root.querySelector("#hl-adv-med")?.addEventListener("click", () => {
      const r = data.advanceMedical();
      if (r.changed) {
        const desc = (r.changes || []).slice(0, 3).map(c => c.name + "→" + (c.to || '痊愈')).join("、");
        window.toastr?.info("病症推进: " + (desc || "状态变化"), "健康App");
      } else if (r.reason === 'already') {
        window.toastr?.info("今天已推进过", "健康App");
      } else {
        window.toastr?.info("病症状态无变化", "健康App");
      }
      rerender();
    });
    root.querySelectorAll("[data-del-fetus]").forEach((btn) => {
      btn.addEventListener("click", () => {
        data.removeFetus(Number(btn.getAttribute("data-del-fetus")));
        rerender();
      });
    });
    root.querySelectorAll("[data-fgender]").forEach((input) => {
      input.addEventListener("change", () => {
        data.updateFetus(Number(input.getAttribute("data-fgender")), { gender: input.value });
      });
    });
    root.querySelectorAll("[data-ffather]").forEach((input) => {
      input.addEventListener("change", () => {
        data.updateFetus(Number(input.getAttribute("data-ffather")), { fathers: input.value });
      });
    });
    root.querySelectorAll("[data-tag]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const i = Number(btn.getAttribute("data-fetus"));
        const tag = btn.getAttribute("data-tag");
        const fetus = data.fetuses[i];
        if (!fetus) return;
        const tags = new Set(fetus.tags || []);
        if (tags.has(tag)) tags.delete(tag); else tags.add(tag);
        data.updateFetus(i, { tags: [...tags] });
        rerender();
      });
    });
    // ---- [v2.60.0] 起名台 ----
    root.querySelector("#hl-name-lang")?.addEventListener("change", (e) => { this._nameLang = e.target.value; this._lastName = generateName({ lang: this._nameLang, gender: this._nameGender || "female" }); rerender(); });
    root.querySelector("#hl-name-gender")?.addEventListener("change", (e) => { this._nameGender = e.target.value; this._lastName = generateName({ lang: this._nameLang || "chinese", gender: this._nameGender }); rerender(); });
    root.querySelector("#hl-name-gen")?.addEventListener("click", () => {
      const surname = root.querySelector("#hl-name-surname")?.value.trim();
      this._lastName = generateName({ lang: this._nameLang || "chinese", gender: this._nameGender || "female", surname: surname || undefined });
      rerender();
    });
    // ---- [v2.60.0] 手术库 ----
    root.querySelector("#hl-surg-ch")?.addEventListener("change", (e) => { this._surgChapter = e.target.value; this._surgOpen = null; rerender(); });
    root.querySelectorAll("[data-surg-id]").forEach((el) => {
      el.addEventListener("click", () => {
        const id = el.getAttribute("data-surg-id");
        this._surgOpen = (this._surgOpen === id) ? null : id;
        rerender();
      });
    });
    this._bindHpPassEvents(root);
  }
  /* ========== [R29-HP1] 健康第二遍面卡片（四源读数 + 四个写口） ========== */
  _hpPassState() {
    if (!this._hpPassStateObj || typeof this._hpPassStateObj !== "object") {
      this._hpPassStateObj = { source: "", keyword: "", page: 1, size: 6 };
    }
    return this._hpPassStateObj;
  }
  _hpPassHtml() {
    const st = this._hpPassState();
    let r = null;
    try { r = this.app.hpPassReadings(st); } catch (_e) { return ""; }
    if (!r) return "";
    const parts = [];
    parts.push("<section class='hl-controls-section hl-hp-pass' aria-label='健康第二遍读数'>");
    parts.push("<div class='hl-section-title'>第二遍读数（四个源）</div>");
    parts.push("<div class='hl-hp-receipt hl-hp-" + esc(r.receipt.state) + "'>" + esc(r.receipt.line) + "</div>");
    parts.push("<div class='hl-hp-sources'>");
    for (const s of r.collected.sources) {
      const v = s.present ? ("检查 " + s.checked + " · 问题 " + s.problemCount) : "没取到读数";
      parts.push("<div class='hl-hp-src" + (s.present ? "" : " hl-hp-miss") + "'><b>" + esc(s.label) + "</b><span>" + esc(v) + "</span></div>");
    }
    parts.push("</div>");
    parts.push("<div class='hl-hp-row'>");
    parts.push("<input class='hl-hp-input' id='hl-hp-kw' placeholder='按关键词筛问题' value='" + esc(st.keyword) + "' />");
    parts.push("<select class='hl-hp-input' id='hl-hp-source'><option value=''>全部来源</option>");
    for (const s of r.collected.sources) {
      const sel = st.source === s.id ? " selected" : "";
      parts.push("<option value='" + esc(s.id) + "'" + sel + ">" + esc(s.label) + "</option>");
    }
    parts.push("</select>");
    parts.push("<button type='button' class='hl-mini' id='hl-hp-apply'>筛</button>");
    parts.push("<button type='button' class='hl-mini' id='hl-hp-clear'>清条件</button>");
    parts.push("<button type='button' class='hl-mini' id='hl-hp-export'>导出</button>");
    parts.push("</div>");
    if (r.page.total > 0) {
      parts.push("<div class='hl-hp-list'>");
      for (const it of r.page.items) {
        parts.push("<div class='hl-hp-item'><span>" + esc(it.sourceLabel) + " #" + esc(it.index) + "</span>" + esc(it.text) + "</div>");
      }
      parts.push("</div>");
    } else {
      parts.push("<div class='hl-card-desc'>这一页没有待修条目（共 " + esc(r.page.total) + " 条）。</div>");
    }
    parts.push("<div class='hl-hp-row'>");
    parts.push("<button type='button' class='hl-mini' id='hl-hp-prev'>上一页</button>");
    parts.push("<span>第 " + esc(r.page.page) + "/" + esc(r.page.pages) + " 页 · 共 " + esc(r.page.total) + " 条</span>");
    parts.push("<button type='button' class='hl-mini' id='hl-hp-next'>下一页</button>");
    parts.push("</div>");
    parts.push("<div class='hl-hp-row'>");
    parts.push("<input class='hl-hp-input' id='hl-hp-partner' placeholder='对象名' value='' />");
    parts.push("<input class='hl-hp-input' id='hl-hp-sperm' placeholder='精液值(可空)' value='' />");
    parts.push("<button type='button' class='hl-mini' id='hl-hp-intimacy'>记一次亲密</button>");
    parts.push("</div>");
    parts.push("<div class='hl-hp-row'>");
    parts.push("<input class='hl-hp-input' id='hl-hp-sire-name' placeholder='父源名' value='' />");
    parts.push("<input class='hl-hp-input' id='hl-hp-sire-q' placeholder='品质 0.25-4' value='' />");
    parts.push("<button type='button' class='hl-mini' id='hl-hp-sire-up'>登记父源</button>");
    parts.push("<button type='button' class='hl-mini' id='hl-hp-sire-del'>删父源</button>");
    parts.push("</div>");
    parts.push("<div class='hl-hp-row'>");
    parts.push("<input class='hl-hp-input' id='hl-hp-bpm' placeholder='心率 bpm' value='' />");
    parts.push("<button type='button' class='hl-mini' id='hl-hp-band-go'>手环推一帧</button>");
    parts.push("</div>");
    if (this._hpPassBandLine) {
      parts.push("<pre class='hl-hp-bandline'>" + esc(this._hpPassBandLine) + "</pre>");
    }
    if (r.promptLine) {
      parts.push("<div class='hl-card-desc'>当下亲密提示词：" + esc(r.promptLine) + "</div>");
    }
    if (this._hpPassNote) {
      parts.push("<div class='hl-card-desc'>" + esc(this._hpPassNote) + "</div>");
    }
    if (this._hpPassExport && this._hpPassExport.ok) {
      parts.push("<pre class='hl-hp-export'>" + esc(this._hpPassExport.text) + "</pre>");
    }
    try {
      const stg = this.app.hpPassStanding();
      parts.push("<div class='hl-card-desc'>面自检：" + (stg.ok ? ("通过（" + esc(stg.checks) + " 条）") : ("未通过（" + esc((stg.problems || []).join("；")) + "）")) + "</div>");
    } catch (_e3) { }
    parts.push("</section>");
    return parts.join("");
  }
  _bindHpPassEvents(root) {
    const st = this._hpPassState();
    const apply = root.querySelector("#hl-hp-apply");
    if (apply) apply.addEventListener("click", () => {
      const kw = root.querySelector("#hl-hp-kw");
      const src = root.querySelector("#hl-hp-source");
      st.keyword = kw ? String(kw.value || "") : "";
      st.source = src ? String(src.value || "") : "";
      st.page = 1;
      this._hpPassExport = null;
      this._hpPassNote = "";
      this.render(this.container);
    });
    const clear = root.querySelector("#hl-hp-clear");
    if (clear) clear.addEventListener("click", () => {
      st.keyword = ""; st.source = ""; st.page = 1;
      this._hpPassExport = null; this._hpPassNote = "";
      this.render(this.container);
    });
    const exp = root.querySelector("#hl-hp-export");
    if (exp) exp.addEventListener("click", () => {
      this._hpPassExport = this.app.exportHpPass(st);
      this.render(this.container);
    });
    const prev = root.querySelector("#hl-hp-prev");
    if (prev) prev.addEventListener("click", () => { st.page = Math.max(1, st.page - 1); this.render(this.container); });
    const next = root.querySelector("#hl-hp-next");
    if (next) next.addEventListener("click", () => { st.page = st.page + 1; this.render(this.container); });
    const inti = root.querySelector("#hl-hp-intimacy");
    if (inti) inti.addEventListener("click", () => {
      const p = root.querySelector("#hl-hp-partner");
      const sv = root.querySelector("#hl-hp-sperm");
      const res = this.app.hpPassIntimacy(p ? String(p.value || "") : "", sv ? String(sv.value || "") : "");
      this._hpPassNote = res && res.ok ? ("已记一次亲密：" + String(res.partner) + "（共 " + String(res.partners) + " 位）") : "这一次没记上";
      this.render(this.container);
    });
    const up = root.querySelector("#hl-hp-sire-up");
    if (up) up.addEventListener("click", () => {
      const n = root.querySelector("#hl-hp-sire-name");
      const q = root.querySelector("#hl-hp-sire-q");
      const res = this.app.hpPassUpsertSire(n ? String(n.value || "") : "", q ? String(q.value || "") : "");
      this._hpPassNote = res && res.ok ? ("已登记父源：" + String(res.name)) : ("父源没登记上" + (res && res.why ? "（" + String(res.why) + "）" : ""));
      this.render(this.container);
    });
    const del = root.querySelector("#hl-hp-sire-del");
    if (del) del.addEventListener("click", () => {
      const n = root.querySelector("#hl-hp-sire-name");
      const res = this.app.hpPassDeleteSire(n ? String(n.value || "") : "");
      this._hpPassNote = res && res.ok ? ("已删除父源：" + String(res.name)) : ("父源没删掉" + (res && res.why ? "（" + String(res.why) + "）" : ""));
      this.render(this.container);
    });
    const bandGo = root.querySelector("#hl-hp-band-go");
    if (bandGo) bandGo.addEventListener("click", () => {
      const b = root.querySelector("#hl-hp-bpm");
      const res = this.app.hpPassBandHeartRate(b ? String(b.value || "") : "");
      this._hpPassBandLine = res && res.line ? String(res.line) : "";
      this._hpPassNote = res && res.ok ? ("手环已收到 " + String(res.bpm) + " bpm" + (res.alert ? "（触发高心率告警）" : "")) : "手环这一帧没推上";
      this.render(this.container);
    });
  }
}

export default HealthView;

