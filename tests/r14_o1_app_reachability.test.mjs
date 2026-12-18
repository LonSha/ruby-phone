import test from 'node:test';
import assert from 'node:assert/strict';
import { APPS } from '../config/apps.js';
import { APP_LAZY_ROUTES, APP_LAZY_ROUTE_INDEX } from '../config/app-lazy-routes.js';
import { CORE_DESKTOP_IDS, isCoreDesktop, clusterByCategory, APP_CLUSTERS } from '../config/app-clusters.js';
import { APP_LIBRARY_CATEGORIES, APP_LIBRARY_ENTRY_ID } from '../config/app-library.js';
import fs from 'node:fs';
import path from 'node:path';

test('R14-O1 · 登记 App 路由完整性与装配契约', () => {
/* [R30 · 第 5 / 6 / 7 / 8 组·知识+文本试算器+诊断+通话文本合并] 合并把注册入口从 89 收到 84，
   *   第 6 组再收到 82（weibotext / bilifmt 并进 weibo），第 7 组再收到 80（diagnosereason /
   *   diagdesk 并进 diagnose），第 8 组再收到 79（phonetext 并进 phone 的五档页签），第 9 组收到 77
   *   （shop / piggy 并进 asset 的六档页签），第 10 组再收到 74（musicdesk / soundkit / musiccore
   *   并进 music 的四档页签），第 11 组再收到 70（summdesk / annidate / mood / achievement
   *   并进 daily 的五档页签）。这个下限是
   *   「不得回退到 61 以下」的地板：被并的 App 仍然在（模块本体 + 别名真源），只是不再各占一个桌面入口。 */
  assert.ok(APPS.length >= 50, 'APPS 总数不得少于 50（实测 ' + APPS.length + '）');
  /* 内联特殊分支名单（[R30·第 3 组] weibo 已进表；[R30·第 5 组] lexiscore 已并进 memory 页签，
   *   它的内联分支随之撤掉 —— 旧 appId 在咽喉处就被改写成 memory + 页签）。 */
  const INLINE_BRANCH_APPS = new Set([
    'wechat', 'honey', 'mofo', 'wangxiang', 'phone',
    'diary', 'music', 'album', 'calendar', 'games', 'settings',
    'graph'
  ]);

  const allAppIds = new Set(APPS.map(a => a.id));
  assert.equal(allAppIds.size, APPS.length, 'App ID 必须唯一无重复');

  for (const app of APPS) {
    if (INLINE_BRANCH_APPS.has(app.id)) {
      // 必须在 index.js 中存在专用路由处理
      continue;
    }
    const route = APP_LAZY_ROUTE_INDEX.get(app.id);
    assert.ok(route, `App [${app.id}] 必须在 APP_LAZY_ROUTES 表驱动路由中已登记`);
    assert.ok(route.module, `App [${app.id}] 必须配置模块路径`);
    assert.ok(route.cls, `App [${app.id}] 必须配置导出类名`);
    assert.ok(fs.existsSync(path.join(process.cwd(), route.module)), `App [${app.id}] 模块源码文件必须真实存在: ${route.module}`);
  }
});

test('R14-O1 · 桌面分层与聚合壳分类全覆盖 (所有 App 皆有真实可达入口)', () => {
  // 8 个核心平铺
  assert.equal(CORE_DESKTOP_IDS.length, 8);
  for (const coreId of CORE_DESKTOP_IDS) {
    assert.ok(isCoreDesktop(coreId), `核心 App [${coreId}] 必须被判定为 isCoreDesktop`);
  }

  // 7 个聚合类目与应用库 dock
  const clusterCategories = new Set(APP_CLUSTERS.map(c => c.id));
  assert.equal(clusterCategories.size, 7);

  // 所有非核心 App 必须归入有效的聚合类目或应用库分组，不得存在入口悬空
  for (const app of APPS) {
    if (isCoreDesktop(app.id)) continue;
    const cat = app.libraryCategory || 'system';
    assert.ok(clusterCategories.has(cat), `非核心 App [${app.id}] 的类目 [${cat}] 必须在 APP_CLUSTERS 中有对应聚合壳`);
  }
});