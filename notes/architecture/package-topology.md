# 包拓扑

> **状态：当前包与发布组拓扑真源的可读说明。** 机器可读真源是 [`../../scripts/release-groups.config.js`](../../scripts/release-groups.config.js)；新增、删除或调整 release group 时必须同步本文。领域职责以根与就近 `AGENTS.md` 为准。

---

retikz 将包的代码归属和发布节奏分开管理。

## 领域目录

文件目录按领域组织：

| 领域    | 目录                 | 职责                                                                                              |
| ------- | -------------------- | ------------------------------------------------------------------------------------------------- |
| kernel  | `packages/kernel/*`  | 基础契约、绘图编译与协调、渲染、adapter 和可选 Kernel 集成（如 TeX）                              |
| library | `packages/library/*` | 相对 Kernel 可选的官方扩展库（跨领域绘图组件、布局、Core 扩展，及规划中的交互部件与静态格式导出） |
| diagram | `packages/diagram/*` | 结构化图形与自动布局（Link / Lane 等职能包族）                                                    |
| viz     | `packages/viz/*`     | 可视化底座和 plot 等上层功能包                                                                    |

领域目录只表达代码归属和依赖方向，不表示同目录下所有包必须共享版本。

面向 Kernel 各层公开扩展点的官方可选扩展库统一归 `packages/library/*`，不再以“可选 kernel 扩展”的名义进入 `packages/kernel/*`。它相对 Kernel 保持可选，按能力族使用独立发布组；Plot、Table、Link、Lane 等官方 Tier 2 包可以使用兼容版本单向依赖所需输入侧 capability（如 Standard / Layout / Extension），但不得依赖输出侧静态导出包。规划中的静态导出包（如 OOXML / PDF）按格式独立拆包并只单向消费公开 `Scene`，不依赖 `@retikz/render`，在具体 ADR 确认 package manifest 后再进入 release group 真源。

Diagram 领域按结构化图形职能拆分为独立包族，当前位于 `packages/diagram/*`，包含 `@retikz/link`（节点-连线拓扑与流程图）与 `@retikz/lane`（多轨道并行推进与分支图）两个发布组。各包族直接下沉到 Core 与 Standard 的公开能力，不经由中间关系层；Standard 不反向依赖任何 Diagram 包族。

## 发布组

`scripts/release-groups.config.js` 是机器可读的发布组真源。

| 发布组    | 包                                                                                                                                              | 版本策略                 |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| extension | `@retikz/extension`                                                                                                                             | 独立 provider 包         |
| layout    | `@retikz/layout`, `@retikz/layout-react`, `@retikz/layout-vanilla`                                                                              | Layout 组 lockstep       |
| link      | `@retikz/link`, `@retikz/link-react`, `@retikz/link-vanilla`                                                                                    | Diagram Link 组 lockstep |
| standard  | `@retikz/standard`, `@retikz/standard-react`, `@retikz/standard-vanilla`                                                                        | Standard 组 lockstep     |
| lane      | `@retikz/lane`, `@retikz/lane-react`, `@retikz/lane-vanilla`                                                                                    | Diagram Lane 组 lockstep |
| kernel    | `@retikz/foundation`, `@retikz/math`, `@retikz/reconciler`, `@retikz/core`, `@retikz/render`, `@retikz/react`, `@retikz/vanilla`, `@retikz/tex` | kernel 组 lockstep       |
| data      | `@retikz/data`                                                                                                                                  | 独立底座包               |
| plot      | `@retikz/plot`, `@retikz/plot-react`, `@retikz/plot-vanilla`                                                                                    | Plot 组 lockstep         |
| chart     | `@retikz/chart`, `@retikz/chart-react`, `@retikz/chart-vanilla`                                                                                 | Chart 组 lockstep        |
| table     | `@retikz/table`, `@retikz/table-react`, `@retikz/table-vanilla`                                                                                 | Table 组 lockstep        |

未来 Geo 等功能家族即使放在 `packages/viz/*` 下，也只有在具体能力 ADR 确认 package manifest 后才进入 release group 真源；领域目录不能替未存在的包预留发布配置。

## 依赖策略

每个可发布包都在 `package.json` 中声明自身元信息：

```json
"retikz": {
  "domain": "viz",
  "releaseGroup": "plot",
  "layer": "feature",
  "publishable": true
}
```

内部依赖范围表达版本耦合强弱：

| 关系       | 范围          | 含义                           |
| ---------- | ------------- | ------------------------------ |
| 同发布组   | `workspace:*` | 包一起发布，并解析到同一组版本 |
| 不同发布组 | `workspace:^` | 消费方接受依赖组的兼容版本     |

`@retikz/foundation` 是 Kernel 拓扑中仅依赖 Zod 的原子契约与基础 schema 底座；消费其公开能力的包必须从根入口直接导入并声明直接依赖。Foundation 不依赖其它 Retikz 包，`@retikz/math` 当前没有真实 Foundation import，因此不声明空依赖。

跨组依赖必须遵守能力分层。例如 Chart 单向依赖 Plot，这是发布组配置中显式声明的领域依赖；Plot、Table、Link、Lane 等官方 Tier 2 组可以单向依赖作为通用绘图服务层的 `standard` 组，Standard 不得反向依赖任何领域功能组。通用数据、机制或几何能力仍应下沉到 `@retikz/data`、`@retikz/core` 或 `@retikz/math`，跨领域复用的可选绘图 composite 进入 `@retikz/standard`。

运行拓扑检查：

```bash
pnpm run check:release-groups
```

## 编译执行归属

Core 拥有绘图语义、原子解析 / layout / emit 与共享阶段产物。Reconciler 拥有完整编译 API、遍历、Composite 试算与重放、资源工作区及输出事务；完整与增量首轮共用执行器，Weave 只保留增量所需的实际产物与执行记录。参见 [ADR-080](../../packages/kernel/_notes/decisions/settled/reconciler-weave.md)。
