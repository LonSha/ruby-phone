/* P4-1「记忆 App 接插件档案」：插件记住的六类档案，手机上要看得见。
 *
 * 修前实测（真仓取证）：
 *   · 插件（lonsha-memory-plugin）已有 dossier-v1：六类 80 列（人物/地点/势力/物品/事件/编年），
 *     每类带列名与行内说明，落在插件自己的 state（`{specVersion, rows:{character:{...}}}`）；
 *   · 手机侧 apps/memory/* 全仓 grep 不到任何 dossier 消费点 ——
 *     打开「记忆」只有记忆条数与检索，**插件记的人物/地点/势力一条都看不到**；
 *   · 桥（LonShaBridge）有回填/召回/HUD 四条通道，但没有一条能收档案。
 *
 * 本测试钉五件事：投影不改口径（行数/列值原样）/ 缺类不冒充 0 /
 * 旧规格不假装满档 / 坏形状与「没收到」不同形 / 三处接线真的在（桥-控制器-视图）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    dossierMirror, dossierMirrorLine,
    DOSSIER_MIRROR_KINDS, DOSSIER_MIRROR_SPEC_VERSION, DOSSIER_MIRROR_LIMITS
} from '../config/dossier-mirror.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/** 造一份插件 state 形状的档案（六类齐、每类给若干行）。 */
function pluginState(opts) {
    const o = opts || {};
    const state = {
        schema: 'lonsha_dossier_v1',
        specVersion: o.specVersion === undefined ? DOSSIER_MIRROR_SPEC_VERSION : o.specVersion,
        rows: {
            character: {
                a: { id: 'a', fields: { name: '阿绣', appearance: '月白长裙', goal: '找回母亲的绣谱' } },
                b: { id: 'b', fields: { name: '沈砚', occupation: '账房先生' } }
            },
            location: { l1: { id: 'l1', fields: { name: '绣坊', danger: '夜里有人蹲守' } } },
            faction: { f1: { id: 'f1', fields: { name: '漕帮', reputation: '认钱不认人' } } },
            item: { i1: { id: 'i1', fields: { name: '断齿木梳', value: '母亲遗物' } } },
            event: { e1: { id: 'e1', fields: { name: '灯会失火', cost: '绣坊烧了半间' } } },
            chronicle: { c1: { id: 'c1', fields: { name: '第一年·春', mainline: '入绣坊' } } }
        }
    };
    if (o.dropKind) delete state.rows[o.dropKind];
    return state;
}

test('A1 没收到档案：present=false + why=no-payload，且不冒充「六类 0 个」', () => {
    const m = dossierMirror(null);
    assert.equal(m.present, false);
    assert.equal(m.ok, false);
    assert.equal(m.why, 'no-payload');
    /* 关键：kinds 为空数组，而不是「六类各 0 行」——后者会让视图画出六张空卡，
     *   把「插件没接上」显示成「插件什么都没记」。 */
    assert.deepEqual(m.kinds, []);
    assert.equal(m.totalRows, 0);
    assert.ok(m.note.includes('还没把档案推过来'), m.note);
});

test('A2 插件 state 形状：六类计数与行数原样，不重算、不补类', () => {
    const m = dossierMirror(pluginState());
    assert.equal(m.present, true);
    assert.equal(m.ok, true);
    assert.equal(m.specVersion, DOSSIER_MIRROR_SPEC_VERSION);
    assert.equal(m.staleSpec, false);
    assert.equal(m.kinds.length, DOSSIER_MIRROR_KINDS.length);
    assert.deepEqual(m.kinds.map((k) => k.key), DOSSIER_MIRROR_KINDS.map((k) => k.key));
    const char = m.kinds[0];
    assert.equal(char.key, 'character');
    assert.equal(char.count, 2, '人物两行就是两行');
    assert.equal(char.missing, false);
    /* 总数 = 各类行数之和（2+1+1+1+1+1 = 7），不是「显示了几行」。 */
    assert.equal(m.totalRows, 7);
    assert.equal(m.shownRows, 7, '每类都不超过显示上限时，显示数=总行数');
    assert.ok(m.note.includes('共 7 行'), m.note);
});

test('A3 缺类：missing=true 且具名列出，不把「没这一类」写成「这一类 0 个」', () => {
    const m = dossierMirror(pluginState({ dropKind: 'faction' }));
    const faction = m.kinds.find((k) => k.key === 'faction');
    assert.equal(faction.missing, true);
    assert.equal(faction.count, 0);
    assert.deepEqual(faction.rows, []);
    assert.deepEqual(m.missingKinds, ['势力']);
    assert.ok(m.note.includes('势力'), m.note);
    assert.ok(m.note.includes('不是记了 0 个'), '缺类必须说清是没记，不是 0：' + m.note);
    /* 其他类不受连坐。 */
    assert.equal(m.kinds.find((k) => k.key === 'character').missing, false);
});

test('A4 旧规格：staleSpec=true 并说清「老档少列」，不假装满档', () => {
    const m = dossierMirror(pluginState({ specVersion: 1 }));
    assert.equal(m.present, true);
    assert.equal(m.specVersion, 1);
    assert.equal(m.staleSpec, true);
    assert.ok(m.note.includes('旧规格'), m.note);
    assert.ok(m.note.includes('v1'), m.note);
    assert.ok(dossierMirrorLine(m).includes('旧规格'), '一行读数也要带旧规格：' + dossierMirrorLine(m));
});

