# TimeFlow · AI 开发规则

始终用简体中文回复。只修改当前任务所需内容。其他 AI 入口仅引用本文件。

应用已在 Google Play 上架，默认存在带真实数据的老用户。任何改动都要保证覆盖升级后数据可读、旧备份可导入。

## 1. 工作边界

- 修改前记录 HEAD 和工作区状态，保留已有改动。未经用户明确要求，不提交、推送、发布、升级依赖或清理已有产物。
- 手工修改 `android/`、`modules/`、`plugins/`、`scripts/`、`tools/`、`app.config.js`、`eas.json`，以及 `app.json` 中的版本、包名、权限等原生配置，须先获用户明确授权。例外为随业务维护的 `scripts/test_*.js` 和已授权构建自动生成的原生工程。
- 涉及未授权的产品行为变化、数据丢失或兼容性破坏时先确认。禁止提交或输出密钥、凭据、签名材料及含敏感信息的生成文件。
- 清理前核对实际路径，默认只清理本任务产生且不再需要的临时文件。仅在排查具体构建问题或用户要求时清理相关缓存。

## 2. 技术与架构

- Android、Expo、React Native。依赖版本和命令见 [package.json](package.json)。业务用 JS，公共数据类型放在 `src/types.d.ts`。新增或修改核心纯逻辑、仓储及数据转换模块时启用 `// @ts-check` 并补齐 JSDoc，禁止放宽类型检查。
- 禁止运行时模块循环依赖。业务层仅可从 `src/storage/` 引入 `store.js`、`preferenceKeys.js`、`profile.js`。只有 `store.js` 可引入 `expo-sqlite` 及其子路径、`repositoryFlags.js` 和 `legacyRepositories.js`。共享偏好键统一在 `preferenceKeys.js` 定义。
- App 文案使用翻译资源。沿用已有命名空间，新命名空间用 `模块_语义`。同步九种语言及占位符（`src/i18n/translations.js` 含 zh/en，`src/i18n/locales/*.json` 含其余 7 种）。
- 新增持续增长的记录列表默认用 FlashList。删除代码或资源前核对静态与动态引用、原生注册、构建配置、测试及历史数据兼容路径。

## 3. 按任务读取

先查[文档导航](docs/README.md)，按任务读取相关规范、实现和测试。

- UI、交互、品牌资源 → [界面规范](docs/specs/ui-ux.md)
- 模块边界、存储 → [架构地图](docs/architecture.md)
- 备份、恢复 → [备份规格](docs/specs/backup.md)
- 定位 → [定位规格](docs/specs/location.md)
- Android 构建、签名、发布 → [发布指南](docs/guides/google-play.md)

涉及持久化格式、数据库迁移或旧数据时，核对兼容性测试和回退路径。按文档导航的维护条件同步受影响的文档。

## 4. 任务流程

1. **定级**，开工时说明属于哪一级：
   - 小改：修缺陷或调整样式文案，不改业务规则和数据。直接做。
   - 功能：新增或改变用户可见行为。先给出场景、验收标准、非目标和拆分步骤，经用户确认后实现。
   - 高风险：涉及数据库、备份格式、原生配置或需要分阶段发布。先按[方案模板](docs/changes/_template.md)建 `proposal.md`，经用户确认后实现。
2. **开工**：读相关规格、[产品说明](docs/product.md)及本任务的 `progress.md`（如有）。规格与代码不一致时先报告，由用户决定以哪边为准。
3. **实现**：每次完成一个可独立验证、可回退的步骤。范围外的问题记入[任务池](docs/backlog.md)，不顺手修改。
4. **收尾**：按下节验证，更新受影响的规格和任务池。未做完时在 `docs/changes/<任务名>/progress.md` 写明基准提交、已验证结果和下一步。

### 构建开关

`EXPO_PUBLIC_REPO_*` 和 `EXPO_PUBLIC_RESTORE_*` 控制新旧两套实现，未设置时走旧实现。改动仓储或恢复逻辑前，先确认发布构建实际使用哪一侧；两侧都要保持行为一致，并测试开与关。不得自行改变默认值或删除旧实现。说明见[仓储发布](docs/changes/backup/repository-rollout.md)和[恢复发布](docs/changes/backup/restore-rollout.md)。

## 5. 验证与交付

- 只读分析免检。仅改 Markdown 或 AI 规则时运行 `npm run docs:check`，人工核对内容和链接。
- 涉及代码、测试、依赖、项目配置或运行资源时，最终改动后运行 `npm run audit`。同一工作区最终版本已通过构建内置审计时无需重复。
- 修复缺陷时补充可复现的回归测试，不得削弱断言。本次引入的错误须修复并复验。既有或环境故障须说明影响及未验证范围。
- 交付前对照基线核对提交、暂存、未暂存及新增文件。报告改动、验证结果及未测项，区分自动化、构建与实机验收。UI 按界面规范逐项报告。
- AI 无法完成的实机验收，在交付时列出操作步骤和预期结果，并登记到任务池。用户反馈前不得标记为通过。
