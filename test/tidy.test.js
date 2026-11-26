// 项目 / 会话整理(2026-11-25):会话工作目录读全文、按天数自动清旧会话、关掉闲置终端
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const MAIN = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');

function freshData(home) {
  // APPDATA 也要换:总控的项目清单 / 会话标题存在 APPDATA 下。只换 USERPROFILE 的话测试会写进真实的 projects.json(2026-11-25 出过一次事故)
  process.env.USERPROFILE = home; process.env.HOME = home; process.env.APPDATA = path.join(home, "AppData", "Roaming");
  for (const k of Object.keys(require.cache)) if (/[\\/]lib[\\/]/.test(k)) delete require.cache[k];
  return require('../lib/data.js');
}

test('撞名文件夹:工作目录在 32KB 之后的会话也按真实目录归属,不再算给每个撞名项目', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tidy-'));
  const data = freshData(home);
  const slug = 'F--claude-project-----';
  const dir = path.join(data.CLAUDE_PROJECTS, slug);
  fs.mkdirSync(dir, { recursive: true });
  const big = JSON.stringify({ type: 'user', message: { content: 'x'.repeat(40000) } });
  fs.writeFileSync(path.join(dir, '11111111-1111-1111-1111-111111111111.jsonl'), big + '\n' + JSON.stringify({ cwd: 'F:\\claude-project\\项目雷达', type: 'user', message: { content: '雷达' } }) + '\n');
  fs.writeFileSync(path.join(dir, '22222222-2222-2222-2222-222222222222.jsonl'), JSON.stringify({ cwd: 'F:\\claude-project\\老孙校招', type: 'user', message: { content: '校招的事' } }) + '\n' + 'y'.repeat(300));
  const a = data.getSessions(slug, '', 'F:\\claude-project\\老孙校招', true).map(s => s.sid.slice(0, 8));
  assert.deepEqual(a, ['22222222']);
  const b = data.getSessions(slug, '', 'F:\\claude-project\\项目雷达', true).map(s => s.sid.slice(0, 8));
  assert.deepEqual(b, ['11111111']);
});

test('按天数清旧会话:只清超过天数的、属于这个项目的;改过名的、开着的、主会话不碰;移进 .trash', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tidy2-'));
  const data = freshData(home);
  const slug = 'F--x';
  const dir = path.join(data.CLAUDE_PROJECTS, slug);
  fs.mkdirSync(dir, { recursive: true });
  const mk = (sid, cwd, ageDays) => {
    const f = path.join(dir, sid + '.jsonl');
    fs.writeFileSync(f, JSON.stringify({ cwd, type: 'user', message: { content: 'hi' } }) + '\n' + 'z'.repeat(300));
    const t = (Date.now() - ageDays * 864e5) / 1000; fs.utimesSync(f, t, t);
  };
  const S = n => n.repeat(8) + '-' + n.repeat(4) + '-' + n.repeat(4) + '-' + n.repeat(4) + '-' + n.repeat(12);
  mk(S('a'), 'F:\\x', 10);      // 旧 → 清
  mk(S('b'), 'F:\\x', 2);       // 新 → 留
  mk(S('c'), 'F:\\other', 30);  // 别的项目的 → 留
  mk(S('d'), 'F:\\x', 30);      // 开着 → 留
  mk(S('e'), 'F:\\x', 30);      // 主会话 → 留
  const p = { path: 'F:\\x', sessSlug: slug, mainSession: S('e'), autoPruneDays: 7 };
  assert.equal(data.pruneSessions(p, new Set([S('d')])), 1);
  assert.ok(fs.existsSync(path.join(dir, '.trash', S('a') + '.jsonl')));
  assert.deepEqual(fs.readdirSync(dir).filter(f => f.endsWith('.jsonl')).sort(), [S('b'), S('c'), S('d'), S('e')].map(x => x + '.jsonl').sort());
  assert.equal(data.pruneSessions({ path: 'F:\\x', sessSlug: slug }, new Set()), 0, '没设天数不清');
  assert.equal(data.pruneSessions({ path: 'F:\\x', sessSlug: slug, autoPruneDays: true }, new Set()), 0, 'true 不当成 1 天');
  // 读不到工作目录的会话不清
  const nocwd = path.join(dir, S('f') + '.jsonl');
  fs.writeFileSync(nocwd, JSON.stringify({ type: 'summary', summary: 'x' }) + '\n' + 'q'.repeat(300));
  const old = (Date.now() - 30 * 864e5) / 1000; fs.utimesSync(nocwd, old, old);
  assert.equal(data.pruneSessions(p, new Set([S('d')])), 0);
  assert.ok(fs.existsSync(nocwd));
});

