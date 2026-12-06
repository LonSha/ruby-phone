/* tests/backup-handoff.test.mjs — [P4-16] 备份包「可带走文本 / 贴回来」判据
 *
 * 现场（修前实测）：apps/backupdesk 的 export 只把 pack 留在内存里
 * （window.VirtualPhone._backup.pack），视图只读一句 backupPackLine —— 包体一次都没被
 * 序列化过；preview / commit 只认 face.pack，换机 / 换天 / 重装后的包没有入口进来。
 * 而 config/data-backup.js#readBackupPack 明写「本模块不接受文本」，那一处当时不存在。
 *
 * 本套测试盯五件事：
 *   ① 七态互不同形（尤其 truncated 不许并进 ok）；
 *   ② 往返：导出文本贴回来必须能还原同一个包；
 *   ③ 中间被吃一段的文本**仍是合法 JSON**、旧口径还会说 ok —— 交接指纹必须拦住它；
 *   ④ 旧格式裸包只敢说 unwrapped（不许冒充「完整」），异类魔标 / 未来版本走 readBackupPack 拒；
 *   ⑤ 源码级：不读时钟不碰 DOM 不读写存储不发网络，容器格式只此一份，且四件接线真的接了。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { packToText, textToPack, handoffLine, HANDOFF_STATES, HANDOFF_CONTAINER_VERSION, HANDOFF_LIMITS } from '../config/backup-handoff.js';
import { readBackupPack, BACKUP_MARK, buildBackupPack } from '../config/data-backup.js';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

const PACK = () => buildBackupPack({
    hostVersion: 'test-4', at: 111, source: 'local',
    packChatId: 'c1', packBranchKey: 'b1', selection: null,
    entries: [
        { key: 'chat_a', scope: 'chat', chatId: 'c1', branchKey: 'b1', sensitive: 'no', value: { n: 1 } },
        { key: 'chat_b', scope: 'chat', chatId: 'c1', branchKey: 'b1', sensitive: true, value: 'x' },
        { key: 'global_c', scope: 'global', sensitive: 'no', value: [1, 2, 3] },
    ],
});

/* ---------- A1：七态互不同形 ---------- */

test('A1 七态互不同形：没有包 / 空文本 / 非 JSON / 非对象 / 不完整 / 认出来 / 拒收', () => {
    const noPack = packToText(null);
    assert.equal(noPack.state, HANDOFF_STATES.NO_PACK);
    assert.equal(noPack.text, '');

    const empty = textToPack('   ');
    assert.equal(empty.state, HANDOFF_STATES.EMPTY);

    const notJson = textToPack('{"a":1');
    assert.equal(notJson.state, HANDOFF_STATES.NOT_JSON);
    assert.match(notJson.line, /被截断/);

    const notObj = textToPack('[1,2,3]');
    assert.equal(notObj.state, HANDOFF_STATES.NOT_OBJECT);

    const good = packToText(PACK());
    assert.equal(good.state, HANDOFF_STATES.READY);

    const ok = textToPack(good.text);
    assert.equal(ok.state, HANDOFF_STATES.OK);

    const refused = textToPack(JSON.stringify({ mark: 'yuzuki-phone-gpt-presets', schemaVersion: 1, entries: [] }));
    assert.equal(refused.state, HANDOFF_STATES.REFUSED);

    /* 七句话必须互不相同（同形 = 用户分不出「没贴」与「贴坏了」）。 */
    const lines = [noPack, empty, notJson, notObj, good, ok, refused].map((r) => handoffLine(r));
    assert.equal(new Set(lines).size, 7, '七态的总述不许有重复：' + JSON.stringify(lines));
    for (const s of Object.values(HANDOFF_STATES)) {
        assert.equal(handoffLine({ state: s, line: 'x' }), 'x', 'handoffLine 必须认识闭集里的每一个状态：' + s);
    }
});

/* ---------- A2：往返 ---------- */

