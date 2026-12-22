# Android 构建与 Google Play 更新

## 准备候选版本

1. 从干净的候选提交开始，记录提交号。在 [app.json](../../app.json) 核对包名、版本和 Android versionCode，并与 Play Console 已用版本代码比较。将中英文[更新说明](../../release_notes.txt)与候选版本对齐。
2. 按[快速开始](../../README.md)安装依赖并执行完整审计。Windows 设置 JAVA_HOME、ANDROID_HOME、GRADLE_USER_HOME。Kotlin 遇到跨盘 relativeTo 错误时，将 Gradle 缓存与工程放在同一盘符。
3. [本地构建工具](../../tools/build-release.cjs)在缺少 Gradle Wrapper 时调用 Expo 生成原生工程。已有工程须核对权限和插件输出。修改原生工程或插件前遵守[开发规则](../../AGENTS.md)。
4. 核对本机 release 签名配置。[Gradle 初始化脚本](../../tools/release.gradle)拒绝缺少签名配置或使用默认 debug 签名的 release 构建。不要将私钥、口令或本机签名文件写入仓库。

注意，[GitHub 发布脚本](../../scripts/release.js)会改写版本名，未同步 Android versionCode 或发布说明。不要用它代替 Play 更新流程。

## 定位迁移后的首次构建

品牌资源由项目根目录执行 `python -B scripts/generate_app_icons.py` 和 `python -B scripts/generate_splash.py` 生成，需要 Pillow。前者重建桌面图标、渐变背景、透明前景、高清母版和商店图标，后者重建透明启动标志。两个脚本只写入 `assets/` 和 `store_assets/`，由 Expo 预构建生成原生资源。变更启动模块或图标后应在独立目录重新预构建并安装原生包，按[品牌与启动验收](../specs/ui-ux.md)检查。商店预览中折叠的旧版截图只供参考，上传前换为候选版本截图。

旧工作区可能保留高德链接、expo-location 安装目录或旧的原生注册表。使用新检出的候选提交与锁文件安装依赖，在独立目录生成原生工程。不要直接沿用旧 android 目录或覆盖本地签名文件。仅更新 JS 无法安装新定位模块。

用 `npx expo-modules-autolinking resolve --platform android` 核对 timeflow-location 注册，检查 Gradle 的 releaseRuntimeClasspath 与合并清单。应有 Google Play services location 和精确、近似前台权限，不应有旧定位 SDK 或后台定位权限。按[定位规格](../specs/location.md)在有、无 Google Play 服务的设备上分别验证。

## 构建与校验

| 用途 | 本地命令 | Gradle 任务 |
| --- | --- | --- |
| 设备测试 | `npm run build:local` | `assembleRelease` |
| Play 上传 | `npm run build:aab` | `bundleRelease` |

两个命令均先执行完整的 `npm run audit`，再检查包清单与 Expo 版本。Gradle 使用构建缓存，最多并发四个工作线程。构建时从 app.json 注入版本名与 versionCode，不修改原生版本文件。直接运行 Gradle 时需带上 `-I ../tools/release.gradle`（从 android 目录运行）。

APK 使用 Android Build Tools 的 aapt 检查包名、版本及调试标志，用 apksigner 验签。根目录已有同名 APK 时还会比对签名证书，校验失败保留原文件。成功后输出根目录文件名及 SHA-256。不同版本升级仍需自行比对证书。

AAB 生成后复制到根目录并输出 SHA-256，上传前继续以下检查。

- 用 bundletool 的 validate 和 dump manifest 核对 AAB 结构、包名、版本与目标 SDK。检查 ABI 和原生库，记录成品 SHA-256。
- 用 `jarsigner -verify` 验签，用 `keytool -printcert -jarfile` 读取证书，与 Play Console **上传证书**比对。设备覆盖测试另核对已安装应用的签名。遇到警告保留输出并复核。
- 在测试轨道验证旧版本升级、数据保留、专注通知、打卡和恢复。未通过项记录到[任务池](../backlog.md)。

## 发布前

核对[隐私政策](../../privacy.html)、权限和数据安全表，检查[商店素材](../../store_assets/)是否仍符合实际界面。上传与发布是独立操作，须获得明确授权。记录轨道、审核结果及对应提交，不能用本地构建成功代替上架确认。
