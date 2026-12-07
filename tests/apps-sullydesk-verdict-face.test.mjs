/* ========================================================
 * tests/apps-sullydesk-verdict-face.test.mjs — [R27-O10] 审计三态给人看
 * --------------------------------------------------------
 * 钉四件事（每条都对应页面上曾经的一句机器话或半句话）：
 *   ① 三档各有中文名与色调，且「预期内含密钥」与「预期外含密钥」的处置**不许合并**；
 *   ② 命中只列前 10 处时必须报「另有 N 处」，且说清没显示的也算命中；
 *   ③ 命中的 why 是五个机器码 → 每个都得有中文名，认不出不许冒充某个已知原因；
 *   ④ 上一次审计的四种处境（读回 / 没审计过 / 读不出 / 脏值）必须是四句话，
 *      不许都沉默；贴错 JSON 也必须有话。
 * ======================================================== */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FACE_PATH = path.join(ROOT, 'apps/sullydesk/verdict-face.js');
const VIEW_PATH = path.join(ROOT, 'apps/sullydesk/sullydesk-view.js');
const APP_PATH = path.join(ROOT, 'apps/sullydesk/sullydesk-app.js');
const read = (p) => fs.readFileSync(p, 'utf8');
const BANS = ['Date.now', 'new Date', 'Math.random', 'document', 'window', 'localStorage', 'sessionStorage', 'setTimeout', 'setInterval', 'fetch'];
const stripForPurity = (src) => src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1 ')
    .replace(/'(?:\\.|[^'\\\n])*'/g, "''")
    .replace(/"(?:\\.|[^"\\\n])*"/g, '""')
    .replace(/`(?:\\.|[^`\\])*`/g, '``');

let V;
test('verdict-P0. 载入纯面', async () => {
    V = await import('../apps/sullydesk/verdict-face.js');
    for (const k of ['levelOf', 'hitsOf', 'hitsNoteOf', 'whyTextOf', 'readStateOf', 'jsonErrorTextOf', 'ledgerNoteOf']) {
        assert.equal(typeof V[k], 'function', '缺导出：' + k);
    }
});

test('verdict-P1. 纯面零时间零随机零宿主', () => {
    const pure = stripForPurity(read(FACE_PATH));
    const hits = BANS.filter((b) => pure.includes(b));
    assert.deepEqual(hits, [], '纯面里出现被禁符号：' + hits.join(', '));
});

test('① 三档各有中文名与色调（不再把 safe 直接上屏）', () => {
    const safe = V.levelOf('safe');
    assert.equal(safe.known, true);
    assert.equal(safe.tone, 'ok');
    assert.ok(/安全/.test(safe.text));
    assert.ok(!/^safe$/.test(safe.text), '不许把键名原样当文案');
    const cs = V.levelOf('contains-secret');
    assert.equal(cs.tone, 'warn');
    assert.ok(/明文密钥/.test(cs.text));
    const us = V.levelOf('unexpected-secret');
    assert.equal(us.tone, 'bad');
});

test('② 两档含密钥的处置不许合并：一档「别外发」，一档「查来源」', () => {
    const cs = V.levelOf('contains-secret');
    const us = V.levelOf('unexpected-secret');
    assert.notEqual(cs.text, us.text, '两档文案不许相同');
    assert.notEqual(cs.advice, us.advice, '两档处置不许相同');
    assert.ok(/预期内/.test(cs.advice));
    assert.ok(/预期外/.test(us.advice));
    assert.ok(/别外发/.test(cs.advice));
    assert.ok(/查/.test(us.advice));
});

test('③ 认不出的档不许落到「安全」', () => {
    const bad = V.levelOf('brand-new-level');
    assert.equal(bad.known, false);
    assert.equal(bad.tone, 'muted');
    assert.ok(/认不出/.test(bad.text));
    assert.ok(!/^安全/.test(bad.text));
    const none = V.levelOf('');
    assert.equal(none.known, false);
    assert.ok(/还没有审计结果/.test(none.text));
    assert.ok(/不等于安全/.test(none.advice), '空态必须自证「没有结果 ≠ 安全」');
});

test('④ 命中截断：前 10 处 + 另有 N 处，且说清没显示的也算命中', () => {
    const many = Array.from({ length: 13 }, (_, i) => ({ path: 'p' + String(i), masked: 'x', why: 'cred_name' }));
    const h = V.hitsOf({ level: 'unexpected-secret', hits: many }, 10);
    assert.equal(h.total, 13);
    assert.equal(h.shown.length, 10);
    assert.equal(h.hidden, 3);
    const note = V.hitsNoteOf(h);
    assert.ok(/另有 3 处没显示/.test(note), note);
    assert.ok(/没显示的也算命中/.test(note), '必须说清没显示的也算命中');
    assert.equal(V.hitsNoteOf(V.hitsOf({ hits: many.slice(0, 4) }, 10)), '', '不超上限时不出提示');
    assert.equal(V.hitsOf(null, 10).total, 0, '没有结果时不许炸');
});

test('⑤ 命中原因五个机器码各有中文名', () => {
    const want = {
        cred_name: /字段名/,
        sk_prefix: /sk-/,
        bearer: /Bearer/,
        jwt: /JWT/,
        long_opaque: /长密钥/
    };
    for (const k of Object.keys(want)) {
        const t = V.whyTextOf(k);
        assert.ok(want[k].test(t), k + ' 的文案不对：' + t);
        assert.notEqual(t, k, '不许把机器码原样上屏：' + k);
    }
    assert.ok(/没取到/.test(V.whyTextOf('')));
    assert.ok(/认不出/.test(V.whyTextOf('mystery')), '认不出的原因不许冒充已知');
});

test('⑥ 上一次审计：四处境四句话，读不出不许冒充「没审计过」', () => {
    const p = V.readStateOf({ ok: true, why: 'present' });
    assert.equal(p.state, 'present');
    const a = V.readStateOf({ ok: true, why: 'absent' });
    assert.equal(a.state, 'absent');
    assert.ok(/还没有审计过/.test(a.text));
    const n1 = V.readStateOf({ ok: false, why: 'no_api' });
    const n2 = V.readStateOf({ ok: false, why: 'read_threw' });
    assert.equal(n1.state, 'unreadable');
    assert.equal(n2.state, 'unreadable');
    assert.notEqual(n1.text, n2.text, '「接口没挂」与「读抛错」不许同一句');
    for (const r of [n1, n2]) assert.ok(/不是「没审计过」/.test(r.text), '读不出必须自证不是没审计过：' + r.text);
    const bad = V.readStateOf({ ok: false, why: 'present_bad' });
    assert.equal(bad.state, 'unreadable');
    assert.ok(/脏值/.test(bad.text));
    const unknown = V.readStateOf({ ok: false, why: 'weird' });
    assert.equal(unknown.state, 'unknown');
    assert.ok(/这不是「没审计过」/.test(unknown.text));
    assert.equal(V.readStateOf(null).state, 'unknown', 'null 也不许冒充 absent');
    /* 本会话刚审完但落盘还没确认：既不是「没审计过」也不是「已读回」，单独一档。 */
    const fresh = V.readStateOf({ ok: true, why: 'absent' }, true);
    assert.equal(fresh.state, 'session');
    assert.ok(/这一次刚审完/.test(fresh.text) && /结果在下面/.test(fresh.text));
    assert.equal(V.readStateOf({ ok: true, why: 'present' }, true).state, 'present', '已读回时不许降级成 session');
});

test('⑦ 贴错 JSON 有话说（不许点了没反应）', () => {
    const t = V.jsonErrorTextOf();
    assert.ok(/不是合法 JSON/.test(t));
    assert.ok(/没有审计/.test(t));
    assert.ok(/不是「审过了/.test(t), '必须自证不是「审过了、结果安全」');
});

test('⑧ 台账被挤掉的条数：0 不出现，>0 说清上限', () => {
    assert.equal(V.ledgerNoteOf(0, 120), '');
    assert.equal(V.ledgerNoteOf(null, 120), '');
    const t = V.ledgerNoteOf(7, 120);
    assert.ok(/只留最近 120 条/.test(t), t);
    assert.ok(/7 条被挤掉/.test(t), t);
});

test('⑨ 视图挂载：钩子齐全、文案走纯面、旧机器码没留', () => {
    const v = read(VIEW_PATH);
    assert.ok(/from '\.\/verdict-face\.js'/.test(v), '视图必须 import 纯面');
    for (const k of ['levelOf', 'hitsOf', 'hitsNoteOf', 'whyTextOf', 'readStateOf', 'jsonErrorTextOf', 'ledgerNoteOf']) {
        assert.ok(new RegExp('\\b' + k + '\\b').test(v), '视图没用上 ' + k + '（会成为死导出）');
    }
    for (const hook of ['data-sd2-read', 'data-sd2-level', 'data-sd2-hit-hidden', 'data-sd2-json', 'data-sd2-dropped']) {
        assert.ok(v.indexOf(hook) >= 0, '缺探针钩子：' + hook);
    }
    assert.ok(v.indexOf("esc(la.level)") < 0, '旧版把 level 机器码直接 esc 上屏，必须已删');
    assert.ok(v.indexOf("esc(hit.why)") < 0, '旧版把命中原因机器码直接上屏，必须已删');
    assert.ok(v.indexOf('.slice(0, 10)') < 0, '旧版的静默截断必须已删');
    assert.ok(/esc\(vm\.rawText \|\| ''\)/.test(v), 'textarea 必须回填原文（否则重审要重贴）');
});

test('⑩ app 接线：读数处境与贴错标记都进 vm', () => {
    const a = read(APP_PATH);
    assert.ok(/this\._auditRead = /.test(a), '必须把读数处境留给视图');
    assert.ok(/'present_bad'/.test(a), '脏值必须与「没审计过」分开');
    assert.ok(/this\._badJson = true;/.test(a), '贴错 JSON 必须置标记');
    assert.ok(/badJson: this\._badJson === true/.test(a), 'vm 必须带上贴错标记');
    assert.ok(/auditRead: this\._auditRead/.test(a));
    assert.ok(/ledgerMax: SD2_LEDGER_MAX/.test(a));
    assert.ok(/onChatChanged\(\) \{\n        this\._badJson = false;/.test(a), '换会话要清掉上一条错误提示');
    /* 刚算的结果与存储回读必须分两格：写盘异步，合成一格会被 _probe 立刻抹掉。 */
    assert.ok(/this\._freshAudit = r;/.test(a), '真审成功要留一份本会话结果');
    assert.ok(/lastAudit: this\._freshAudit \|\| this\._lastAudit/.test(a), '视图优先看本会话结果');
    assert.ok(/freshAudit: this\._freshAudit !== null/.test(a));
    assert.ok(/this\._rawText = toStr\(rawText\);/.test(a), '必须记住贴进来的原文');
    assert.ok(/rawText: this\._rawText/.test(a), 'vm 必须带回原文');
    assert.ok(/this\._rawText = '';/.test(a), '换会话要清掉上一段原文');
    assert.ok(/this\._freshAudit = null;   \/\* 上一个会话/.test(a), '换会话要清掉本会话结果');
});

test('⑪ 只读：不碰 storage、不碰 DOM', () => {
    const code = read(FACE_PATH);
    assert.ok(!/storage\s*\./.test(code), '纯面不许读 storage');
    assert.ok(!/window\.|document\./.test(code), '纯函数面不碰 DOM');
});