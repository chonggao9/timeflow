# Android 构建与 Google Play 更新

## 准备候选版本

1. 从干净的候选提交开始，记录提交号。在 [app.json](../../app.json) 核对包名、版本和 Android versionCode，并与 Play Console 已用版本代码比较。将中英文[更新说明](../../release_notes.txt)与候选版本对齐。
2. 按[快速开始](../../README.md)安装依赖并执行完整审计。Windows 设置 JAVA_HOME、ANDROID_HOME、GRADLE_USER_HOME。Kotlin 遇到跨盘 relativeTo 错误时，将 Gradle 缓存与工程放在同一盘符。
3. 正式候选在独立目录按锁文件安装依赖，从候选提交重新生成 Android 工程。无 Git 的副本按[构建与校验](#构建与校验)指定主工作区。[本地构建工具](../../tools/build-release.cjs)仅在缺少 Gradle Wrapper 时调用 Expo。旧工程可能保留过期的权限或返回配置，Git 工作区干净也不能排除此风险。手工修改原生工程或插件前遵守[开发规则](../../AGENTS.md)。
4. 核对本机 release 签名配置。[Gradle 初始化脚本](../../tools/release.gradle)拒绝缺少签名配置或使用默认 debug 签名的 release 构建。不要将私钥、口令或本机签名文件写入仓库。

仅在[P0 发布检查](../backlog.md#p0-发布检查)通过且明确授权 EAS 构建和发布 GitHub Release 后运行 `npm run release`。[发布脚本](../../scripts/release.js)与本地共用编号分配，走 EAS preview，默认保留版本名。先按目标版本准备 release_notes.txt，配置 ANDROID_SIGNER_SHA256、Android SDK 和 Java。GitHub 标签使用版本名，应用内更新检查也按标签判断新旧。需要发新标签时，手动指定未用过的更高版本名，例如 `npm run release -- --version 2.2.1`。仅增加版本代码不会触发按版本名比较的更新提示。

脚本只下载当次 EAS 返回的 APK，核对包名、版本及签名。仅显式传入 `--commit` 才会提交三份配置和发布说明，追加 `--push` 才会推送。GitHub 草稿在上传校验通过后公开。归档后的提交、推送或发布失败不回收编号，重试前先核对产物及远端草稿。Play 更新仍按下列步骤执行。

## 品牌资源与截图

在项目根目录运行以下命令，生成图片需要 Pillow。

| 操作 | 输出或检查内容 |
| --- | --- |
| `python -B scripts/generate_app_icons.py` | [应用图标与自适应图层](../../assets/)、[高清母版](../../store_assets/app_icon_master_1254.png)和 [Play 商店图标](../../store_assets/app_icon_512x512.png) |
| `python -B scripts/generate_splash.py` | [透明启动标志](../../assets/splash.png) |
| `node --test tests/brand-assets.test.cjs` | 图标尺寸、配色、透明区域和自适应图标安全区 |

变更图标或启动资源后，在独立目录重新执行 Expo Android 预构建并安装候选包，按[品牌与启动验收](../specs/ui-ux.md#品牌与启动验收)检查。从[物料索引](../../store_assets/README.md)核对应用版本、物料修订号与状态，打开[商店预览](../../store_assets/index.html)，切换语言核对图标、置顶图、截图和文案。当前手机、平板截图及横版稿使用候选包的模拟器画面。上传前分别采集中英文真机画面，核对界面、文字裁切、个人信息和位置数据。

## 定位与地图配置

按[平台支持](../../README.md#平台支持)配置地图密钥。变更密钥后重新生成原生工程，分别验证出行首页和轨迹详情的街道底图、超时回退及重试。

旧工作区可能保留高德链接、expo-location 安装目录或旧的原生注册表。使用新检出的候选提交与锁文件安装依赖，在独立目录生成原生工程。不要直接沿用旧 android 目录或覆盖本地签名文件。仅更新 JS 无法安装新定位模块。

用 `npx expo-modules-autolinking resolve --platform android` 核对 timeflow-location 注册，检查 Gradle 的 releaseRuntimeClasspath 与合并清单。应有 Google Play services location 和精确、近似前台权限，不应有旧定位 SDK 或后台定位权限。按[定位规格](../specs/location.md)在有、无 Google Play 服务的设备上分别验证。

## 构建与校验

开始构建前先查[安装包索引](../releases/README.md)，保留即将被覆盖的旧产物。构建后按本节验签，核对文件摘要并归档到主工作区。实机反馈、Play 候选和已上传记录分别维护。

| 用途 | 本地命令 | Gradle 任务 |
| --- | --- | --- |
| 设备测试 | `npm run build:local` | `assembleRelease` |
| Play 上传 | `npm run build:aab` | `bundleRelease` |
| 同批 APK 和 AAB | `npm run build:both` | 同一次 Gradle 调用执行上述两项 |

每次独立调用分配一个新 `versionCode`，同批双包只分配一次。已有 2.2.0（39）时，连续两轮默认得到 2.2.0（40）和 2.2.0（41）。要手动改版本名，在命令后加 `-- --version 2.2.1`，例如 `npm run build:both -- --version 2.2.1`。版本名和代码写入 app.json，版本名同步到 npm 清单和锁文件。脚本只同步发布说明版本行，文案由发布人复核。调试、审计、物料打包与直接调用 Gradle 不经过分配器。

[版本分配器](../../tools/android-version.cjs)用主工作区的 `dist/.android-build.lock` 防止并发打包。取同一包名的工作区配置、归档及校验清单中的最大已知编号加一。无 Git 的独立构建副本应设置 `TIMEFLOW_MAIN_WORKTREE` 指向原仓库主工作区，否则仅能识别副本内的编号。不会在线查询 Play 或另一台电脑，发布前仍要核对已用代码。若进程异常中断，检查锁内的进程号、配置及实际产物，确认无构建进行后再处理残留锁。

更新版本后运行 `npm run audit`。本地 Gradle 通过 `tools/release.gradle` 从 app.json 注入版本，不修改原生版本文件。构建或验签报错时恢复本轮写入且未被其他人修改的配置。发现并发编辑时保留用户改动并停止交付。成功后按文件摘要归档到主工作区 `dist/<版本>/android/`，同步本地入口和校验清单。新构建不自动替代上一已验收包。

APK 使用 Android Build Tools 的 aapt 检查包名、版本及调试标志，用 apksigner 验签。根目录若有旧格式同版本名 APK，仍比对签名证书。不同版本升级需自行比对证书。

交付前逐包核对实际清单。APK 用 `aapt dump xmltree <APK路径> AndroidManifest.xml` 和 `aapt dump permissions <APK路径>`，AAB 用 `bundletool dump manifest --bundle=<AAB路径>`。下列两项需人工复核，不符时停止交付。配置测试和脚本验签通过仍须核对成品。

当前 React Native 0.79.6 的弹窗依赖返回按键回调。核对应用节点的 `android:enableOnBackInvokedCallback` 为 `false`（布尔值 `0x0`），主 Activity 不得覆盖为开启。[Expo 插件](../../plugins/withAndroidBackCompat.js)暂时关闭系统预测性返回动画，保留系统侧滑和应用内转场。升级框架、准备移除此配置时，按[返回兼容方案](../changes/android-back-gesture/proposal.md#实机验证)复测。

按[权限与隐私方案](../changes/permissions-privacy-2.2.0/proposal.md)检查成品清单。应无录音、悬浮窗、后台定位和媒体读取声明。小票保存的 `WRITE_EXTERNAL_STORAGE` 上限为 API 32，保留前台粗略及精确定位、通知与 `SCHEDULE_EXACT_ALARM`。升级 expo-media-library 后重新核对创建图片时的权限检查。更新隐私政策时同步网页、应用内九语和 Play 数据安全表，核对线上页面与删除入口。

打 AAB 前将 `BUNDLETOOL_JAR` 指向本机可信的 bundletool 完整 JAR 文件，或将 bundletool 命令加入 PATH。脚本检查包内版本、包名、调试标记、结构及签名，双包还会比对两者的签名。上传前继续以下检查。

- 用 bundletool 的 validate 和 dump manifest 核对 AAB 结构、包名、版本与目标 SDK。检查 ABI 和原生库，记录成品 SHA-256。
- 用 `jarsigner -verify` 验签，用 `keytool -printcert -jarfile` 读取证书，与 Play Console **上传证书**比对。设备覆盖测试另核对已安装应用的签名。遇到警告保留输出并复核。
- 在测试轨道验证旧版本升级、数据保留、专注通知、打卡和恢复。未通过项记录到[任务池](../backlog.md)。

## 本地验收记录

### 2.2.0（39）候选包

见[实测 APK、候选 AAB 与归档核对记录](../releases/README.md)。两份文件对应 `5d9ef90`。根目录中同名带 latest 的 APK 和 AAB 来自不同构建。

### 2.1.0（38）候选包

基于 `1f4a7fd` 同步 Expo、npm 清单和锁文件版本，包含回顾日期调整。包名 `com.chonggao.timeflow`，最低 SDK 24，目标 SDK 36。用户确认此前 Play 最大版本代码不超过 37。本地构建成功，尚未上传或发布。

| 产物 | SHA-256 |
| --- | --- |
| `TimeFlow-2.1.0-38.aab` | `38c0de92756e838d9988d1bfede5c68fe7d74f70dab9620962bc413d91bbb90e` |
| `TimeFlow-2.1.0-38.apk` | `7a25b20186355377943cd08f3786d470c34ef288f13a1b2b1777b50684156941` |

- APK 与 AAB 的包名、版本、地图配置和 Hermes 包已核对。两份签名与上一版测试包一致。bundletool 结构校验、16 KB 对齐及 64 位原生库检查通过。
- jarsigner 验签通过，提示自签名证书链、无时间戳、文件属性及流式读取差异。通过 JarFile 逐项读取并确认 1,339 个非 META-INF 文件均有签名。仍需与 Play Console 上传证书比对。
- [中英文商店资料](../../store_assets/2.1.0/README.md)已归档。托管 CI、内部轨道升级和设备验收见[任务池](../backlog.md)。APK、AAB 和交付压缩包仅保留在本地。

### 2.0.0（37）历史验收

2026-12-23 用户确认 `timeflow-v2.0.0-37-stability.apk` 整体验收通过。包名 `com.chonggao.timeflow`，版本 2.0.0（37），签名与上一验收包一致。SHA-256 为 `641b86fcd714a504008393db87d3cc3f5a185a8b37c4401dcb22bd1a65e7401a`。

本次在独立目录重新预构建，已核对 Google 地图配置、签名及包内 Hermes 文件。默认和七项开关全开两种配置下均通过 220 项测试，详见[稳定性专项](../changes/stability/progress.md)。本次未升版或上传商店。

上一轮用户已确认签名 APK `timeflow-v2.0.0-37-review.apk` 整体验收通过。包名 `com.chonggao.timeflow`，版本 2.0.0（37），与上一版签名一致。文件 SHA-256 为 `69de26ad3042961c63a4a095ecfb027b956121faa6b7af715b87f37e41ffa864`。

本地构建前审计通过，Node 测试 187 项通过。已核对 APK 中的 Google 地图配置、前台精确与近似定位权限，未申请后台定位。未记录设备型号和逐项测试结果，专项验收及托管 CI 见[任务池](../backlog.md)。此包未上传商店。

## 发布前

先查任务池的 [P0 发布检查](../backlog.md#p0-发布检查)。内部测试可在获授权后用于补齐证据。公开发布前逐项核对适用候选、结果和证据，任一项未关闭时暂缓发布。现有脚本不会自动判断这些条件。

1. 从[安装包索引](../releases/README.md)选取候选 AAB，按[完整清单](../releases/SHA256SUMS.txt)复核 SHA-256。确认对应的实测 APK、来源提交和验收结果。分两次调用单包命令会分配两个编号，不能按相同版本名配对。
2. 核对[隐私政策](../../privacy.html)、权限和数据安全表，检查[商店素材](../../store_assets/README.md)是否仍符合实际界面。分别记录应用版本名、版本代码和物料修订号。
3. 获准打包后，项目构建脚本自动递增 `versionCode`。调整 `versionName`、上传或发布仍须明确授权。提交和推送代码不会触发项目的打包脚本。实际上传后记录轨道、审核结果及对应提交，更新安装包和物料索引。
