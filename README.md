# TimeFlow · 时光流

[![Google Play](https://img.shields.io/badge/Google%20Play-TimeFlow-414141?style=flat-square&logo=google-play&logoColor=white)](https://play.google.com/store/apps/details?id=com.chonggao.timeflow)
[![GitHub Release](https://img.shields.io/github/v/release/chonggao9/timeflow?color=2B50EC&style=flat-square)](https://github.com/chonggao9/timeflow/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Android-green?style=flat-square)](#平台支持)

TimeFlow 是一款 Android 时间管理应用。你可以安排每天的任务、记录习惯和专注时间、沿常用路线打卡，再对照时间轴回顾一天。数据优先保存在本机，无需注册账号。

[Google Play](https://play.google.com/store/apps/details?id=com.chonggao.timeflow) · [GitHub 发布与下载](https://github.com/chonggao9/timeflow/releases/latest) · [文档导航](docs/README.md)

## 从底栏开始

以下介绍 2.2.0 的操作。普通冷启动默认打开「今天」，切换页面时计时和行程会继续。

| 入口 | 常用操作 |
| --- | --- |
| 今天 | 用清单整理任务，或在时间轴安排时间块。可以直接打卡、从任务或习惯开始专注，也可以补记投入时间。补记不增加专注时长。 |
| 专注 | 选择正计时或倒计时，设置目标、分类和环境音。保存关联的专注时，可以同时完成任务。提前结束倒计时并保存只累计时长。 |
| 出行 | 首次打卡开始行程，途中点按追加站点。长按打卡可记录终点并结束，直接结束则不新增站点。打卡后可在五秒内撤销。可手动创建常用路线，也可从历史行程保存路线，按站打卡。 |
| 我的 | 打开「统计」查看专注和出行数据，或打开「时间回顾」查看每日时间轴和每周报告。这里也能管理每日习惯、提醒、备份、外观和语言。 |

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
- **确认恢复范围**。先检查预览。默认「覆盖」会替换本机记录和文件中包含的偏好。「合并」保留本机已有的同 ID 记录与偏好，只补入缺少的记录。CSV 仅用于查看数据，不能恢复。

2.2.0 生成 v3 备份，包含任务、习惯、打卡、手动补记和常用路线。旧版应用无法读取 v3，升级前请将旧备份另存到应用外。

**用 v1 或 v2 备份覆盖恢复会移除本机的任务、习惯和补记。** 需要保留这些数据时请选择「合并」。v1 会保留本机常用路线，v2 和 v3 覆盖时以文件内的路线为准，即使列表为空。

备份采用**明文 JSON**，可能包含路线、地点、坐标和专注笔记，请妥善保管。WebDAV 账号和密码不随文件转移。详见[备份与恢复](docs/specs/backup.md)。

## 数据与隐私

打卡、常用路线和专注历史存储在本地 SQLite。定位、地图和可选的 WebDAV 备份会使用外部服务。详见[隐私政策](privacy.html)。

## 参与开发

先按[开发规则](AGENTS.md)判断任务级别和授权范围，再从[开发流程](docs/guides/development.md)选择适用的实现、验收和交付步骤。依赖和可用命令见 [package.json](package.json)。

| 要找的内容 | 预览与记录 |
| --- | --- |
| 产品设计稿 | [Web 与 Android 原型](prototypes/index.html) · [修订状态与历史快照](prototypes/README.md) |
| Google Play 物料 | [中英文商店预览](store_assets/index.html) · [文案、图片与交付记录](store_assets/README.md) |
| Android 安装包 | [实测 APK 与候选 AAB](docs/releases/README.md) · [SHA-256 清单](docs/releases/SHA256SUMS.txt) |

取已有安装包时，运行 `git worktree list`，打开第一行所示主工作区的 `dist/Android.html`。安装包只在本地归档，克隆仓库不会下载这些文件。

需要同批生成 APK 和 AAB 时使用 `npm run build:both`。每轮只自动递增一次 `versionCode`，仅在命令后追加 `-- --version X.Y.Z` 时才修改版本名。单包命令、签名配置和验收步骤见[构建与校验](docs/guides/google-play.md#构建与校验)。
