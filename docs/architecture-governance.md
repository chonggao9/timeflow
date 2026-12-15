# TimeFlow 架构地图

以 `9d8e4c3` 为盘点基线。TimeFlow 是 Android 离线优先应用，包含行程打卡、番茄专注、两套洞察、桌面小组件、文件备份与可选 WebDAV 云副本。应用没有账号服务。Expo SDK 53 与 React Native 0.79 连接 Android 定位、通知、小组件及文件系统。

## 运行时依赖

箭头指向被调用方。图按职责汇总，文件级检查由 `tests/architecture.test.cjs` 执行。

```mermaid
flowchart LR
  Entry["index.js"] --> App["App.js · 导航 / 深链 / 前台生命周期"]
  Entry --> Headless["widgetTaskHandler · 桌面操作与错误反馈"]
  App --> Screen["screens / components"]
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
  Backup --> Cloud["文件系统 / WebDAV"]
```

## 状态所有权与公开入口

| 概念 | 权威数据及入口 | 派生数据和兼容边界 |
| --- | --- | --- |
| 行程、打卡、历史专注 | `storage/store.js` 管理 `timeflow.db` 的 `trips`、`records`、`focus_sessions`，页面通过其查询和写入接口访问 | 保留旧表迁移、历史行程标记、备份导入的 camel/snake 字段兼容 |
| 前台与桌面打卡 | `services/quickCheckIn.js` 的 `quickCheckIn` 和 `checkInHeadless` | 前台定位竞速与桌面最近已知坐标补位具有不同运行约束 |
| 番茄当前轮次 | `pomodoro/engine.js` 定义状态转换，`stateStore.js` 管理持久化，`settle.js` 协调结算与通知 | 历史轮次状态继续经现有迁移读取。通知使用绝对结束时间 |
| 偏好与外观 | `storage/profile.js`、`i18n/LanguageContext.js`、`theme/ThemeContext.js` 和 `config.js` | App 翻译和主题由 App Provider 注入。Widget 在无 Provider 情况下读本地偏好，独立渲染 |
| 桌面快照 | `syncWidgetSnapshot` 从 SQLite 派生快照，`widgetData.js` 读取异步存储并经 `snapshotNormalize.js` 处理跨日 | 快照 I/O 由 `widget/snapshotStorage.js` 管理。保留现有快照 JSON、旧周统计回退、Widget 注册名、点击动作、深链 |
| 备份、恢复和凭证 | `backup/format.js` 定义格式，`plan.js` 定义保留与合并策略，`restore.js` 管理安全副本和恢复，`state.js` 管理任务状态 | 文件与 WebDAV 是独立适配器。WebDAV 密码由 SecureStore 保存，备份偏好使用明确白名单 |
| 洞察指标 | `utils/analytics.js`、`utils/stats.js` 和 `utils/dateUtils.js` | App 图表与 Widget 聚合存在部分同类指标，须先确认统计时间窗和口径 |

## 工具链与生产契约

- `app.json` 与 Expo Config Plugins 配置 Android 发布。Kotlin 高德桥位于 `modules/amap-location`。已注册 Widget、原生权限、版本分发及本地文件格式属于兼容边界。
- `npm run audit` 串联代码、i18n、备份、番茄、Widget、洞察与 TypeScript 检查。原生行为需要设备或模拟器验证。GitHub Actions 在 PR 和默认分支推送时运行相同的 `npm run audit`。
- 定位采用高德与系统位置，备份有独立文件和 WebDAV 失败路径，应用更新走独立下载入口。日志主要分布于本地模块、Widget 最近错误和备份状态。认证只涉及用户配置的 WebDAV 服务，无产品账号。

## 治理进度与任务池

