# @retikz/data 工作指南

全仓通用规则见根 [`AGENTS.md`](../../../AGENTS.md)，viz 组规则见 [`../AGENTS.md`](../AGENTS.md)。

## 包职责契约

- **解决的问题**：为 plot、未来 table / geo 等不同宿主提供统一、可序列化、可扩展的数据准备能力，避免宿主重复定义字段与 transform 语义
- **拥有的契约**：Data IR / schema、字段与输入格式解析、通用 transform / statistics / scale definitions 与 registries、值映射和数学能力、apply pipeline、lineage / provenance 和数据诊断
- **不拥有的能力**：视觉 channel、scale 的宿主选型/绑定/主题/布局策略、mark / guide、可视化 layout / lowering、renderer、框架 authoring、数据库连接或业务实体模型
- **输入与输出**：接收 Data IR、external rows、runtime definitions 与 pipeline options，输出规范化 data view、字段信息、lineage 和 diagnostics；通用 scale 接收映射声明、标量样本及资源，输出标量映射与数学能力，不要求生成 rows；不输出 Core IR 或视觉图元
- **缺口流向**：宿主无关的 rows / fields / statistics 能力进入本包；依赖 mark / scale / coordinate / layout 的操作留在 `@retikz/plot`；通用几何下沉 math / core；数据源、权限和缓存留在应用或 source adapter

新增或迁移数据能力前，先按 [`data-capability-complete.md`](../_notes/architecture/data-capability-complete.md) 确认 Data Complete 的宿主无关边界、扩展闭环和消费方责任。

## 领域术语与包级命名

| 术语                                           | 含义与包内命名约束                                                                                                                            |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `row`（`DataRecord`）/ `Datasets`              | 单条数据记录用 `DataRecord`，按引用名索引的外部表集合用 `Datasets`，实际行数据留在运行时                                                      |
| `FieldModel` / `DataView`                      | `FieldModel` 为不含行数据的逻辑字段声明列表（`name` / `type` / `order`），`DataView` 为单阶段 `{ rows, model }` 视图                          |
| `FieldMeasurementType` / `CanonicalFieldValue` | 字段测量类型固定为 `categorical` / `continuous` / `temporal`，归一后的运行时标量值为 `CanonicalFieldValue`（`string \| number \| undefined`） |
| `transform` / `operator`                       | `transform` 为行集级声明（`{ kind, params }`），被变换复用的统计子算子统称 `operator`（分 `reducer` / `selector` / `regression`）             |
| `provenance` / `lineage`                       | `provenance` 指挂载在输出行上的源行下标（`sourceIndex` / `sourceIndices`），`lineage` 指结构化执行事件流                                      |
| `ScaleResolution`                              | 宿主无关的纯数学标量映射结果（`map` / `domain` / `range` / `ticks` / `invert` / `rebuild`），不承载视觉通道、主题或布局语义                   |

## 目录与分层

```text
_shared/      无依赖共享类型、数据集与注册表工具
error.ts      统一结构化错误 RetikzDataError 与错误码
model/        Data IR / FieldModel / 原始值归一化、类型推断与 DataView（含内置 format/order 枚举常量）
format/       字段格式解析定义与注册表
order/        分类域排序定义与行级多字段稳定排序
scale/        通用数学标量映射定义、内置比例尺与解析
operators/    归约（reducer）、行选择（selector）、回归（regression）算子契约、内置实现与统计计算
provenance/   行级/组级来源标记与血缘事件记录
transform/    变换契约、解析、注册表及 6 个语义内置子目录（aggregation/derivation/distribution/relation/row/trend）
execution/    同步 apply 入口、异步阶段执行器与外部引擎（如 DuckDB/SQLite）接入边界
```

- 依赖方向保持单向：`_shared` / `error` → `model` → `format` / `order` / `scale` → `operators` → `provenance` → `transform` → `execution`；子域 barrel 不得转手导出非己所有的 `_shared` 或其他子域。
- 异步能力仅服务于阶段级外部引擎 / 后端接口（`DataTransformImplementationProvider`、`executeDataTransforms`、`DataTransformImplementation`）；内置算法与本地子算子保持纯同步。

- `@retikz/data` 不依赖 `@retikz/plot`、`@retikz/plot-react`、`@retikz/plot-vanilla` 或未来 chart / table 包。
- 宿主特有 definition 可以留在宿主包，但必须复用 data 的 contract / registry / pipeline；不依赖视觉语义的 rows / fields / statistics 能力归 data。
- 函数保持纯计算和 plain data；不要把 ReactNode、class 实例、d3 scale 函数或 renderer 对象放入数据 schema。
- 数据 schema 必须 100% JSON 可序列化；运行时函数只出现在 definition、resolver option 或 adapter 选项中。
- 新增或迁移分层能力前，先按根 AGENTS 读取 [分层规范](../../../.agents/skills/standard/layers/SKILL.md) 及对应层级 skill。

## 验证

改 `@retikz/data` 结构化文件后至少运行：

```bash
pnpm --filter @retikz/data exec oxlint . --fix
pnpm --filter @retikz/data exec tsc --noEmit
pnpm --filter @retikz/data test:changed
```

跨包迁移还需运行消费方包的同类验证；模块全量测试按根 AGENTS 的验证分级执行。