test('真走一遍:getProjects 带出 autoPruneDays,主进程那样过滤后能清', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tidy3-'));
  const data = freshData(home);
  const P = require('../lib/paths.js');
  assert.ok(P.PROJECTS_JSON.startsWith(home), "项目清单必须在临时目录里,否则会盖掉真实的");
  fs.mkdirSync(path.dirname(P.PROJECTS_JSON), { recursive: true });
  const slug = 'F--r';
  fs.writeFileSync(P.PROJECTS_JSON, JSON.stringify([{ name: 'r', short: 'r', path: 'F:\\r', sessSlug: slug, memSlug: slug, autoPruneDays: 7 }, { name: 'q', short: 'q', path: 'F:\\q', sessSlug: 'F--q', memSlug: 'F--q' }]));
  const dir = path.join(data.CLAUDE_PROJECTS, slug);
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.jsonl');
  fs.writeFileSync(f, JSON.stringify({ cwd: 'F:\\r', type: 'user', message: { content: 'x' } }) + '\n' + 'z'.repeat(300));
  const t0 = (Date.now() - 9 * 864e5) / 1000; fs.utimesSync(f, t0, t0);
  const ps = data.getProjects().filter(p => p.autoPruneDays);
  assert.deepEqual(ps.map(p => p.short), ['r']);
  assert.equal(data.pruneSessions(ps[0], new Set()), 1);
});

test('工作目录在很后面:分块往后扫也找得到', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tidy4-'));
  const data = freshData(home);
  const dir = path.join(data.CLAUDE_PROJECTS, 'F--w');
  fs.mkdirSync(dir, { recursive: true });
  const big = JSON.stringify({ type: 'user', message: { content: 'x'.repeat(2500000) } });
  fs.writeFileSync(path.join(dir, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb.jsonl'), big + '\n' + JSON.stringify({ cwd: 'F:\\w', type: 'user', message: { content: 'y' } }) + '\n');
  assert.deepEqual(data.getSessions('F--w', '', 'F:\\w', true).map(s => s.sid.slice(0, 8)), ['bbbbbbbb']);
  assert.deepEqual(data.getSessions('F--w', '', 'F:\\v', true), []);
});

test('接线:主进程启动后和每 6 小时清一次;「⋯」里能关掉闲置终端且先确认', () => {
  assert.match(MAIN, /for \(const p of data\.getProjects\(\)\) if \(p\.autoPruneDays\) data\.pruneSessions\(p, keep\);/);
  assert.match(MAIN, /setInterval\(prune, 6 \* 3600e3\);/);
  assert.match(MAIN, /for \(const t of data\.getOpenTabs\(\)\.tabs\) if \(t && t\.sid\) keep\.add\(t\.sid\);/);
  assert.match(HTML, /label: '关掉 3 天没动的终端…', run: \(\) => closeIdleTerms\(3\)/);
  const f = HTML.slice(HTML.indexOf('async function closeIdleTerms(days) {'), HTML.indexOf('function toggleThemes() {'));
  assert.match(f, /if \(!confirm\(/);
  assert.match(f, /!busy\(t\)/);
});
