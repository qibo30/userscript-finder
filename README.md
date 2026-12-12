# 网站油猴脚本发现器

在当前网站一键查找可用的 **GreasyFork** 脚本。针对「打开是空的」「一直报网络错误」这一类网络问题做了多线路并发回退，国内网络下也能用。

> 本仓库是 [GreasyFork #539863](https://greasyfork.org/scripts/539863) v5.2 的修复与增强版（v6.2.2）。

## 问题背景

原版 v5.2 在部分网络环境下会显示「未找到适用于 xx 的脚本」，但实际上**请求根本没成功**。

根因在抓取层的异常处理：

```js
// v5.2
try {
    // ...GM_xmlhttpRequest 请求 greasyfork.org
} catch (e) {
    console.error(e);
    return [];          // ← 网络失败被当成「没有结果」
}
```

失败和「这个站点确实没有脚本」走的是同一个返回值，UI 也只能显示同一句话。于是用户看到的是「没有脚本」，真相是「没连上」。

此外 `greasyfork.org` 在部分网络下会被 **TLS/SNI 重置**（TCP 能连、证书握手中断），这种情况下无论怎么重试直连都不会成功，必须换线路。

## 安装

1. 安装 [Tampermonkey](https://www.tampermonkey.net/)（篡改猴）
2. 用 Tampermonkey 打开下面任意一个安装地址（国内网络请优先用镜像）：

| 线路 | 安装地址 |
| --- | --- |
| GitHub 官方 raw | `https://raw.githubusercontent.com/qibo30/userscript-finder/main/userscript-finder.user.js` |
| **国内镜像 ①** | `https://ghproxy.net/https://raw.githubusercontent.com/qibo30/userscript-finder/main/userscript-finder.user.js` |
| **国内镜像 ②** | `https://gh-proxy.com/https://raw.githubusercontent.com/qibo30/userscript-finder/main/userscript-finder.user.js` |

3. 任意网页右下角会出现 🔍 悬浮按钮，点击打开面板

> `raw.githubusercontent.com` 在国内通常直连不通（需要代理）。上面两个镜像实测国内可直连，返回内容与官方 raw 完全一致。

### 自动更新

脚本已内置 `@updateURL` / `@downloadURL`，Tampermonkey 会定期检查新版本：

- `@updateURL` 走 `ghproxy.net` 镜像（国内可直连）
- `@downloadURL` 走 `gh-proxy.com` 镜像

两个镜像都是同一条 raw 的转发，内容与 GitHub 官方完全一致（已验证 sha256 相同）。想改回官方地址，在 Tampermonkey 的脚本编辑页把这两行改掉即可。

### 装不上 / 一直提示无法访问？

1. 换另一个镜像地址重试（上面两个镜像轮流试）
2. 在 Tampermonkey 里手动新建脚本，把 `userscript-finder.user.js` 的内容整段粘贴进去保存（不依赖网络）
3. 检查 Tampermonkey 的「安全」设置里是否允许了 `@connect *`

## 使用

| 操作 | 效果 |
| --- | --- |
| 左键点 🔍 | 打开/关闭脚本列表面板 |
| 右键点 🔍 | 打开功能菜单（切换线路 / 重取 / 最小化 / 重置位置 / 隐藏 30 秒） |
| 双击 🔍 | 最小化 / 恢复图标 |
| 按住拖动 | 移动按钮位置（自动记忆，并夹在视口内） |
| `Alt` + `F` | 打开/关闭面板 |
| `Esc` | 关闭面板 |

面板内可调整：排序方式、显示条数（20 / 50 / 100 / 全部）、仅看近一年、结果内搜索。

## 多线路自动回退

脚本会**错峰并发**探测下列线路（每 300ms 放一条出去），谁先拿到能解析的结果就用谁，其余请求立刻中止。上次成功的线路会被记住，下次优先出发。

| 线路 | 说明 |
| --- | --- |
| **官方直连** | 直接请求 `greasyfork.org`，网络正常时最快 |
| **Jina 中转** | 经 `r.jina.ai` 读取页面，国内最常用的一条；可填免费 API Key 提高稳定性 |
| **CodeTabs 中转** | `api.codetabs.com` 公共反代，免费无需 Key |
| **AllOrigins 中转** | `api.allorigins.win` 公共反代，免费无需 Key |
| **自定义中转** | 你自己的反代/中转前缀，右键菜单里设置 |

**右键 🔍 → 「切换线路…」** 可展开子菜单手动指定线路：

- **自动（推荐）** — 并发探测，记住可用线路
- **官方直连 / Jina 中转 / CodeTabs / AllOrigins / 自定义中转** — 只用这一条，不再回退

手动指定后如果失败，会明确报出失败原因，并提示「切回自动」，不会静默换线路。

### 三种返回格式都能解析

中转站不一定会原样返回 HTML，所以解析层同时支持：

- **HTML** — `#browse-script-list` 等容器，能拿到安装量 / 评分 / 日期
- **JSON 包裹** — 有些中转会把页面塞进 `{ "contents": "..." }` 里
- **Markdown** — Jina 在忽略 `x-return-format` 时返回的就是 Markdown

> 这一点是 v6.2.0 的关键修复：以前只认 HTML，请求明明是 200 也会被判成「内容无法识别」→ 整条线路算失败 → 界面报网络错误。

### 线路全挂时怎么办

失败面板会列出**每条线路各自的失败原因**（401 要鉴权 / 403 被风控 / 429 被限流 / 5xx 中转异常 / 0 连接被切断），并给两个出口：

- **在浏览器里打开** — 直接把 by-site 页面丢给浏览器，手动查
- **切回自动 / 换一条线路**

如果诊断里 Jina 显示 `需要鉴权（HTTP 401）`，去 <https://jina.ai/reader/> 申请一个免费 Key，然后在 **右键 🔍 → 切换线路… → 设置 Jina API Key…** 填进去即可。

> ⚠️ Jina / CodeTabs / AllOrigins 都是第三方公共中转：内容会经过它们，有速率限制，也可能随时失效。介意的话请在右键菜单里配置自己的中转前缀。

## v5.2 → v6.1.1 修复清单

| # | 问题 | 修复 |
| --- | --- | --- |
| 1 | **核心**：请求失败与「确实没有脚本」返回同一个 `[]`，UI 显示同一句话 | 抓取层区分「线路失败」与「确实为空」，UI 分开显示并给出失败原因 |
| 2 | 直连被 TLS/SNI 重置时无路可走 | 多线路自动回退 + 记住可用线路 |
| 3 | 首次失败被 `container.dataset.loaded` 标记为「已加载」，永不重试 | 每次打开都可重试，新增「重试」按钮 |
| 4 | 按钮坐标不校验视口，存过屏外坐标就永久看不见，重置入口也跟着看不见 | 加载与窗口变化时自动夹回视口，并注册油猴菜单兜底 |
| 5 | `daily_installs` 被特判成不发 `sort` 参数，该选项实际无效 | 始终发送 `?sort=` |
| 6 | 无 `@noframes`，在每个 iframe 里各注入一套 UI | 加 `@noframes` |
| 7 | 强制「一年内更新」+ 固定 20 条，结果偏少偏旧 | 改为可选过滤 + 条数可调（默认 50） |
| 8 | 用 `innerHTML` 拼接第三方标题/描述，存在 XSS 风险 | 全部走 `textContent` |
| 9 | 广告位 `<li class="ad-entry">` 被解析成 `Untitled` 假条目 | 跳过广告位 |
| 10 | — | 新增结果内搜索、评分/日安装量展示、30 分钟结果缓存、`Alt+F` |

### v6.1.1

| # | 变更 |
| --- | --- |
| 11 | 增加 `@updateURL` / `@downloadURL`（走国内镜像），Tampermonkey 可自动检查更新 |
| 12 | 增加 `@homepageURL` / `@supportURL`，指向本仓库与 issue 页 |

### v6.2.0 — 修「无论挂不挂梯子都报网络错误」

| # | 问题 | 修复 |
| --- | --- | --- |
| 13 | **根因**：只有两条线路，且在国内同时失效 —— `greasyfork.org` 的 DNS 被污染 / TLS 被重置，直连必挂；`r.jina.ai` 匿名额度收紧后常返回 401/429。两条都死，挂不挂梯子都一样 | 线路扩到 4 条内置 + 自定义，并支持填 Jina API Key |
| 14 | 解析层只认 HTML。Jina 忽略 `x-return-format` 返回 Markdown、中转把页面包在 JSON 里时，请求明明 200 也被判成「内容无法识别」→ 整条线路算失败 | HTML / JSON / Markdown 三种格式都能解析 |
| 15 | 所有失败都只显示「连接失败」 | 按状态码分类：401 要鉴权 / 403 被风控 / 429 被限流 / 5xx 中转异常 / 0 连接被切断 |
| 16 | 串行等线路，4 条要转一两分钟 | 错峰并发（每 300ms 一条），谁先成功用谁，其余立刻中止 |
| 17 | 全挂后没有任何出口 | 失败页新增「在浏览器里打开 GreasyFork」 |
| 18 | `parseList` 里 `querySelector` 被调用两次、`description` 取值可能抛错 | 提到循环外只查一次 |

### v6.2.1 — 修「403 被 Cloudflare 挡住」

线上诊断暴露出新情况：直连拿到的不是「连接被切断」，而是 **HTTP 403**。也就是说 GreasyFork 其实连得上，是 Cloudflare 把 `GM_xmlhttpRequest` 的请求判成了自动化。

| # | 问题 | 修复 |
| --- | --- | --- |
| 19 | `GM_xmlhttpRequest` 默认是 `Accept` 为通配符的 XHR 请求，在 Cloudflare 的机器人评分里远低于真实页面导航 | 直连请求头改成文档导航的样子（`Accept` / `Accept-Language` / `Sec-Fetch-*` / `Upgrade-Insecure-Requests` / `Cache-Control`） |
| 20 | 403 只报状态码，但四种情况的处理方式完全不同 | 连响应体一起看，区分 Error 1020（IP 被拉黑）/ 人机验证缺 `cf_clearance` / Error 1015（限流）/ 普通 403 |
| 21 | 诊断详情只有一句话，看不出撞上哪种拦截页 | 每条线路附「返回片段」 |
| 22 | 失败页只给笼统的「网络无法访问 GreasyFork」 | 按命中类型只给一条最该做的动作：换节点 / 过一次验证 / 等几分钟 |

遇到 403 时按诊断提示操作：

- **Error 1020** → 出口 IP 被拉黑，脚本绕不过去，换一个代理节点（别用机房 IP 段），或先关代理直连试一次
- **人机验证（缺 `cf_clearance`）** → 点「在浏览器里打开」，等 GreasyFork 正常显示脚本列表后回来点「重试」；浏览器里过了验证会种下 cookie，扩展后续请求就能带上
- **Error 1015** → 被限流，等几分钟

### v6.2.2 — 真正解决 Cloudflare 的 JS 人机验证

线上回传的片段确认：不是 IP 被拉黑（没有 1020），而是 Cloudflare 的 JS 挑战 —— `Just a moment... Enable JavaScript and cookies to continue`。这种验证浏览器能过、扩展过不了，但**浏览器过了之后会种下 `cf_clearance` cookie，扩展带上它就能放行**。

| # | 问题 | 修复 |
| --- | --- | --- |
| 23 | 扩展请求拿不到 `cf_clearance`，永远停在「Just a moment...」 | 请求显式 `anonymous: false`，确保 cookie 随请求发出 |
| 24 | 用户得过验证、再自己回来点重试，容易错过时机 | 新增「过一次验证并自动重试」：自动开验证页，每 5 秒探一次，最多 60 秒，一放行立刻出结果 |
| 25 | 轮询可能在后台一直跑 | 手动刷新或关面板立刻停止轮询 |

> 如果点了「过一次验证并自动重试」60 秒还没结果，看新标签页里 GreasyFork 是否能正常显示脚本列表：能显示就说明 `cf_clearance` 没共享给扩展（部分隐私设置会隔离 cookie），把诊断发出来。

## 测试

测试用 [jsdom](https://github.com/jsdom/jsdom) 真实执行脚本，覆盖网络回退、空结果、错误恢复、XSS、位置自愈与线路选择。

```bash
cd test
npm install          # 或 pnpm install
npm test
```

也可以单独跑：

```bash
node run.mjs         # 主流程 6 个场景（真实网络 / 固定 HTML / 离线 / 空站点 / 屏外坐标 / 排序参数）
node edge.mjs        # 广告位跳过、XSS、错误后重开与重试按钮
node filters.mjs     # 条数、搜索、近一年过滤、排序切换、缓存
node channel.mjs     # 线路选择 10 个场景（自动回退 / 手动锁定 / 自愈 / 子菜单）
node relays.mjs      # 返回格式与失败分类（Markdown / JSON 包裹 / 401 / 挑战页 / 1020 / 裸 403 / 验证后自动重试）
```

`run.mjs` 里的「真实网络」场景会真的发请求，需要能访问 `greasyfork.org` 或 `r.jina.ai`。

测试夹具 `test/fixtures/bysite.html` 是真实的 GreasyFork by-site 页面（100 条脚本 + 1 条广告位），`empty.html` 是真实的「没有脚本」页面，用来保证解析逻辑对着真实 DOM 契约。

## 项目结构

```
userscript-finder.user.js     # 脚本本体（唯一需要安装的文件）
test/
  run.mjs edge.mjs filters.mjs channel.mjs
  fixtures/bysite.html        # 真实 by-site 页面（100 条 + 广告位）
  fixtures/empty.html         # 真实「无脚本」页面
  package.json
```

## 已知限制

- GreasyFork 没有可用的公开 JSON API（`.json` 端点返回空），因此解析的是 HTML，站点改版可能导致解析失效。
- 单页最多 100 条结果，脚本不翻页。
- 子域识别使用简化的二级域名提取，`co.uk` 一类的多级后缀已处理，但非常规后缀可能识别不准。

## License

MIT
