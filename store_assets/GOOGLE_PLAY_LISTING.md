> 历史商店素材说明。截图、备份说明和数据安全声明均需按候选构建重新核实。见[发布指南](../docs/guides/google-play.md)。

# TimeFlow · Google Play 商店上架资料全集 (Store Listing Assets & Metadata)

> 整理日期：2026-09-08  
> 适用平台：Google Play Console (Google Play 管理中心)  
> 对应版本：v1.0.22 (AAB 格式)  
> 软件包名称 (Package Name)：`com.chonggao.timeflow`  
> 隐私政策网址：`https://chonggao9.github.io/timeflow/privacy.html`

---

## 📋 一、应用基础元数据 (Listing Details)

### 1. 语言：中文（简体）- zh-CN

#### 🏷️ 应用名称 (App Title, ≤ 30 字符)
```text
TimeFlow - 时间打卡与行程记录
```
*(字数：16 / 30 字符，清晰突出品牌与核心功能)*

#### 📝 简短说明 (Short Description, ≤ 80 字符)
```text
极简时间打卡、通勤记录与沉浸式番茄钟。轻触秒级打卡，白噪音深度专注，数据全本地存储。
```
*(字数：41 / 80 字符，直击出行与专注双重核心价值)*

#### 📖 完整说明 (Full Description, ≤ 4000 字符)
```markdown
TimeFlow（时光流）是一款专为追求高效、注重生活节奏与专注心流的人群打造的极简打卡、行程记录与沉浸式番茄专注工具。

摒弃复杂繁琐的社交功能与多余交互，TimeFlow 坚持「数据全本地存储、秒级极速记录、优雅流体视觉」的核心设计哲学，让每一次出行、停留与深度专注都自然、轻盈、井井有条。

━━━━━━━━━━━━━━━━━━━━━━━━━━━
✨ 核心功能特性
━━━━━━━━━━━━━━━━━━━━━━━━━━━

【极简打卡 · 顺畅无感】
• 动效反馈：居中动态水波纹主按钮，轻触秒级乐观入库，坐标与地名后台异步竞速解析。
• 一步完结：长按主按钮（>500ms）一步记录终点并完结行程，无需二次弹窗打扰；90分钟自适应超时断程兜底。
• 9 大出行方式：覆盖步行、骑行、自驾、打车、地铁、公交、高铁、飞机、轮渡全场景，平滑滚动胶囊栏自动居中记忆。

【全屏沉浸式番茄专注 · 深度心流】
• 6 大生活与工作场景：覆盖工作 💼、学习 📚、创作 🎨、身心 🧘、生活 🧹、规划复盘 💡，清晰归类时间去向。
• 7 款治愈系环境白噪音：内置细雨、森林、海浪、篝火、咖啡馆、火车、溪流与纯无声，一秒进入深度心流。
• 手势圆环与心流延展：上下滑动圆环极简微调时长，番茄钟结束后自动进入「心流延展」，不打断突发灵感。
• 极致防误触与专注沉浸：专注期间自动隐藏底部导航，防误触二次确认退出，长按震动保存记录。

【补记打卡 · 弱网无忧】
• 智能时间偏移：忘打卡无须慌张，自如选择「刚刚/5分前/15分前/30分前/1小时前」补录打卡。
• 常用地点快选：地下车库、电梯间弱网离线环境下，自动提取历史常去高频地点 Chip，一触即录。

【今日时间轴 · 行程成链】
• 流体卡片设计：打卡点按行程自动归组，起点、途径点与终点清晰明了。
• 耗时一览：各路段位移时间与全程累计用时即时计算，支持一键在地图上查看空间轨迹。
• 灵活纠错：支持就地重命名地点、纠正出行方式或删除误触记录。

【耗时规律 · 通勤与专注双维洞察】
• 空间与时间双维度：一键无缝切换「出行通勤」与「番茄专注」深度复盘看板。
• A→B 通勤规律：智能分析常用地点典型耗时、历史分布与高峰时段规律，出门前精准预估到达时间。
• 专注趋势与高效黄金时段：日均专注时长、完成率、分类占比多维图表呈现，智能识别你的高效时段（晨间/午后/傍晚/深夜）。
• 全局里程碑：打卡总数、常去地点、探明路线与累计专注番茄钟一览无余。

【桌面灵动小组件】
• 桌面一键打卡：无需打开 App，在 Android 桌面上轻触小组件即可即刻打卡。
• 状态实时呈现：内嵌流体卡片，实时映射出行方式 Emoji 与最新打卡地点。

【隐私至上 · 本地安全】
• 本机存储：打卡、行程和专注记录保存在手机上，无需注册 TimeFlow 账号。
• 导出与恢复：备份采用可直接阅读的明文 JSON，导入前可预览合并与覆盖的影响。
• 可选云端副本：上传到自己的 WebDAV 空间。换机时从网盘下载 JSON，再导入应用。

━━━━━━━━━━━━━━━━━━━━━━━━━━━
🔒 隐私与权限说明
━━━━━━━━━━━━━━━━━━━━━━━━━━━
• 位置信息（ACCESS_FINE_LOCATION）：仅在您主动轻触打卡或启动补位时获取单次前台坐标，TimeFlow 绝不在后台静默追踪您的实时位置，亦不会将您的行踪上传至任何第三方服务器。
• 隐私政策公开页：https://chonggao9.github.io/timeflow/privacy.html

让时间流动可见，让每一程出行与专注皆有印记。立即下载 TimeFlow，开启优雅从容的日常时间流记录！
```

