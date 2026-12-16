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

使用 React Native 和 Expo，依赖 [高德 Android 原生模块](modules/amap-location/)。暂不支持 iOS 或 Expo Go。地图显示依赖 Google Maps 服务。

## 快速开始

准备 Node.js 24、JDK 17、Android SDK 及 Android 设备或模拟器。首次运行会生成原生工程。

```bash
npm ci
npm run audit
npm run android
```

后续可用 `npm run start` 启动开发服务器。构建与发版见[发布指南](docs/guides/google-play.md)。

## 高德 Key 配置

在「我的 → 位置调试」里配置：

| Key | 用途 | 说明 |
|---|---|---|
| 高德定位 Key | 定位 SDK 获取坐标 + 逆地理 | 需在高德开放平台绑定当前构建的**包名 + 签名 SHA1** |
| 高德地图 Key（Web 服务） | 反查地名兜底 | SDK 已自带逆地理，此 Key 仅作兜底 |

## 数据与隐私

打卡和专注历史存储在本地 SQLite。定位、地图和可选的 WebDAV 备份会使用外部服务。详见[隐私政策](privacy.html)。

## 参与开发

先读[开发规范](AGENTS.md)。依赖和可用命令见 [package.json](package.json)。旧版功能说明见[历史记录](docs/archive/releases.md)。
