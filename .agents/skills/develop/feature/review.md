# 功能独立评审

三个正式检查点均由独立于对应方案或实现作者的只读 subagent 审查固定快照，主控提供输入、据证裁决并组织修订。按[角色与委派](../../llm/SKILL.md#角色与委派)选型，事先确认 reviewer、时点、轮次和授权；未获授权或缺少独立结论时标记门禁未完成，不能用主控自审替代。不要求每份文件单派人员，也不自动启动同快照多实例交叉评审。启用经用户确认的[多 Agent 阶段协同](../../llm/collaboration.md)时，设计门禁与实现验收可交由另一模型族承担（审阅方可按计划派自身专项 subagent），发起方不再重复派同源 subagent。

## `adr-gate`

### 输入要求

- 读取完整待审 ADR（Proposed，或获批设计的修订），检查核心决策、基础数据结构 / 公开契约、行为与失败语义；Accepted 不代替本轮证据或实现授权。
- 读取同步简略 `PLAN.md`，检查目标与非目标、功能与包边界、能力完备性、同类设计、被否决方案和测试策略摘要。
- 对照当前代码判断 ADR 是否复用既有机制；尚未实现不妨碍设计门禁。
- 调用方提供固定快照和当前检查轮次；由获批的独立只读 reviewer 并发审查，记录其实际模型与循环上限。
- `adr-gate` 获批时默认并发调度两名独立只读 reviewer 审查同一冻结快照：① **架构与能力完备 Gate reviewer**（负责下方能力归属、包边界、端到端闭环与 ADR / plan 真源分工）；② **[LLM 工具化 reviewer](../../flow/review.md#llm-工具化-reviewer)**（前置核查本质抽象与通用兜底、Tier 2 薄封装边界、薄 `contract`、Schema 结构优先区分、本地展开杠杆及可诊断边界）。确实不适用时在计划中说明裁减理由。

### Gate 重点

- Schema 原子化须附全包定义 / 消费矩阵、同义与非同义反例、原子 owner 及默认 / refinement / 开放扩展边界；不能仅按重复次数或对象字段相似度批准下沉。整体抽象规则见[原子设计](../../../../notes/architecture/atomic-contract-design.md#整体-review-与抽象门禁)
- 简略 plan 必须选择明确结论：组合、扩展当前域、下沉、上移、不支持或延期。
- 新增开放语义时，ADR 冻结必要公开 contract；简略 plan 验证内置与自定义同路的 define-registry 链路。能力天然闭合时，理由记录在 plan。
- 基础数据结构、公开契约、默认 / 失败语义和跨包接口必须足以冻结功能，不能让 plan 或 implementer 再决定所有权或公开字段。
- 拆分阶段时，用合法的外部 provider 验证：禁用后续阶段权限后，前置阶段仍能独立取得全部必需事实。
- 发现需要另一个能力域先补底座时，当前 ADR 不得用局部 adapter / renderer patch 绕过。
- 简略 plan 必须保留测试策略摘要，说明需要哪些证据层和关键不变量；具体 case、文件、路径、命令和数量在 ADR 确认后进入细化 plan / `TEST_CONTRACT.md`，不是当前 Gate 缺失项。
- Gate 不得要求 ADR 增加文件 scope、private helper、业务逻辑步骤、Zod 拼装、测试 case、验证命令、commit 切分或 review 过程。
- Gate finding 必须写入正确真源：公开契约、默认 / 失败语义和 breaking 行为属于 ADR；设计检查与实施准备属于 plan。

### 输出契约

只返回以下结构，不创建报告文件：

```md
ReviewerVerdict: REVIEWER_PASS | BLOCKED
Round: <current>/<plan-limit>
Reviewer: <actual-model>
Snapshot: HEAD=<sha>; ADR=<path-and-content-version>; PLAN=<path-and-content-version>

## BLOCKING

- ID：AG-<序号>
  检查轴：<共同检查矩阵中的一项 | LLM 工具化>
  问题：<会导致错误实现或边界破坏的具体事实>
  证据：<ADR / plan 段落 + 1-2 个当前代码 / 契约路径>
  必须修订：<明确应修订 ADR 还是 plan；实现细节留在 plan>

## WARNING

- ID：AW-<序号>
  风险：<非阻断但必须处置的风险>
  处置：修订正确真源 | 镜像 plan 已记录可验证的人工裁决

## INFO

- <可选建议>
```

单个评审员无 BLOCKING，且每个 WARNING 已修复或在镜像 plan 中记录可验证的人工裁决时可以返回 `REVIEWER_PASS`。该值只表示单个 reviewer 输出合格；Architecture Gate 的 `GateVerdict: PASS` 由主 agent 收齐全部已授权并发 reviewer 结果后结合固定快照与 rubric 汇总去重裁决。时间压力、已有实现、用户离线或“后续再补”都不能降低 finding 等级。

## 计划与测试门禁

实施前独立核对同版 ADR、细化计划和测试矩阵：每项行为是否有可区分正确与错误实现的断言？输入边界、失败路径、跨层消费和专项测试适用性是否交代？核对文件范围、依赖顺序、文档、验证命令、提交边界、风险与回滚是否可执行；只变实施细节时更新计划，改变公开契约或能力边界时退回设计门禁。列出漏项及最低补测层，按[Alpha Plan Gate](../../flow/version/alpha.md#plan-gate)裁决；通过不代替实施授权。

## 实现与测试验收

有随包 Skill 时，按[随包 Skill 覆盖](../reference/package-readiness.md#随包-skill-覆盖)核对全部公开功能；新增、变更和删除的能力同步更新入口、按需资料及文档注册。

将实际 diff、调用入口、测试断言和运行结果与已批准矩阵逐项对账。指出漏实现、测试未触达的分支、无效断言与未运行项；由实施方补齐获准范围并给出新证据。保留阻断项与最终裁决，不以测试全绿或覆盖率代替行为证据。收敛阶段的专项并发审阅（含 [LLM 工具化 reviewer](../../flow/review.md#llm-工具化-reviewer)）按[常规评审](../../flow/review.md#角色与授权)执行。