| 顺序 | 问题与证据 | 决策或验收 | 状态 |
| --- | --- | --- | --- |
| 1 | `store.clearAll` 懒加载刷新服务，导致 Widget 展示和番茄迁移各形成回到仓储的环 | 刷新归唯一调用方 `DataBackupScreen`。审计检查本地运行时导入、再导出、动态导入和字面量 `require` | 已实现 |
| 2 | `widgetData` 为读取两个键而静态导入 SQLite 仓储；乐观更新也直接写快照键 | `snapshotStorage` 持有读写和存储键，守卫覆盖展示入口的静态依赖。保留主快照和旧周统计的存储形状 | 已实现 |
| 3 | `widgetTaskHandler` 与 `widgetRefresh` 重复按名称分类，维护同一渲染选择 | 两个入口均调用 `buildWidgetView`，按 `widgetGroup` 取数据，保留全部注册名称和过渡卡 | 已实现 |
| 4 | 备份、语言、主题、Widget 和通知重复声明同一偏好键；部分专注键由 UI 组件导出 | `storage/preferenceKeys.js` 定义 8 个共享键，审计检查唯一性和原备份白名单 | 已实现 |
| 5 | `store.js` 与 `stats.js` 维护相同的 90 分钟阈值与 legacy 行程标记 | `travelRules.js` 统一阈值和历史标记，测试固定 90 分钟边界 | 已实现 |
| 6 | `store.js` 新建库与迁移建表分别持有 schema DDL | 当前结构由一份 DDL 定义。真实 SQLite 夹具覆盖空库、含旧记录的 V1 和欠缺 partial 的 V2 | 已实现 |
| 7 | App 与 Widget 重复实现连续签到，周聚合和格式化还需核对口径 | 连续签到共用规则。App 全量数据与 Widget 近 60 天快照各自保留，周聚合和格式化待比较 | 部分完成 |
| 8 | 番茄 CAS 由读取和写入两步组成，恢复涉及多个存储 | 验证 Android 前台与 headless 的实际进程模型、备份恢复的失败边界，再决定是否需要原子存储或迁移 | 待环境验证 |
| 9 | UI 模块变更需要视觉验证，网络错误、重试和日志缺少统一验证矩阵 | 按当前页面和集成入口补充行为基线。涉及原生壳、权限或外部契约的调整待确认 | 待调查 |
| 10 | 基线没有仓库级审计工作流 | PR 与默认分支共用本地审计命令，使用 Node 24 从锁文件安装 | 已实现 |
| 11 | 历史专注设置卡已退出页面，仅共享偏好键曾被计时器引用 | 偏好键迁移后删除闲置卡片和重复的白噪音交互 | 已实现 |
| 12 | 8 个旧 Widget 的 JSX 已退出分发，快照同步仍有历史别名 | 删除旧 JSX，首页和数据库使用同一个快照入口。系统已安装 Widget 仍由现有名称显示过渡卡 | 已实现 |
| 13 | 自动备份回写和页面设置并发时可能覆盖各自字段，冷启动读可重复 | 共用初始化读取，进程内顺序应用每次更新，测试覆盖失败后的后续写入 | 已实现 |
| 14 | 四个出行界面和类型声明重复定义 9 种方式 | 运行时目录推导类型，测试固定既有顺序及双语覆盖 | 已实现 |
| 15 | 固定毫秒数划分自然日会污染夏令时切换处的当日查询与快照 | 归一本地日边界，SQLite 夹具验证 23/25 小时并保持 90 分钟行程口径 | 已实现 |
| 16 | 原生包唯一所有者及 Widget 注册配置此前依赖人工检查 | 增加 SQLite 所有者与 Android 注册同名的审计用例 | 已实现 |

## 决策 001 · 清空操作由页面发起 Widget 刷新

仓储清空数据后继续生成持久化快照。唯一入口在安全备份和清空均成功后发起桌面刷新，保留原先的异步、不阻塞交互行为。让仓储接收刷新回调或引入全局事件总线都会给单一调用点增加间接层。删除仓储到渲染的边即可去掉两条环。自动门禁覆盖 App、Widget 和本地桥的运行时模块图。

## 决策 002 · Widget 快照持久化归快照通道

仓储负责投影业务数据，快照模块负责两个版本的存储形状和读写。前台写入、桌面乐观写入、跨天读取和旧周统计回退通过同一个快照模块。仅移动键名会使 AsyncStorage 格式继续散落在消费者中。旧番茄状态初始化仍按需读取历史记录，通过门禁约束 Widget 展示入口的静态依赖。

## 决策 003 · 主动刷新与 Android 回调共用 Widget 渲染入口

`widgetNames.js` 继续提供注册名称和分组。两种运行方式交给 `buildWidgetView` 选择数据和视图，Android 回调继续负责错误卡和即时反馈。4 个核心视图各自映射到组件，9 个现有旧名称共用过渡卡。

## 决策 004 · 共享偏好键属于持久化契约

语言、外观、皮肤、出行模式、个人信息和三项专注设置的键由纯模块统一定义。读写和默认值仍由各消费域管理。旧备份允许的五项偏好由格式模块显式选入，设备的原存储键和值编码继续兼容。

## 决策 005 · 出行规则由独立纯模块定义

`travelRules.js` 定义行程时限、旧记录归组标记和连续打卡算法。数据库、洞察、时间轴及 Widget 引用同一规则。保留不同旅程内相邻点和跨行程补段的既有时间窗差异，也保留 App 的全量查询与 Widget 的近 60 天投影。

