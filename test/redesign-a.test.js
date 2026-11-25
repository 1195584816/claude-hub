// A 改版(2026-11-25):技能菜单 / 会话标题拆分 / 记忆中文标题 / 终端左侧图标条 / 插件技能读取 / 分屏删除。
// 纯函数都从 index.html 里按标记截真源码跑。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const cut = (a, b) => {
  const i = HTML.indexOf(a), j = HTML.indexOf(b);
  assert.ok(i >= 0 && j > i, '找不到标记 ' + a);
  return HTML.slice(i, j);
};
const sk = new Function(cut('// <skill-filter>', '// </skill-filter>') + '\nreturn { skFilter, skRemember };')();
const sessTitleParts = new Function(cut('// <sess-title-parts>', '// </sess-title-parts>') + '\nreturn sessTitleParts;')();
const memTitles = new Function(cut('// <mem-titles>', '// </mem-titles>') + '\nreturn memTitles;')();
const rail = new Function('store', cut('// <proj-rail>', '// </proj-rail>') + '\nreturn { railProjects, railLetter };')({ get: (k, d) => d });

const ITEMS = [
  { name: 'superpowers:brainstorming', desc: '动手前先把需求和设计聊清楚', src: 'superpowers', grp: '插件' },
  { name: 'superpowers:systematic-debugging', desc: '遇到 bug 先找根因', src: 'superpowers', grp: '插件' },
  { name: 'shipin', desc: '做视频前先读标准', src: '全局技能', grp: '全局技能' },
  { name: 'fenxi', desc: '拉近 14 天数据复盘', src: '全局技能', grp: '全局技能' },
  { name: 'reflect', desc: '灵魂拷问', src: '命令', grp: '斜杠命令' },
  { name: 'deploy', desc: '本项目发版', src: '本项目', grp: '本项目技能' }
];

test('技能菜单:没输字按组排,最近用过排最前且后面不重复', () => {
  const r = sk.skFilter(ITEMS, '', ['shipin', '不存在的']);
  assert.deepEqual(r.map(x => x.name), ['shipin', 'superpowers:brainstorming', 'superpowers:systematic-debugging', 'fenxi', 'reflect', 'deploy']);
  assert.equal(r[0].grp, '最近用过');
  assert.equal(r.filter(x => x.name === 'shipin').length, 1);
});

test('技能菜单:输字搜名字、说明、来源,名字开头命中(含「插件:」后面)排前', () => {
  assert.deepEqual(sk.skFilter(ITEMS, '复盘', []).map(x => x.name), ['fenxi']);
  assert.deepEqual(sk.skFilter(ITEMS, 'DEBUG', []).map(x => x.name), ['superpowers:systematic-debugging']);
  const r = sk.skFilter(ITEMS, 's', []);
  assert.equal(r[0].name, 'superpowers:brainstorming');      // 名字以 s 开头
  assert.ok(r.every(x => x.grp === ''), '搜索结果不分组');
  assert.deepEqual(sk.skFilter(ITEMS, '没有这个词', []), []);
});

test('技能菜单:最近用过去重、新的排最前、最多 6 个', () => {
  assert.deepEqual(sk.skRemember(['a', 'b', 'c'], 'b'), ['b', 'a', 'c']);
  assert.deepEqual(sk.skRemember(['1', '2', '3', '4', '5', '6'], '7'), ['7', '1', '2', '3', '4', '5']);
  assert.deepEqual(sk.skRemember(null, 'x'), ['x']);
});

test('技能菜单接线:点了只填不发(不带回车),Ctrl+Shift+K 打开,不抢 Ctrl+K', () => {
  assert.match(HTML, /hub\.termInput\(t\.id, '\/' \+ x\.name \+ ' '\);/);
  assert.doesNotMatch(cut('function skPick(i) {', 'function toggleThemes() {'), /\\r/);
  assert.match(HTML, /e\.ctrlKey && e\.shiftKey && \(e\.key === 'k' \|\| e\.key === 'K'\)\) \{ e\.preventDefault\(\); e\.stopPropagation\(\); openSkills\(\); return false; \}/);
  assert.doesNotMatch(HTML, /e\.ctrlKey && !e\.shiftKey && \(e\.key === 'k'/);
});

