# TimeFlow 架构地图

TimeFlow 是 Android 离线优先应用，包含行程打卡、番茄专注、两套洞察、文件备份与可选 WebDAV 云副本。应用没有账号服务。Expo 与 React Native 连接 Android 定位、通知及文件系统。

## 运行时依赖

箭头指向被调用方。图按职责汇总，文件级检查由 `tests/architecture.test.cjs` 执行。

```mermaid
flowchart LR
  Entry["index.js"] --> App["App.js · 导航 / 深链 / 前台生命周期"]
  App --> Linking["linking.js · 系统链接与通知响应"]
  App --> Screen["今日 / 专注 / 出行 / 我的（含统计）"]
  Screen --> HomeData["HomeData · 专注和出行共享只读快照"]
  HomeData --> Repo
  App --> Provider["ThemeContext / LanguageContext"]
  App --> Backup["backup · 文件 / 恢复 / 云副本"]
  Screen --> Domain["番茄调度 / 打卡服务 / 统计"]
  Screen --> Repo["storage · SQLite / 本地偏好"]
  Screen --> Backup
  Domain --> Repo
  Domain --> Native["Expo 通知 / Android 定位桥"]
  Domain --> State["番茄状态 / 懒结算"]
  State -->|"旧状态迁移时读当日专注条数"| Repo
  Backup --> Repo
  Repo --> Legacy["legacyRepositories · 各组回退入口"]
  Repo --> Plans["planQueries · 计划、习惯、补记与专注关联"]
  Plans --> FocusQueries
  FocusRepo --> Plans
  BackupRepo --> Plans
  RestoreQueries --> Plans
  Repo --> FocusRepo["focusRepository · 专注"]
  Repo --> Routes["routeRepository · 模板与引导"]
  Routes --> TravelQueries
  Routes --> RouteState["routeState · 模板查询与引导快照"]
  BackupRepo --> RouteState
  SnapshotRepo --> RouteState
  Repo --> TravelRepo["travelRepository · 行程和站点"]
  Repo --> SnapshotRepo["snapshotRepository · 首页与洞察"]
  Repo --> BackupRepo["backupRepository · 备份读写"]
  BackupRepo --> SnapshotRepo
  BackupRepo --> RestoreQueries["restoreQueries · 恢复计数和写入"]
  FocusRepo --> FocusQueries["focusQueries · 专注读写参数"]
  TravelRepo --> TravelQueries["travelQueries · 行程与站点操作"]
  SnapshotRepo --> FocusQueries
  SnapshotRepo --> TravelQueries
  RestoreQueries --> TravelQueries
  RestoreQueries --> FocusQueries
  Backup --> Files["原子落位与文件核验"]
  Backup --> Queue["待传凭据与串行上传"]
  Queue --> Cloud["WebDAV"]
  Queue --> Secure["SecureStore · 版本化连接配置"]
```

## 状态所有权与公开入口

应用路径相对 [src](../src/)。下表按职责列出入口，具体依赖由[架构测试](../tests/architecture.test.cjs)约束。

| 概念 | 权威数据及入口 | 派生数据和兼容边界 |
| --- | --- | --- |
| 行程、打卡、历史专注 | `storage/store.js` 管理 `timeflow.db` 的 `trips`、`records`、`focus_sessions`，页面通过其查询和写入接口访问 | 备份快照同时读取三表、路线模板、计划数据和数据库版本，恢复与清空在写事务内复核版本 |
| 打卡与补位 | `services/quickCheckIn.js` 的 `quickCheckIn` 和 `fillCheckInLocation` | 前台单次定位和近期缓存补位共用位置写入与地名补全 |
| 番茄当前轮次 | `pomodoro/engine.js` 定义状态转换，`stateStore.js` 管理持久化，`settle.js` 协调结算与通知 | 历史轮次状态继续经现有迁移读取。通知使用绝对结束时间。待确认结果由引擎保留，用户确认后以会话 ID 写入历史，重试不覆盖首次保存。写入失败时仅在进程内保留最新待存状态，重试成功前不能保证跨进程恢复。暂停提醒通过系统排期标记识别和清理 |
| 偏好与外观 | `storage/profile.js`、`i18n/LanguageContext.js`、`theme/ThemeContext.js` | [语言匹配](../src/i18n/languages.js)由应用和通知共用。[Apple 主题](../src/theme.js)提供明暗色与专注沉浸模式，历史皮肤键仅用于备份往返 |
| 备份、恢复和凭证 | `backup/format.js` 定义格式，`plan.js` 定义保留与合并策略，`restore.js` 管理安全副本和恢复，`state.js` 管理任务状态 | 文件与 WebDAV 是独立适配器。WebDAV 地址、账号和密码由 SecureStore 成组保存，备份偏好使用明确白名单 |
| 洞察指标 | `utils/analytics.js`、`utils/stats.js` 和 `utils/dateUtils.js` | 调整前确认统计时间窗和口径 |

