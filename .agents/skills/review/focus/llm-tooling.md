# LLM 工具化

从 LLM 作为工具消费方与扩展作者的视角，对目标包的公开契约、IR Schema、`contract-provider`、Tier 2 边界、诊断输出与工具链路做纯静态审查。具体审查准则以 [LLM 工具化 reviewer](../../flow/review.md#llm-工具化-reviewer) 为单一真源，不在此重复抄录。

## 边界分工

- 本维度审查 `src/` 契约与实现层面的 AI 工具化质量（本质抽象与通用兜底、薄 `contract`、Schema 结构优先于 `refine`、本地展开杠杆、离线确定性与结构化诊断、主题与原子映射）。
- 非 `src` 的 `evals` / `skills` / `tasks` 资产覆盖与漂移归[语义化工程](semantic-engineering.md)。
- 真实端到端耗时、Token、费用与产物体积对比归[CLI 集成测评](../../test/task/SKILL.md)与[Schema 语义评估](../../test/eval/SKILL.md)，本维度不凭静态代码估算运行时开销。

## 报告

按[公共取证与分级规则](../SKILL.md)输出稳定编号、位置、模型调用 / 生成 / 扩展反例或结构性证据、影响、严重度与最小调整建议；涉及跨包下沉或公开契约变更的条目注明 `visible` / `breaking`，由总审汇总裁决。
