# TimeFlow 文档导航

从正在解决的问题开始。只读相关条目，历史资料仅用于追溯。

| 问题 | 入口 |
| --- | --- |
| 如何安装和运行？ | [项目说明](../README.md) |
| Agent 可以改哪些文件，交付前要做什么？ | [开发规则](../AGENTS.md) |
| 数据归谁管理，哪些决策仍有影响？ | [架构地图](architecture.md)、[架构决策](decisions/README.md) |
| 恢复或云备份失败时应该发生什么？ | [备份规格与验收用例](specs/backup.md) |
| 哪些风险仍待验证？ | [任务池](backlog.md) |
| 构建版本、依赖和命令在哪里维护？ | [Expo 配置](../app.json)、[包清单](../package.json)、[依赖锁](../package-lock.json) |
| 怎样构建、验签和更新？ | [Android 与 Google Play](guides/google-play.md) |
| 去哪里找原型？ | [设计索引](design-index.md) |
| 本次更新写什么？ | [发布说明](../release_notes.txt)，上架状态以 Play Console 为准 |
| 隐私说明在哪里？ | [隐私政策](../privacy.html) |

## 如何维护

- 现状写在对应主题下，跨文档引用链接。代码展示实现，规格说明可观察行为，决策记录解释取舍。
- 仅为正在维护的复杂行为新增规格。历史设计、旧商店文案和构建产物记录不能作为当前验收依据。
- 先查 [现有测试](../tests/)，再用实现核对文档。若现网承诺与实现冲突，记录待确认事项，不能直接把现有行为当成产品决定。


## 历史资料

[旧版本记录](archive/releases.md) · [治理过程](archive/architecture-governance.md) · [旧发布文案](archive/google-play-v1.2.0.md) · [历史商店素材](../store_assets/GOOGLE_PLAY_LISTING.md)
