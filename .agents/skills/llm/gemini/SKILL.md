# Gemini 角色与分工

## 模型与角色

| 角色   | `agy` 模型 ID     | 使用场景                                                     |
| ------ | ----------------- | ------------------------------------------------------------ |
| Carbon | `gemini-4-carbon` | 高不确定性的架构决策、跨层疑难问题和关键算法                 |
| Neon   | `gemini-4-neon`   | 常规工程主控、跨层诊断、整体或专项评审                       |
| Helium | `gemini-helium`   | 边界明确的实现、并行执行、文档撰写与重写、视觉核验及局部评审 |

- `agy` 用 `--model` 指定模型 ID，用 `--effort` 单独指定思考强度。默认 `--model gemini-4-neon --effort high`，其他模型也默认显式指定 `high`，用户指定强度优先。
- 评审按[角色与委派](../SKILL.md#角色与委派)选型；Neon 主控时常规评审优先 Sol，文档评审仍用 Gemini。
- 已授权最终交叉评审时，Carbon 主控优先 Neon + Helium，Neon 主控优先 Carbon + Helium；独立性与降级条件按 [多模型交叉评审](../../flow/cross-review.md)。
- 启用[多 Agent 阶段协同](../collaboration.md)时，文档阶段固定由 Gemini 承担（仍按 `docs` 决定读者评审）；Gemini 也可承担设计或对 GPT 的设计与实现交叉审阅（审阅 GPT 实现时重点排查过度防御代码），担任审阅方时按已批准计划调度独立专项 reviewer，将阶段交由 GPT 时不再派同源 subagent 重复执行。

## 文档写作与重写

- Gemini 撰写或修改文档时，可直接从读者视角完全重写，无需向后兼容或沿用旧稿的句式、段落结构与措辞，只要准确传达原文意图并严格符合源码契约、`docs` 与[文档写作约束](doc-writing.md)即可。
- 改动幅度由主控自行判断：一般润色、局部调整或单页重写直接执行；若判断需要大范围结构调整或跨多页重写，先通知用户并取得确认后再修改。
- 新写、实质重写与文档重构均按[独立读者评审](../../docs/flow/review.md)安排获批 reviewer；主笔据源码裁决并修正。

Gemini 调度由 Carbon 或 Neon 主控；Neon 需要已授权的复杂诊断时优先 Carbon。文档重写规则也适用于单模型任务。

## Learnings

- `agy` 非交互评审用 `--print "$promptText"` 直接传入脱敏材料。遇到 `print_timeout` 时，先核对原会话 ID，再用 `--conversation <ID>` 恢复同一轮评审。仅以实际返回的评审意见为准。
