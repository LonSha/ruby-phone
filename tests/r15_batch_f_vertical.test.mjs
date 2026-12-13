import test from 'node:test';
import assert from 'node:assert/strict';

import { reorderOfflineNotifications } from '../apps/notifications/notification-center-view.js';
import { ControlCenter } from '../phone/control-center.js';
import { PhoneShell } from '../phone/phone-shell.js';

test('R15-Batch-F: 离线通知重排与控制中心快捷指令宏 (R15-O5 / R15-O8)', () => {
    // 1. 离线通知时间轴重排
    const pending = [
        { id: 'n2', storyTimestamp: 200, title: '第二轮' },
        { id: 'n1', storyTimestamp: 100, title: '第一轮' },
        { id: 'n3', storyTimestamp: 300, title: '第三轮' }
    ];
    const ordered = reorderOfflineNotifications(pending);
    assert.equal(ordered[0].id, 'n1');
    assert.equal(ordered[1].id, 'n2');
    assert.equal(ordered[2].id, 'n3');

    // 2. 控制中心宏执行
    const mockStorage = {
        getItem: () => null,
        setItem: () => {}
    };
    const cc = new ControlCenter(null, mockStorage);
    /* [R29 收口] 本条判据原本把 `executeShortcutMacro` 的返回值**当成数组**用
     *   （`assert.equal(macroResults.length, 2)`），READ 到 undefined !== 2 就红。
     *   这不是实现坏了：EO18 把返回值改成了 `{ run, receipt, results }` —— 账目要
     *   留得下来（`lastChain()` 读它），所以不能只回一个数组。判据没跟版。
     *   改法不是把断言删掉了事：**连同 EO18 想守的东西一起写进来**，
     *   否则这条用例就退化成「调了没抛就算过」。 */
    const chain = cc.executeShortcutMacro([
        { type: 'toggleWifi', value: true },
        { type: 'setDnd', value: false }
    ]);
    assert.ok(chain && typeof chain === 'object' && !Array.isArray(chain), '返回值已是 { run, receipt, results } 三件套，不再是裸数组');
    assert.equal(chain.results.length, 2, '两条动作各一条结果');
    assert.equal(chain.results[0].success, true);
    assert.equal(chain.results[1].success, true);
    assert.equal(chain.results[0].state, 'done', 'success 只等于「真做完了」（state=done），不是「派发出去了」');
    assert.equal(chain.results[1].state, 'done');
    // 账要留得下来：诊断卡读 lastChain()，不重算
    assert.equal(cc.lastChain().run, chain.run, 'lastChain() 必须就是这一次的 run（同对象，不复制不重算）');
    assert.equal(cc.lastChain().receipt, chain.receipt);
    assert.equal(chain.receipt.kind, 'quick-action-receipt', '收据是快指令收据，不是一句 note');
    assert.equal(chain.receipt.savedCount, 2, '两条都落账');

    /* EO18 的真意图：**没做完不许报 success:true**。
     *   旧实现对其余动作一律 push({ success: true, note: 'dispatched' }) —— 没开 App 也报成功。
     *   这里用两种退化输入把它钉住：认不出的动作 = unsupported，链停之后的 = skipped。 */
    const degenerate = cc.executeShortcutMacro([
        { type: 'definitelyNotAnAction' },
        { type: 'toggleWifi', value: false }
    ]);
    assert.equal(degenerate.results[0].success, false, '认不出的动作不许报成功');
    assert.equal(degenerate.results[0].state, 'unsupported');
    assert.equal(degenerate.results[0].note, 'unknown-kind', '要指名「为什么没做」');
    assert.equal(degenerate.results[1].state, 'skipped', '链已停，后续步骤不许偷偷执行');
    assert.equal(degenerate.receipt.savedCount, 0, '一步都没做成，落账数必须是 0');
});

test('R15-Batch-F 负控制：触发面没给动作 ⇒ 一条也不许伪造成成功', () => {
    const cc = new ControlCenter(null, { getItem: () => null, setItem: () => {} });
    const empty = cc.executeShortcutMacro([]);
    assert.equal(empty.results.length, 0, '空动作表就是 0 条结果，不许补齐');
    assert.equal(empty.receipt.savedCount, 0);
    const junk = cc.executeShortcutMacro([null, 0, 'x']);
    assert.equal(junk.results.every((r) => r.success === false), true, '非对象动作一律不成功');
});

test('R15-Batch-F: PhoneShell 整机镜像与物理突发状态机 (R15-O6 / R15-X6)', () => {
    const shell = new PhoneShell();
    shell.personaSign = '保持热爱';
    shell.currentWeather = '多云';

    // 1. 整机镜像备份
    const backup = shell.createBackupImage();
    assert.equal(backup.version, '4.131.0');
    assert.equal(backup.settings.personaSign, '保持热爱');

    // 2. 低电量限制
    const lowPower = shell.evaluatePhysicalLimit({ battery: 3, signal: 4 });
    assert.equal(lowPower.isPowerCut, true);
    assert.equal(lowPower.canMakeCall, false);

    // 3. 无信号限制
    const noSignal = shell.evaluatePhysicalLimit({ battery: 80, signal: 0 });
    assert.equal(noSignal.isNetworkDisconnected, true);
    assert.equal(noSignal.canMakeCall, false);

    // 4. 正常状态
    const normal = shell.evaluatePhysicalLimit({ battery: 90, signal: 4 });
    assert.equal(normal.canMakeCall, true);
});

