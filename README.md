# Claude 总控 · ClaudeHub

> 给 Claude Code 重度用户的桌面驾驶舱:**项目 / 会话 / 记忆一屏掌控,内嵌真终端,任务完成主动通知你,还能算清每一分 token 花在哪。**

Claude Code 很强,但项目一多就散了:会话记在哪、哪个跑完了、这个月烧了多少额度、上次那个坑记在哪条记忆里——全靠脑子记。ClaudeHub 把这些收进一个窗口。

![截图占位:把主界面截图放到 docs/screenshot.png](docs/screenshot.png)

## 它能干什么

**看得见全局**
- 左栏所有项目,可分组、可拖动排序;状态灯一眼看出:🟢 正在跑 / 🔴 有完成没看 / ⚪ 空闲
- 每个项目的会话列表、记忆、CLAUDE.md、技能,全在一个界面里翻

**跑得动活**
- **内嵌真终端**:跑的就是真的 `claude` CLI,TUI、权限弹窗、斜杠命令原样都在
- 多标签 / 专注模式(终端占满,两侧鼠标滑出) / 技能菜单(点一下把 /技能名 填进输入框)
- **Ctrl+V 直接贴图**:截图自动存盘并把路径填进输入框,回车就能让 Claude 看图
- 一键 worktree 隔离开会话;也能用 codex / gemini 打开同一项目
- **终端里的路径和网址按类型上色**(视频 / 图片 / 文件夹 / 其他),鼠标停在路径上弹小工具条:打开 / 打开所在文件夹 / **按住拖到微信、QQ 直接发文件**
- **🧾 交接并清空**:会话快满时一键让 Claude 写好交接文件 → `/clear` → 新的上下文先读交接再接着干,会话名字不变

**算得清账**
- 每个会话、每个项目、全部项目的 token 累计,点开看**逐轮消耗明细**
- 近 30 天趋势图、CSV 导出
- 直读官方订阅额度(当前会话 / 本周 / Fable 各自百分比 + 重置时间)

**不会漏活**
- 任何会话干完:提示音 + 顶栏横幅 + 未读红点,点一下直达那条会话
- 可转发到**企业微信群机器人 / 飞书机器人 / Server酱(微信)**——出门也知道跑完没

**找得到东西**
- **Ctrl+F 全局搜索**:跨所有项目搜对话内容,支持"只搜我说的 / 只搜 Claude 说的"
- Git 状态常驻:分支、未提交改动数、红绿 diff 直接看
- **会话之间互相认得**:总控里给会话起的名字会同步成 Claude Code 的会话名,别的会话 `@名字` 就能找到它;每个会话旁边显示会话号,点一下复制「名字 + 会话号 + 记录文件路径」,粘给别的会话就知道说的是哪个

## 安装

到 [Releases](../../releases) 下载 `ClaudeHub-x.y.z-win-x64.exe` 双击安装。目前仅 Windows;macOS / Linux 欢迎 PR。

首次启动会**自动扫描 `~/.claude/projects`** 生成你的项目列表,不用手写任何配置。

**需要先有 Claude Code**(总控是它的驾驶舱,自己不带)。电脑上还没装的话,第一次点「新会话」会弹出说明,点「一键安装」即用[官方安装程序](https://code.claude.com/docs/en/setup)装好并启动,接着按 Claude Code 自己的引导在浏览器里登录 Claude 账号(需要 Claude 付费订阅或 API 账号)。

### 完成通知需要一步手动配置

通知依赖 Claude Code 的 Stop 钩子。把 `hooks/claude-done-notify.ps1` 放到 `~/.claude/hooks/`,并在 `~/.claude/settings.json` 里加:

```json
{
  "hooks": {
    "Stop": [{ "hooks": [{
      "type": "command",
      "command": "powershell.exe -NoProfile -ExecutionPolicy Bypass -File %USERPROFILE%\\.claude\\hooks\\claude-done-notify.ps1",
      "timeout": 30
    }]}]
  }
}
```

## 自己构建

```bash
npm install
npm start                 # 开发运行
npx electron-builder --win   # 打安装包
```

想一起改代码:看 [CONTRIBUTING.md](CONTRIBUTING.md)(fork → 拉分支 → 提合并请求,审核通过后合并)。

### 网络:终端自动跟随系统代理

Claude Code 不看 Windows 的系统代理,只认 `HTTPS_PROXY` 环境变量 —— 所以「浏览器能上、Claude Code 连不上(403)」很常见。
总控开终端时会替你处理:系统代理开着、是 HTTP 代理、端口能连上,就**只给这个终端**带上 `HTTPS_PROXY` / `HTTP_PROXY`。

- 不改系统的环境变量,不影响别的软件;代理关了,之后新开的终端就不带。
- 你自己已经设过 `HTTPS_PROXY` / `HTTP_PROXY` 的话,总控不动它。
- 只有 SOCKS 的系统代理用不了(Claude Code 不支持 SOCKS),这种情况请自己设一个 HTTP 代理地址。

## 数据放在哪 / 隐私

- 客户端自己的配置在 `%APPDATA%/claude-hub/`(项目清单、通知配置、用量缓存)
- 会话与记忆**只读你本机的 `~/.claude/`**,原样不动
- 你在总控里给会话改的名字,会同步成 Claude Code 自己的会话名(别的会话靠它互相找):打开会话时带上官方的 `--name`;已经开着的,等它空闲、输入框是空的时候自动输入一句 `/rename 名字`,不会清掉你没发出去的字
- **不登录:没有任何遥测、不上传任何数据**,所有统计都在本地算
- **登录是可选的**,可以跳过,登不登录功能完全一样。登录只是让作者知道有多少人在用。
  登录后会发给作者账号服务器的只有这几样:**邮箱、客户端版本号、系统平台(如 win32)、登录次数、首次和最近使用时间**。
  会话内容、项目、记忆、用量统计一律不上传。登录状态存在 `%APPDATA%/claude-hub/auth.json`,退出登录即删除

## 和其它 Claude Code GUI 的区别

| | ClaudeHub | Opcode/Claudia | 官方桌面版 |
|---|---|---|---|
| 内嵌真终端 | ✅ | ✅ | ✅ |
| 本地 token 账本(逐轮/逐项目) | ✅ | 部分 | ❌ |
| 官方订阅额度显示 | ✅ | ❌ | ❌ |
| 完成通知转发(企微/飞书/微信) | ✅ | ❌ | ❌ |
| 跨项目记忆/技能浏览与编辑 | ✅ | 部分 | ❌ |
| 中文优先 | ✅ | ❌ | 部分 |
| 维护状态 | 活跃 | 已停更 | 官方 |

## 小九 / 外部代理本机控制 API

ClaudeHub内置仅监听`127.0.0.1`的机器控制API，可按项目和会话ID提交Claude任务、携带本机附件、查询状态与最终回复。默认使用`fork`模式继承历史但不占用GUI原会话，也不会覆盖终端里的未发送草稿。

**这个接口默认是关的**(v1.1.4 起新安装的电脑;普通使用用不到它)。要用的话,打开 `%APPDATA%/claude-hub/agent-api.json`,把 `enabled` 改成 `true`,重启总控。之前版本装过、配置文件里已经是开着的,保持原样。顶栏只在有任务正在通过它执行时才显示状态。

完整接口与安全说明见：[docs/agent-api.md](docs/agent-api.md)。

## License

[AGPL-3.0](LICENSE)。个人和公司内部使用完全自由;若你基于它二次开发并对外提供服务或分发,需同样开源你的修改。商业授权可联系作者。

## 致谢

xterm.js · node-pty · Electron · MiSans
