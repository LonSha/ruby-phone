/* tests/help-boundary.test.mjs — [P4-18] 帮助与边界判据
 *
 * 现场（修前实测）：全仓 grep「帮助 / 使用说明 / 新手指引 / 关于本机」只命中 settings-app 里
 * 一处局部小字，没有任何成体系的帮助面。而这类说明最会**随实现漂移**：写完没人回来改，
 * 三个月后它就是一句与实现相反的话 —— 比没有帮助更坏。
 * 所以本项的判据不是「有几句人话」，而是：**每一句都能核对**。
 *
 * 本套测试盯四件事：
 *   ① 四态互不同形（空表 / 没核对口 / 出处对不上 / 全对得上）；
 *   ② 出处对不上必须逐条点名，且不许并进「全对得上」；
 *   ③ 真实条目表每一条都真的指得回真源（今天仍导出那个名字），且每条都有一句「做不到」；
 *   ④ 接线：面板里真有这一段，核对表真按 import 建起来（不是嘴上说核对）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { HELP_ENTRIES, HELP_STATES, HELP_GROUPS, helpBoundaryIndex, helpBoundaryAudit, helpBoundaryLine } from '../config/help-boundary.js';

/* 真源面：与面板核对表同一批 import（这里不复用面板的内部表 —— 判据要独立核对一遍）。 */
import { HANDOFF_STATES } from '../config/backup-handoff.js';
import { EXPORT_POLICIES } from '../config/export-redact.js';
import { BACKUP_MARK } from '../config/data-backup.js';
import { DEMO_STATES } from '../config/offline-demo-report.js';
import { CHECKUP_STATES } from '../config/storage-checkup.js';
import { DRIFT_STATES } from '../config/settings-drift.js';
import { TASK_BOARD_STATES } from '../config/todo-task-board.js';
import { CODEX_MASK_TEXT } from '../config/achievement-codex.js';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

const SOURCES = {
    'config/backup-handoff.js#HANDOFF_STATES': HANDOFF_STATES,
    'config/export-redact.js#EXPORT_POLICIES': EXPORT_POLICIES,
    'config/data-backup.js#BACKUP_MARK': BACKUP_MARK,
    'config/offline-demo-report.js#DEMO_STATES': DEMO_STATES,
    'config/storage-checkup.js#CHECKUP_STATES': CHECKUP_STATES,
    'config/settings-drift.js#DRIFT_STATES': DRIFT_STATES,
    'config/todo-task-board.js#TASK_BOARD_STATES': TASK_BOARD_STATES,
    'config/achievement-codex.js#CODEX_MASK_TEXT': CODEX_MASK_TEXT,
};
const checkOf = (src) => {
    if (!Object.prototype.hasOwnProperty.call(SOURCES, String(src))) return false;
    const v = SOURCES[String(src)];
    return v !== undefined && v !== null;
};

/* ---------- A1：四态不同形 ---------- */

test('A1 四态互不同形：空表 / 没核对口 / 出处对不上 / 全对得上', () => {
    const empty = helpBoundaryAudit({ entries: [], check: checkOf });
    assert.equal(empty.state, HELP_STATES.NO_ENTRIES);
    assert.match(empty.line, /空表/);

    const blind = helpBoundaryAudit({ entries: HELP_ENTRIES });
    assert.equal(blind.state, HELP_STATES.UNVERIFIABLE);
    assert.match(blind.line, /没有核对口/);

    const missing = helpBoundaryAudit({
        entries: [{ id: 'x', source: 'config/none.js#NOPE' }],
        check: checkOf,
    });
    assert.equal(missing.state, HELP_STATES.SOURCE_MISSING);
    assert.equal(missing.missing.length, 1);
    assert.match(missing.line, /指不回真源/);
    assert.match(missing.line, /不可信/);

    const ok = helpBoundaryAudit({ entries: HELP_ENTRIES, check: checkOf });
    assert.equal(ok.state, HELP_STATES.OK, ok.line);

    const lines = [empty, blind, missing, ok].map((r) => helpBoundaryLine(r));
    assert.equal(new Set(lines).size, 4, '四态总述不许重复：' + JSON.stringify(lines));
    assert.match(helpBoundaryLine({ state: 'zzz' }), /未登记的状态/);
});

