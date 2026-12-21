# 语义化工程（evals / skills / tasks）

面向非 `src` LLM 与 CLI 语义化工程资产的只读深度检查，与[包就绪性](../../develop/reference/package-readiness.md)的“有无配套”互补；**默认关闭**，开启前须由主控结合审查目标判断是否建议启用并经用户确认。检查本身仅做静态核对，不自动触发 LLM 采样、模型评估或 CLI 盲测执行。

## 检查重点

- **`evals/` 与现行 Schema 双向对应（补遗漏、清过期）**：对拥有作者输入或配置生成契约的包，从公开导出与内置注册表双向核对全部命名 Schema（含定义专有参数、可达字段、主要 union 分支与跨字段约束）与题库/离线自检的一一对应关系，同步识别未覆盖的遗漏项以及因 Schema 删除、改名或语义变更而失效的过期用例与断言，核对目录是否符合 `evals/<schema>/{cases,checks,suite.ts}`；判定准绳见[Schema 语义评估](../../test/eval/SKILL.md)。
- **`skills/` 完整暴露 CLI 可感知能力**：对接入 CLI 或提供随包 Skill 的包，从公开入口、Schema 分支、内置注册表及 CLI 实际命令反查 `skills/*/SKILL.md`、`references/` 与 `manifest.json`（含动态 schema 映射），核对模型能否仅凭 Skill 发现全部公开功能的用途、用法、前提与限制，无能力遗漏或与现行实现漂移；细则见[随包 Skill 覆盖](../../develop/reference/package-readiness.md#随包-skill-覆盖)。
- **`tasks/` 覆盖全面性**：对接入 CLI 的包，核对 `tasks/` 是否包含面向真实用户目标的端到端题目、`packages` 声明与验收依据，是否覆盖核心能力、常见变体与关键限制（区分示例/冒烟与真实盲测题）；判定准绳见[CLI 集成测评](../../test/task/SKILL.md)。

## 报告

按「包 / 能力｜资产类型（evals / skills / tasks）｜适用依据｜覆盖结论｜证据与缺口」报告，区分“遗漏缺口”与“过期/漂移清理项”，对不适用项（如无作者输入 Schema 或未接入 CLI）注明 `N/A` 依据；标明离线覆盖不等于模型实测通过率。
