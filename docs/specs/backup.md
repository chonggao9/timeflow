# 备份与恢复

范围为备份状态、已有数据的恢复、撤销和 WebDAV 上传。依据[恢复入口](../../src/backup/restore.js)、[云端适配器](../../src/backup/cloud.js)与下列测试。历史加密格式的产品承诺和真实设备联调见[待办](../backlog.md)。

| 情形 | 应观察到的结果 | 证据 |
| --- | --- | --- |
| 进入个人页、打开备份页或完成操作 | 两处共用[状态核对](../../src/backup/backup.js)。读回本机文件，校验其内容摘要与上次成功摘要、当前打卡、行程、专注和白名单偏好。内容变更提示待备份，无文件提示无备份，无法核实则不宣称最新 | [内容测试](../../tests/backup-content-hash.test.cjs)、[状态测试](../../tests/backup-undo.test.cjs) |
| 云端启用、切换目标或上传过程中编辑 | 仅在当前目标成功上传且摘要匹配时显示已同步。失败可原样重试，保留独立的本机状态 | [状态测试](../../tests/backup-undo.test.cjs) |
| 分享文件或取消分享 | 显示打开系统面板的时间与所选版本，提示到目标位置确认。旧 savedToFileAt 不作保存证明 | [分享入口](../../src/screens/DataBackupScreen.js) |
| 不同表中存在相同标识 | 恢复预览按各表主键分别统计，避免漏算 | [预览测试](../../tests/restore-preview.test.cjs) |
| 清空前安全副本写入失败 | 停止修改，原数据保留 | [撤销测试](../../tests/backup-undo.test.cjs) |
| 同分钟、相同打卡条数连续恢复 | 首份沿用旧名，后续在扩展名前追加递增序号，如 `safe-0-1.json`。两份均可单独撤销。新版本列表和云端轮转识别两种名称，旧版本需手动导入带序号的 JSON | [重名与轮转测试](../../tests/backup-undo.test.cjs) |
| 同名安全副本已被替换 | 拒绝使用旧凭据撤销，不能回写另一份快照 | [撤销测试](../../tests/backup-undo.test.cjs) |
| WebDAV 未确认上传 | 报告上传失败 | [协议测试](../../tests/cloud-upload.test.cjs) |
| 上传已成功，随后列目录超时 | 仍显示上传成功，后续上传再尝试轮转 | [协议测试](../../tests/cloud-upload.test.cjs) |

取舍与兼容边界见[备份决策](../decisions/backup.md)。
