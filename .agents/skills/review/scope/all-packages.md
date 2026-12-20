# 全部 packages

先列各组及组内包；非发布包、共享文件与排除项单列，不能以一个代表包代替整个目录。默认沿跨组依赖核对能力归属，再按同一用途比较各组的公开入口、错误或扩展契约。指出差异造成的实际影响；领域输入、生命周期不同的，不要求形式统一。

给出组与包的覆盖清单。代表性调用链能证实某项差异，但不能证明其余文件没有问题。全域检查默认在计划中纳入以下基线与专项，执行前先确认范围与粒度：

- **工程门禁与包元信息基线**：核对 `check:full`（`lint`、`typecheck:full`、`check:release-groups`、`check:deprecations`、`check:test-boundaries`、`check:core-boundaries`）、跨子域/跨包循环依赖与 barrel 越界，以及各包 `package.json` 的 `catalog:`、`peerDependencies`、`exports` / `publishConfig` / `files` 一致性。
- **跨包契约与多宿主对等**：按能力族横向核对 IR / Vanilla / React / CLI 对等性，并追踪上游公共契约收紧在全部下游消费包的闭环。
- **成员引用与公开 API 收敛**：按[成员引用与公开 API 收敛](../focus/ownership/member-usage.md)统计导出消费与死代码候选。
- **包就绪性检查**：按[包就绪性](../../develop/reference/package-readiness.md)核对工程配套与机制接入缺口；该项发现**一般不直接修改，只向用户报告提醒并交由用户判断是否补齐及处理时机**。
- **JSDoc 分级核验**：仅审职能边界时不逐文件检查 JSDoc；全域检查纳入 JSDoc 规范或要求逐项覆盖时，按[JSDoc 准确性与分级规范](../focus/jsdoc.md)先以 AST 导出可达性对全仓 `packages/*/*/src` 生成逐文件清单，再按包族分批细读核验并标明筛查、细读与缺口（清理后须 AST 零代码改动校验并复扫清零）。
