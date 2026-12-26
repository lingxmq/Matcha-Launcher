# CLAUDE.md — Matcha 社区版客户端协作指南

欢迎参与 **Matcha 社区版**（Left 4 Dead 2 启动器 · 地图高速下载 · 20,000+ 服务器浏览器）的前端与 UI 迭代！在动手修改任何界面或组件前，请先阅读并严格遵守以下约束。

## 1. 快速开发启动

本项目为 **开源零密钥薄壳客户端**（Svelte 5 + TypeScript + Vite 8 + Tauri 2 + 本地 Node.js 服务）：
- 仓库内 **严禁硬编码任何密钥、密码、令牌或私人本地路径**；在线地图数据默认直接连通公开网关 `api.matchamods.com`。
- 本地启动开发界面（Windows PowerShell，需 Node.js 22+/24+）：
  ```powershell
  npm ci
  npm ci --prefix backend
  npm run dev
  ```
- 提交前必须通过类型与 Svelte 静态检查：
  ```powershell
  npm run check
  ```

## 2. UI 优化目录与架构边界

- **推荐修改范围（纯前端视觉与交互）**：
  - `src/app.css` / `src/lib/styles/`：全局液态玻璃（Liquid Glass）视觉变量、配色与布局样式；
  - `src/lib/pages/`：各主页面视图（`Home.svelte`、`Mods.svelte`、`Discover.svelte`、`CommunityHub.svelte`、`Servers.svelte`、`Account.svelte`、`UserProfile.svelte`）；
  - `src/lib/components/`：顶栏 `TitleBar.svelte`、浮层抽屉 `DownloadsPopover.svelte` / `NotificationsPopover.svelte`、壁纸快切 `WallpaperQuickSwitch.svelte` 等 UI 组件。
- **严禁破坏的接口与契约边界**：
  - 不要擅自重命名或删改 `src/lib/api/community.ts`、`src/lib/api/servers.ts`、`src/lib/api/bridge.ts` 中的请求路径与响应 JSON 字段（需与线上服务端及本机 Node 服务保持 100% 兼容）；
  - 不要修改 `backend/` 下的底层 VPK 文件导入事务、A2S UDP 探测协议或 `src-tauri/` 下的安全 CSP 沙箱配置，除非有明确的 Bug 修复需求并附带测试。

## 3. 性能与交互红线（AI / 人工改 UI 必读）

1. **`Servers.svelte`（20,000+ 台服务器列表）高帧率红线**：
   - 服务器列表采用**无图纯列高密度渲染**，单次可承载上千至两万行实时记录；
   - **严禁在表格每一行（`<tr>` / 行内单元格）添加 `backdrop-filter: blur(...)`、多层大半径 `box-shadow` 或逐行入场过渡动画**（`backdrop-filter` 仅允许用于外层大面板、顶栏和右侧玩家详情悬浮抽屉，逐行模糊会导致滚动瞬间掉帧卡死）；
   - **严禁删除扫描期间的「插入序防跳行锁定（anti-jump lock）」与去重键逻辑**，防止玩家悬停点击服务器时行位置乱跳或因重复 `sv_tags` 引发 Svelte `#each` key 冲突。
2. **顶栏极简四主菜单约束**：
   - 顶栏主导航固定保持 **`主页 · Mod · 发现 · 服务器`** 四个一级入口；
   - 下载队列、互动通知、壁纸切换、账号中心统一收敛在顶栏右侧胶囊与悬浮抽屉（Popover）中，不要重新塞回左侧边栏或增加顶栏一级菜单。
3. **Svelte 5 Runes 规范**：
   - 统一使用 Svelte 5 Runes（`$state`、`$derived`、`$effect`、`$props`），避免混入旧版 Svelte 4 `$:` 响应式语法；
   - 不在界面上放置未接通真实逻辑的占位假按钮或 Mock 弹窗。

## 4. 分支与协作约定

- 请基于最新分支新建独立特性分支（例如 `ui/servers-polish`、`ui/community-cards`）进行修改并通过 Pull Request 提交，方便合并与打包桌面安装包。