test('R15-Batch-F: 虚拟滚动切片、角色主题与数字遗物解密 (R15-O7 / R15-X7 / R15-X8)', () => {
    const shell = new PhoneShell();

    // 1. R15-O7 虚拟切片渲染器验证
    const scroller = shell.virtualScroller;
    assert.ok(scroller);
    // 模拟 10000 条长消息列表，当前 scrollTop 为 1200px
    const slice = scroller.computeSlice(10000, 1200);
    assert.equal(slice.startIndex, 15); // floor(1200/60) - buffer(5) = 20 - 5 = 15
    assert.equal(slice.endIndex, 35);   // 20 + ceil(600/60) + 5 = 20 + 10 + 5 = 35
    assert.equal(slice.visibleCount, 20);
    assert.equal(slice.topPadding, 15 * 60);
    assert.equal(slice.bottomPadding, (10000 - 35) * 60);

    // 负控制：空列表时安全切片
    const emptySlice = scroller.computeSlice(0, 500);
    assert.equal(emptySlice.visibleCount, 0);
    assert.equal(emptySlice.topPadding, 0);

    // 2. R15-X7 酒馆通用多角色专属主题引擎验证（拒绝硬编码单一角色）
    const themeEngine = shell.themeEngine;
    assert.ok(themeEngine);
    const defaultTheme = themeEngine.getCurrentTheme();
    assert.equal(defaultTheme.id, 'system_default');
    assert.equal(defaultTheme.chatSendLabel, '发送');

    // 动态接入酒馆角色卡 A（例如冰系法师）
    themeEngine.deriveThemeFromCharacter({
        id: 'char_tavern_001',
        name: '寒霜魔导师',
        personality: '高傲冷淡的皇家首席法师'
    });
    // 切换至角色 A 活跃状态
    const charAActive = themeEngine.setActiveCharacter('char_tavern_001');
    assert.equal(charAActive.applied, true);
    assert.match(charAActive.theme.name, /寒霜魔导师·契约主题/);
    assert.equal(charAActive.theme.chatSendLabel, '回应');
    assert.equal(charAActive.cssVariables['--phone-primary'], '#0ea5e9');

    // 动态接入酒馆角色卡 B（例如热情旅人），并提供自定义主色
    themeEngine.deriveThemeFromCharacter({
        id: 'char_tavern_002',
        name: '流浪吟游诗人',
        personality: '热情浪漫的旅人',
        color: '#f97316'
    });
    // 切换至角色 B 活跃状态
    const charBActive = themeEngine.setActiveCharacter('char_tavern_002');
    assert.equal(charBActive.theme.primaryColor, '#f97316');
    assert.equal(charBActive.theme.chatSendLabel, '传递心意');

    // 切换回群聊或未选角色，优雅回退系统默认
    const fallbackActive = themeEngine.setActiveCharacter(null);
    assert.equal(fallbackActive.theme.id, 'system_default');
    assert.equal(fallbackActive.theme.chatSendLabel, '发送');

    // 3. R15-X8 随身数字遗物探索解密验证
    const vault = shell.relicsVault;
    assert.ok(vault);
    vault.registerRelic({
        id: 'old_relic_001',
        title: '上一周目的旧备忘录草稿',
        passcode: '1024',
        plainText: '如果有一天我忘记了，请记得在图书馆第三层找我。'
    });

    // 初始状态未解密
    const list = vault.listRelics();
    assert.equal(list.length, 1);
    assert.equal(list[0].isUnlocked, false);
    assert.equal(list[0].contentPreview, '【加密档案·需要密码】');

    // 尝试错误密码解密（负控制）
    const failedAttempt = vault.attemptUnlock('old_relic_001', '9999');
    assert.equal(failedAttempt.success, false);
    assert.equal(failedAttempt.reason, 'passcode_mismatch');

    // 正确密码解密
    const successAttempt = vault.attemptUnlock('old_relic_001', '1024');
    assert.equal(successAttempt.success, true);
    assert.match(successAttempt.decryptedContent, /如果有一天我忘记了/);
    assert.equal(vault.listRelics()[0].isUnlocked, true);
});
test('Offline review keeps story time zero, falls back for invalid timestamps and preserves equal-time order', () => {
    const rows = Object.freeze([{ id: 'a', storyTimestamp: '', timestamp: 3 }, { id: 'b', storyTimestamp: 0, timestamp: 20 }, { id: 'c', storyTimestamp: 'bad', timestamp: 3 }]);
    assert.deepEqual(reorderOfflineNotifications(rows).map(r => r.id), ['b', 'a', 'c']);
    assert.deepEqual(rows.map(r => r.id), ['a', 'b', 'c']);
});