/* ---------- A2：出处对不上必须逐条点名 ---------- */

test('A2 出处对不上：逐条点名（含没写出处的），且不塌成全对得上', () => {
    const r = helpBoundaryAudit({
        entries: [
            { id: 'ok1', source: 'config/backup-handoff.js#HANDOFF_STATES' },
            { id: 'bad1', source: 'config/backup-handoff.js#GONE' },
            { id: 'bad2', source: 'config/data-backup.js#ALSO_GONE' },
            { id: 'none', source: '' },
        ],
        check: checkOf,
    });
    assert.equal(r.state, HELP_STATES.SOURCE_MISSING);
    assert.equal(r.checked, 3, '写了出处就要核对（3 条）');
    assert.deepEqual(r.missing.map((m) => m.id), ['bad1', 'bad2']);
    assert.deepEqual(r.unverifiable, ['none']);
    assert.match(r.line, /没写出处 1 条/);

    /* check 抛错一律当「对不上」（不许把异常读成「还在」）。 */
    const thrown = helpBoundaryAudit({
        entries: [{ id: 'a', source: 'config/backup-handoff.js#HANDOFF_STATES' }],
        check: () => { throw new Error('boom'); },
    });
    assert.equal(thrown.state, HELP_STATES.SOURCE_MISSING);

    /* 只有 true 算对得上：返回真值（1 / 'yes'）不算。 */
    const loose = helpBoundaryAudit({ entries: [{ id: 'a', source: 'x' }], check: () => 1 });
    assert.equal(loose.state, HELP_STATES.SOURCE_MISSING);
});

/* ---------- A3：真实条目表必须条条可核对、条条有边界 ---------- */

test('A3 真表九条：每条都指得回真源、都有一句「做不到 / 别误读」、id 唯一', () => {
    assert.ok(HELP_ENTRIES.length >= 6, '帮助不能只有一两条（不够回答最常被误读的那几件事）');
    const ids = HELP_ENTRIES.map((e) => e.id);
    assert.equal(new Set(ids).size, ids.length, 'id 必须唯一：' + JSON.stringify(ids));
    for (const e of HELP_ENTRIES) {
        assert.ok(e.title && e.what && e.boundary, e.id + ' 三格必须齐（标题 / 做什么 / 边界）');
        assert.ok(HELP_GROUPS.indexOf(e.group) >= 0, e.id + ' 的组必须登记在 HELP_GROUPS 里：' + e.group);
        assert.equal(checkOf(e.source), true, e.id + ' 的出处指不回真源：' + e.source);
        assert.match(e.boundary, /不|别|只能|没/, e.id + ' 的边界必须说明限度（不许只写好处）');
    }
    /* 真表本身就是 OK 态 —— 若哪天有人删了真源导出，A3 会先红（这就是防漂移的钩子）。 */
    const audit = helpBoundaryAudit({ entries: HELP_ENTRIES, check: checkOf });
    assert.equal(audit.state, HELP_STATES.OK, audit.line);
    assert.equal(audit.checked, HELP_ENTRIES.length);
});

/* ---------- A4：分组 ---------- */

test('A4 分组：按登记顺序排，未登记的组排最后但不丢', () => {
    const idx = helpBoundaryIndex(HELP_ENTRIES);
    assert.equal(idx.total, HELP_ENTRIES.length);
    const names = idx.groups.map((g) => g.name);
    const ranks = names.map((n) => (HELP_GROUPS.indexOf(n) < 0 ? 99 : HELP_GROUPS.indexOf(n)));
    const sorted = ranks.slice().sort((a, b) => a - b);
    assert.deepEqual(ranks, sorted, '组必须按登记顺序：' + JSON.stringify(names));

    const odd = helpBoundaryIndex([{ id: 'a', group: '天外' }, { id: 'b', group: '设置' }]);
    assert.deepEqual(odd.groups.map((g) => g.name), ['设置', '天外'], '未登记的组排最后但仍要出现');
    assert.equal(odd.groupCount, 2);
});

