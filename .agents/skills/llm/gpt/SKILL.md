# GPT 角色与分工

## 模型与角色

| 角色  | 当前模型 ID     | 使用场景                                     |
| ----- | --------------- | -------------------------------------------- |
| Astra | `gpt-6.3-astra` | 高不确定性的架构决策、跨层疑难问题和关键算法 |
| Sol   | `gpt-6.2-sol`   | 常规工程主控、跨层诊断、整体或专项评审       |
| Terra | `gpt-6.1-terra` | 边界明确的实现、文档、视觉核验及局部评审     |

- 评审按[角色与委派](../SKILL.md#角色与委派)选型；Astra 主控时常规评审优先 Sol，Sol 主控时优先 Neon，文档评审固定用 Gemini。
- 已授权最终交叉评审时，Astra 主控优先 Sol + Terra，Sol 主控优先 Astra + Terra；独立性与降级条件按 [多模型交叉评审](../../flow/cross-review.md)。
- GPT 调度（worker、reviewer 及跨阶段代理）默认显式使用 `high` 思考强度；用户指定强度优先。
- 启用[多 Agent 阶段协同](../collaboration.md)时，GPT 可承担设计、实现或对 Gemini 的设计与实现交叉审阅；当审阅或文档阶段交由 Gemini 处理时，GPT 不再派同源 subagent 重复执行。

GPT 调度由 Astra 或 Sol 主控；Sol 需要已授权的复杂诊断时优先 Astra。