test('A5 行投影：跳过空列、按上限截断、每行只给前 N 列（列名保留）', () => {
    const long = '甲'.repeat(200);
    const state = {
        specVersion: 2,
        rows: {
            character: {
                a: { id: 'a', fields: { name: '阿绣', appearance: long, goal: '', habit: '捻线时咬唇', body: '左手有烫疤', home: '绣坊后院' } }
            }
        }
    };
    const m = dossierMirror(state);
    const row = m.kinds.find((k) => k.key === 'character').rows[0];
    assert.equal(row.id, '阿绣');
    /* 空值列不出现（不补「—」占位）。 */
    assert.equal(row.cells.some((c) => c.col === 'goal'), false);
    /* 每行上限 cellsPerRow（默认 4），列名原样保留。 */
    assert.equal(row.cells.length, DOSSIER_MIRROR_LIMITS.cellsPerRow);
    assert.deepEqual(row.cells.map((c) => c.col), ['appearance', 'habit', 'body', 'home']);
    /* 超长按上限截断并加省略号，且标 truncated。 */
    const app = row.cells[0];
    assert.equal(app.truncated, true);
    assert.equal(app.value.length, DOSSIER_MIRROR_LIMITS.cellChars + 1, '截断后长度 = 上限 + 省略号');
    assert.ok(app.value.endsWith('…'));
    /* 上限只影响显示，不影响计数。 */
    assert.equal(m.kinds.find((k) => k.key === 'character').count, 1);
});

test('A6 坏形状与「没收到」不同形：bad-payload 具名，不静默降级成空档', () => {
    const bads = [
        '不是 json{',
        [1, 2, 3],
        42,
        { specVersion: 2, rows: {} },
        { specVersion: 2, characters: 'not-an-array' }
    ];
    for (const bad of bads) {
        const m = dossierMirror(bad);
        assert.equal(m.present, false, '坏形状不该被当成有档：' + JSON.stringify(bad));
        assert.equal(m.why, 'bad-payload', '坏形状要具名 bad-payload：' + JSON.stringify(bad));
        assert.notEqual(dossierMirrorLine(m), dossierMirrorLine(dossierMirror(null)),
            '坏档与没收到必须说得不一样：' + JSON.stringify(bad));
    }
    /* 合法 JSON 串也收（插件可能走字符串通道）。 */
    const ok = dossierMirror(JSON.stringify(pluginState()));
    assert.equal(ok.present, true);
    assert.equal(ok.totalRows, 7);
});

test('A7 一行读数：六类具名、总数带上，旧档另加尾注', () => {
    const line = dossierMirrorLine(dossierMirror(pluginState()));
    assert.ok(line.includes('人物 2'), line);
    assert.ok(line.includes('地点 1'), line);
    assert.ok(line.includes('共 7 行'), line);
    assert.equal(line.includes('旧规格'), false);
    assert.equal(dossierMirrorLine(null), '插件档案：读数缺失');
});

test('A8 三处接线真的在：桥收/桥取 → 控制器取数 → 视图分页与渲染', () => {
    const bridge = read('apps/memory/lonsha-bridge.js');
    assert.ok(bridge.includes("import { dossierMirror } from '../../config/dossier-mirror.js';"), '桥要消费投影（口径唯一）');
    assert.ok(/ingestDossier\(payload\)\s*\{/.test(bridge), '桥要有收档入口');
    assert.ok(/getDossierRead\(\)\s*\{/.test(bridge), '桥要有取档读数');
    assert.ok(bridge.includes("'lonsha_dossier_v1'"), '档案原文要单独落盘（与桥配置分开）');
    assert.ok(bridge.includes('dossierMirror(payload)') && bridge.includes('dossierMirror(raw)'),
        '收与取都走同一件投影，不各判一份');

    const app = read('apps/memory/memory-app.js');
    assert.ok(app.includes("import { dossierMirror } from '../../config/dossier-mirror.js';"), '控制器要消费投影');
    assert.ok(/dossierRead\(\)\s*\{/.test(app), '控制器要有 dossierRead()');
    assert.ok(app.includes('getDossierRead'), '控制器取数要经过桥，不自己摸 storage');

    const view = read('apps/memory/memory-view.js');
    assert.ok(view.includes("import { dossierMirrorLine } from '../../config/dossier-mirror.js';"), '视图文案要出自契约件');
    assert.ok(view.includes("{ id: 'dossier', label: '档案'"), '分页条要有「档案」页');
    assert.ok(/else if \(this\._tab === 'dossier'\) body = this\._dossierHtml\(pkg\);/.test(view), '分页要接上渲染');
    assert.ok(/_dossierHtml\(pkg\)\s*\{/.test(view), '渲染方法要在');
    assert.ok(view.includes('pkg.dossier = this.app.dossierRead()'), '读数要现取（不缓存）');
    /* 空档与坏档在视图里也必须不同形（处置相反：等上游 / 修插件）。 */
    assert.ok(view.includes('插件推来的档案形状不对'), '坏档要有专门文案');
    assert.ok(view.includes('插件还没把档案推过来'), '空档要有专门文案');
});