专注计时器由 `PomodoroTimer` 维护界面阶段，`useFocusSession` 协调状态写入与暂停提醒，`useAmbientAudio` 管理声音实例。前台同步和异步写入返回时须检查会话是否已变化。

[提醒检查](../src/pomodoro/reminderAccess.js)读取应用通知权限、所选渠道和精确排期能力。[Android 提醒模块](../modules/timeflow-reminders/android/src/main/java/com/timeflow/reminders/TimeFlowRemindersModule.kt)查询闹钟权限并打开对应系统设置。排期和取消仍由 [Expo 通知封装](../src/pomodoro/notifications.js)负责。回前台按原编号替换未到期排期，核对当前编号以清理并发暂停或加时产生的失效提醒。

### 本地数据读取

[业务仓储分步发布](changes/backup/repository-rollout.md)保留统一的 `storage/store.js` 入口。四组仓储按构建开关选择，各组共用一个写队列和事务管理器。

[SQLite V5](decisions/storage.md) 用 `records.timestamp` 派生行程边界，`database_meta` 和 `data_revision` 共同标识备份快照。首页取今日记录、相关行程、活动行程、本机引导和排在首位的常用路线。常用地点只读取近 90 天的时间与地名，首次使用提示单独检查全库是否有记录。个人页连续打卡按每批 90 个本地自然日回溯，遇到断签停止。

专注页与统计页的[专注历史弹窗](../src/components/FocusHistoryModal.js)共用 `store.readFocusPage`，每页 100 条，首屏汇总覆盖全部匹配记录。搜索或分类筛选时[分批读取](../src/storage/focusQueries.js)并沿用本地化匹配规则。翻页时数据版本发生变化会重新加载第一页。统计主页面与备份仍使用完整快照，按范围查询的接口尚未接入统计主页面。详见[专项进度](changes/large-data-performance/progress.md)。

## 工具链与生产契约

- `app.json` 与 Expo Config Plugins 配置 Android 发布。定位模块位于 [modules/timeflow-location](../modules/timeflow-location/)。原生权限、版本分发及本地文件格式属于兼容边界。
- `npm run audit` 串联代码、i18n、备份、番茄、洞察、TypeScript 与 Node 测试（含文档检查）。原生行为需要设备或模拟器验证。GitHub Actions 在 PR 和默认分支推送时运行相同的 `npm run audit`。
- 定位优先 Google 融合定位，失败后尝试 Android 系统提供方，备份有独立文件和 WebDAV 失败路径，应用更新走独立下载入口。日志主要分布于本地模块和备份状态。认证只涉及用户配置的 WebDAV 服务，无产品账号。


## 修改前检查

- [隐私同意状态](../src/usePrivacyConsent.js)控制业务导航挂载。出行方式由 HomeDataProvider 在启动、恢复和撤销时重读，主动选择使在途读取失效。专注批量改名在写事务内核对快照版本与影响条数。
- [每日习惯](../src/screens/HabitsScreen.js)从今日与我的进入。[习惯计算](../src/utils/habits.js)汇总打卡、手动投入及关联专注。[本地提醒](../src/services/habitReminders.js)通过 store 只读取含提醒的计划，串行核对 habit: 前缀的通知。时间回顾从同一事务读取计划与历史，统计沿用原查询。
- [App.js](../App.js) 注册今日、专注、出行、我的四个底栏路由。[统计和时间回顾](../src/screens/InsightsScreen.js)由个人页分别打开，今日也可直达时间回顾。两页复用快照读取和行程操作，各自管理筛选、详情和返回。修改[入口映射](../src/linking.js)时，验证冷启动和通知跳转。`timeflow://focus` 到专注（Home），`timeflow://travel`、`timeflow://checkin` 和旧入口 `timeflow://Home?scene=travel` 到出行（Travel）。打开出行不会自动打卡。见[导航测试](../tests/navigation.test.cjs)。
- 全仓原生弹窗与全屏页统一经 [TouchModal](../src/components/TouchModal.js) 挂载（由[导航与转场测试](../tests/navigation-motion.test.cjs)检查无裸 `Modal`），配合 [usePresence](../src/components/usePresence.js) 释放退出中手势。今日、专注、出行、我的四个主页面的同级弹层各自保持互斥，保留显式父子层级。
- 调整存储、计时或备份前查阅[决策记录](decisions/README.md)和[设备验证待办](backlog.md)。