test('A2 导出文本贴回来能还原同一个包；外层重新排版不影响判定', () => {
    const pack = PACK();
    const out = packToText(pack);
    assert.equal(out.state, HANDOFF_STATES.READY);
    assert.equal(out.entries, 3);
    assert.equal(out.chars, out.text.length, 'chars 必须是这段文本的真实长度');
    assert.equal(out.fingerprint.length, 8);
    assert.match(out.fingerprint, /^[0-9a-f]{8}$/);

    const back = textToPack(out.text);
    assert.equal(back.state, HANDOFF_STATES.OK, back.line);
    assert.equal(back.entries, 3);
    assert.equal(back.fingerprint, out.fingerprint);
    assert.deepEqual(back.pack, pack, '往返必须逐字段相同');

    /* 人把外层 JSON 排成多行（加了空白）之后仍要认得出来：指纹算在包体上，不算在外层空白上。 */
    const pretty = JSON.stringify(JSON.parse(out.text), null, 2);
    const again = textToPack(pretty);
    assert.equal(again.state, HANDOFF_STATES.OK, again.line);
    assert.equal(again.fingerprint, out.fingerprint);
});

/* ---------- A3：中间被吃一段（本模块存在的理由） ---------- */

test('A3 中间被吃掉一条的文本仍是合法 JSON、旧口径还会说 ok —— 交接指纹必须拦住', () => {
    const out = packToText(PACK());
    const tampered = JSON.parse(out.text);
    tampered.pack.entries = tampered.pack.entries.slice(0, 2);
    const text = JSON.stringify(tampered);

    /* 先证明「只靠魔标 + 版本」确实拦不住（这就是加字符数 / 条数 / 指纹的理由）。 */
    assert.equal(readBackupPack(tampered.pack).accepted, true, '旧口径在缺条目的包上仍会放行');

    const r = textToPack(text);
    assert.equal(r.state, HANDOFF_STATES.TRUNCATED, '少了条目必须判不完整：' + r.line);
    assert.match(r.line, /不完整/);
    assert.match(r.line, /别拿它恢复/);
    assert.notEqual(r.state, HANDOFF_STATES.OK);
    assert.equal(r.pack, null, '不完整的文本不许给出可恢复的包');

    /* 单改一个条目内容（条数不变）也要拦：靠指纹，不靠条数。 */
    const mutated = JSON.parse(out.text);
    mutated.pack.entries[0].value = { n: 999 };
    const r2 = textToPack(JSON.stringify(mutated));
    assert.equal(r2.state, HANDOFF_STATES.TRUNCATED, '改过内容必须被指纹抓住：' + r2.line);
});

/* ---------- A4：容器与旧格式 ---------- */

test('A4 旧格式裸包只敢说 unwrapped；异类魔标 / 未来版本一律拒（不自己判，走 readBackupPack）', () => {
    const pack = PACK();
    const bare = textToPack(JSON.stringify(pack));
    assert.equal(bare.state, HANDOFF_STATES.UNWRAPPED, bare.line);
    assert.equal(bare.entries, 3);
    assert.equal(bare.fingerprint, '', '旧格式没有指纹就是没有，不许编一个');
    assert.match(bare.line, /没有交接指纹/);
    assert.match(bare.line, /先预览/);

    const foreign = textToPack(JSON.stringify({ mark: 'yuzuki-phone-nai-presets', schemaVersion: 1, entries: [] }));
    assert.equal(foreign.state, HANDOFF_STATES.REFUSED);
    assert.match(foreign.line, /不是本机的备份包/);

    const future = textToPack(JSON.stringify({ mark: BACKUP_MARK, schemaVersion: 99, entries: [] }));
    assert.equal(future.state, HANDOFF_STATES.REFUSED);
    assert.match(future.line, /比本机新/);

    /* 空包（readBackupPack 判 EMPTY 且不接收）也不许被当成 unwrapped 放过去。 */
    const emptypack = textToPack(JSON.stringify({}));
    assert.equal(emptypack.state, HANDOFF_STATES.REFUSED);
});

/* ---------- A5：导出侧不硬编 ---------- */

