/**
 * tests/apps-settings-multilingual.test.mjs — R28-EO2 多语言运行时（28 项）
 *
 * 【这一档在验什么】六件子能力各有正负两向：
 *   切（闭集 / 未知拒收 / 同语言不算改动）、回退（缺包点名 / 无包不是 0 缺键）、
 *   缺键（精确到 App 加键 / 跨包对等 / 覆盖补齐单独计数）、覆盖（优先于包 / 来源三态 /
 *   撤掉回原文 / 空值拒收）、持久化（归一不静默 / 坏档不塌）、导出（确定 / 往返同形 /
 *   导入六态且不写）。
 *
 * 【为什么还要验接线】面写对了但没接进设置页，与没有这张能力在体验上是同一件事
 *   —— 这正是本包立项时的真实缺口（内核全仓无人调用）。
 *
 * 【诚实边界】这些断言只证明模块在最小上下文成对通过，不等于真机里宿主 fetch 一定成功、
 *   也不证明整机文案已全量国际化（仓里绝大多数界面文字仍是中文硬编码）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const FACE_REL = 'apps/settings/multilingual-face.js';
const VIEW_REL = 'apps/settings/settings-views/language.js';
const MAIN_REL = 'apps/settings/settings-app.js';

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let pass = 0;
let fail = 0;
function ok(label, cond, detail) {
    if (cond) { pass += 1; console.log('ok ' + label); }
    else { fail += 1; console.log('FAIL ' + label + (detail === undefined ? '' : ' -> ' + detail)); }
}

const F = await import(pathToFileURL(path.join(ROOT, FACE_REL)).href);
const faceSrc = read(FACE_REL);

const ZH = {
    'common.ok': '好',
    'app.wechat.name': '微信',
    'app.wechat.empty': '还没有对话'
};
const EN = {
    'common.ok': 'OK',
    'app.wechat.name': 'WeChat',
    'app.wechat.empty': 'No conversations yet'
};
const PACKS = { 'zh-CN': ZH, 'en-US': EN };

console.log('—— A 组：切与回退 ——');
const sw = F.switchOf(F.freshState('zh-CN'), 'en-US');
ok('EO2-01 切成 en-US：成功、changed、解析为 en-US', sw.ok === true && sw.changed === true && sw.resolved === 'en-US', JSON.stringify(sw));
const swBad = F.switchOf(F.freshState('zh-CN'), 'fr-FR');
ok('EO2-02 未知语言拒收且不改状态', swBad.ok === false && swBad.state.lang === 'auto' && String(swBad.bad[0]).indexOf('unknown-language:') === 0, JSON.stringify(swBad.bad));
const swSame = F.switchOf({ lang: 'en-US', host: 'zh-CN', overrides: {} }, 'en-US');
ok('EO2-03 切成同一个语言不算改动', swSame.ok === true && swSame.changed === false);
ok('EO2-04 auto 认宿主走内核（en-GB 到 en-US，ja-JP 落 zh-CN）',
    F.resolveLocaleOf({ lang: 'auto', host: 'en-GB', overrides: {} }) === 'en-US'
    && F.resolveLocaleOf({ lang: 'auto', host: 'ja-JP', overrides: {} }) === 'zh-CN');
const fb = F.resolveOf({ lang: 'en-US', host: 'zh-CN', overrides: {} }, { 'zh-CN': ZH });
ok('EO2-05 缺包回退 zh-CN 并点名 fallbackFrom',
    fb.ok === true && fb.mode === 'fallback' && fb.locale === 'zh-CN' && fb.fallbackFrom === 'en-US', JSON.stringify(fb));
const none = F.resolveOf(F.freshState('zh-CN'), {});
const noneMiss = F.missingOf(F.freshState('zh-CN'), {});
ok('EO2-06 没有语言包判 no-pack（缺键面也不许说成 0 缺键）',
    none.ok === false && none.mode === 'no-pack' && noneMiss.ok === false && noneMiss.state === 'no-pack', none.line);

console.log('—— B 组：缺键 ——');
const miss = F.missingOf(F.freshState('zh-CN'), PACKS, ['common.ok', 'app.wechat.name', 'app.wechat.empty', 'app.wechat.nothere']);
ok('EO2-07 缺键精确到 App 加键', miss.count === 1 && miss.rows[0].appId === 'wechat' && miss.rows[0].suffix === 'nothere' && miss.byApp.wechat === 1, JSON.stringify(miss.rows));
const zhShort = { 'common.ok': '好', 'app.wechat.name': '微信' };
const par = F.missingOf(F.freshState('zh-CN'), { 'zh-CN': ZH, 'en-US': zhShort }, ['common.ok']);
ok('EO2-08 两包键集合不等要报出来（对等性走内核 keyDiff）',
    par.parity && par.parity.same === false && par.parity.missingInB.length === 1, JSON.stringify(par.parity));
const filled = F.missingOf({ lang: 'zh-CN', host: 'zh-CN', overrides: { 'app.wechat.nothere': '补上的' } }, PACKS, ['app.wechat.nothere']);
ok('EO2-09 由覆盖补齐的键单独计数，不混进缺键', filled.count === 0 && filled.filledByOverride === 1);

console.log('—— C 组：覆盖 ——');
const ov = F.overrideOf(F.freshState('zh-CN'), 'app.wechat.empty', '一条都没有');
const rt = F.runtimeOf(ov.state, PACKS);
ok('EO2-10 覆盖优先于包，来源三态（override / pack / missing）可追',
    ov.ok === true && rt.t('app.wechat.empty') === '一条都没有'
    && rt.sourceOf('app.wechat.empty') === 'override' && rt.sourceOf('common.ok') === 'pack'
    && rt.sourceOf('nope.key') === 'missing');
const back = F.dropOf(ov.state, 'app.wechat.empty');
ok('EO2-11 撤掉覆盖回到包里原文；撤不存在的要判失败',
    back.ok === true && F.runtimeOf(back.state, PACKS).t('app.wechat.empty') === '还没有对话'
    && F.dropOf(F.freshState('zh-CN'), 'nope.key').ok === false);
ok('EO2-12 空键与空值各自拒收（清覆盖只能走撤掉）',
    F.overrideOf(F.freshState('zh-CN'), '', 'x').bad[0] === 'empty-key'
    && F.overrideOf(F.freshState('zh-CN'), 'app.wechat.name', '   ').bad[0] === 'empty-text');
const rows = F.overrideRowsOf({ lang: 'zh-CN', host: 'zh-CN', overrides: { 'app.wechat.name': '微信', 'app.wechat.nothere': '补的' } }, PACKS);
ok('EO2-13 覆盖表区分「多余的覆盖」与「补缺键的覆盖」',
    rows.length === 2
    && rows.filter((r) => r.key === 'app.wechat.name')[0].redundant === true
    && rows.filter((r) => r.key === 'app.wechat.nothere')[0].replacesMissing === true);

console.log('—— D 组：持久化（归一不静默）——');
const dirty = F.normalizeState({ schema: F.I18N_STATE_SCHEMA, lang: 'zh-CN', host: 'zh-CN', overrides: {}, weird: 1 });
ok('EO2-14 不认识的字段点名丢掉（不许静默）', dirty.ok === true && dirty.dropped.indexOf('weird') >= 0);
const dirtyOverrides = F.normalizeState({ schema: F.I18N_STATE_SCHEMA, lang: 'zh-CN', host: 'zh-CN', overrides: ['x'] });
ok('EO2-15 覆盖表不是对象要报出来', dirtyOverrides.ok === false && dirtyOverrides.bad.indexOf('overrides-not-object') >= 0);
const dirtyEmpty = F.normalizeState({ schema: F.I18N_STATE_SCHEMA, lang: 'zh-CN', host: 'zh-CN', overrides: { 'a.b': '   ', 'c.d': '有值' } });
ok('EO2-16 空覆盖值被记录并丢掉（控的是一个数）',
    dirtyEmpty.bad.indexOf('overrides-dropped:1') >= 0 && Object.keys(dirtyEmpty.state.overrides).length === 1);
const dirtySchema = F.normalizeState({ schema: 'phone-i18n@9', lang: 'zh-CN', host: 'zh-CN', overrides: {} });
ok('EO2-17 版本号不认识要进 bad（不当场信）', dirtySchema.ok === false && dirtySchema.bad[0] === 'schema:phone-i18n@9');
const dirtyGarbage = F.normalizeState('这不是对象');
ok('EO2-18 垃圾输入给可用状态但承认「不是原样读到的」',
    dirtyGarbage.ok === false && dirtyGarbage.bad.indexOf('not-an-object') >= 0 && dirtyGarbage.state.lang === 'auto');

console.log('—— E 组：导出与导入 ——');
const exp1 = F.exportOf(ov.state);
const exp2 = F.exportOf(ov.state);
ok('EO2-19 导出确定（两次逐字节相同）且带版本标记', exp1.text === exp2.text && exp1.text.indexOf(F.I18N_STATE_SCHEMA) >= 0);
ok('EO2-20 导出不含聊天内容', exp1.text.indexOf('msg_') < 0 && exp1.text.indexOf('chat::') < 0 && exp1.overrideCount === 1);
const round = F.importOf(exp1.text);
ok('EO2-21 导出再导入回到同形状态',
    round.ok === true && JSON.stringify(round.value) === JSON.stringify(F.normalizeState(ov.state).state), JSON.stringify(round));
const states = ['empty', 'bad-json', 'not-a-state', 'unsupported-schema', 'bad-lang', 'ok'];
const got = [
    F.importOf('').state,
    F.importOf('{oops').state,
    F.importOf('{"a":1}').state,
    F.importOf('{"schema":"phone-i18n@9"}').state,
    F.importOf('{"schema":"' + F.I18N_STATE_SCHEMA + '","lang":"fr-FR"}').state,
    F.importOf('{"schema":"' + F.I18N_STATE_SCHEMA + '","lang":"en-US","overrides":{}}').state
];
ok('EO2-22 导入六态逐个对上', got.join(',') === states.join(','), got.join(','));
const badLang = F.importOf('{"schema":"' + F.I18N_STATE_SCHEMA + '","lang":"fr-FR"}');
ok('EO2-23 未知语言不猜也不改成默认（value 为空）', badLang.ok === false && badLang.value === null);

console.log('—— F 组：面自身的纪律 ——');
const self = F.multilingualSelfCheck();
ok('EO2-24 面自检全绿', self.ok === true, JSON.stringify(self.bad));
ok('EO2-25 面只算不写（不碰 localStorage / Date.now / fetch / DOM）',
    faceSrc.indexOf('localStorage') < 0 && faceSrc.indexOf('Date.now') < 0
    && faceSrc.indexOf('fetch(') < 0 && faceSrc.indexOf('document.') < 0 && faceSrc.indexOf('sessionStorage') < 0);
ok('EO2-26 语言闭集与解析规则来自内核（不另立数组、不复制判断）',
    faceSrc.indexOf("from '../../config/i18n.js'") >= 0
    && faceSrc.indexOf('createI18n') >= 0
    && faceSrc.indexOf("['auto', 'zh-CN', 'en-US']") < 0);

console.log('—— G 组：接线（能否在设置页里摸到）——');
const mainSrc = read(MAIN_REL);
const viewSrc = read(VIEW_REL);
ok('EO2-27 设置页引了面与视图（两个 import 都在）',
    mainSrc.indexOf("from './multilingual-face.js'") >= 0
    && mainSrc.indexOf("from './settings-views/language.js'") >= 0);
const callAt = mainSrc.indexOf('${this.renderLanguageSection()}');
const genAt = mainSrc.indexOf('id="tab-general"');
const memAt = mainSrc.indexOf('id="tab-memory"');
ok('EO2-28 语言卡在「常规」页内被渲染（不是建了面没接）',
    callAt > 0 && genAt > 0 && memAt > callAt && callAt > genAt, 'call=' + callAt + ' general=' + genAt + ' memory=' + memAt);
ok('EO2-29 卡内五个动作与 App 五个口逐个对齐',
    ['switch', 'drop', 'save', 'export', 'judge'].every((act) => viewSrc.indexOf('data-ml-act="' + act + '"') >= 0 || viewSrc.indexOf("'" + act + "'") >= 0)
    && ['mlSwitchLanguage', 'mlDropOverride', 'mlSaveOverride', 'mlExportState', 'mlJudgeImport'].every((m) => mainSrc.indexOf(m + '(') >= 0));
ok('EO2-30 绑定时机在既有绑定链上（bindA11y 之后，bindNotifyTier 之前）',
    mainSrc.indexOf('this.bindLanguageEvents(settingsRoot);') > mainSrc.indexOf('this.bindA11yTriadEvents(settingsRoot);')
    && mainSrc.indexOf('this.bindLanguageEvents(settingsRoot);') < mainSrc.indexOf('this.bindNotifyTierEvents(settingsRoot);'));
ok('EO2-31 落盘键只有一个，且写的是带版本标记的文档',
    (mainSrc.split("const ML_STATE_KEY = 'phone-multilingual-state'").length - 1) === 1
    && mainSrc.indexOf('schema: I18N_STATE_SCHEMA') >= 0
    && mainSrc.indexOf('await this.storage.set(ML_STATE_KEY') >= 0);
ok('EO2-32 读盘三态分开说（没存过 / 坏 JSON / 可用）',
    mainSrc.indexOf('盘上还没有语言设置') >= 0
    && mainSrc.indexOf('不是合法 JSON') >= 0
    && mainSrc.indexOf('读不出来') >= 0);
const judgeAt = mainSrc.indexOf('mlJudgeImport() {');
const judgeBlock = judgeAt > 0 ? mainSrc.slice(judgeAt, mainSrc.indexOf('    /**', judgeAt)) : '';
ok('EO2-33 导入只判不写（体内没有写盘调用）',
    judgeBlock.length > 0 && judgeBlock.indexOf('_mlWriteState') < 0 && judgeBlock.indexOf('storage.set') < 0);
ok('EO2-34 语言包走 i18n 静态资源（不在代码里抄第二份译文）',
    mainSrc.indexOf("new URL('../../i18n/' + locale + '.json', import.meta.url)") >= 0
    && mainSrc.indexOf("'app.wechat.empty': '还没有对话'") < 0);

console.log(pass + ' 通过, ' + fail + ' 失败');
process.exit(fail > 0 ? 1 : 0);
