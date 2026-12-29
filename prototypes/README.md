# TimeFlow 产品设计稿

**当前草稿 3.0-01**　[打开 Web 与 Android 交互原型](index.html) · [Web 预览](web.png) · [Android 预览](android.png) · [出稿要求](../docs/specs/ui-ux.md#交互出稿要求) · [修订与归档](#如何迭代)

尚无 3.0 定稿记录。最近能追溯到的确认稿为 2.2.0 的[今日首页](archive/2.x/today-2.2.0/today-design.html)与[每日习惯](archive/2.x/today-2.2.0/habits.html)，确认依据见[今日进度](../docs/changes/today-2.2.0/progress.md)和[习惯方案](../docs/changes/habits-2.2.0/proposal.md)。现有产品行为以[界面规范](../docs/specs/ui-ux.md)为准。[Google Play 物料单独管理](../store_assets/README.md)。

## 3.0 修订记录

| 日期 | 修订号 | 状态 | 涉及页面与变化 | 源稿与预览 | 确认范围与依据 | 快照 |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-29 | 3.0-01 | 草稿 | Web 周历、拖动排时、习惯、回顾、行程详情、跨端专注及账户模拟 | [交互稿](index.html) · [Web](web.png) · [Android](android.png) | 尚无确认记录 | [原始快照](archive/3.0/TimeFlow-3.0-01.zip) |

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

本页是产品 UI 稿的统一索引。按[项目规则](../AGENTS.md#设计稿与商店物料)维护最新稿和最后确认稿两个入口。每个产品版本沿用上表字段，最新修订排在前面。

1. **查稿。** 按目标版本、页面和操作路径核对[出稿要求](../docs/specs/ui-ux.md#交互出稿要求)。已有确认稿完整覆盖且交互不变时，引用修订号和对应预览即可，无需复制文件或重复确认。未编修订号的历史稿用版本、场景、固定路径和确认依据定位，不推断编号。
2. **先存旧稿。** 替换前在 `archive/<产品版本>/` 登记可恢复快照。ZIP 用 `TimeFlow-<产品版本>-<两位修订号>.zip`，包含可编辑源稿、预览、依赖和说明，不递归打包归档目录。也可登记固定 Git 提交和恢复命令。还原到空目录，断网检查两端、图片和关键操作。已有等价快照不重复保存。
3. **登记新稿。** 同一产品版本按 `01`、`02` 顺延，Web 和 Android 共用编号。整版原型更新 `index.html`、`web.png`、`android.png` 和引用资源，演示数据按版本隔离。局部稿的源文件和预览放入 `prototypes/<修订号>/`，从本页按版本和场景直达，保留其他版本的入口。被替换的旧行改链到对应快照。
4. **记录确认。** 新稿先标为「草稿」。用户确认后记录日期、修订号、页面与操作范围、确认依据，更新页首最后确认稿链接。仅确认部分场景时写清已确认与待确认范围，整稿仍为草稿。归档后保留原确认记录，标为「已归档」。快照只读，恢复历史稿另开修订。
5. **关联实现。** 任务已有方案或进度文档时引用对应修订和预览，小改可直接在交付说明中引用。按[交付检查](../docs/specs/ui-ux.md#每次界面变更的交付检查)逐项对照确认稿，记录实现差异及验证结果。只更新确认或验收记录时不升稿号。
