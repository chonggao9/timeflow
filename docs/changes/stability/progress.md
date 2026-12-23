# 稳定性专项进度

基准为 `3586da8`，范围见[已确认方案](proposal.md)。保持 V3 数据库和 V1 备份，所有仓储与恢复开关默认值不变。

- [SQLite 回归](../../../tests/storage-schema.test.cjs)覆盖新旧仓储下过期行程恢复与撤销、改名并发和条数不符回滚。
- [界面模拟](../../../tests/ux-retention.test.cjs)覆盖合并重试和九种占位名。[启动和状态测试](../../../tests/review-regressions.test.cjs)覆盖隐私读取与同意失败、出行方式以及恢复窗口回前台。
- [计时存储](../../../tests/pomodoro-state-store.test.cjs)与[结算测试](../../../tests/pomodoro-notification-reconcile.test.cjs)覆盖写失败、内存重试及旧收获。系统暂停提醒使用新标记，升级前无标记的旧排期无法安全识别。
- 2026-12-23 用户确认[稳定性签名 APK](../../guides/google-play.md#本地验收记录)整体验收通过。未记录设备型号及分项结果，发布前的设备覆盖和异常场景复测见[任务池](../../backlog.md)。

本地验证使用 Node 24。默认配置下 `npm run audit` 通过，七个仓储和恢复开关全开时再次执行 Node 测试，均为 220 项通过、无跳过。`npm run docs:check` 通过 5 项。通知使用模拟适配器，SQLite 使用隔离数据库。
