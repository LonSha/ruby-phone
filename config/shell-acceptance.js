/* ============================================================
 * config/shell-acceptance.js — 外壳验收表（P3-18）
 * ------------------------------------------------------------
 * 【为什么需要这份表】
 *   P3 这十八项是**一个人一项一项修出来的**，每项都有自己的判据模块与测试文件。
 *   问题在于「外壳现在到底达标没有」没有一个地方能一次回答：
 *   想知道答案，得顺着十几份测试文件自己拼结论，而且拼出来的东西下次没法复算。
 *   本模块把每张脸收成一行：**脸名 / 判据出处 / 当前读数**，
 *   读数由「拿固定输入跑一次判据」得出（不是人工勾选，也不是读测试文件里的字）。
 *   于是 `node scripts/shell-acceptance.mjs --check` 每次都能重算一遍并与台账对账 ——
 *   判断哪一项退化，不用重读历史。
 *
 * 【口径写死（免得这张表变成「自己说自己达标」）】
 *   · 每张脸的探针用**固定输入**（写在本文件里，不给外部注入），
 *     读数只有两种：`ok` / `bad:<原因>`。没有「跳过」「部分通过」这类灰档；
 *   · 探针只调**判据本身**（config 里的纯函数），不读测试结果、不读 commit message；
 *   · 每张脸还要在 `evidence` 里点名它的测试文件 —— 表是索引，不是证据本身；
 *     证据仍在各测试里，`--check` 掉红时去跑那一份。
 * ============================================================ */
import { badgeText } from './app-badge.js';
import { pagePlan } from './home-pager.js';
import { createTheme, contrastAudit } from './theme-tokens.js';
import { fontFitPlan } from './font-fit.js';
import { decideBack, backSemanticsAudit } from './back-semantics.js';
import { judgeBoot } from './boot-budget.js';
import { floatingEntryLifecycle } from './floating-entry-lifecycle.js';
import { batteryPerfPanel } from './battery-perf-panel.js';

/** 探针统一出口：抛错也只是一个读数（不许把异常当通过）。 */
function probeOf(fn) {
    try {
        const ok = fn() === true;
        return ok ? 'ok' : 'bad:probe-false';
    } catch (e) {
        return 'bad:threw(' + String((e && e.message) || e).slice(0, 60) + ')';
    }
}

/**
 * 外壳的八张脸（P3 落地面）。`probe` 是固定输入的判定，
 * `evidence` 是该项的测试文件（表只做索引，证据在那边）。
 */
