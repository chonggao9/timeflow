# TimeFlow 文档导航

按问题查找当前实现和验收依据。设计稿和商店物料分开管理，已撤档的决策可通过 Git 历史追溯。

| 问题 | 入口 |
| --- | --- |
| 涉及交互如何出稿，去哪里找确认稿？ | [UI 稿要求](specs/ui-ux.md#交互出稿要求) · [修订、确认与归档](../prototypes/README.md) · [当前 Web 与 Android 原型](../prototypes/index.html) |
| 产品做什么、不做什么？ | [产品说明](product.md) |
| 如何安装和运行？ | [项目说明](../README.md) |
| 如何判断任务级别，哪些动作需要授权？ | [开发规则](../AGENTS.md) |
| 一次迭代从需求到交付怎么走？ | [开发流程与验证选择](guides/development.md) · [高风险方案模板](changes/_template.md) |
| 数据归谁管理，哪些决策仍有影响？ | [架构地图](architecture.md)、[架构决策](decisions/README.md) |
| SQLite V5 如何升级、验证和回退？ | [存储决策与升级验收](decisions/storage.md)、[仓储回归测试](../tests/storage-schema.test.cjs) |
| 新增界面如何设计与验收？ | [界面与交互规范](specs/ui-ux.md) |
| 微交互与沉浸式动效如何复测？ | [组件与动效规范](specs/ui-ux.md#组件参考与微交互)、[整包验收与回归用例](backlog.md#微交互与沉浸式动效验收) |
| 点击无反应、返回后漏点和弹层叠加如何排查？ | [全局交互稳定性方案](changes/interaction-stability/proposal.md)、[复现与验收进度](changes/interaction-stability/progress.md) |
| 系统侧滑返回后，为什么无法再次打开每日习惯？ | [Android 返回兼容方案](changes/android-back-gesture/proposal.md)、[测试包与原机复测](changes/android-back-gesture/progress.md) |
| 全 App 产品体验如何审查？ | [任务与验收方案](changes/product-experience/proposal.md)、[证据与进度](changes/product-experience/progress.md) |
| 2.2.0 怎样安排任务、记录习惯和补记投入？ | [今日与专注](specs/ui-ux.md#今日与专注)、[整体验收](changes/today-2.2.0/progress.md)、[审查修复与验证](changes/review-2.2.0/progress.md) |
| 每日习惯如何打卡、补记和设置提醒？ | [交互规范](specs/ui-ux.md#每日习惯)、[方案](changes/habits-2.2.0/proposal.md)、[验证进度](changes/habits-2.2.0/progress.md) |
| 每日时间轴与每周洞察如何计算和验收？ | [时间回顾](specs/ui-ux.md#时间回顾)、[设计与进度](changes/review-insights/progress.md) |
| 如何保存常用路线和按站打卡？ | [交互与回归](specs/ui-ux.md#常用路线与快捷打卡)、[备份兼容](specs/backup.md)、[验收进度](changes/time-management-01/progress.md) |
| 打卡如何获取位置？ | [定位规格](specs/location.md) |
| 如何换机、重传、恢复或撤销？ | [备份规格与验收用例](specs/backup.md) |
| 稳定性修复和验收结果在哪里？ | [修复范围](changes/stability/proposal.md)、[验证记录](changes/stability/progress.md) |
| 数据安全与备份可靠性验证到了哪一步？ | [兼容与故障验证](changes/data-safety/progress.md)、[大包测量基线](changes/data-safety/measurements.md) |
| 如何逐项切换专注、出行、快照和备份仓储？ | [仓储发布与回退](changes/backup/repository-rollout.md) |
| 如何分步启用或回退恢复优化？ | [开关与放行条件](changes/backup/restore-rollout.md) |
| 备份重写验证了什么？ | [变更与设备验收](changes/backup/proposal.md)、[性能基线与复测方法](changes/backup/measurements.md) |
| 如何核对 10 万条恢复和统计开销？ | [大数据量专项方案](changes/large-data-performance/proposal.md)、[对照结果与复测](changes/large-data-performance/progress.md) |
| 哪些风险仍待验证，能否公开发布？ | [任务池](backlog.md) · [P0 发布检查](backlog.md#p0-发布检查) |
| 构建版本、依赖和命令在哪里维护？ | [Expo 配置](../app.json)、[地图配置](../app.config.js)、[包清单](../package.json)、[依赖锁](../package-lock.json) |
| 图标、启动页和商店图片如何更新？ | [品牌资源与截图](guides/google-play.md#品牌资源与截图)、[品牌资源测试](../tests/brand-assets.test.cjs) |
| 怎样构建、验签和更新？ | [Android 与 Google Play](guides/google-play.md) |
| 每次打包怎样分配版本？ | [本地与云端构建规则](guides/google-play.md#构建与校验)、[版本方案](changes/android-build-version/proposal.md)与[验证记录](changes/android-build-version/progress.md) |
| 实测 APK 和 Play 候选 AAB 在哪里？ | [安装包索引与历史验收](releases/README.md) · [文件校验清单](releases/SHA256SUMS.txt) |
| 如何核对商店素材？ | [商店物料索引](../store_assets/README.md)、[当前双语预览](../store_assets/index.html#gallery)和[发布说明](../release_notes.txt)需按候选提交复核，上架状态以 Play Console 为准 |
| 隐私说明在哪里？ | [隐私政策](../privacy.html) |

## 如何维护

先查[现有测试](../tests/)和实现。现网承诺与实现冲突时，记录待确认事项。只更新受影响的主题，跨文档使用链接。

| 变更条件 | 更新位置 |
| --- | --- |
| 涉及交互的开发或修复 | 实施前核对[产品 UI 稿](../prototypes/README.md#如何迭代)。新稿先登记并确认，复用稿注明适用修订和范围，验收对照同一份稿 |
| 设计稿或商店物料迭代 | 按[资产管理规则](../AGENTS.md#设计稿与商店物料)同步所属目录的索引、源稿、预览、状态和快照 |
| 用户可观察的业务行为变化 | 对应 `specs/` 规格，写明场景、期望结果和测试。新主题在本页加入口 |
| 模块职责或数据所有权变化 | [架构地图](architecture.md)及相关依赖图 |
| 安装、构建或发布操作变化 | [快速开始](../README.md#快速开始)或 `guides/` 对应指南 |
| 持久化格式、迁移策略或不可逆的架构选择变化 | `decisions/` 中记录取舍及兼容影响 |
| 跨会话、分阶段发布或需要回退方案 | `changes/<任务名>/` 中记录范围、非目标、验收、兼容与回退方式 |
| 未关闭且需要跟踪的风险 | [任务池](backlog.md)中写明验收条件 |

## 开发与交接

- 按[开发流程交接](guides/development.md#怎样交接)。小型修复无需另写任务文档或 Git 变更流水账。勿改其他任务记录。
- 任务关闭后，仍有效的行为写入 `specs/`，取舍写入 `decisions/`，过期的过程记录在用户确认后删除。
- 决策标题用 `## 决策 NNN · 标题`。先查[编号索引](decisions/README.md)，也要检查并行分支是否占用了同一编号。
- `npm run docs:check` 检查本地 Markdown 行内链接的文件路径、共享规则入口、主规则中的 npm 脚本名、决策编号和发布说明版本。它随 `npm run audit` 进入 CI。外部网页、锚点和业务语义仍须人工复核。
