# TimeFlow 文档导航

从正在解决的问题开始。只读相关条目，历史资料仅用于追溯。

| 问题 | 入口 |
| --- | --- |
| 如何安装和运行？ | [项目说明](../README.md) |
| Agent 可以改哪些文件，交付前要做什么？ | [开发规则](../AGENTS.md) |
| 数据归谁管理，哪些决策仍有影响？ | [架构地图](architecture.md)、[架构决策](decisions/README.md) |
| SQLite V3 如何升级、验证和回退？ | [存储决策与升级验收](decisions/storage.md)、[仓储回归测试](../tests/storage-schema.test.cjs) |
| 新增界面如何设计与验收？ | [界面与交互规范](specs/ui-ux.md)、[Apple 皮肤验收记录](changes/apple-design/verification.md) |
| 打卡如何获取位置？ | [定位规格](specs/location.md) |
| 如何换机、重传、恢复或撤销？ | [备份规格与验收用例](specs/backup.md) |
| 如何逐项切换专注、出行、快照和备份仓储？ | [仓储发布与回退](changes/backup/repository-rollout.md) |
| 如何分步启用或回退恢复优化？ | [开关与放行条件](changes/backup/restore-rollout.md) |
| 备份重写验证了什么？ | [变更与设备验收](changes/backup/proposal.md)、[性能基线与复测方法](changes/backup/measurements.md) |
| 哪些风险仍待验证？ | [任务池](backlog.md) |
| 构建版本、依赖和命令在哪里维护？ | [Expo 配置](../app.json)、[包清单](../package.json)、[依赖锁](../package-lock.json) |
| 怎样构建、验签和更新？ | [Android 与 Google Play](guides/google-play.md) |
| 去哪里找原型？ | [设计索引](design-index.md) |
| 如何核对商店文案？ | [商店预览](../store_assets/store_listing_preview.html)和[发布说明](../release_notes.txt)需按候选提交复核，上架状态以 Play Console 为准 |
| 隐私说明在哪里？ | [隐私政策](../privacy.html) |

## 如何维护

- 现状写在对应主题下，跨文档引用链接。代码展示实现，规格说明可观察行为，决策记录解释取舍。
- 仅为正在维护的复杂行为新增规格。历史设计、旧商店文案和构建产物记录不能作为当前验收依据。
- 先查 [现有测试](../tests/)，再用实现核对文档。若现网承诺与实现冲突，记录待确认事项，不能直接把现有行为当成产品决定。


## 开发与交接

- 规则变更先参照[备份规格](specs/backup.md)，用「场景、期望结果、测试」描述关键行为。新主题在本页加入口。
- 复杂任务按需建立 `changes/<任务名>/proposal.md`，写目标、非目标、验收、兼容与回退。需要交接时，在同目录的 `progress.md` 留下基准提交、已验证结果和下一步。收尾按[开发规则](../AGENTS.md)执行。
- 决策标题用 `## 决策 NNN · 标题`。先查[编号索引](decisions/README.md)，也要检查并行分支是否占用了同一编号。
- `npm run docs:check` 检查本地 Markdown 行内链接的文件路径、共享规则入口、决策编号和发布说明版本。它随 `npm run audit` 进入 CI。外部网页、锚点和业务语义仍须人工复核。

## 历史资料

[旧版本记录](archive/releases.md) · [治理过程](archive/architecture-governance.md) · [四阶段界面验收](changes/ui-ux/verification.md)
