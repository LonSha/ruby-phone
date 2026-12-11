/**
 * phone/boot-skeleton.js — R28-EO12 启动骨架（真挂 DOM，不是画在报告里的示意图）
 *
 * 为什么要有这个文件：
 *   `apps/settings/startup-face.js` 的 `skeletonOf` 只会算「该不该出、出哪几块、什么时候撤」，
 *   它是一个**纯函数面**（不碰 DOM、不碰 storage）。真要让用户看到骨架，得有第二个东西
 *   把这几个决定落到 document 上 —— 就是本文件。
 *
 * 三条纪律（与面同一条口径）：
 *   ① **没有读数就不出骨架**：`skeletonOf` 判 `show:false` 时本文件一个节点都不插；
 *   ② **不给假进度**：没有钟（不知道要等多久）时由面判成「只出壳」，本文件也只画壳，
 *      绝不画会自己往前走的进度条 —— 那是骗人的；
 *   ③ **撤要有据**：`dismissBootSkeleton(doc, why)` 的 `why` 必填，撤掉的回执会带着它，
 *      便于事后在控制台/诊断页说清「是首屏到了撤的」还是「超时撤的」。
 *
 * 诚实边界（写在这里，也写进报告）：
 *   · 骨架是**首屏占位**，它不加载任何数据，也不代表加载进度；
 *   · 本文件只做 DOM 增删，不做重绘调度；真帧率它测不了（Node 里没有排版引擎）；
 *   · 宿主没有 `document` 时（Node 测试、无 DOM 环境）一律返回 `mounted:false` 并说明原因，
 *     不抛错、不静默当成「已挂上」。
 */

/** 骨架根节点 id（唯一，重复 mount 要复用而不是再插一个）。 */
export const SKELETON_ID = 'rp-boot-skeleton';
/** 骨架块闭集：与 `startup-face.js` 的 `SKELETON_BLOCKS` 同一条口径。 */
export const SKELETON_BLOCK_IDS = ['shell', 'nav', 'list'];
/** 骨架块的中文名（给 aria-label 用，读屏要能念出来）。 */
const BLOCK_LABEL = Object.freeze({
    shell: '外壳',
    nav: '导航',
    list: '列表',
});

function isPlain(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
}
function str(v) {
    return typeof v === 'string' ? v : (v === null || v === undefined ? '' : String(v));
}
function listOf(v) {
    return Array.isArray(v) ? v : [];
}

/**
 * 由「面」的判定算出一次挂载计划（**不碰 DOM**，方便单测）。
 *
 * @param {{show,blocks,dismissAt,why,line}} decision `skeletonOf` 的返回
 * @returns `{show, blocks, dismissAt, why, line, blockLabels}`
 */
export function bootSkeletonPlan(decision) {
    const d = isPlain(decision) ? decision : {};
    const want = listOf(d.blocks).map(function (b) { return str(b); }).filter(function (b) {
        return SKELETON_BLOCK_IDS.indexOf(b) !== -1;
    });
    /* 面说「不出」，或者它给了一个本文件不认识的块名 —— 都不出。
     * 为什么第二种也不出：认不出的块画出来就是**编**，宁可少画一块也不编。 */
    const show = d.show === true && want.length > 0;
    return {
        show: show,
        blocks: show ? want : [],
        dismissAt: show ? (str(d.dismissAt) || 'first-paint') : 'none',
        why: str(d.why) || (show ? 'unspecified' : 'not-shown'),
        line: str(d.line) || (show ? '按面给的判定出 ' + String(want.length) + ' 块骨架' : '面没让出骨架'),
        blockLabels: (show ? want : []).map(function (b) { return BLOCK_LABEL[b] || b; }),
    };
}

/**
 * 挂骨架。重复调用是**幂等**的：已经有根节点就只更新块，不再插第二个。
 *
 * @param {Document|null} doc
 * @param {{show,blocks,dismissAt,why,line,blockLabels}} plan `bootSkeletonPlan` 的返回
 * @param {{now?:Function}} [opts]
 * @returns `{mounted, reused, blocks, id, why, reason, at}`
 */
