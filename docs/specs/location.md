# 打卡定位

[前台与桌面入口](../../src/services/quickCheckIn.js)先存打卡，再通过[权限与定位接口](../../src/utils/location.js)补全。[Android 模块](../../modules/timeflow-location/)只执行单次请求，不订阅位置。

| 场景 | 预期 |
| --- | --- |
| 前台主动打卡或诊断 | 可请求前台精确及近似权限。已允许近似位置即可使用。关闭服务、拒绝或超时不删除打卡。 |
| 近期缓存 | 使用单调时钟，最长 30 秒且精度半径不超过 50 米。桌面和切回前台自动补位只读缓存，不弹窗。 |
| 无合格缓存 | 前台先请求 Google 融合定位，缺少服务或无结果时尝试 Android 网络和可用 GPS。近似授权不请求 GPS。 |
| 地名 | Android Geocoder 失败仍保留坐标。用户已输入地名或删除记录时，迟到的结果不得覆盖。 |
| 存储 | 新位置按原始 WGS-84 保存，来源为 google-wgs84 或 android-wgs84。旧记录为空来源，保留原值。JSON 备份携带来源。 |

[入口测试](../../tests/location.test.cjs)与[数据库升级测试](../../tests/storage-schema.test.cjs)使用模拟适配器及 SQLite。设备验证见[待办](../backlog.md)。
