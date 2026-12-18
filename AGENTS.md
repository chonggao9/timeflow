# TimeFlow Project Guidelines

## 1. 技术栈与架构红线
- **技术栈**：React Native、Expo、React。版本见 [package.json](package.json)，严禁擅自升级依赖。
- **语言与组件**：JS（业务）+ TS（声明）+ JSDoc 强约束；长列表（如历史记录、版本列表）优先使用 `FlashList`，避免在大数据量列表中使用 `FlatList`

## 2. 目录结构
- [文档导航](docs/README.md) 提供模块地图、数据所有权与任务入口。先查相关主题，再定位实现和测试。
- `android/` & `plugins/` — 原生壳与 Config Plugins，**修改前必须获用户确认**
- `scripts/` & `tools/` — 审计/发版/构建脚本（`audit_code.js`、`check_i18n.js`、`release.js`、`tools/build-release.cjs`）**修改前须获用户确认**；`scripts/test_*.js` 随业务变更同步维护，不得削弱断言
- `docs/design/` — UI 原型只读。HTML 文件很大，先搜索关键词，仅查看匹配处上下各 20 行以内的内容，禁止全量读取。

## 3. 常用命令与门禁
- **开发调试**：`npm run start` | `npm run android`
- **质量检查**：`npm run audit`（全量）| `npm run docs:check` | `npm run typecheck` | `npm run check:i18n`
- **专项测试**：`npm run test:backup` | `npm run test:pomodoro` | `npm run test:analytics`
- **本地构建**：`npm run build:local` (APK) | `npm run build:aab` (AAB)

## 4. 开发准则与工作流
1. **i18n 规范**：App 面向用户的文案使用翻译资源。新增 Key 使用 `模块_语义`（如 `backup_refreshFailed`），已有命名空间沿用原格式，同步补齐全部 9 种语言（`src/i18n/translations.js` 中的 `zh`、`en` 及 `src/i18n/locales/*.json` 中的 7 种语言），保持占位符一致。
2. **按本次变更验证**：
   - 只读分析无需跑审计。仅改 Markdown 文档或项目规则时，运行 `npm run docs:check`，人工核对受影响的内容和链接。
   - 涉及代码、测试、依赖、配置或运行资源时，开发中按需跑专项检查，最终改动后须通过 `npm run audit` 才能交付。同一版本的工作区已通过构建命令内置的完整审计时，无需重复运行。
   - 检查失败时定位原因，修复本次引入的问题并复验。既有或环境问题仍阻塞时，报告失败项、影响和已验证范围，不得宣称通过。
3. **类型检查规范**：核心业务数据结构统一在 `src/types.d.ts` 声明；核心逻辑与数据模块（`src/backup/`、`src/pomodoro/`、`src/storage/`、`src/utils/` 中的纯逻辑/仓储文件）顶部开启 `// @ts-check` 并编写 JSDoc 标注，禁止绕过 `npm run typecheck`。
4. **Git 与工作区维护**：
   - 修改前记录当前提交和工作区状态，保留已有改动。未经用户要求不提交。
   - 收尾只清理本任务生成且不再需要的临时文件。保留已有 APK、AAB 和其他用户文件，除非用户明确要求清理。
   - 仅在排查具体构建问题或用户要求时清理相关缓存，先核对路径，遵守第 2 节的目录限制。

## 5. 上下文与沟通
- 按需读取文件，大文件先搜索再分段查看。汇报核心改动、验证结果与遗留风险。
- 仅在上下文不足、确需切换会话时建议 `/clear`，先交代进度、未完成事项和下一步。

## 6. 任务范围与收尾

- 涉及界面或用户交互时，先读[界面与交互规范](docs/specs/ui-ux.md)，按其交付检查逐项报告验证结果与未测项。
- 只更新受影响的文档。业务规则变化先核对测试和实现，再更新对应规格与验收例子。模块边界变化更新架构图，操作变化更新指南，难逆转的取舍记录在 `docs/decisions/`。
- 产品取舍与破坏性变更先确认。跨模块迁移、数据兼容变更等复杂任务按需在 `docs/changes/<任务名>/` 记录范围、非目标、验收和回退方式。需要交接时记录进度，勿改其他任务的记录。
- 交付前对照任务基线核对本次提交、暂存、未暂存和新增文件。需后续跟踪的事项及验收条件记入[任务池](docs/backlog.md)。
- 本文件是共享规则唯一来源。其他工具入口只引用此文件，不复制规则或记录版本里程碑。
