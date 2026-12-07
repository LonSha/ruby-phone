/* ========================================================
 * tests/apps-accessdesk-audit-face.test.mjs — [R27-O9] 读数有没有 / 动作留没留痕
 * --------------------------------------------------------
 * 这一组钉四件事，每件都是「没数被写成零」的变体：
 *   ① counts 缺席 → 页面不许说「成功 0 / 失败 0」，四格必须是 null 而不是 0。
 *   ② focusRing 的 'unknown' 是机器码 → 不许原样上屏；并且「没取到」与「没有焦点环」不许混。
 *   ③ 自检问题只印 3 项 → 必须报「另有 N 项」。
 *   ④ 动作留痕：空态不自证「什么都没发生」；追加不改原数组；换会话清空。
 * ======================================================== */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FACE_PATH = path.join(ROOT, 'apps/accessdesk/audit-face.js');
const VIEW_PATH = path.join(ROOT, 'apps/accessdesk/accessdesk-view.js');
const read = (p) => fs.readFileSync(p, 'utf8');
const BANS = ['Date.now', 'new Date', 'Math.random', 'document', 'window', 'localStorage', 'sessionStorage', 'setTimeout', 'setInterval', 'fetch'];
const stripForPurity = (src) => src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1 ')
    .replace(/'(?:\\.|[^'\\\n])*'/g, "''")
    .replace(/"(?:\\.|[^"\\\n])*"/g, '""')
    .replace(/`(?:\\.|[^`\\])*`/g, '``');

let A;
let C;
test('audit-P0. 载入纯面与内核', async () => {
    A = await import('../apps/accessdesk/audit-face.js');
    C = await import('../apps/accessdesk/accessdesk-core.js');
    for (const k of ['countsOf', 'countsText', 'focusRingOf', 'problemsOf', 'journalEntryOf', 'journalAdd', 'journalOf', 'journalLineOf', 'JOURNAL_MAX']) {
        assert.ok(A[k] !== undefined, '缺导出：' + k);
    }
    assert.equal(A.JOURNAL_MAX, 20);
});

test('audit-P1. 纯面零时间零随机零宿主（留痕不许靠时间戳）', () => {
    const pure = stripForPurity(read(FACE_PATH));
    const hits = BANS.filter((b) => pure.includes(b));
    assert.deepEqual(hits, [], '纯面里出现被禁符号：' + hits.join(', '));
});

test('① counts 缺席 → 四格必须是 null，不许兜成 0', () => {
    const none = A.countsOf(null, null);
    assert.equal(none.state, 'absent');
    assert.equal(none.ok, null, 'host 缺席时 ok 不许是 0');
    assert.equal(none.fail, null);
    assert.equal(none.unknown, null);
    assert.equal(none.empty, null);
    const hostNoCounts = A.countsOf({ level: 'standard' }, null);
    assert.equal(hostNoCounts.state, 'absent', 'host 在但 counts 缺席，仍是「没取到」');
    const txt = A.countsText(none);
    /* 文案里会**引用**「成功 0 / 失败 0」来否定它（「这不是……」），所以不能按包含判，
     *   只能按「开头是不是一句读数」判。 */
    assert.ok(!/^成功/.test(txt), '没取到时不许以读数句式开头：' + txt);
    assert.ok(/还没取到/.test(txt));
    assert.ok(/不是「成功 0/.test(txt), '要说清为什么不是 0：' + txt);
    /* 布尔 true 也算宿主在（内核传的就是 !!host）——「读数永远取不到」那个坑钉在这里。 */
    assert.equal(A.countsOf(true, { ok: 1, fail: 0, unknown: 0, empty: 0 }).state, 'present');
    assert.equal(A.countsOf('', { ok: 1, fail: 0, unknown: 0, empty: 0 }).state, 'absent', '空串宿主算缺席');
});

test('② 四格齐 → present；缺一格 → partial（缺的不当 0 算）', () => {
    const full = A.countsOf({}, { ok: 3, fail: 1, unknown: 0, empty: 2 });
    assert.equal(full.state, 'present');
    assert.equal(full.ok, 3);
    assert.ok(/成功 3 \/ 失败 1 \/ 未知 0 \/ 空 2/.test(A.countsText(full)));
    const half = A.countsOf({}, { ok: 3, fail: 1 });
    assert.equal(half.state, 'partial');
    assert.equal(half.unknown, null, '缺的那格必须保持 null');
    assert.ok(!/未知 0/.test(A.countsText(half)), 'partial 不许把缺格印成 0');
});

test('③ focusRing 的 unknown 是机器码：不许原样上屏，也不许冒充「没有焦点环」', () => {
    const u = A.focusRingOf('unknown');
    assert.equal(u.ok, false);
    assert.equal(u.code, 'unknown');
    assert.ok(!/^unknown$/.test(u.text), '文本不许就是机器码：' + u.text);
    assert.ok(!/没有焦点环$/.test(u.text), 'unknown 不许翻成「没有焦点环」：' + u.text);
    assert.ok(/不是「没有焦点环」/.test(u.text));
    assert.equal(A.focusRingOf('').ok, false, '空串同样是没取到');
    const bad = A.focusRingOf('sideways');
    assert.equal(bad.ok, false);
    assert.ok(/认不出/.test(bad.text));
});

test('④ focusRing 三个已知值各有中文名', () => {
    const want = { always: /常显/, auto: /跟随/, none: /没有焦点环/ };
    for (const k of Object.keys(want)) {
        const r = A.focusRingOf(k);
        assert.equal(r.ok, true, k + ' 应认得');
        assert.ok(want[k].test(r.text), k + ' 文案不对：' + r.text);
    }
});

test('⑤ 自检问题：共 N / 显示 3 / 另有 N-3', () => {
    const p = A.problemsOf({ states: 4, levels: 3, bands: 3, problems: ['a', 'b', 'c', 'd', 'e'] }, 3);
    assert.equal(p.total, 5);
    assert.deepEqual(p.shown, ['a', 'b', 'c']);
    assert.equal(p.hidden, 2, '另有几条必须数得出来');
    assert.equal(p.bad, true);
    assert.equal(p.ran, true);
    const clean = A.problemsOf({ states: 4, problems: [] }, 3);
    assert.equal(clean.bad, false);
    assert.equal(clean.hidden, 0);
});

test('⑥ 自检没跑过 → ran=false（不是「通过」）', () => {
    const p = A.problemsOf(null, 3);
    assert.equal(p.bad, false);
    assert.equal(p.ran, false, '没跑过不许报通过');
    assert.equal(p.total, 0);
});

test('⑦ 留痕条目：只有 ok === true 才算成（真值不算）', () => {
    const e = A.journalEntryOf('level', 'enhanced', { ok: 'yes', note: 'x' }, 3);
    assert.equal(e.ok, false, '真值不许当成功');
    assert.equal(e.seq, 3);
    assert.equal(e.action, 'level');
    assert.equal(e.value, 'enhanced');
    assert.equal(A.journalEntryOf('theme', '', { ok: true, note: '' }, 1).ok, true);
});

test('⑧ journalAdd 返回新数组、不动原数组、截断并报 dropped', () => {
    const orig = [{ seq: 1 }];
    const r = A.journalAdd(orig, { seq: 2 }, 2);
    assert.deepEqual(orig, [{ seq: 1 }], '原数组不许被改');
    assert.deepEqual(r.rows.map((x) => x.seq), [2, 1], '最近的排前面');
    assert.equal(r.dropped, 0);
    const many = A.journalAdd([{ seq: 2 }, { seq: 1 }], { seq: 3 }, 2);
    assert.deepEqual(many.rows.map((x) => x.seq), [3, 2]);
    assert.equal(many.dropped, 1, '挤掉的条数要报出来');
    assert.equal(A.journalAdd([], { seq: 1 }, 20).rows.length, 1);
});

test('⑨ 留痕空态不自证「什么都没发生」；有记录时报成/未成', () => {
    const empty = A.journalOf([], 5, 0);
    assert.equal(empty.empty, true);
    assert.ok(/还没点过/.test(empty.text), '空态要说「还没点过」：' + empty.text);
    const rows = [
        { seq: 2, action: 'level', value: 'enhanced', ok: true, note: '' },
        { seq: 1, action: 'theme', value: 'dark', ok: false, note: '写盘失败' },
        { seq: 0, action: 'compact', value: 'on', ok: true, note: '' }
    ];
    const j = A.journalOf(rows, 2, 0);
    assert.equal(j.rows.length, 2);
    assert.equal(j.hidden, 1);
    assert.equal(j.ok, 1);
    assert.equal(j.fail, 1);
    assert.ok(/成 1 \/ 未成 1/.test(j.text));
    assert.ok(/另有 1 条更早的没列出/.test(j.text), '截断必须说出来：' + j.text);
});

test('⑩ journalLineOf 一句话读得出「点了什么·带什么值·成了没成」', () => {
    const l = A.journalLineOf({ ok: true, action: 'level', value: 'large', note: '' });
    assert.ok(/^成 · level = large/.test(l), l);
    const b = A.journalLineOf({ ok: false, action: 'theme', value: 'dark', note: '写盘失败' });
    assert.ok(/^未成 · theme = dark · 写盘失败/.test(b), b);
});

test('⑪ 内核接线：五格齐全，且既有字段一个字不动（不许清算旧判据）', () => {
    const vm = C.buildAccessdeskVm({ host: null, selfCheck: A.problemsOf({}, 3) });
    assert.equal(vm.hostPresent, false);
    assert.equal(vm.countsOut.state, 'absent');
    assert.equal(vm.focusRingOut.ok, false);
    assert.deepEqual(vm.counts, { ok: 0, fail: 0, unknown: 0, empty: 0 }, '旧 counts 必须保留原样');
    assert.equal(vm.focusRing, 'unknown', '旧 focusRing 必须保留原样（既有判据钉着）');
    assert.equal(vm.journal.empty, true);
    assert.equal(vm.problems.total, 0);
    const vm2 = C.buildAccessdeskVm({
        host: { counts: { ok: 2, fail: 0, unknown: 1, empty: 0 }, focusRing: 'always' },
        journal: [{ seq: 1, action: 'level', value: 'large', ok: true, note: '' }]
    });
    assert.equal(vm2.hostPresent, true);
    assert.equal(vm2.countsOut.state, 'present');
    assert.equal(vm2.focusRingOut.ok, true);
    assert.equal(vm2.journal.total, 1);
});

test('⑫ 视图挂载：读数走 countsText、焦点环走 focusRingOut、留痕块在闪现行之前', () => {
    const v = read(VIEW_PATH);
    assert.ok(/import \{ countsText, journalLineOf \}/.test(v), '读数必须走纯面，不许视图自己拼数字');
    assert.ok(/data-axd-counts/.test(v));
    assert.ok(/data-axd-ring/.test(v));
    assert.ok(/data-axd-self-total/.test(v));
    assert.ok(/data-axd-journal/.test(v));
    assert.ok(v.indexOf('h += this._journal(vm);') >= 0, '留痕块必须挂进 _html');
    assert.ok(v.indexOf('h += this._journal(vm);') < v.indexOf('if (vm.flash)'), '留痕在闪现行之前');
    assert.ok(!/const c = vm\.counts/.test(v), '已废弃的 counts 局部变量必须删掉');
    assert.ok(!/const probs\b/.test(v), '已废弃的 probs 局部变量必须删掉');
});

test('⑭ 保存钮必须真落盘（同形按钮里只有它带 data-ax-save）', () => {
    const v = read(VIEW_PATH);
    /* 探针首跑抓到：保存钮与档位钮同带 data-ax-act="level"，绑定一律走 preview，
     *   于是「按当前档保存」点了等于取消预览 —— 永远不写 storage。 */
    assert.ok(/data-ax-save="1"/.test(v), '保存钮必须带 data-ax-save 标记');
    assert.equal((v.match(/data-ax-save=/g) || []).length, 1, '只有保存钮带这个标记');
    assert.ok(/if \(b\.getAttribute\('data-ax-save'\) === '1'\) return self\.app\.setLevel\(val\);/.test(v), '保存钮必须走 setLevel');
    const a = read(path.join(ROOT, 'apps/accessdesk/accessdesk-app.js'));
    assert.ok(/if \(name === 'level' && r && r\.ok === true\) this\._previewLevel = '';/.test(a), '落盘成功后必须清掉预览态');
});

test('⑮ 只读：留痕不落盘、不碰 DOM', () => {
    const code = read(FACE_PATH);
    assert.ok(!/storage\s*\./.test(code), '纯面不许读 storage');
    assert.ok(!/localStorage|sessionStorage/.test(code), '留痕不许落盘');
    assert.ok(!/window\.|document\./.test(code), '纯函数面不碰 DOM');
});