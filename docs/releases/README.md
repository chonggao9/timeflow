# TimeFlow Android 安装包索引

**当前实测包与 Play 候选均为 2.2.0（39），对应应用提交 `5d9ef90`。** 包名 `com.chonggao.timeflow`。最后实际上传的 AAB 和线上版本代码未知，以 Play 管理中心为准。

公开发布前核对 [P0 发布检查](../backlog.md#p0-发布检查)与[发布清单](../guides/google-play.md#发布前)。本页分别记录实测、候选与上传证据。

## 从哪个目录取包

在任一工作区运行 `git worktree list`，第一行是此仓库的主工作区。打开它的 `dist/Android.html` 选择文件。下表路径均相对于主工作区的 `dist/`。只拉取 Git 不会下载二进制文件，找不到归档时先核对[完整校验清单](SHA256SUMS.txt)，不要把同版本的重建包当成原包。

| 用途 | 文件 | 证据 |
| --- | --- | --- |
| 手机安装 | `2.2.0/android/TimeFlow-2.2.0-39-5d9ef90-077056e4ff60.apk` | [用户反馈实机正常](../backlog.md#220-今日与计时实机验收)，专项仍按任务池跟进 |
| Google Play 候选 | `2.2.0/android/TimeFlow-2.2.0-39-5d9ef90-667cd4a2d935.aab` | 与上面的 APK 对应同一候选构建目录，本地验证通过，上传状态未知 |

**旧文件名容易混淆。** 原 `TimeFlow-2.2.0-39-latest.apk` 是[习惯修复包](../changes/habits-2.2.0/progress.md)，摘要以 `e449c44f47d4` 开头。原 `TimeFlow-2.2.0-39-latest.aab` 对应的实测 APK 是 `TimeFlow-2.2.0-39-5d9ef90.apk`。仅按 latest、版本代码或签名不能判定配对。

## 2026-12-29 核对记录

- 候选 APK 和 AAB 分别与同一隔离构建目录内的 release 输出逐字节一致。抽取的 Hermes 包 SHA-256 均为 `e22a57e00082a9366e85ae39f1aafdaf4c7ad87db23e46ebe3be99824c3b012e`。182 个受版本控制的业务、原生模块、资源及配置文件与应用提交一致，忽略换行差异。当前[商店物料](../../store_assets/README.md)为独立修订。
- APK 通过 apksigner 和 16 KB 对齐检查。AAB 通过 bundletool 和 jarsigner 检查。jarsigner 提示自签名、无时间戳、文件属性及流式读取差异。使用 JarFile 逐项验签，候选 AAB 的 1,343 个非 META-INF 文件均为同一签名。仍需按[发布指南](../guides/google-play.md#构建与校验)比对 Play 上传证书、已用版本代码和内部测试轨道升级结果。
- 盘点范围为三个工作区和相关隔离构建目录的交付文件及 release 输出。按全文件 SHA-256 将 30 份同包名、同签名文件归为 20 份。历史 2.1.0 的两个交付 ZIP 内含相同候选包。排除调试包、构建中间产物和两个不同包名及签名的性能对照包。原文件保留。
- 已发现的同版本多次构建按文件分别登记。找不到原件的历史验收记录保留在[发布指南](../guides/google-play.md#本地验收记录)，不推断缺失文件的来源。

## 历史包

归入 `<版本>/android/archive/`。下列标签用于辨认用途，文件次序不代表构建先后。未注明验收的包没有此次可核对的通过记录。

| 版本（代码） | 归档标签 | 类型 | SHA-256 前 12 位 | 用途与已知状态 |
| --- | --- | --- | --- | --- |
| 2.2.0（39） | back | APK | `38db67e2f713` | 手势返回专项复测通过 |
| 2.2.0（39） | review | APK | `b7465f5e481a` | 审查修复测试 |
| 2.2.0（39） | habits-fix | APK | `e449c44f47d4` | 习惯修复旧包，原名 latest.apk |
| 2.2.0（39） | profile-shortcuts | APK | `3fe7594ed800` | 个人页快捷入口 |
| 2.2.0（39） | stats-review | APK | `d3b29e734836` | 统计与回顾 |
| 2.2.0（39） | habits | APK | `c3c7f71d1e85` | 每日习惯 |
| 2.2.0（39） | alarms | APK | `70ef8fb91ae7` | 提醒调度 |
| 2.2.0（39） | focus-reminder | APK | `74fc93e8f0a7` | 专注提醒 |
| 2.2.0（39） | today | APK | `55e0872854c4` | 今日首页 |
| 2.2.0（39） | profile-fix | APK | `12c492510c46` | 个人页修复 |
| 2.2.0（39） | original | APK | `c89b4ce847c7` | 早期测试 |
| 2.1.0（38） | immersive | APK | `28f2b238ab7d` | 沉浸式体验，用户验收通过 |
| 2.1.0（38） | motion | APK | `0145952122f1` | 微交互测试 |
| 2.1.0（38） | candidate | APK | `7a25b2018635` | 历史候选 APK |
| 2.1.0（38） | candidate | AAB | `38c0de92756e` | 历史候选 AAB |
| 2.0.0（37） | stability | APK | `641b86fcd714` | 稳定性测试，用户验收通过 |
| 2.0.0（37） | legacy | APK | `49b6b2ffc7da` | 旧构建，验收状态未知 |
| 2.0.0（37） | legacy | AAB | `bed583861d9c` | 旧构建，上传状态未知 |

## 后续构建

1. 按[项目规则](../../AGENTS.md#android-安装包)检查是否有待归档旧包。使用[项目打包命令](../guides/google-play.md#构建与校验)，每轮仅自动增加版本代码。实测和 Play 候选需要同一编号时运行 `npm run build:both`。
2. 核对包内版本、包名、调试标记和签名。使用 `TimeFlow-<版本>-<versionCode>-<提交或用途>-<SHA256前12位>.<apk或aab>` 命名。记录完整 SHA-256、来源、构建开关差异和各自的验收证据。来源不明时保留未知。哈希不同就分开存放，禁止覆盖原包。
3. 打包脚本用 build 标识新构建，复制后复算 SHA-256，更新[完整清单](SHA256SUMS.txt)和主工作区的 `dist/Android.html`、`dist/SHA256SUMS.txt`。交付时在本页补充来源和验收记录。替换前先验证 archive 中的原包可用。实际上传后登记日期、轨道、文件摘要与结果。二进制归档只保存在本地，重要原件另按用户指定位置备份。
