# TimeFlow Project Guidelines

## 1. 技术栈与架构红线
- **技术栈**：React Native、Expo、React。版本见 [package.json](package.json)，严禁擅自升级依赖。
- **语言与组件**：JS（业务）+ TS（声明）+ JSDoc 强约束；列表强制使用 `FlashList`（禁用 `FlatList`）
- **双端隔离（App vs Widget）**：
  - **数据层**：Expo SQLite 仅限 App 侧使用；Widget 侧唯一数据通道为 `widget/widgetData.js`，快照由 widget/snapshotStorage.js 管理。
  - **UI 与主题**：Widget 侧仅限使用 `react-native-android-widget` 原语（如 `FlexWidget`/`TextWidget`）及独立的 `widget/widgetTheme.js`，严禁引用 `src/theme.js` 或标准 RN 组件。
  - **多语言**：App 侧走 `src/i18n/translations.js`；Widget 侧走 `widget/widgetStrings.js`（独立不依赖 `LanguageContext`）。

## 2. 目录结构
- [文档导航](docs/README.md) 提供模块地图、数据所有权与任务入口。先查相关主题，再定位实现和测试。
- `android/` & `plugins/` — 原生壳与 Config Plugins（含 `withApi36Fix.js`），**修改前必须获用户确认**
- `scripts/` — 审计与工具脚本（**严禁删改**）
- `docs/design/` — UI 原型参考（只读，单文件极大，仅按需 grep 关键行）

## 3. 常用命令与门禁
- **开发调试**：`npm run start` | `npm run android`
- **质量门禁**：`npm run audit`（代码 + i18n + 单测 + 类型全量审计，**改动后必跑**）| `npm run typecheck` | `npm run check:i18n`
- **专项测试**：`npm run test:backup` | `npm run test:pomodoro` | `npm run test:widget` | `npm run test:analytics`
- **本地构建**：`npm run build:local` (APK) | `npm run build:aab` (AAB)

## 4. 开发准则与工作流
1. **i18n 规范**：严禁硬编码中英文。Key 格式为 `模块_语义`（如 `widget_nextStop`），新增 Key 必须同步补齐 `zh` 和 `en`。
2. **小组件注册**：新增小组件必须同步在 `widget/widgetNames.js` 和 `app.json`（`expo.plugins` 对应配置项）中注册。
3. **审计必跑**：任何代码改动完成后，必须立即执行 `npm run audit`，全部通过后方可交付。
4. **类型检查规范**：核心业务数据结构统一在 `src/types.d.ts` 声明；关键 `.js` 模块顶部开启 `// @ts-check` 并编写 JSDoc 标注，禁止绕过 `npm run typecheck`。
5. **Git 与工作区维护**：
   - 交付前清除所有临时调试脚本、日志、dump 文件（**除非用户要求，否则不要自动 git commit**）。
   - 根目录仅保留最新一份 `timeflow-vX.Y.Z.apk`，旧版 APK 及用完的 `.aab` 及时清理。
   - 周期性清理编译缓存：`Remove-Item -Recurse -Force android/app/build, android/.gradle, android/.kotlin, android/app/.cxx, .expo -ErrorAction SilentlyContinue`

## 5. Token 效率与上下文管理
- **按需精准读取**：优先使用 `grep` 定位行号，再按行区间读取文件，禁止无目的全量读取。
- **大文件红线**：严禁全量读取 `docs/design/*.html`，仅允许 `grep` 关键词并读取上下 ±20 行。
- **极简输出**：只汇报核心改动与结论，不复述已有代码。
- **上下文重置**：单次任务完成或工具调用超 20 次时，主动提醒用户执行 `/clear`。

## 6. 任务范围与收尾

- 涉及界面或用户交互时，先读[界面与交互规范](docs/specs/ui-ux.md)，按其交付检查逐项报告验证结果与未测项。
- 小修只更新受影响的说明。业务规则变动先核对实现与测试，在 docs/specs/ 补充对应主题的现状与验收例子。
- 跨模块迁移、数据兼容变更等复杂任务使用 docs/changes/<任务名>/，写明范围、非目标、验收和回退方式。跨天再记录进度，勿改其他任务的进度。产品取舍与破坏性变更先确认。
- 提交前根据任务基线核对全部提交、暂存、未暂存和新增文件。行为变化更新规格，边界变化更新架构图，难逆转的取舍记录在 docs/decisions/，操作变化更新指南。无文档影响无需造记录。
- 验收后将未完事项及验收条件移到待办，保留必要的决策和证据，清理本任务临时文件。检查链接、版本和重复描述，运行质量门禁，报告验证结果与遗留风险。
- 本文件是共享规则唯一来源。其他工具入口只引用此文件，不复制规则或记录版本里程碑。
