# 备份与恢复

范围为已有数据的恢复、撤销和 WebDAV 上传。依据[恢复入口](../../src/backup/restore.js)、[云端适配器](../../src/backup/cloud.js)与下列测试。历史加密格式的产品承诺和真实设备联调见[待办](../backlog.md)。

| 情形 | 应观察到的结果 | 证据 |
| --- | --- | --- |
| 不同表中存在相同标识 | 恢复预览按各表主键分别统计，避免漏算 | [预览测试](../../tests/restore-preview.test.cjs) |
| 恢复前安全副本写入失败 | 停止修改，原数据保留 | [撤销测试](../../tests/backup-undo.test.cjs) |
| 同名安全副本已被替换 | 拒绝使用旧凭据撤销，不能回写另一份快照 | [撤销测试](../../tests/backup-undo.test.cjs) |
| WebDAV 未确认上传 | 报告上传失败 | [协议测试](../../tests/cloud-upload.test.cjs) |
| 上传已成功，随后列目录超时 | 仍显示上传成功，后续上传再尝试轮转 | [协议测试](../../tests/cloud-upload.test.cjs) |

取舍与兼容边界见[备份决策](../decisions/backup.md)。
