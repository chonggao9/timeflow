# 2.2.0 商店设计源稿

[返回本版物料](../README.md)。原始成品保留在各语言目录。以下源稿从 01 版的实际制作过程整理，使用前先保存上一修订。

## 置顶图

[无字山湖底图](sunrise.png)配合[双语排版源文件](feature.ps1)。在有 Segoe UI 和 Microsoft YaHei UI 字体的 Windows 上，从仓库根目录用 PowerShell 7 运行 `pwsh -File store_assets/2.2.0/source/feature.ps1`。只输出到 `dist/2.2.0/feature-preview/<语言>/`。核对两张 1024 × 500 RGB PNG，再将已确认稿放入对应 feature 目录。

## 平板横版

[排版源文件](tablet.html)使用 CSS 和 scenes 数组，读取[四幅背景](backgrounds/)、[商店图标](../../app_icon_512x512.png)及各语言 tablet 目录中的原始竖图。画幅随浏览器视口变化。用 Chromium、设备像素比 1，按 2560 × 1600 或 2848 × 1602 设置视口，等图片和字体加载完毕后导出可见区域 PNG。字体与渲染环境会影响像素。

| 场景 | 中文 | 英文 |
| --- | --- | --- |
| 01-today | [预览](tablet.html?lang=zh-CN&scene=01-today) | [Preview](tablet.html?lang=en-US&scene=01-today) |
| 02-focus | [预览](tablet.html?lang=zh-CN&scene=02-focus) | [Preview](tablet.html?lang=en-US&scene=02-focus) |
| 04-calendar | [预览](tablet.html?lang=zh-CN&scene=04-calendar) | [Preview](tablet.html?lang=en-US&scene=04-calendar) |
| 05-weekly | [预览](tablet.html?lang=zh-CN&scene=05-weekly) | [Preview](tablet.html?lang=en-US&scene=05-weekly) |

手机和平板竖图保留候选包原始画面。更新截图时复核明暗主题、长文案及底部按钮，重新导出相应横图。四图预览取 16∶10 成品按表中顺序排成两行，每格 800 × 500，导出为 1600 × 1000 JPEG，仅供审稿。