test('会话标题:「先读交接文件 路径\\交接_x.md ,读完…」拆成前缀 + 文件名;别的标题原样', () => {
  assert.deepEqual(sessTitleParts('先读交接文件 F:\\claude-project\\交接_2026-11-21_0523_清空前.md ,读完按里面写的接着做'), { pfx: '交接文件', main: '交接_2026-11-21_0523_清空前' });
  assert.deepEqual(sessTitleParts('先读交接 D:/x/y/交接_封面.md'), { pfx: '交接文件', main: '交接_封面' });
  assert.deepEqual(sessTitleParts('读交接文件:交接_a.md'), { pfx: '交接文件', main: '交接_a' });
  assert.deepEqual(sessTitleParts('把第 4 期口播稿改短到 90 秒'), { pfx: '', main: '把第 4 期口播稿改短到 90 秒' });
  assert.deepEqual(sessTitleParts('先读交接文件再说'), { pfx: '', main: '先读交接文件再说' });
  assert.deepEqual(sessTitleParts(undefined), { pfx: '', main: '' });
});

test('记忆中文标题:从 MEMORY.md 的 [标题](文件.md) 取,一行多个也认,先出现的为准', () => {
  const idx = '# Memory\n- [使用中文沟通](feedback_language.md) — 始终中文\n- 流程:[短剧三步走](feedback_drama.md) · [先看图](sub/feedback_img.md)\n- [重复](feedback_language.md)\n- 没链接的一行';
  assert.deepEqual(memTitles(idx), { 'feedback_language.md': '使用中文沟通', 'feedback_drama.md': '短剧三步走', 'feedback_img.md': '先看图' });
  assert.deepEqual(memTitles(''), {});
});

test('终端左侧图标条:只列当前项目、开着终端的、有未读的;字母开头大写', () => {
  const P = [{ path: 'a', short: 'alpha' }, { path: 'b', short: '视频' }, { path: 'c', short: 'c' }, { path: 'd', short: 'd' }];
  const tabs = [{ projPath: 'b' }];
  const un = p => (p.path === 'c' ? 2 : 0);
  assert.deepEqual(rail.railProjects(P, tabs, un, 'a').map(p => p.path), ['a', 'b', 'c']);
  assert.equal(rail.railLetter('alpha'), 'A');
  assert.equal(rail.railLetter('视频二创'), '视');
  assert.equal(rail.railLetter(''), '?');
});

test('插件技能:只认登记的安装目录、enabledPlugins=false 的跳过,名字是「插件:技能」,头里有 name 用 name', () => {
  const { listPluginItems } = require('../lib/data.js');
  const J = path.join;
  const files = {
    [J('/p/sp', 'skills')]: ['brain', 'nofile'],
    [J('/p/sp', 'skills', 'brain', 'SKILL.md')]: '---\nname: brainstorming\ndescription: think first\n---\nbody',
    [J('/p/sp', 'commands')]: ['go.md', 'x.txt'],
    [J('/p/sp', 'commands', 'go.md')]: '---\ndescription: run it\n---',
    [J('/p/old', 'skills')]: ['stale'],
    [J('/p/old', 'skills', 'stale', 'SKILL.md')]: '---\ndescription: old version\n---',
    [J('/p/off', 'skills')]: ['z'],
    [J('/p/off', 'skills', 'z', 'SKILL.md')]: '---\ndescription: z\n---'
  };
  const reg = { plugins: { 'superpowers@m': [{ installPath: '/p/old' }, { installPath: '/p/sp' }], 'offp@m': [{ installPath: '/p/off' }] } };
  const r = listPluginItems(reg, { 'offp@m': false }, d => files[J(d)] || [], f => (J(f) in files ? files[J(f)] : null));
  assert.deepEqual(r.map(x => [x.name, x.kind, x.desc]), [
    ['superpowers:brainstorming', 'skill', 'think first'],
    ['superpowers:go', 'cmd', 'run it']
  ]);
  assert.deepEqual(listPluginItems(null, null, () => [], () => null), []);
});