---

### 2. 语言：英文（English - US）- en-US

#### 🏷️ App Title (≤ 30 characters)
```text
TimeFlow: Milestone Tracker
```
*(Length: 27 / 30 characters)*

#### 📝 Short Description (≤ 80 characters)
```text
Minimalist time tracking, trip logger & Pomodoro focus timer. 100% local-first.
```
*(Length: 79 / 80 characters)*

#### 📖 Full Description (≤ 4000 characters)
```markdown
TimeFlow is a minimalist, elegant milestone tracker, trip timeline logger, and immersive focus companion designed for those who value clarity, productivity, and personal rhythm.

With zero ads, zero accounts, and 100% local-first data storage, TimeFlow turns your daily commutes, mindful moments, and deep focus sessions into a beautiful, fluid stream of memories and insights.

━━━━━━━━━━━━━━━━━━━━━━━━━━━
✨ KEY FEATURES
━━━━━━━━━━━━━━━━━━━━━━━━━━━

【Instant One-Tap Check-In】
• Dynamic Haptic Feel: Vibrant water-ripple button. Tap once to log your milestone in milliseconds.
• One-Step Trip End: Long-press (>500ms) to mark destination and close the trip without friction.
• 9 Travel Modes: Walk, Bike, Drive, Taxi, Subway, Transit, Train, Flight, and Boat with intelligent memory carousel.

【Immersive Pomodoro Focus & Flow State】
• 6 Life & Work Presets: Purpose-driven categories covering Work 💼, Study 📚, Create 🎨, Body & Mind 🧘, Life 🧹, and Plan & Review 💡.
• Curated Ambient Soundscapes: 7 soothing scenes (Rain, Forest, Ocean Waves, Campfire, Cafe, Train, Stream) plus pure silence to enter deep flow instantly.
• Gesture Ring & Flow Extension: Swipe up or down directly on the timer ring to smoothly adjust duration; automatic flow extension mode when you're in the zone.
• Distraction-Free Experience: Auto-hides navigation during sessions, with fail-safe abandon confirmations, pause/resume, and haptic hold-to-save interactions.

【Smart Backfill & Offline Quick Chips】
• Flexible Time Offset: Forgot to check in? Easily backfill stops with "Just now, 5m ago, 15m ago, 30m ago, or 1h ago".
• Frequent Places Chips: Instant one-tap selection from frequent locations even with poor signal or offline.

【Fluid Daily Timeline】
• Auto-Linked Trips: Stops are seamlessly grouped into structured journeys with elapsed duration badges.
• Interactive Map View: Inspect your journey path with milestone waypoints and duration overview.
• In-Place Adjustments: Easily rename locations, switch travel modes, or delete accidental logs.

【Deep Insights: Commute & Focus Analytics】
• Dual-Dimension Analytics: Seamlessly toggle between Travel Commutes and Pomodoro Focus statistics.
• Commute Patterns: Query Point A → Point B typical travel times, historical variations, and high-frequency corridors.
• Focus Habits & Golden Hours: Track daily/weekly focus trends, completion rates, category distributions, and discover your peak productive hours (Morning, Afternoon, Evening, Night).
• Milestone Totals: Comprehensive overview of total check-ins, visited places, completed Pomodoros, and daily focus averages.

【Desktop Android Widget】
• Instant Widget Check-In: Log your current location directly from your home screen without opening the app.
• Live Glanceable Status: Fluid in-card design showcasing transport emoji, latest place, and time.

【Privacy by Design & Local Storage】
• Local storage: Your check-ins, trips and focus sessions are stored on your device. No TimeFlow account is required.
• Export and restore: Backups are readable, unencrypted JSON files. Preview what will change before merging or replacing records.
• Optional WebDAV copies: Upload to your own WebDAV storage. Download the JSON file and import it on a new device.

━━━━━━━━━━━━━━━━━━━━━━━━━━━
🔒 PERMISSION & PRIVACY
━━━━━━━━━━━━━━━━━━━━━━━━━━━
• Location (ACCESS_FINE_LOCATION): Only accessed in the foreground when you tap check-in. TimeFlow NEVER performs silent background location tracking.
• Privacy Policy: https://chonggao9.github.io/timeflow/privacy.html

Make your time visible. Track your journey, protect your focus, and live with grace. Download TimeFlow today!
```

