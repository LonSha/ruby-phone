import assert from 'node:assert/strict';

export function trialJourneys(open, boot) {
  const specs = [
    ['weibotext', 'wt', 'parse-count', x => x.out.parsed, [['unknown', null], ['3.75万', 37500]]],
    ['honeytext', 'ht', 'clean-text', x => x.out.text, [['<b>南门</b>', '南门'], ['<i>北门</i>   已开', '北门 已开']]],
    ['phonetext', 'pt', 'parse-sms', x => x.messages.map(m => [m.sender,m.text]), [
      ['无发件人', []], ['[林]\n内容：已到站\n---\n[周]\n内容：在南门', [['林','已到站'],['周','在南门']]]]],
    ['gamesprotocol', 'gp', 'parse-votes', x => x.votes.map(v => [v.voterSeat,v.targetSeat]), [
      ['无票型', []], ['<谁是卧底投票>\n票型：2号 -> 6号，4号 -> 2号\n</谁是卧底投票>', [[2,6],[4,2]]]]],
    ['diagnosereason', 'dr', 'lookup-field', x => x.text, [['legacy-null','旧版桥：读不出（不硬猜）'],['audit-unknown','audit-unknown']]],
  ];
  return Object.fromEntries(specs.map(([id, prefix, cmd, select, samples]) => [id, async () => {
    let root = await open(id, '.' + prefix + '-root');
    const read = async () => select(JSON.parse(await root.locator('.' + prefix + '-out').innerText()));
    for (const [input, expected] of samples) {
      await root.locator('[data-trial]').fill(input);
      await root.locator(`[data-act="${cmd}"]`).click();
      assert.deepEqual(await read(), expected);
    }
    await boot(); root = await open(id, '.' + prefix + '-root');
    assert.equal(await root.locator('[data-trial]').inputValue(), samples.at(-1)[0]);
    assert.deepEqual(await read(), samples.at(-1)[1]);
  }]));
}