test('分屏已删:没有分屏按钮和 cycleSplit,applySplit 只剩单屏', () => {
  assert.doesNotMatch(HTML, /id="splitbtn"/);
  assert.doesNotMatch(HTML, /function cycleSplit/);
  assert.doesNotMatch(HTML, /hub_split/);
  const a = cut('function applySplit() {', 'function gotoTerm(projPath) {');
  assert.doesNotMatch(a, /splitN/);
});

test('上下文条在终端工具条里,不在顶栏;顶栏有「⋯」更多菜单', () => {
  const top = cut('<div class="topbar"', '<div class="ctxmenu" id="ctxmenu">');
  assert.doesNotMatch(top, /id="ctxpill"/);
  assert.match(top, /id="morebtn"/);
  const bar = cut('<div class="termbar">', '<div id="termHost"></div>');
  assert.match(bar, /id="ctxpill"/);
  assert.match(bar, /id="skillbtn"/);
  assert.match(bar, /id="hoBtn"/);
});

test('验收修复:切到别的项目的终端,右栏跟着换;回面板时中栏会话列表不是这个项目的就重载', () => {
  assert.match(HTML, /if \(t\.projPath !== curPath\) \{ curPath = t\.projPath; renderRight\(\); \}/);
  const sd = cut('function showDash() {', 'function backToDash() {');
  assert.match(sd, /if \(curPath && curPath !== sessPath\) \{ lastView\[curPath\] = 'dash'; store\.set\('hub_lastview', lastView\); selProj\(curPath\); \}/);
  assert.match(HTML, /function renderSessions\(focusSid\) \{\r?\n  if \(sessPath && sessPath !== curPath\) return;/);
  assert.match(HTML, /'#drop, #themedrop, #usagedrop, #bellbtn, #themebtn, #usagepill, #quotapill, #morebtn'/);
  assert.match(HTML, /<div class="topspc"><\/div>/);
  assert.match(HTML, /async function selProj\(path, focusSid\) \{\r?\n  curPath = path;\r?\n  sessPath = path;/);
});

test('验收修复:技能菜单不列 Claude Code 里关掉的技能;面板里打开时填进当前项目最近的终端', () => {
  assert.match(HTML, /\(pl \|\| \[\]\)\.filter\(x => !x\.off\)/);
  assert.match(HTML, /\(gs \|\| \[\]\)\.filter\(x => !x\.off\)/);
  const f = cut('function skTargetTab() {', 'async function openSkills() {');
  assert.match(f, /termTabs\.filter\(x => x\.projPath === curPath\)/);
  assert.match(HTML, /inp\.value = ''; skSel = 0; skAll = \[\]; skShown = \[\];/);
});

test('验收修复:插件同时有项目级和用户级安装时取用户级', () => {
  const { listPluginItems } = require('../lib/data.js');
  const J = path.join;
  const files = { [J('/u', 'skills')]: ['a'], [J('/u', 'skills', 'a', 'SKILL.md')]: '---\ndescription: user\n---', [J('/proj', 'skills')]: ['a'], [J('/proj', 'skills', 'a', 'SKILL.md')]: '---\ndescription: proj\n---' };
  const reg = { plugins: { 'x@m': [{ scope: 'user', installPath: '/u' }, { scope: 'project', installPath: '/proj' }] } };
  const r = listPluginItems(reg, {}, d => files[J(d)] || [], f => (J(f) in files ? files[J(f)] : null));
  assert.deepEqual(r.map(x => x.desc), ['user']);
});