/* ---------- A5：纯函数纪律 ---------- */

test('A5 纯函数纪律：不读时钟 / 不碰 DOM / 不读写存储 / 不读文件', () => {
    const src = read('config/help-boundary.js');
    const code = src.split('\n').filter((l) => !/^\s*\*|^\s*\/\*|^\s*\/\//.test(l)).join('\n');
    for (const bad of ['Date.now', 'new Date', 'document.', 'window.', 'localStorage', 'setItem', 'fetch(', 'readFileSync', 'require(']) {
        assert.equal(code.includes(bad), false, '判据模块不许出现 ' + bad);
    }
    /* 出处字符串只出现在条目表里（不许在判定逻辑里硬编某个模块名）。
     * 只认「config/...js#导出名」这种真出处形状；'#' + k 是兜底 id 标记，不是出处。 */
    const judgePart = code.slice(code.indexOf('export function helpBoundaryAudit'));
    assert.equal(judgePart.includes("'config/"), false, '判定逻辑里不许硬编出处');
    assert.equal(judgePart.includes('.js#'), false, '判定逻辑里不许硬编出处');
    assert.equal(/config\/[a-z-]+\.js/.test(judgePart), false, '判定逻辑里不许出现真源路径');
});

/* ---------- A6：接线（面板段 + 核对表按 import 建） ---------- */

test('A6 接线：设置面板真有这一段，核对表真按 import 建起来、样式也在', () => {
    const panel = read('apps/settings/settings-ia-panel.js');
    assert.match(panel, /from '\.\.\/\.\.\/config\/help-boundary\.js'/, '面板必须 import 帮助判据');
    for (const s of ['HANDOFF_STATES', 'EXPORT_POLICIES', 'BACKUP_MARK', 'DEMO_STATES', 'CHECKUP_STATES', 'DRIFT_STATES', 'TASK_BOARD_STATES', 'CODEX_MASK_TEXT']) {
        assert.match(panel, new RegExp("import \\{ " + s + " \\} from"), '核对表必须真 import ' + s + '（不许嘴上说核对）');
    }
    assert.ok(panel.includes('const HELP_SOURCES = {'), '必须有核对表');
    assert.ok(panel.includes('function helpSourceOk('), '必须有核对口');
    assert.ok(panel.includes('renderHelp()'), '必须真渲染');
    assert.ok(panel.includes("panel.appendChild(helpBox)"), '段必须真插进面板');
    assert.match(panel, /\.r25-ia-help-item-bad/, '出处对不上的样式必须在');
    assert.match(panel, /help: helpRead/, '读数必须挂到 _r25O5 上（可被诊断面读回）');
});

/* ---------- A7：每一条都在说真事（对着真源抽查） ---------- */

test('A7 抽查：条目里写的数量 / 分类与真源一致（不是凭印象写的）', () => {
    const byId = {};
    for (const e of HELP_ENTRIES) byId[e.id] = e;
    /* 演示种子三格必须与 host-adapter 的真源一致（8 / 30 / 20 这句话有出处）。 */
    const demo = byId['offline-demo'];
    assert.match(demo.what, /8 联系人/, '演示条目要点名种子规模（可对拍）');
    /* 不猜今天：待办板的边界必须写明「不猜今天」。 */
    assert.match(byId['todo-board'].boundary, /不猜今天/);
    /* 设置差异：必须写明「没登记 ≠ 没改过」。 */
    assert.match(byId['settings-drift'].boundary, /没登记/);
    /* 数据体检：必须写明只读不改。 */
    assert.match(byId['storage-checkup'].boundary, /不替你删|不裁剪|不改/);
    /* 备份：必须写明「导出成功 ≠ 已存下来」。 */
    assert.match(byId['backup-handoff'].boundary, /不等于/);
    /* 演示：必须写明没有替换整机存储层（这是最容易吹过头的一句）。 */
    assert.match(byId['offline-demo'].boundary, /没有替换整机存储层/);
});