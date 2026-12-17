# TimeFlow 架构地图

TimeFlow 是 Android 离线优先应用，包含行程打卡、番茄专注、两套洞察、桌面小组件、文件备份与可选 WebDAV 云副本。应用没有账号服务。Expo 与 React Native 连接 Android 定位、通知、小组件及文件系统。

## 运行时依赖

箭头指向被调用方。图按职责汇总，文件级检查由 `tests/architecture.test.cjs` 执行。

```mermaid
flowchart LR
  Entry["index.js"] --> App["App.js · 导航 / 深链 / 前台生命周期"]
  Entry --> Headless["widgetTaskHandler · 桌面操作与错误反馈"]
  App --> Linking["linking.js · 系统链接与通知响应"]
  App --> Screen["专注 / 出行 / 统计 / 我的"]
  Screen --> HomeData["HomeData · 专注和出行共享只读快照"]
  HomeData --> Repo
  App --> Provider["ThemeContext / LanguageContext"]
  App --> Backup["backup · 文件 / 恢复 / 云副本"]
  Screen --> Domain["番茄调度 / 打卡服务 / 统计"]
  Screen --> Repo["storage · SQLite / 本地偏好"]
  Screen --> Backup
  Screen --> Render["Widget 刷新与渲染"]
  Provider --> Render
  Headless --> Domain
  Headless --> Render
  Domain --> Repo
  Domain --> Native["Expo 通知 / Android 定位桥"]
  Render --> Read["widgetData · 展示数据"]
  Read --> State["番茄状态 / 懒结算"]
  State -->|"旧状态迁移时读当日专注条数"| Repo
  Read --> Snapshot["snapshotStorage · 快照持久化"]
  Repo --> Snapshot
  Backup --> Repo
  Backup --> Files["原子落位与文件核验"]
  Backup --> Queue["待传凭据与串行上传"]
  Queue --> Cloud["WebDAV"]
  Queue --> Secure["SecureStore · 版本化连接配置"]
```

## 状态所有权与公开入口

应用路径相对 [src](../src/)，桌面模块相对 [widget](../widget/)。下表按职责列出入口，具体依赖由[架构测试](../tests/architecture.test.cjs)约束。

| 概念 | 权威数据及入口 | 派生数据和兼容边界 |
| --- | --- | --- |
| 行程、打卡、历史专注 | `storage/store.js` 管理 `timeflow.db` 的 `trips`、`records`、`focus_sessions`，页面通过其查询和写入接口访问 | 备份快照同时读取三表和数据库版本，恢复与清空在写事务内复核版本 |
| 前台与桌面打卡 | `services/quickCheckIn.js` 的 `quickCheckIn` 和 `checkInHeadless` | 前台单次定位和桌面缓存补位共用位置写入与地名补全 |
| 番茄当前轮次 | `pomodoro/engine.js` 定义状态转换，`stateStore.js` 管理持久化，`settle.js` 协调结算与通知 | 历史轮次状态继续经现有迁移读取。通知使用绝对结束时间。待确认结果由引擎保留，用户确认后以会话 ID 写入历史，重试不覆盖首次保存 |
| 偏好与外观 | `storage/profile.js`、`i18n/LanguageContext.js`、`theme/ThemeContext.js` | App 翻译和主题由 App Provider 注入。Widget 在无 Provider 情况下读本地偏好，独立渲染 |
| 桌面快照 | `syncWidgetSnapshot` 从 SQLite 派生快照，`widgetData.js` 读取异步存储并经 `snapshotNormalize.js` 处理跨日 | 快照 I/O 由 `widget/snapshotStorage.js` 管理。保留现有快照 JSON、旧周统计回退、Widget 注册名、点击动作、深链 |
| 备份、恢复和凭证 | `backup/format.js` 定义格式，`plan.js` 定义保留与合并策略，`restore.js` 管理安全副本和恢复，`state.js` 管理任务状态 | 文件与 WebDAV 是独立适配器。WebDAV 地址、账号和密码由 SecureStore 成组保存，备份偏好使用明确白名单 |
| 洞察指标 | `utils/analytics.js`、`utils/stats.js` 和 `utils/dateUtils.js` | App 图表与 Widget 聚合存在部分同类指标，须先确认统计时间窗和口径 |

## 工具链与生产契约

- `app.json` 与 Expo Config Plugins 配置 Android 发布。定位模块位于 [modules/timeflow-location](../modules/timeflow-location/)。已注册 Widget、原生权限、版本分发及本地文件格式属于兼容边界。
- `npm run audit` 串联代码、i18n、备份、番茄、Widget、洞察、TypeScript 与 Node 测试（含文档检查）。原生行为需要设备或模拟器验证。GitHub Actions 在 PR 和默认分支推送时运行相同的 `npm run audit`。
- 定位优先 Google 融合定位，失败后尝试 Android 系统提供方，备份有独立文件和 WebDAV 失败路径，应用更新走独立下载入口。日志主要分布于本地模块、Widget 最近错误和备份状态。认证只涉及用户配置的 WebDAV 服务，无产品账号。


## 修改前检查

- 新增页面或深链时，先在 [App.js](../App.js) 注册路由，再处理 Linking 事件，尤其要验证冷启动打开 `timeflow://widgets`。
- 调整存储、计时或备份前查阅[决策记录](decisions/README.md)和[设备验证待办](backlog.md)。单个 JS 运行时的顺序保证不能推导出前台与桌面任务之间也有相同保证。
