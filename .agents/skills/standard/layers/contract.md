# Standard Contract

`contract/` 是能力契约层：声明第三方作者和内置 provider 共同实现的抽象能力。它可以依赖 `shared` 和 `schemas`，不依赖具体 provider、pipeline 或 compile 实现。

## 职责

- 定义 `XxxDefinition`、必要的 `InputXxxDefinition`、`AnyXxxDefinition`。
- 提供作者侧入口 `defineXxx()`。
- 定义能力函数 context：`XxxResolveContext`、`XxxEmitContext`、`XxxCompileContext` 等。
- 上下文或解析选项承载多个已建表的 `ReadonlyMap` 注册表时，统一收归单个 `registries` 子对象（可复用共享子集类型），不在顶层平铺多个 `*Registry` 字段；`definitions` / `implementations` 仅用于输入数组选项，不与 `registries` 混用。
- 扩展协议按问题本质设计为「最小核心原语 + 通用兜底机制 + 内置按需闭式 / 性能覆写」：自定义作者仅实现最小核心契约（如点投影、基础映射）即可自动获得完整默认管线能力，内置形态复用同一契约按需覆写；必要时将语义定义（同步 Schema 与静态分析）与计算实现解耦。
- 允许承载嵌套 `IRChild` 或跨层透传状态的公开扩展契约，其自身须提供槽位传递（`CompositeSlotTransfer`）或基于 Core `CompositeContextKey` 的透传能力，禁止内置能力绕过公开契约或硬编码容器白名单；扩展输出校验器仅校验通用契约 / 几何不变量与求值确定性（如对纯映射回调做重复调用一致性守卫），禁止耦合内置默认提供者的私有启发式结果。
- 放能力无关、无具体内置绑定的 helper。

不放内置 definition、registry 合并 / 诊断、pipeline / compile 状态或 IR schema 本身。

## 组织与命名

目录、文件和符号名以 [命名规范](../naming/SKILL.md) 为唯一真源。`InputXxxDefinition` 只在 Definition 作者侧输入不同于存储契约时定义，与 Vanilla authoring 输入共用 Input 前缀，但保持各自契约与 owner；擦除泛型的异构 definition 不是任意 JSON。

`defineXxx()` 即使暂时只是 typed identity，也保留为稳定 contract hook；不要写成 `@todo`。

## Discriminator 与 Schema 契约

- `type`：顶层领域实体或 plot 主判别。
- `kind`：能力内部子变体或操作变体。
- `name`：命名 provider，如 shape / boundary / arrow / pattern / path generator。

同一能力内只选一个 key 字段；definition、schema、provider map 与错误信息都跟它对齐。所有 Definition 必须直接暴露显式注册键，禁止通过运行时 `extract*` 脚本从宽泛 `ZodType` 反抠字面量；按 IR 形态选用对应模式：

- **带独立 `params` / `options` 子对象的 IR**：采用 `key` + `paramsSchema` / `optionsSchema`（如 `BoundaryDefinition`、`ScaleDefinition`、`defineTransform`）；需要完整操作 schema 时由 `define*` 工厂自动组装并在 Definition 上保留 `key`。
- **扁平判别对象 IR**：采用显式 `key` + 完整 `schema`（如 `ClipDefinition`、`CompositeDefinition`），在 TS 类型层通过 `const TKey` + `NoInfer<TKey>` 强绑定 `key` 与 `schema` 的判别字面量一致。
- **校验分工**：能由 TS 类型与 schema parse 拦截的约束直接交给类型层和 schema 校验，仅在类型/schema 无法表达处（如运行时重复注册、引用身份一致）写最小运行时检查；不对已类型化代码侧注册键或描述文本做空串/空白字面量兜底，由调用方自行承担。

## 注释

公开能力注释按 [公共 JSDoc](../../docs/standard/jsdoc.md)，字段重点说明生命周期、跨字段行为与回调协议。
