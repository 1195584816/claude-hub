// 远程控制自动重连 / 会话名同步 / 上次的提问 / 网址谷歌浏览器(2026-11-25)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');
const rc = require('../lib/rcwatch.js');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const MAIN = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');

test('认断线:Claude Code 真实提示原文(取自会话记录)', () => {
  const ev = s => rc.rcScan('', s).events;
  assert.deepEqual(ev("Remote Control disconnected — Couldn't reconnect to your Remote Control session. Retry, or start a fresh session without --resume. — run /remote-control to reconnect"), ['lost']);
  assert.deepEqual(ev("Remote Control not started here · another Claude Code on this machine (started 1w ago) already has Remote Control for this conversation"), ['held']);
  assert.deepEqual(ev('could not reach the Remote Control server for about 30 minutes'), ['lost']);
  assert.deepEqual(ev('Remote Control disconnected — run /remote-control to reconnect'), ['lost']);
  // 不该补的:人自己在菜单里点断开、/clear 换对话
  assert.deepEqual(ev('  ⎿  Remote Control disconnected.'), ['off']);
  assert.deepEqual(ev('Remote Control disconnected: this terminal is moving to another conversation'), []);
  assert.deepEqual(ev('Remote Control disconnected — Claude.ai login expired — run /login, then /remote-control'), ['login']);
  assert.deepEqual(ev('Remote Control disconnected — /login'), ['login']);
  assert.deepEqual(ev('Remote Control disconnected — another connection took over this session (usually another device or Claude Code session) — this device is standing down (code 4090)'), []);
  assert.deepEqual(ev('  /remote-control is active · Continue here, on your phone, or at https://claude.ai/code/session_x'), ['ok']);
  assert.deepEqual(ev('随便一句话 remote control 没有断'), []);
  // 自动连上的会话只在状态栏放 /rc 链接(原始输出实测)
  assert.deepEqual(ev('\x1b]8;id=u-1;https://claude.ai/code/session_014cD8dFM3aHGHoANM96Q7sa?from=cli\x1b\\ /rc \x1b]8;;\x1b\\'), ['ok']);
});

test('认断线:带颜色码、被切成两块到达也认;已经认过的旧字不重复算', () => {
  let r = rc.rcScan('', "\x1b[31mCouldn't reconnect to your Remote Con");
  assert.deepEqual(r.events, []);
  r = rc.rcScan(r.tail, 'trol\x1b[0m session. Retry');
  assert.deepEqual(r.events, ['lost']);
  r = rc.rcScan(r.tail, ' 后面又来了别的字');
  assert.deepEqual(r.events, [], '尾巴里的旧提示不再触发');
  r = rc.rcScan(r.tail, '\x1b[2K\x1b[1G/remote-control\x1b[3C is active');
  assert.deepEqual(r.events, ['ok']);
  assert.ok(r.tail.length <= 400);
});

test('启动命令里的远程会话名:单引号写两遍,空名不加', () => {
  assert.equal(rc.rcNameArg("三月's 项目"), " --remote-control='三月''s 项目'");
  assert.equal(rc.rcNameArg('-测试名'), " --remote-control='-测试名'");
  assert.equal(rc.rcNameArg('   '), '');
  assert.equal(rc.rcNameArg('x', () => ''), '');
});

