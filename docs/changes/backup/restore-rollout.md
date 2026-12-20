# 本地存储与恢复的渐进发布

## 从今天开始会怎样设计

TimeFlow 离线运行。SQLite V3 持有业务事实，偏好、文件和 WebDAV 各自维护状态。页面只拿当前用例的结果，领域规则保持纯函数。仓储负责隔离连接、串行写入、版本检查和事务，按用例拆出只接受事务连接的查询。跨介质操作由应用层编排，使用安全副本和版本冲突检测处理部分失败。

首页已有按日快照，恢复预览也只需要计数。完整导出和安全副本仍需读取完整内容。此次先沿恢复操作分三次切换，不改库版本、备份格式、用户交互或云端协议。没有双写和数据迁移。行程逐条写入，保留唯一活动行程的裁决顺序。

## 如何独立发布

基线为 `be89adf`。三个 Expo 构建变量均仅在值为 `1` 时启用。先发布全关版本，再按下表逐项开启，保留前一组变量。每步先通过下方共同门槛。关闭时将对应变量设为 `0`，重新打包并发布，其他开关保持原值。已安装版本需更新才能切换。

| 步骤和变量 | 变更 | 退出条件 | 回退结果 |
| --- | --- | --- | --- |
| 1 · `EXPO_PUBLIC_RESTORE_COUNTS` | 在读快照内按表去重传入 ID，每批最多 500 个，用主键查交集 | 空表、跨批重复、跨表同名的增删和共有数逐表相等，预览后发生写入仍返回冲突。无需传回本地 ID 列表 | 恢复读取三表 ID 和 JS 集合比对 |
| 2 · `EXPO_PUBLIC_RESTORE_REPLACE` | 覆盖和撤销时，打卡与专注每批最多 100 行，逐批校验写入数 | 201 条打卡和 101 条专注共 5 次插入，三表内容及版本增量与单行一致。第二批约束失败时旧库与版本不变，撤销通过 | 恢复逐行覆盖和撤销 |
| 3 · `EXPO_PUBLIC_RESTORE_MERGE` | 批量补缺，用 SQLite `RETURNING trip_id` 识别新站点所属行程 | 设备支持多行返回，201 条打卡分 3 次插入。重复合并版本不变，同 ID 异行程不误改边界，末批外键错误完整回滚 | 恢复按单行变更数判断冲突 |

每步执行 `npm run audit`。在同一 Android Release 设备按[性能基线](measurements.md)分别测空库、小包合入大库和 5 万条打卡全量恢复。每组预热一次，至少三次取中位数，记录操作耗时、峰值内存、三表内容、行程边界与版本增量。建议放行线为结果零差异、无锁超时或崩溃、大库目标操作耗时或峰值内存至少一项下降且另一项回退不超过 10%。未满足时保持该项关闭。

回退代码不会撤销已提交的数据。事务失败沿用原回滚路径，禁止自动重试覆盖。误操作按[恢复与撤销规格](../../specs/backup.md)使用撤销或安全副本。所有开关稳定通过一个发布周期后再单独评估删除旧路径。

## 自动验证

[仓储测试](../../../tests/storage-schema.test.cjs)用临时 SQLite 对照单行和批量结果，[预览测试](../../../tests/restore-preview.test.cjs)检查开关路由，[撤销测试](../../../tests/backup-undo.test.cjs)覆盖恢复流程。下面在独立 PowerShell 会话运行，结束后关闭该会话，避免影响日常构建。

```powershell
foreach ($i in 0..7) {
  $env:EXPO_PUBLIC_RESTORE_COUNTS = [string]($i -band 1)
  $env:EXPO_PUBLIC_RESTORE_REPLACE = [string](($i -shr 1) -band 1)
  $env:EXPO_PUBLIC_RESTORE_MERGE = [string]($i -shr 2)
  node --test tests/storage-schema.test.cjs tests/restore-preview.test.cjs tests/backup-undo.test.cjs
  if ($LASTEXITCODE -ne 0) { throw "组合 $i 失败" }
}
```

[业务仓储拆分](repository-rollout.md)后，Node 24 本地八种恢复组合各通过 61 项，无跳过。尚待 Android Release 实测，默认全部关闭。