## 决策 006 · SQLite 当前结构只保留一份 DDL

数据库初始化与 V1 迁移依次择用当前结构，不在迁移完成后重复建表。旧版 V2 缺失 `partial` 列时仍走补列逻辑，迁移顺序、数据库版本号、设备行和旧专注目标字段保持兼容。审计使用 Node 内置 SQLite 运行三类数据库夹具。测试模拟 Expo 适配器，覆盖实际 SQL 和公开仓储读入口。

## 决策 007 · PR 审计复用本地入口

GitHub Actions 在 Node 24 下从锁文件装依赖并执行 `npm run audit`。本地与 PR 由同一命令载入架构门禁。工作流只读取仓库，两个 Actions 锁定到发布提交。托管执行结果以 GitHub 检查记录为准。

## 决策 008 · 删除无入口的旧专注设置卡

专注页从 `HomeScreen` 进入 `PomodoroTimer`，其偏好键由持久化契约提供。仓库文件、运行时导入和历史变更均表明旧设置卡已退出渲染入口。删除该文件同时消除独立的白噪音配置、预听和滚动逻辑，原有音频资产继续由在用的专注计时器加载。

## 决策 009 · 旧 Widget 兼容定义以过渡卡为准

历史布局函数已无运行时调用方，移除 JSX 和其专属导入。Android 配置、注册表、过渡卡、提醒与深链继续服务已安装的组件。独立的 SVG 工具仍由原有脚本测试，快照的持久化结构继续供兼容路径使用。

## 决策 010 · 备份状态在其所有者内顺序更新

现有页面设置、调度和备份完成路径均通过 `updateBackupState`，冷启动时复用一次读，之后按调用顺序应用变更。保留已有缓存、存储版本、监听行为和字段编码。串行化作用于同一 JS 运行时，番茄状态涉及的前台与 Android 后台并发另需设备确认。

## 决策 011 · 四个出行入口使用同一方式目录

首页方式工具条、打卡编辑、路段编辑和历史筛选从 `travelRules.js` 读取同一有序目录。类型从目录推导，双语测试验证全部方式，原枚举标识、显示顺序和历史未知值回退继续有效。

## 决策 012 · SQLite 日范围以当地午夜确定

原查询用固定 24 小时划分当天，夏令时开始日会读到次日数据，结束日会漏掉最后一小时。SQLite 当日查询、补记匹配和桌面快照使用同一当地零点函数。保存的毫秒时间戳、90 分钟行程时限和快照版本继续适用。23 小时和 25 小时的实库夹具覆盖查询和聚合，其他洞察分桶仍需按各自口径核对。

## 决策 013 · 原生包所有权和 Widget 注册加入防回归

运行时依赖门禁校验 `expo-sqlite` 只由业务仓储导入。Widget 的 Android 注册配置与 JS 路由注册表必须同名且无重名，已安装组件的兼容路径继续可由原名称到达。

## 决策 014 · Widget 渲染仅获取在用视图的数据

四个实际组件只消费专注显示状态、今日打卡时间轴和主题文案。清除历史周统计、热力图、打卡连胜的废弃渲染投影以及引导页中相应的样例字段。快照写入端仍保留历史字段及旧周统计键的记录形状，方便旧安装包读取。自动审计固定两种渲染数据入口的 I/O，并验证过渡卡只需要文案和主题。

## 下一轮验证与待确认

| 事项 | 需要的证据或决策 |
| --- | --- |
| 番茄 App 与 Android headless 的并发 | 实机或模拟器上验证两个入口是否共享 JS 运行时和原生存储连接，再决定跨进程原子更新方案。当前环境没有连接的 Android 设备或已配置的模拟器。 |
| README 与现网契约 | README 仍描述 12 个完整组件和历史加密备份的导入。当前注册是 4 个核心组件及 9 个过渡名称，备份测试明确拒绝旧加密包。是否恢复这些功能或更新产品说明需确认。 |
| 洞察派生数据 | 按今天、本周、历史全量及 23/25 小时日期比对每项在用指标，确认范围差异后再合并。 |
| WebDAV、定位、重试与诊断 | WebDAV 配置/密码由各自的存储保存；定位和云备份的超时复用了同一个等待工具，系统定位、请求重试和用户可见错误的验收应使用独立故障夹具。 |
| 交付验证 | 本地审计、真实 SQLite 和 Metro JS 构建验证源码；GitHub 托管 CI、Android 签名构建和真机交互仍需对应的执行环境。 |
