# React DSL 组织

- 组件使用 `FC<Props>`，Props 类型独立声明并导出，在函数体内解构 props。
- React 包的目录归属见 [React 包指南](../../../../packages/kernel/react/AGENTS.md#目录职责)。
- 同一 Kernel 图元的声明、Props 和局部转换逻辑放在同一组件文件，简单图元直接放在 `components/`，相关图元和标签按家族目录汇总；图元 adapter 不负责场景遍历、事件注册或渲染。
- 平行能力类 Tier 2 `*-react` 包按语义家族将容器与强绑定直属子项组件放同一目录，不按 `*-item/` 跨家族拆目录；`<领域>DisplayName` 等稳定常量收拢到 `_shared/constants.ts`（单文件时用 `_constants.ts`），不裸放 `src/display-name.ts`。
- 图元 adapter 构造 Vanilla `InputXxx` 时省略未传可选字段，不写入显式 `{ prop: undefined }` 击穿下游 `'prop' in input` 快路径。
- 容器负责场景树遍历与分派，将必要的父级信息显式传给图元 adapter。Sugar 返回基础 JSX，不为没有转换职责的组件创建 adapter。

## 适配边界

- React 包只做框架适配，不新增领域功能、默认值或解释规则；功能及其类型由对应领域包拥有。React 类型（尤其是 Props）优先复用 Vanilla 或核心包的公开契约，仅为 JSX、上下文、生命周期等框架差异定义类型。
- 凡映射到底层 Retikz IR `key`（元素/条目身份）的 React 组件属性，一律命名为 `itemKey`（必填/可选随底层契约），在 Props 类型中显式 `Omit<..., 'key'>` 并映射为 IR `key`；禁止读取或复用 React 保留的 `element.key`，也不得另起 `*Key` 变体名；类型与转换优先复用 `@retikz/react` 导出的 `ReactItemKeyProps`、`WithReactItemKey` 与 `mapReactItemKey`。数据结构语义键（如 `Map` 的 `MapKey`、`entries[].key`）不在此列。
- Tier 2 `*-react` 包声明可嵌入组件时，统一复用 `@retikz/react` 导出的 `ReactEmbeddableComponent` 与 `ReactInputEmbedPropsFactory`，禁止在领域包内重复定义 `*EmbeddableComponent` 协议类型；无渲染体的可嵌入声明组件优先用 `Object.assign(() => null, { displayName, isTier2Embeddable: true as const, ... })` 直接声明，避免中间 `*Component` 变量与 `as` 断言。
- 禁止以整包 `props` 引用作 `useMemo` 依赖（父重渲染必然失配）；向 `<Layout>` 透传 `compile` 等可选配置对象时，全未配置直接传 `undefined`，有配置时按离散字段稳定引用，避免内联空壳对象击穿 `<Layout>` 缓存。
