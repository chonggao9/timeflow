# TimeFlow Apple HIG 重构评估与高阶设计标杆说明

## 1. 设计定调与破局方向

本阶段推翻原有“暖棕珊瑚红卡片堆叠”以及平庸的“全站灰底设置列表化”倾向，对标 **Apple Design Award 消费级精品应用（Apple Fitness、Journal 手记、Apple Maps、Flighty）**，在严格保留 `src/` 全部业务能力、状态机与数据口径（见 [ui-ux.md](../../specs/ui-ux.md)）的前提下，为四大核心场景建立差异化的空间构图。

交互标杆稿入口：[preview.html](preview.html)（内置钛金属真机视口、浅色 `Porcelain` / 深色 `Obsidian` 双模式、iPhone / iPad 宽屏切换，以及“全新 Apple 版 vs 旧版暖色结构”一键对比）。

---

## 2. 核心设计改造对照（Before / After / Why）

| Before（旧版 / 初版原型痛点） | After（新版 Apple 标杆方案） | Why（设计工程依据） |
| --- | --- | --- |
| 专注、出行、统计全部套用 `#F2F2F7` 灰底白框设置列表 | 四大场景分设专属舞台：表盘舞台 / 全屏地图悬浮抽屉 / Bento 仪表盘 / 保险箱分组列表 | 消除后台表单感，让高频工具拥有情绪价值与一眼可辨的场景张力 |
| 专注首页同屏堆叠今日汇总、折叠目标、多排时长与番茄 | 一屏紧凑 **60 刻度精密 SVG 渐变表盘舞台**（含端点光球、分类色彩光晕、胶囊时长条、双列目标/白噪音小卡） | 单屏聚焦单一主操作，目标与 8 项白噪音一触即达，无需钻入多层设置列表 |
| 运行态与空闲态同底色，缺少心流边界 | 开始专注后自动切入**暗场沉浸舱**（呼吸光晕 + 灵动岛状态同步 + 底栏自动降噪半透明） | 降低外围视觉干扰，用光学对比建立明确的“进入心流”仪式感 |
| 出行页把地图当普通插画块放在滚动列表上方 | **全幅矢量地图打底 + 顶部悬浮状态胶囊 + 底部毛玻璃可伸缩抽屉（Floating Sheet）** | 还原 Apple Maps / Find My 空间层级，纵向串联站点、路段交通胶囊与行内 `+ 补记` |
| 行程小票仅用三行列表展示时间与地点 | **Apple Wallet 登机牌式票据卡**（大字号起止站、轨迹缩略曲线、双侧齿孔虚线、等宽元数据网格与声波条码） | 赋予分享与收藏真正的物件美感与仪式感 |
| 统计页单列大白块堆叠，日历退化为文字行 | **2×2 Bento 核心指标卡**（含环比趋势徽章、P25–P75 区间）+ 可二次点击取消的渐变柱图 + **7 列周对齐热力矩阵** | 对齐 `ui-ux.md` 统计口径与二次点击取消选择规则，一屏呈现信息密度与节奏对比 |
| 弹窗、Toast 与撤销条相对桌面窗口 `fixed` 飞出手机画布 | 所有 Sheet、顶部胶囊 Toast 与 5 秒倒计时 `UndoBar` 均约束在手机视口内部贴底/贴顶弹出 | 保证真机拇指热区与空间一致性，撤销条不遮挡底栏主导航 |

---

## 3. 设计令牌与 React Native 第二阶段落地映射

第二阶段重构 `src/` 时，所有颜色、圆角、阴影与动效须收敛至 `src/theme.js` 与 `src/theme/skins.js`（新增或升级默认 Apple 空间皮肤，保留多皮肤扩展能力）：

1. **语义色彩系统（Light `Porcelain` / Dark `Obsidian`）**：
   - 背景与层级：`background` (`#F5F6FA` / `#090B10`)、`card` (`#FFFFFF` / `#131620`)、`surfaceSecondary` (`#EEF1F7` / `#1B2030`)、微高光描边 `hairline` (`rgba(15,23,42,0.075)` / `rgba(255,255,255,0.08)`，暗色卡片顶部叠加 `1px` 微高光)。
   - 主色与分类色：主操作采用光学钴蓝靛渐变（`#3B63FB` → `#6366F1`）；完整保留 `src/utils/focusCategories.js` 的 6 大标准分类语义色（工作、学习、创作、身心、生活、规划），驱动表盘光晕与统计占比条。
2. **同心圆角层级（Concentric Radii）**：
   - 悬浮底栏 `28` → 底部 Sheet `30` → 核心舞台大卡/票据 `24–26` → Bento 指标卡与分组容器 `20–22` → 主按钮 `17` → 内嵌胶囊/选项块 `12–16`。
3. **排版与数字规范**：
   - 核心倒计时 `56`（紧字距 + `tabular-nums` 等宽数字防抖动）、页面主标题 `28`（字重 `700+`）、Bento 核心指标 `23`、列表正文 `14.5–15.5`、辅助说明 `12–13`。支持系统字体放大自适应增高。
4. **流体动效与即时反馈**：
   - 所有可点击控件在 `onPressIn` 立即触发 `scale(0.965)` 物理回弹反馈（`140ms`）；
   - Sheet 抽屉与页面切换采用可打断的弹簧参数（`Reanimated` `withSpring`，默认临界阻尼无多余弹跳，手势拖拽关闭保留速度继承）；严格响应系统 `Reduce Motion`。

---

## 4. 全量业务组件映射清单（第二阶段施工对照）

- **专注模块**：`FocusScreen.js`、`FocusIdleView.js`、`FocusRunningView.js`、`FocusHarvestView.js`、`FocusRestView.js`、`TomatoVisual.js`（升级为高精度 SVG 刻度进度环组件，或支持表盘模式）、`AmbientPicker.js`（8 项 4×2 / 2×4 自适应图标网格 Sheet）、`AbandonActionModal.js`、`FocusHistoryModal.js`。
- **出行模块**：`TravelScreen.js`、`TravelScene.js`（地图底图 + 浮动抽屉布局）、`Timeline.js`（节点+虚线路段胶囊+相邻点补记入口）、`SegmentModeSheet.js`（9 种交通方式 3×3 图标网格）、`BackfillModal.js`、`PointEditSheet.js`、`TripRenameModal.js`、`TripDetailView.js`、`RouteMapScreen.js`、`TripReceiptModal.js`（登机牌式小票重构）、`UndoBar.js`（5 秒倒计时回滚）。
- **统计模块**：`InsightsScreen.js`、`FocusInsights.js`、`TravelInsights.js`（2×2 Bento 指标卡 + P25–P75 常用路线）、`TrendBars.js`（渐变圆角柱 + 二次点击取消 + 顶部数值胶囊）、`CalendarHeatmap.js`（7 列周对齐热力矩阵）、`HistoryFilters.js`（搜索+分类组合筛选，区分首次空态、无匹配结果与异常重试态）。
- **我的与备份模块**：`ProfileScreen.js`（头像徽章卡 + 彩色图标圆角分组列表 + 10 语言选择器）、`DataBackupScreen.js`、`HeroCard.js` / `BackupStatusCard.js`（本机/云端/CSV 三维状态矩阵）、`VersionList.js`、`RestoreSheet.js`（合并/覆盖与恢复撤销）、`CloudCopyScreen.js`、`ClearConfirmModal.js`。