export function mountBootSkeleton(doc, plan, opts) {
    const o = isPlain(opts) ? opts : {};
    const now = typeof o.now === 'function' ? o.now : function () { return Date.now(); };
    const p = isPlain(plan) ? plan : bootSkeletonPlan(null);
    const at = now();
    if (!p.show) {
        return { mounted: false, reused: false, blocks: [], id: SKELETON_ID, why: p.why, reason: 'plan-says-no', at: at };
    }
    if (!doc || typeof doc.createElement !== 'function' || !doc.body) {
        return { mounted: false, reused: false, blocks: p.blocks.slice(0), id: SKELETON_ID, why: p.why, reason: 'no-dom', at: at };
    }
    const blocks = p.blocks.slice(0);
    try {
        let root = typeof doc.getElementById === 'function' ? doc.getElementById(SKELETON_ID) : null;
        const reused = !!root;
        if (!root) {
            root = doc.createElement('div');
            root.id = SKELETON_ID;
        }
        const labels = blocks.map(function (b) { return BLOCK_LABEL[b] || b; });
        /* 只用内联样式：骨架必须在**任何 CSS 还没到**的时候就能站住。 */
        root.setAttribute('style', [
            'position:fixed', 'inset:0', 'z-index:2147483000',
            'display:flex', 'flex-direction:column', 'gap:10px',
            'padding:18px', 'box-sizing:border-box',
            'background:#0f1115', 'pointer-events:none',
        ].join(';'));
        root.setAttribute('role', 'status');
        /* aria-label 说清这是加载占位；aria-busy 让读屏知道还没完。 */
        root.setAttribute('aria-label', '正在启动：' + labels.join('、'));
        root.setAttribute('aria-busy', 'true');
        root.setAttribute('data-rp-boot-skeleton', p.why);
        root.setAttribute('data-dismiss-at', p.dismissAt);

        const kids = [];
        for (let i = 0; i < blocks.length; i += 1) {
            const b = blocks[i];
            const cell = doc.createElement('div');
            cell.setAttribute('data-block', b);
            cell.setAttribute('style', [
                'border-radius:12px', 'background:#1a1d23',
                b === 'shell' ? 'height:52px' : (b === 'nav' ? 'height:38px' : 'flex:1'),
            ].join(';'));
            kids.push(cell);
        }
        /* 清掉上一轮的块（复用根节点时不留下块名对不上的旧块）。 */
        if (reused && root.firstChild && typeof root.removeChild === 'function') {
            while (root.firstChild) root.removeChild(root.firstChild);
        }
        for (let i = 0; i < kids.length; i += 1) {
            if (typeof root.appendChild === 'function') root.appendChild(kids[i]);
        }
        if (!reused) doc.body.appendChild(root);
        return { mounted: true, reused: reused, blocks: blocks, id: SKELETON_ID, why: p.why, reason: '', at: at };
    } catch (error) {
        /* 挂骨架失败不许影响启动，但要说清失败原因（不静默当成已挂）。 */
        return {
            mounted: false,
            reused: false,
            blocks: blocks,
            id: SKELETON_ID,
            why: p.why,
            reason: 'threw:' + String((error && error.message) || error),
            at: at,
        };
    }
}

/**
 * 撤骨架。`why` 必填（撤也要有据）；没挂过就如实说 `removed:false`。
 *
 * @param {Document|null} doc
 * @param {string} why `first-paint` / `timeout` / `late-arrival` / `manual`
 * @param {{now?:Function}} [opts]
 * @returns `{removed, why, reason, at}`
 */
export function dismissBootSkeleton(doc, why, opts) {
    const o = isPlain(opts) ? opts : {};
    const now = typeof o.now === 'function' ? o.now : function () { return Date.now(); };
    const at = now();
    const reason = str(why);
    if (!reason) {
        return { removed: false, why: '', reason: 'why-required', at: at };
    }
    if (!doc || typeof doc.getElementById !== 'function') {
        return { removed: false, why: reason, reason: 'no-dom', at: at };
    }
    try {
        const root = doc.getElementById(SKELETON_ID);
        if (!root) return { removed: false, why: reason, reason: 'not-mounted', at: at };
        if (root.parentNode && typeof root.parentNode.removeChild === 'function') {
            root.parentNode.removeChild(root);
        } else if (doc.body && typeof doc.body.removeChild === 'function') {
            doc.body.removeChild(root);
        } else {
            return { removed: false, why: reason, reason: 'no-parent', at: at };
        }
        return { removed: true, why: reason, reason: '', at: at };
    } catch (error) {
        return { removed: false, why: reason, reason: 'threw:' + String((error && error.message) || error), at: at };
    }
}