test('A5 导出侧：不是对象 / 没有 entries 一律明确拒绝，不编一段空文本出来', () => {
    for (const bad of [null, 42, 'x', [], { mark: BACKUP_MARK }]) {
        const r = packToText(bad);
        assert.equal(r.state, HANDOFF_STATES.NO_PACK, '这类输入不许产出可带走文本：' + JSON.stringify(bad));
        assert.equal(r.text, '');
        assert.ok(r.line.length > 0);
    }
    const emptyEntries = packToText({ mark: BACKUP_MARK, schemaVersion: 3, entries: [], counts: {} });
    assert.equal(emptyEntries.state, HANDOFF_STATES.READY, '条目为 0 是合法包（空会话也会导出）');
    assert.equal(emptyEntries.entries, 0);

    /* 容器版本必须写进文本：换结构时靠它分辨旧文本。 */
    const t = packToText(PACK());
    assert.equal(JSON.parse(t.text).handoff.v, HANDOFF_CONTAINER_VERSION);
    assert.equal(JSON.parse(t.text).pack.mark, BACKUP_MARK, '文本里必须是原包，不许重造一份');
});

/* ---------- A6：敏感读数 ---------- */

test('A6 敏感键读数：有就警告别贴公开场合，没有就不冒充', () => {
    const withSecret = packToText(PACK());
    assert.equal(withSecret.sensitive, 1);
    assert.match(withSecret.line, /敏感 1 键/);
    assert.match(withSecret.line, /别贴到公开场合/);

    const plain = buildBackupPack({ entries: [{ key: 'k', scope: 'global', sensitive: 'no', value: 1 }] });
    const noSecret = packToText(plain);
    assert.equal(noSecret.sensitive, 0);
    assert.doesNotMatch(noSecret.line, /敏感 \d+ 键/, '没有敏感键时不许出现「敏感 N 键」');
});

/* ---------- A7：纯函数纪律 ---------- */

test('A7 纯函数纪律：不读时钟 / 不碰 DOM / 不读写存储 / 不发网络', () => {
    const src = read('config/backup-handoff.js');
    const code = src.split('\n').filter((l) => !/^\s*\*|^\s*\/\*|^\s*\/\//.test(l)).join('\n');
    for (const bad of ['Date.now', 'new Date', 'document.', 'window.', 'localStorage', 'setItem', 'fetch(', 'XMLHttpRequest']) {
        assert.equal(code.includes(bad), false, '判据模块不许出现 ' + bad);
    }
    assert.equal(code.includes('BACKUP_MARK ='), false, '魔标不许在本模块再写一份（真源在 data-backup.js）');
    assert.equal(HANDOFF_LIMITS.previewChars > 0, true);
});

/* ---------- A8：接线（四处，缺一处就是「能力有、接线没有」） ---------- */

test('A8 接线：App 出文本与判文本、视图有复制与粘贴面、咽喉接受带进来的包', () => {
    const app = read('apps/backupdesk/backupdesk-app.js');
    assert.match(app, /from '\.\.\/\.\.\/config\/backup-handoff\.js'/, 'App 必须 import 交接模块');
    for (const m of ['handoffExport(', 'handoffRead(', 'handoffApply(', '_handoffVm(']) {
        assert.ok(app.includes(m), 'App 缺方法 ' + m);
    }
    assert.match(app, /this\.act\(k, \{ pack: picked \}\)/, 'App 必须把贴进来的包交给咽喉');

    const view = read('apps/backupdesk/backupdesk-view.js');
    assert.ok(view.includes('this._handoff(vm)'), '视图必须把交接段插进 _html');
    for (const k of ['data-bk-hact="copy"', 'data-bk-hact="judge"', 'data-bk-hact="preview"', 'data-bk-hact="commit"', 'data-bk-paste', 'data-bk-handoff-text']) {
        assert.ok(view.includes(k), '视图缺挂点 ' + k);
    }

    const host = read('index.js');
    assert.match(host, /readBackupPack/, '咽喉必须用 readBackupPack 判带进来的包');
    assert.match(host, /p\.pack && typeof p\.pack === 'object'/, '咽喉必须接受外部带进来的包');

    const css = read('apps/backupdesk/backupdesk.v4.css');
    assert.ok(css.includes('.bk-handoff'), '样式必须落在活的 v4 样式表（rp-entry 引的就是它）');
});