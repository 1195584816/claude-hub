// 远程控制(Remote Control)看门 + 会话名同步 + 「上次的提问」读取(2026-11-25)
//
// 三月:「很多会话要我手动输入 remote control 才能推到手机,过一段时间又断了」「手机 app 看到的会话名跟总控不一样」。
// 实证(扫最近 200 个会话记录):断线提示八成是「连不回(--resume)」和「另一个 Claude Code 占着」,
// 都出现在会话停了很久后被重新打开时;Claude Code 碰到这两种不会自己重试,只能手动敲 /remote-control。
// 官方文档:远程会话标题优先取 --remote-control / /remote-control 传的名字;已连着时再敲 /remote-control 只弹菜单不改名(实测)。
//
// 这里只放纯逻辑,主进程和测试都用:
//   rcScan    —— 从终端输出里认出「断了 / 要登录 / 连上了」
//   rcNameArg —— 启动命令后面拼的 --remote-control '名字'
//   rcAtStartup —— 用户有没有在 ~/.claude/settings.json 开「启动时自动连远程控制」(没开的人一律不碰)
//   lastPromptFrom —— 从会话记录末尾找出「上次你发给 Claude 的话」
const fs = require('fs');

// 去掉终端控制序列,只留文字
function plain(s) {
  return String(s || '')
    .replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '')       // OSC
    .replace(/\x1b\[[0-9;?]*[ -\/]*[@-~]/g, ' ')            // CSI(光标移动换成空格,别把两段字粘在一起)
    .replace(/\x1b[@-Z\\-_]/g, '')
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, ' ');
}

const RE = {
  // 要登录:「Remote Control disconnected — /login」「Claude.ai login expired」→ 只提示
  login: /Remote\s*Control\s*disconnected\s*[—-][^\n]{0,120}?(login\s*expired|\/login)/i,
  // 意外断线(Claude Code 不会自己重试,原话都叫人 run /remote-control):
  //   连不回(--resume 重开时最多)/ 连不上服务器(心跳失败)
  // 不认:人自己在菜单里点的「Remote Control disconnected.」、被别处接管(code 4090)、/clear 换对话(moving to another conversation)
  lost: /Couldn'?t\s*reconnect\s*to\s*your\s*Remote\s*Control\s*session|could\s*not\s*reach\s*the\s*Remote\s*Control\s*server|Remote\s*Control\s*disconnected\s*[—-]\s*run\s*\/remote-control\s*to\s*reconnect/i,
  // 「另一个 Claude Code 占着这条对话」:要先查那个进程还活不活(活着就是别的终端在用,不抢),见 main.js
  held: /Remote\s*Control\s*not\s*started\s*here/i,
  // 人自己在菜单里点的断开(后面紧跟句号,没有原因)→ 只记成「没连」,不补
  off: /Remote\s*Control\s*disconnected\s*\./i,
  ok: /\/remote-control\s*is\s*active/i,
  okLink: /claude\.ai\/code\/session_[A-Za-z0-9]+\?from=cli/,
};

// tail:上次留下的一小截文字(提示可能被切成两块到达)。只认「这次新到的字」里出现的,滚动历史里的旧提示不重复算。
// 返回 { tail, events:[ 'lost' | 'held' | 'off' | 'login' | 'ok' ] }
function rcScan(tail, chunk) {
  const prev = String(tail || '');
  const text = prev + plain(chunk);
  const events = [];
  const fresh = (re) => {
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    let m, hit = false;
    while ((m = g.exec(text))) { if (m.index + m[0].length > prev.length) hit = true; if (!m[0].length) g.lastIndex++; }
    return hit;
  };
  if (fresh(RE.login)) events.push('login');
  else if (fresh(RE.lost)) events.push('lost');
  else if (fresh(RE.held)) events.push('held');
  else if (fresh(RE.off)) events.push('off');
  // 启动时自动连上的会话不打印「is active」,只在底部状态栏放一个 /rc 链接(OSC 8,指向 claude.ai/code/session_…?from=cli)。
  // 去颜色码会把链接一起去掉,所以在原始输出里认(2026-11-25 抓原始输出实测)
  if (fresh(RE.ok) || RE.okLink.test(String(chunk || ''))) events.push('ok');
  return { tail: text.slice(-400), events };
}