---

## 🏷️ 二、分类与标签设置 (Categorization & Tags)

| 设置项 | 推荐值 | 说明 |
|---|---|---|
| **应用类型 (Application Type)** | 应用 (App) | 非游戏 |
| **主分类 (Category)** | 效率 / 生产应用 (Productivity) | 最贴合通勤打卡与时间管理 |
| **次要分类 (Secondary Category)** | 旅行与本地 (Travel & Local) 或 生活时尚 (Lifestyle) | 备选 |
| **标签 (Tags, 最多5个)** | `Productivity` (效率), `Time Tracker` (时间记录), `Travel & Local` (出行), `Commute` (通勤), `Notes` (便签记事) | 提高商店搜索曝光 |
| **内容分级 (Content Rating)** | 全年龄 / Everyone (3+) | 无任何暴力、成人或敏感内容 |

---

## 🛡️ 三、Google Play 政策声明问卷指南 (Policy Questionnaire)

在 Google Play Console 的「政策和程序 → 应用内容 (App content)」环节填写时，请严格按照以下标准勾选，确保一次性快速过审：

### 1. 隐私政策 (Privacy Policy)
- **公开网址 (Privacy Policy URL)**：
  ```text
  https://chonggao9.github.io/timeflow/privacy.html
  ```
  *(已全局部署于 GitHub Pages，支持中英双语自适应，满足 Google Play 长期在线可访问要求)*

### 2. 账号与数据删除 (Account & Data Deletion)
- **您的应用是否允许用户创建账号？**：选择 **否 (No)** *(TimeFlow 无需登录，本地 SQLite 存储)*。
- **您是否提供可让用户请求删除其数据的方式？**：选择 **是 (Yes)**。
- **数据删除请求网址 (Data Deletion URL)**：
  ```text
  https://chonggao9.github.io/timeflow/privacy.html#delete
  ```
- **删除机制说明**：从「我的 → 数据与备份 → 更多管理」清空记录前会创建安全副本。请在备份记录中删除本机副本，在网盘或导出位置分别删除其他副本。关闭上传会保留远端文件。

### 3. 目标受众与内容 (Target Audience and Content)
- **目标年龄段 (Target Age)**：勾选 **`18 岁以上`** *(必须避免勾选未成年人，否则会被强制纳入极为繁琐的 Designed for Families 审核)*。
- **是否无意吸引儿童 (Unintentionally Appeal to Children)**：选择 **否 (No)**。

### 4. 数据安全问卷 (Data Safety Section)
历史问卷答案已移除。发布前按候选构建核对定位、导出与可选 WebDAV 的数据流。备份文件为明文 JSON，WebDAV 地址由用户配置，当前界面对 HTTP 显示警告。不能据此宣称所有传输都使用 HTTPS。见[发布指南](../docs/guides/google-play.md)。

### 5. 敏感权限 (Permissions)
- **后台位置权限 (ACCESS_BACKGROUND_LOCATION)**：❌ **未声明 / 不使用**。TimeFlow 仅在前台单次打卡时获取位置，因此无须提交后台定位声明与录屏审核，审核通过率极高！
- **广告 ID (Advertising ID)**：选择 **否 (No)** *(无任何广告 SDK)*。

---

## 🖼️ 四、Google Play 视觉资产规格与路径

已为您生成并准备好的高分辨率视觉资产位于项目的 `store_assets/` 目录中，支持在 [`store_listing_preview.html`](store_listing_preview.html) 中一键预览与下载：

### 1. 通用品牌资产 (Brand Assets)
| 资产类型 | 规格要求 | 对应文件路径 | 状态 |
|---|---|---|---|
| **应用图标 (App Icon)** | 512 x 512 px, 32位 PNG/JPEG, <1MB | [`store_assets/app_icon_512x512.jpg`](app_icon_512x512.jpg) | ✅ 已生成 |
| **置顶大图 (Feature Graphic)** | 1024 x 500 px, JPEG / 24位 PNG, <15MB | [`store_assets/feature_graphic_1024x500.jpg`](feature_graphic_1024x500.jpg) | ✅ 已生成 |

