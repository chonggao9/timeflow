# TimeFlow · 时光流

[![Google Play](https://img.shields.io/badge/Google%20Play-TimeFlow-414141?style=flat-square&logo=google-play&logoColor=white)](https://play.google.com/store/apps/details?id=com.chonggao.timeflow)
[![GitHub Release](https://img.shields.io/github/v/release/chonggao9/timeflow?color=2B50EC&style=flat-square)](https://github.com/chonggao9/timeflow/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Android-green?style=flat-square)](#平台支持)

TimeFlow 是一款 Android 应用，支持出行打卡、番茄专注和统计回顾。数据优先保存在本机，无需注册账号。

[Google Play](https://play.google.com/store/apps/details?id=com.chonggao.timeflow) · [GitHub 发布与下载](https://github.com/chonggao9/timeflow/releases/latest) · [文档导航](docs/README.md)

## 从底栏开始

| 入口 | 常用操作 |
| --- | --- |
| 专注 | 选择 2–120 分钟，设置目标、分类和环境音。点表盘中央编辑目标，按住上下滑动调整时长。提前结束并保存只累计时长。 |
| 出行 | 首次打卡开始行程，途中点按追加站点。长按打卡可记录终点并结束，直接结束则不新增站点。打卡后可在五秒内撤销。可手动创建常用路线，也可从历史行程保存路线，按站打卡。 |
| 统计 | 切换专注和出行，按今天、本周、本月或全部查看数据。点柱形或月历日期查看明细。点筛选栏右侧「回顾」查看每日时间轴或每周报告，周图可切换专注与出行，数据充足时可展开洞察核对相关记录。 |
| 我的 | 选择跟随系统、浅色或深色，跟随系统或手动选择九种语言之一，管理本机备份和 WebDAV 上传。 |

## 平台支持

使用 React Native 和 Expo，依赖 [Android 定位模块](modules/timeflow-location/)。暂不支持 iOS 或 Expo Go。出行首页和轨迹详情使用 Google Maps。构建前在本地 .env.local 中设置 `GOOGLE_MAPS_ANDROID_API_KEY`，为 Maps SDK for Android 配置包名与对应的签名证书 SHA-1 限制。密钥变动后须重新执行 Expo Android 预构建并重新打包，已有原生目录不会在本地构建时自动更新。请勿提交密钥或生成的含密钥文件。未配置或底图超时会显示本地路线图。

## 快速开始

准备 Node.js 24、JDK 17、Android SDK 及 Android 设备或模拟器。缺少原生工程时，`npm run android` 会生成工程。

```bash
npm ci
npm run audit
npm run android
```

后续可用 `npm run start` 启动开发服务器。构建与发版见[发布指南](docs/guides/google-play.md)。

## 定位

前台打卡优先使用 Google Play 服务，无法获取坐标时尝试系统定位。未授权、设备无定位能力或无法解析地名时仍可打卡及手动命名。详见[定位规格](docs/specs/location.md)。

## 备份与换机

- **创建备份**。在「我的」点备份按钮，点状态卡可查看「数据与备份」。本机保存和 WebDAV 上传分别显示结果。仅存本机的副本会随卸载应用而丢失。
- **带到新设备**。用系统分享面板将所选版本保存到应用外，并确认目标位置已有文件。使用 WebDAV 时，先从网盘的 `timeflow/` 目录下载 JSON。新设备上打开「我的 → 数据与备份 → 从文件导入备份」。
- **确认恢复范围**。默认覆盖会替换打卡、行程、专注和文件中包含的偏好。合并只补入各表缺少的 ID。先检查预览，再确认操作。CSV 仅用于查看数据，不能恢复。

新版 v2 备份包含常用路线。覆盖恢复会同步替换路线，即使文件中的路线列表为空。导入旧版 v1 备份会保留现有路线。旧版应用无法读取 v2 文件，升级前请将旧备份另存到应用外。

备份采用**明文 JSON**，可能包含路线、地点、坐标和专注笔记，请妥善保管。WebDAV 账号和密码不随文件转移。详见[备份与恢复](docs/specs/backup.md)。

## 数据与隐私

打卡、常用路线和专注历史存储在本地 SQLite。定位、地图和可选的 WebDAV 备份会使用外部服务。详见[隐私政策](privacy.html)。

## 参与开发

先读[开发规范](AGENTS.md)。依赖和可用命令见 [package.json](package.json)。
