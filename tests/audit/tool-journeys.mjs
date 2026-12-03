import assert from 'node:assert/strict';

export async function checkTools({open,view,boot}) {
  const el = selector => view.locator(selector);
  const click = selector => el(selector).click();
  const balance = async cents => assert.equal(Math.round(Number((await el('.ac-net-value').innerText()).replace(/[^.\d-]/g,''))*100),cents);
  await open('accounting');
  await el('#ac-acc-name').fill('audit-wallet');
  await el('#ac-acc-balance').fill('1000');
  await click('#ac-acc-add');
  await balance(100000);
  await el('#ac-rec-amount').fill('88.50');
  await el('#ac-rec-note').fill('audit-lunch');
  await click('#ac-rec-add');
  await balance(91150);
  await open('focus');
  await click('[data-fc-nav="tasks"]');
  await el('#fc-name').fill('audit-task');
  await el('[value="stopwatch"]').check();
  await click('#fc-add');
  await el('.fc-task').filter({hasText:'audit-task'}).locator('.fc-start').click();
  await el(".fc-timer").filter({hasText:/[1-9]/}).waitFor();
  await click('#fc-pause');
  await click('#fc-resume');
  await click('#fc-finish');
  await click('[data-fc-nav="stats"]');
  const stats = el('.fc-stat-row').filter({hasText:'累计'});
  assert.match(await stats.innerText(),/1 次/);
  await boot();
  await open('focus');
  await click('[data-fc-nav="stats"]');
  assert.match(await stats.innerText(),/1 次/);
  await open('accounting');
  await balance(91150);
  await el('.ac-record').filter({hasText:'audit-lunch'}).locator('.ac-rec-del').click();
  await balance(100000);
  assert.equal(await el('.ac-record').count(),0);
  console.log('PASS focus: create/start/pause/resume/finish/reload stats; accounting: account/expense/reload/delete/reconcile');
}