### 2. 中文版宣传截图 (Chinese Screenshots - zh-CN)
| 截图序号 | 主题 / 对应实际界面 | 规格 | 对应文件路径 | 状态 |
|---|---|---|---|---|
| **Shot 01** | 极简秒级打卡 (居中水波纹微动效) | 1080 x 1920, JPG | [`store_assets/screenshot_1_checkin.jpg`](screenshot_1_checkin.jpg) | ✅ 已生成 |
| **Shot 02** | 今日流体时间轴 (自动组链与耗时位移) | 1080 x 1920, PNG | [`store_assets/screenshot_2_timeline.png`](screenshot_2_timeline.png) | ✅ 已生成 (落地实景) |
| **Shot 03** | 探索拓扑与轨迹路线 (方案A工业点阵) | 1080 x 1920, PNG | [`store_assets/screenshot_3_route.png`](screenshot_3_route.png) | ✅ 已生成 (落地实景) |
| **Shot 04** | 高频通勤与耗时洞察 (A→B分析与分布柱图) | 1080 x 1920, PNG | [`store_assets/screenshot_4_insights.png`](screenshot_4_insights.png) | ✅ 已生成 (落地实景) |
| **Shot 05** | 个人页与 WebDAV 云端副本 | 1080 x 1920, PNG | 暂停使用 | 旧图文案过时，按候选构建重新生成后再发布 |
| **Shot 06** | 全屏沉浸式番茄专注 (6大场景与治愈白噪音) | 1080 x 1920, PNG | [`store_assets/screenshot_6_pomodoro.png`](screenshot_6_pomodoro.png) | ✅ 已生成 (落地实景) |

### 3. 英文版宣传截图 (English Screenshots - en-US)
| 截图序号 | 主题 (English Title & Subtitle) | 规格 | 对应文件路径 | 状态 |
|---|---|---|---|---|
| **Shot 01** | Instant One-Tap Check-In (Dynamic Ripple Action) | 1080 x 1920, JPG | [`store_assets/screenshot_1_checkin.jpg`](screenshot_1_checkin.jpg) | ✅ 国际通用海报 |
| **Shot 02** | Daily Fluid Timeline (Auto-linked Milestones) | 1080 x 1920, PNG | [`store_assets/screenshot_2_timeline_en.png`](screenshot_2_timeline_en.png) | ✅ 纯英文原生页面 |
| **Shot 03** | Route Topology & Trail (Industrial Blueprint Grid) | 1080 x 1920, PNG | [`store_assets/screenshot_3_route_en.png`](screenshot_3_route_en.png) | ✅ 纯英文原生页面 |
| **Shot 04** | Commute Trends & Insights (Point A → B Route Analysis) | 1080 x 1920, PNG | [`store_assets/screenshot_4_insights_en.png`](screenshot_4_insights_en.png) | ✅ 纯英文原生页面 |
| **Shot 05** | Profile & WebDAV copies | 1080 x 1920, PNG | 暂停使用 | 旧图文案过时，按候选构建重新生成后再发布 |
| **Shot 06** | Immersive Pomodoro Focus (Presets & Soundscapes) | 1080 x 1920, PNG | [`store_assets/screenshot_6_pomodoro_en.png`](screenshot_6_pomodoro_en.png) | ✅ 纯英文原生页面 |

---

## 📦 五、Google Play 安装包与发布产物 (AAB & APK)

> [!CAUTION]
> **切勿将 `.apk` 安装包直接上传至 Google Play Console！**  
> 自 2021 年 8 月起，Google Play 要求所有新发布的应用必须使用 **Android App Bundle (.aab)** 格式。  
> 外部侧载/真机测试请使用 `.apk`，Google Play Console 上架请务必使用 `.aab`。

### 🚀 最新就绪的发布产物 (v1.0.22)
- **Google Play 专供 (AAB)**：`timeflow-v1.0.22.aab` (32.9 MB, `versionCode: 6`, `targetSdkVersion: 36`, production profile)
  * GitHub Release 下载：[timeflow-v1.0.22.aab](https://github.com/chonggao9/timeflow/releases/download/v1.0.22/timeflow-v1.0.22.aab)
  * EAS 构建产物：[Expo EAS AAB Artifact](https://expo.dev/artifacts/eas/acm6tUXfwO0ZOwbKPuyZjH9lIZgL5SLzNTdPawHitLk.aab)
- **真机测试包 (APK)**：`timeflow-v1.0.22.apk` (65.0 MB, `versionCode: 1`, preview profile)
  * GitHub Release 下载：[timeflow-v1.0.22.apk](https://github.com/chonggao9/timeflow/releases/download/v1.0.22/timeflow-v1.0.22.apk)
  * EAS 构建产物：[Expo EAS APK Artifact](https://expo.dev/artifacts/eas/B94B3CL_wW3IiDEoMykFIm7XU6qD7UOFjv9kIOwglnY.apk)

### 后续版本生成命令
若未来升级新版本打包：
```bash
# 构建真机安装测试 APK
eas build --platform android --profile preview

# 构建 Google Play 上传专用 AAB
eas build --platform android --profile production
```
