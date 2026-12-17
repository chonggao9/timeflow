# TimeFlow · 时光流

[![Google Play](https://img.shields.io/badge/Google%20Play-TimeFlow-414141?style=flat-square&logo=google-play&logoColor=white)](https://play.google.com/store/apps/details?id=com.chonggao.timeflow)
[![GitHub Release](https://img.shields.io/github/v/release/chonggao9/timeflow?color=FF6B6B&style=flat-square)](https://github.com/chonggao9/timeflow/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Android-green?style=flat-square)](#平台支持)

TimeFlow 是一款 Android 应用，支持出行打卡、番茄专注和统计回顾。数据优先保存在本机，无需注册账号。

[Google Play](https://play.google.com/store/apps/details?id=com.chonggao.timeflow) · [GitHub 发布与下载](https://github.com/chonggao9/timeflow/releases/latest) · [文档导航](docs/README.md)

## 功能

- 专注时设置计时和环境音，结束后回顾专注历史。
- 出行时记录打卡点，在行程详情查看路线与时间，按周期查看趋势。
- 在 Android 桌面小组件中打卡、查看状态或控制专注计时。
- 将记录与偏好备份到文件，可选用自己的 WebDAV 服务。恢复前预览数据，选择合并或覆盖。

## 平台支持

使用 React Native 和 Expo，依赖 [Android 定位模块](modules/timeflow-location/)。暂不支持 iOS 或 Expo Go。地图显示依赖 Google Maps 服务。

## 快速开始

准备 Node.js 24、JDK 17、Android SDK 及 Android 设备或模拟器。首次运行会生成原生工程。

```bash
npm ci
npm run audit
npm run android
```

后续可用 `npm run start` 启动开发服务器。构建与发版见[发布指南](docs/guides/google-play.md)。

## 定位

前台打卡优先使用 Google Play 服务，无法获取坐标时尝试系统定位。桌面打卡仅使用近期缓存。未授权、设备无定位能力或无法解析地名时仍可打卡及手动命名。详见[定位规格](docs/specs/location.md)。

## 备份与换机

- **创建备份**。在「我的」点备份按钮，点状态卡可查看「数据与备份」。本机保存和 WebDAV 上传分别显示结果。仅存本机的副本会随卸载应用而丢失。
- **带到新设备**。用系统分享面板将所选版本保存到应用外，并确认目标位置已有文件。使用 WebDAV 时，先从网盘的 `timeflow/` 目录下载 JSON。新设备上打开「我的 → 数据与备份 → 从文件导入备份」。
- **确认恢复范围**。默认覆盖会替换打卡、行程、专注和文件中包含的偏好。合并只补入各表缺少的 ID。先检查预览，再确认操作。CSV 仅用于查看数据，不能恢复。

备份采用**明文 JSON**，可能包含地点、坐标和专注笔记，请妥善保管。WebDAV 账号和密码不随文件转移。详见[备份与恢复](docs/specs/backup.md)。

## 数据与隐私

打卡和专注历史存储在本地 SQLite。定位、地图和可选的 WebDAV 备份会使用外部服务。详见[隐私政策](privacy.html)。

## 参与开发

先读[开发规范](AGENTS.md)。依赖和可用命令见 [package.json](package.json)。旧版功能说明见[历史记录](docs/archive/releases.md)。
