# TimeFlow 产品设计稿

**当前草稿 3.0-01**　[打开 Web 与 Android 交互原型](index.html) · [Web 预览](web.png) · [Android 预览](android.png)

尚无 3.0 定稿记录。最近能追溯到的确认稿为 2.2.0 的[今日首页](archive/2.x/today-2.2.0/today-design.html)与[每日习惯](archive/2.x/today-2.2.0/habits.html)，确认依据见[今日进度](../docs/changes/today-2.2.0/progress.md)和[习惯方案](../docs/changes/habits-2.2.0/proposal.md)。现有产品行为以[界面规范](../docs/specs/ui-ux.md)为准。[Google Play 物料单独管理](../store_assets/README.md)。

## 3.0 修订记录

| 日期 | 编号 | 状态 | 内容与快照 |
| --- | --- | --- | --- |
| 2026-12-29 | 3.0-01 | 草稿 | Web 周历、拖动排时、习惯、回顾、行程详情、跨端专注及账户模拟。[原始快照](archive/3.0/TimeFlow-3.0-01.zip)含页面、说明、两张预览和三项资源。 |

在 Chrome 或 Edge 中打开当前稿，顶部切换 Android。两端共用当前浏览器的演示数据。点「本地原型 · 01」可体验首次登录或重置演示。只填虚构数据。日历基准为 2026-12-29，专注使用真实经过时间。登录、退出、同步、加密、网盘及离线队列均为模拟。

当前目录可独立复制，依赖在 `assets/`。原始快照保留迁移前的相对路径，解压到空目录后打开其中的 `prototypes/index.html`，保留同级 `assets/`。旧快照中的管理说明只反映当时约定。

## 2.x 历史设计稿

以下均已归档。原型保留当时的入口、文案和示例数据，部分早期稿仍将统计放在底栏。

| 场景 | 交互稿 | 静态图 |
| --- | --- | --- |
| 今日初稿 | [任务与时间轴](archive/2.x/today-2.2.0/prototype.html) | [预览](archive/2.x/today-2.2.0/preview.png) |
| 今日确认稿 | [今天的山色](archive/2.x/today-2.2.0/today-design.html) | [预览](archive/2.x/today-2.2.0/today-design.png) |
| 习惯确认稿 | [每日习惯](archive/2.x/today-2.2.0/habits.html) | [预览](archive/2.x/today-2.2.0/habits.png) |
| 回顾 | [时间回顾](archive/2.x/review-insights/preview.html) | [暖纸](archive/2.x/review-insights/light.png) · [暮蓝](archive/2.x/review-insights/dark.png) |
| 一期评审 | [路线与回顾](archive/2.x/time-management-01/preview.html) | [九屏总览](archive/2.x/time-management-01/overview.png) |
| 核心场景提案 | [交互对照](archive/2.x/core-scenes/index.html) | [总览](archive/2.x/core-scenes/overview.png) · [状态](archive/2.x/core-scenes/states.png) |
| 视觉调整 | [明暗配色对照](archive/2.x/visual-refresh/preview.html) | — |
| 专注体验 | [结束与保存评审](archive/2.x/TimeFlow-Focus-UX.html) | — |

更早撤档的设计保留在 Git。仓库根目录执行 `git archive --format=zip -o TimeFlow-legacy-design-7e5a6dc.zip 7e5a6dc docs/design docs/changes/apple-design` 可单独取回当时的文件。外部依赖以原稿为准。

## 如何迭代

1. 先核对当前稿、最后确认稿和[项目规则](../AGENTS.md#设计稿与商店物料)。Web 和 Android 同步编号。草稿获用户确认后记录日期和依据，再更新最后确认稿链接。
2. 替换旧稿前按 `archive/<产品版本>/TimeFlow-<产品版本>-<两位修订号>.zip` 留档，包含交互稿、预览、依赖和说明。不要递归打包 archive。解压到空目录，断网检查两端及图片，已有等价快照不重复保存。
3. 新修订更新当前入口、两张预览、编号和本表，演示存储按版本隔离。归档后禁止就地覆盖。恢复历史稿时使用新编号。