export const SHELL_FACES = Object.freeze([
    {
        face: 'badge', title: '图标角标（未读与 0 分得开、超 99 收敛）',
        evidence: 'tests/app-badge.test.mjs',
        probe: () => {
            const text = badgeText(150);
            const zero = badgeText(0);
            return text === '99+' && zero === '';
        }
    },
    {
        face: 'pager', title: '主屏分页（空桌面 0 页，不是 1 页空白）',
        evidence: 'tests/home-pager.test.mjs',
        probe: () => {
            const plan = pagePlan([], 20);
            return Array.isArray(plan.pages) && plan.pages.length === 0;
        }
    },
    {
        face: 'theme', title: '主题令牌与双模（语义令牌对比度真算过）',
        evidence: 'tests/theme-tokens-apply.test.mjs',
        probe: () => {
            const dark = contrastAudit(createTheme({ mode: 'dark' }));
            const light = contrastAudit(createTheme({ mode: 'light' }));
            return dark.ok === true && light.ok === true && dark.rows.length > 0;
        }
    },
    {
        face: 'font', title: '字体缩放一致（大字档少一列，不挤断标签）',
        evidence: 'tests/font-fit.test.mjs',
        probe: () => {
            const normal = fontFitPlan({ width: 320, height: 700, percent: 100 });
            const large = fontFitPlan({ width: 320, height: 700, percent: 130 });
            return typeof normal.columns === 'number' && large.columns < normal.columns;
        }
    },
    {
        face: 'back', title: '手势返回一致（closer → view → app 一套语义）',
        evidence: 'tests/back-semantics.test.mjs',
        probe: () => {
            const a = decideBack({ closers: 2, viewDepth: 3 });
            const b = decideBack({ closers: 0, viewDepth: 3 });
            const c = decideBack({ closers: 0, viewDepth: 0 });
            const audit = backSemanticsAudit([{ appId: 'x', swipeBack: true }]);
            return a.step === 'closer' && b.step === 'view' && c.step === 'app' && audit.ok === true;
        }
    },
    {
        face: 'boot', title: '启动预算（真实段名进预算、首屏与模块数进读数）',
        evidence: 'tests/boot-budget-stage-map.test.mjs',
        probe: () => {
            /* 用真实段名（core-modules）喂一份超线读数：预算能判出来才算接上了，
             *   修前这张表在真机上永远「不超」（预算键与段名两套名字）。 */
            const j = judgeBoot({
                clock: 'ok', totalMs: 200,
                segments: [{ name: 'core-modules', ms: 200, state: 'measured' }],
                modules: { loads: 1, unique: 1 }
            });
            return j.verdict === 'over' && j.exceeded.some((x) => x.stage === 'shell');
        }
    },
    {
        face: 'floating', title: '悬浮入口可关（关掉后不残留监听）',
        evidence: 'tests/floating-entry-lifecycle.test.mjs',
        probe: () => {
            /* [R28-O6 · 拆除桌面宠物] 残留项从五项收到三项（按钮 / resize 监听 / 自愈轮询）：
             *   petPresent 与 docVisBound 只为宠物而存在，宠物整体拆除后它们
             *   永远是 false —— 探针里继续传它们，等于用「恒假项」冒充「已收干净」。 */
            const on = floatingEntryLifecycle({
                enabled: true, buttonPresent: true,
                resizeBound: true, pollBound: true
            });
            const off = floatingEntryLifecycle({
                enabled: false, buttonPresent: false,
                resizeBound: false, pollBound: false
            });
            const dirty = floatingEntryLifecycle({
                enabled: false, buttonPresent: true,
                resizeBound: false, pollBound: false
            });
            return on.mounted === true && off.ok === true && dirty.ok === false;
        }
    },
    {
        face: 'batteryPerf', title: '电池与性能面板（真读数；读不到会说原因）',
        evidence: 'tests/battery-perf-panel.test.mjs',
        probe: () => {
            const good = batteryPerfPanel({
                battery: { ok: true, why: '', battery: { level: 50, charging: false } },
                perf: { probed: true, supported: true, armed: true, count: 0, limit: 60 }
            });
            const missing = batteryPerfPanel({});
            return good.readable === 2 && missing.missing.length === 0
                && missing.rows.every((r) => r.why.length > 0);
        }
    }
]);

/**
 * 现算整张验收表。
 * @returns {{kind:string, rows:Array<{face,title,reading,evidence}>, ok:boolean, bad:string[], line:string, writesNothing:boolean}}
 */
export function shellAcceptanceTable() {
    const rows = SHELL_FACES.map((f) => ({
        face: f.face,
        title: f.title,
        evidence: f.evidence,
        reading: probeOf(f.probe)
    }));
    const bad = rows.filter((r) => r.reading !== 'ok').map((r) => r.face + '=' + r.reading);
    const ok = bad.length === 0;
    return {
        kind: 'shell-acceptance',
        rows: rows,
        ok: ok,
        bad: bad,
        line: '外壳验收：' + rows.length + ' 张脸 / ' + (rows.length - bad.length) + ' 张达标'
            + (bad.length ? ' · 不达标：' + bad.join('、') : ''),
        writesNothing: true
    };
}

/** 一行读数（日志 / 脚本共用）。 */
export function shellAcceptanceLine(table) {
    const t = (table && typeof table === 'object') ? table : null;
    if (!t) return '外壳验收：无读数';
    return String(t.line || '外壳验收：无读数');
}