# diagram 内部文档

Diagram 是 Retikz 的结构化绘图分组，按空间句法与布局职能拆分为 `link`、`lane`（以及未来按需新建的 `tree`、`model`）等独立包族；各包族分别维护发布组及 Vanilla / React 入口。

## 目录

- [`architecture`](./architecture)：Diagram 分组的长期边界、空间句法拆包模型与 AI 组合式布局原则
- [`decisions`](./decisions)：各包族的编号 ADR 放在 `v<major>.<minor>/`，历史决策归档于此，不替代当前公开契约真源
- `roadmaps/`：版本演进路线
- `plans/`：ignored implementation plan、测试契约与评审记录；不 stage / commit

## 当前入口

- [`architecture/diagram-design.md`](./architecture/diagram-design.md)：Diagram 分组总设计、四大家族边界与面向 AI 的组合式布局原则
- [`decisions/_template.md`](./decisions/_template.md)：Diagram ADR 模板

跨组能力归属见[全仓能力边界](../../../notes/architecture/capability-design.md)。