test('只在用户自己开了「启动时自动连远程控制」时才加', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-'));
  const f = path.join(d, 'settings.json');
  fs.writeFileSync(f, '{"remoteControlAtStartup": true}');
  assert.equal(rc.rcAtStartup(f), true);
  fs.writeFileSync(f, '{"remoteControlAtStartup": "true"}');
  assert.equal(rc.rcAtStartup(f), false);
  fs.writeFileSync(f, '{bad json');
  assert.equal(rc.rcAtStartup(f), false);
  assert.equal(rc.rcAtStartup(path.join(d, 'none.json')), false);
  assert.match(MAIN, /if \(!cmdOverride && sid && rcUser && rcNameSupported\) cmd \+= rcwatch\.rcNameArg\(/);
  assert.match(MAIN, /rcNameSupported = \/--remote-control \\\[name\\\]\/\.test/);
  assert.match(MAIN, /if \(m && m\.rcUser\) \{/);
});

test('上次的提问:跳过工具结果、命令回显、系统提醒、元信息,取最后一条人发的话', () => {
  const L = o => JSON.stringify(o);
  const lines = [
    L({ type: 'user', message: { role: 'user', content: '第一句' }, timestamp: '2026-11-25T01:00:00Z' }),
    L({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: '好' }] } }),
    L({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: '把口播稿改短到 90 秒<system-reminder>别管</system-reminder>' }] }, timestamp: '2026-11-25T02:00:00Z' }),
    L({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', content: 'x' }] } }),
    L({ type: 'user', isMeta: true, message: { role: 'user', content: 'Caveat: The messages below were generated' } }),
    L({ type: 'user', message: { role: 'user', content: '<command-name>/clear</command-name>' } }),
    L({ type: 'user', message: { role: 'user', content: '<local-command-stdout></local-command-stdout>' } }),
    '{半截坏行'
  ];
  const r = rc.lastPromptFrom(lines);
  assert.equal(r.text, '把口播稿改短到 90 秒');
  assert.equal(r.at, Date.parse('2026-11-25T02:00:00Z'));
  assert.equal(rc.lastPromptFrom([]), null);
  // Claude Code 自己写的 last-prompt 记录:比它前面的 user 记录新,优先
  const withLp = lines.concat([L({ type: 'last-prompt', lastPrompt: '  真正的上一句  ', sessionId: 'x' }), L({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', content: 'y' }] } })]);
  assert.deepEqual(rc.lastPromptFrom(withLp), { text: '真正的上一句', at: 0 });
});

test('上次的提问:读真文件末尾,大文件只读最后一段且丢掉半截首行', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-'));
  const f = path.join(d, 's.jsonl');
  const pad = JSON.stringify({ type: 'assistant', message: { content: 'x'.repeat(1000) } });
  const rows = [];
  for (let i = 0; i < 700; i++) rows.push(pad);
  rows.push(JSON.stringify({ type: 'user', message: { role: 'user', content: '最后一问' }, timestamp: '2026-11-25T03:00:00Z' }));
  fs.writeFileSync(f, rows.join('\n') + '\n');
  assert.equal(rc.lastPrompt(f).text, '最后一问');
  assert.equal(rc.lastPrompt(path.join(d, 'none.jsonl')), null);
});

test('接线:主进程认断线发给界面;界面断了才补、连着不补、同一对话两个终端不补、交接时不补、屏幕上真有提示才补', () => {
  assert.match(MAIN, /const r = rcwatch\.rcScan\(m\.rcTail, d\);/);
  assert.match(MAIN, /rcwatch\.otherHolderAlive\(path\.join\(P\.CLAUDE_HOME, 'sessions'\), m\.sid, own && own\.pid, rcwatch\.pidAlive, m\.spawnAt - 1000\) \? 'busy' : 'lost'/);
  assert.match(MAIN, /win\.webContents\.send\('cc:rc', \{ id, events: evs \}\)/);
  const blk = HTML.slice(HTML.indexOf('// <rc-auto>'), HTML.indexOf('// </rc-auto>'));
  assert.match(blk, /if \(!rcAuto \|\| !t \|\| t\.rcFixing \|\| t\.rcOn\) return;/);
  assert.match(blk, /Date\.now\(\) - \(t\.rcFixAt \|\| 0\) < 10 \* 60e3/);
  assert.match(blk, /termTabs\.some\(x => x !== t && x\.sid && x\.sid === t\.sid\)/);
  assert.match(blk, /!\(hoRun && hoRun\.id === t\.id\)/);
  assert.match(blk, /await refreshCcSess\(\)/);
  assert.match(blk, /if \(!ready \|\| !rcNoticeOnScreen\(t\)\) return;/);
  assert.match(blk, /!\/\^\\s\*●\/\.test\(l\)/);
  assert.doesNotMatch(blk, /rcRetitle|\\x1b\[A/, '不再去点菜单');
  assert.match(HTML, /if \(hub\.onRcEvent\) hub\.onRcEvent\(rcEvent\);/);
});

test('占着这条对话的进程:活着就不抢,死了 / 是自己才算可以补', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rcs-'));
  fs.writeFileSync(path.join(d, '100.json'), JSON.stringify({ pid: 100, sessionId: 'S' }));
  fs.writeFileSync(path.join(d, '200.json'), JSON.stringify({ pid: 200, sessionId: 'S' }));
  fs.writeFileSync(path.join(d, '300.json'), JSON.stringify({ pid: 300, sessionId: 'X' }));
  fs.writeFileSync(path.join(d, '400.json'), '{坏');
  assert.equal(rc.otherHolderAlive(d, 'S', 100, pid => pid === 200), true);
  assert.equal(rc.otherHolderAlive(d, 'S', 100, () => false), false);
  assert.equal(rc.otherHolderAlive(d, 'S', 200, pid => pid === 200), false, '自己不算');
  assert.equal(rc.otherHolderAlive(d, 'S', 100, pid => pid === 300), false, '别的对话不算');
  assert.equal(rc.otherHolderAlive(d, '', 100, () => true), false);
  // 还不知道自己进程号时:在这个终端打开之后才启动的那条是自己
  fs.writeFileSync(path.join(d, '500.json'), JSON.stringify({ pid: 500, sessionId: 'N', startedAt: 2000 }));
  assert.equal(rc.otherHolderAlive(d, 'N', undefined, () => true, 1500), false);
  assert.equal(rc.otherHolderAlive(d, 'N', undefined, () => true, 2500), true, '比终端早启动的才是别人');
  assert.equal(rc.otherHolderAlive(path.join(d, 'none'), 'S', 1, () => true), false);
});

test('接线:网址悬停出「浏览器打开 / 谷歌浏览器 / 复制网址」,找不到 Chrome 退回默认浏览器;主进程只开 http(s)', () => {
  assert.match(HTML, /<button data-a="chrome">谷歌浏览器<\/button>/);
  assert.match(HTML, /if \(!ok\) \{ openTermLink\(p\); hubToast\('没找到谷歌浏览器,已用默认浏览器打开'\); \}/);
  assert.match(MAIN, /ipcMain\.handle\('app:openChrome', \(e, url\) => \{\r?\n  if \(!\/\^https\?:\\\/\\\/\/i\.test/);
  assert.match(MAIN, /ipcMain\.handle\('hub:lastPrompt'/);
});