/* ---------------------------------------------------------------- 自检 */
/** 最小假 document：够 mount / dismiss 走完整条路，不引入 jsdom。 */
function fakeDoc() {
    const make = function (tag) {
        const node = {
            tagName: String(tag || 'div').toUpperCase(),
            id: '', parentNode: null, firstChild: null,
            attrs: {}, children: [],
            setAttribute: function (k, v) { this.attrs[k] = String(v); },
            getAttribute: function (k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
            appendChild: function (child) {
                child.parentNode = this;
                this.children.push(child);
                this.firstChild = this.children[0] || null;
                return child;
            },
            removeChild: function (child) {
                const i = this.children.indexOf(child);
                if (i !== -1) this.children.splice(i, 1);
                child.parentNode = null;
                this.firstChild = this.children[0] || null;
                return child;
            },
        };
        return node;
    };
    const body = make('body');
    const doc = {
        body: body,
        createElement: make,
        getElementById: function (id) {
            const walk = function (node) {
                if (node.id === id) return node;
                for (let i = 0; i < node.children.length; i += 1) {
                    const hit = walk(node.children[i]);
                    if (hit) return hit;
                }
                return null;
            };
            return walk(body);
        },
    };
    return doc;
}

/**
 * 自检：只验本文件的纯逻辑与 DOM 增删，不碰真宿主。
 * @returns `{ok, bad, sample}`
 */
export function bootSkeletonSelfCheck() {
    const bad = [];
    const ok = function (cond, msg) { if (!cond) bad.push(msg); };

    /* A 计划：面说不出一块都不画 */
    const pNo = bootSkeletonPlan({ show: false, blocks: ['shell'], dismissAt: 'none', why: 'fast-enough' });
    ok(pNo.show === false && pNo.blocks.length === 0, 'A1 面说不出的计划就是不出');
    ok(pNo.why === 'fast-enough', 'A2 不出也要带依据');
    const pYes = bootSkeletonPlan({ show: true, blocks: ['shell', 'nav', 'list'], dismissAt: 'first-paint', why: 'over-budget' });
    ok(pYes.show === true && pYes.blocks.length === 3, 'A3 三块都出');
    ok(pYes.blockLabels.join('/') === '外壳/导航/列表', 'A4 块要有中文名（读屏要能念）');
    const pBad = bootSkeletonPlan({ show: true, blocks: ['shell', 'nope'], why: 'x' });
    ok(pBad.blocks.length === 1 && pBad.blocks[0] === 'shell', 'A5 认不出的块名不画（不编）');
    const pWeird = bootSkeletonPlan({ show: true, blocks: ['nope'], why: 'x' });
    ok(pWeird.show === false, 'A6 全是认不出的块就整块不出');
    ok(bootSkeletonPlan(null).show === false, 'A7 没判定就不出');

    /* B 挂 DOM */
    const doc = fakeDoc();
    const r1 = mountBootSkeleton(doc, pYes, { now: function () { return 1; } });
    ok(r1.mounted === true && r1.reused === false, 'B1 真挂上了');
    const root = doc.getElementById(SKELETON_ID);
    ok(!!root, 'B2 根节点真在 body 里');
    ok(root.getAttribute('aria-busy') === 'true', 'B3 挂载要说「忙」');
    ok(root.getAttribute('aria-label').indexOf('外壳') !== -1, 'B4 读屏标签带块名');
    ok(root.children.length === 3, 'B5 三块真插进去了');
    ok(root.children[2].getAttribute('data-block') === 'list', 'B6 块名落在属性上');
    ok(root.getAttribute('style').indexOf('position:fixed') !== -1, 'B7 骨架自带样式（没 CSS 也能站住）');
    ok(root.getAttribute('style').indexOf('progress') === -1, 'B8 不画进度条（不给假进度）');
    const r2 = mountBootSkeleton(doc, bootSkeletonPlan({ show: true, blocks: ['shell'], why: 'no-clock' }), { now: function () { return 2; } });
    ok(r2.mounted === true && r2.reused === true, 'B9 重复挂是复用不是再插一个');
    ok(root.children.length === 1, 'B10 复用时要清掉上一轮的块');
    const rNo = mountBootSkeleton(doc, pNo, { now: function () { return 3; } });
    ok(rNo.mounted === false && rNo.reason === 'plan-says-no', 'B11 面说不出的计划不挂');
    const rNoDom = mountBootSkeleton(null, pYes, { now: function () { return 4; } });
    ok(rNoDom.mounted === false && rNoDom.reason === 'no-dom', 'B12 没 DOM 如实说，不假装挂上');

    /* C 撤 */
    const d1 = dismissBootSkeleton(doc, 'first-paint', { now: function () { return 5; } });
    ok(d1.removed === true, 'C1 撤掉了');
    ok(doc.getElementById(SKELETON_ID) === null, 'C2 撤完根节点不在');
    const d2 = dismissBootSkeleton(doc, 'first-paint', { now: function () { return 6; } });
    ok(d2.removed === false && d2.reason === 'not-mounted', 'C3 没挂过就如实说没撤');
    const d3 = dismissBootSkeleton(doc, '', { now: function () { return 7; } });
    ok(d3.removed === false && d3.reason === 'why-required', 'C4 撤要带依据（why 必填）');
    const d4 = dismissBootSkeleton(null, 'timeout', { now: function () { return 8; } });
    ok(d4.removed === false && d4.reason === 'no-dom', 'C5 没 DOM 撤不动也不抛');

    /* D 块名闭集与面同口径 */
    ok(SKELETON_BLOCK_IDS.length === 3, 'D1 块闭集三块');
    ok(SKELETON_BLOCK_IDS.indexOf('shell') !== -1 && SKELETON_BLOCK_IDS.indexOf('list') !== -1, 'D2 闭集里是壳与列表');

    return { ok: bad.length === 0, bad, sample: 'blocks=' + String(pYes.blocks.length) + ' mounted=' + String(r1.mounted) + ' removed=' + String(d1.removed) };
}

export default {
    SKELETON_ID,
    SKELETON_BLOCK_IDS,
    bootSkeletonPlan,
    mountBootSkeleton,
    dismissBootSkeleton,
    bootSkeletonSelfCheck,
};