// 「占着这条对话」的另一个 Claude Code 还活着吗(读 ~/.claude/sessions/*.json 的登记,排除自己这个进程)
// notBefore:这个终端打开的时间。登记里在它之后才启动的就是这个终端自己的 Claude(刚启动时总控还不知道它的进程号,
// 不排除的话会把自己当成「别人占着」,这一类就永远不补 —— 验收第 2 轮抓到)
function otherHolderAlive(sessionsDir, sid, myPid, alive, notBefore) {
  if (!sid) return false;
  let files = [];
  try { files = fs.readdirSync(sessionsDir).filter(f => /^\d+\.json$/.test(f)); } catch { return false; }
  for (const f of files) {
    let d;
    try { d = JSON.parse(fs.readFileSync(require('path').join(sessionsDir, f), 'utf8')); } catch { continue; }
    if (!d || d.sessionId !== sid || !d.pid || d.pid === myPid) continue;
    if (notBefore && Number(d.startedAt) >= notBefore) continue;
    if (alive(d.pid)) return true;
  }
  return false;
}
function pidAlive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e && e.code === 'EPERM'; } }

// 启动命令后面拼的远程会话名;PowerShell 单引号里单引号写两遍。名字清洗沿用 ccname.wantName
// 写成 --remote-control='名字':名字是可选参数,分开写时以 - 开头的名字会被当成别的选项(验收实测「-测试名」起不来)
function rcNameArg(name, clean) {
  const n = clean ? clean(name) : String(name || '').trim();
  return n ? ` --remote-control='${n.replace(/'/g, "''")}'` : '';
}

function rcAtStartup(settingsPath) {
  try { return JSON.parse(fs.readFileSync(settingsPath, 'utf8')).remoteControlAtStartup === true; } catch { return false; }
}

// 会话记录(jsonl)的若干行 → 最后一条「人发的话」。跳过工具结果、命令回显、系统提醒、元信息。
function lastPromptFrom(lines) {
  for (let i = lines.length - 1; i >= 0; i--) {
    let d;
    try { d = JSON.parse(lines[i]); } catch { continue; }
    // Claude Code 每一轮都会在末尾附近写一条 last-prompt(原样存着人上次发的话)——最准,优先用。
    // 实测(2026-11-25 本会话):最近 512KB 里的 user 记录全是工具结果,真正的提问在更前面,只靠 user 记录会读不到
    if (d && d.type === 'last-prompt' && typeof d.lastPrompt === 'string' && d.lastPrompt.trim()) return { text: d.lastPrompt.trim(), at: 0 };
    if (!d || d.type !== 'user' || d.isMeta || d.isSidechain) continue;
    const msg = d.message || {};
    if (msg.role && msg.role !== 'user') continue;
    let text = '';
    if (typeof msg.content === 'string') text = msg.content;
    else if (Array.isArray(msg.content)) {
      if (msg.content.some(c => c && c.type === 'tool_result')) continue;
      text = msg.content.filter(c => c && c.type === 'text').map(c => c.text || '').join('\n');
    }
    text = text.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').trim();
    if (!text) continue;
    if (/^<(command-name|command-message|local-command|bash-input|bash-stdout|task-notification)/.test(text)) continue;
    if (/^Caveat: The messages below/.test(text)) continue;
    return { text, at: d.timestamp ? Date.parse(d.timestamp) || 0 : 0 };
  }
  return null;
}

// 读会话记录末尾一段(大文件只读最后 512KB)。文件大小和修改时间没变就用上次的结果(卡片每 5 秒刷一次)
const LP_CACHE = new Map();
function lastPrompt(file) {
  try {
    const st = fs.statSync(file);
    const c = LP_CACHE.get(file);
    if (c && c.size === st.size && c.mtime === st.mtimeMs) return c.r;
    const n = Math.min(st.size, 512 * 1024);
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(n);
    fs.readSync(fd, buf, 0, n, st.size - n);
    fs.closeSync(fd);
    const lines = buf.toString('utf8').split('\n');
    if (st.size > n) lines.shift();          // 第一行可能只读到半截
    const r = lastPromptFrom(lines);
    if (LP_CACHE.size > 50) LP_CACHE.clear();
    LP_CACHE.set(file, { size: st.size, mtime: st.mtimeMs, r });
    return r;
  } catch { return null; }
}

module.exports = { plain, rcScan, rcNameArg, rcAtStartup, otherHolderAlive, pidAlive, lastPromptFrom, lastPrompt };
