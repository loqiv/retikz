# Standard Providers

`providers/` 是契约实现层：实现内置 definition，合并用户 definition，并向纵向领域 `resolve/` 提供统一 registry。它可以依赖 `shared`、`schemas`、`contract`，不依赖 resolve、pipeline 或 compile。

## 职责

- 提供内置 definition、内置集合和默认 provider。
- 合并内置与用户 definition。
- 诊断重复 key、内置冲突、保留名、已移除名。
- 暴露 registry resolver 和无领域 fallback 的按 key 查询 helper。

不要让消费侧复制内置白名单；不要把用户 definition 放到与内置不同的旁路逻辑。

## 组织与命名

目录、文件和符号名以 [命名规范](../naming/SKILL.md) 为唯一真源。registry 索引、保留名集合和查询 helper 的 `<KEY>` 后缀必须匹配真实 discriminator，不要混用 `kind` 与 `name`。底层无状态泛型建表 helper 用 `build<Category>Registry`，具体领域合并入口用 `resolve<Domain>Registry`，缺失抛错的按 key 查询用 `require<Domain>Definition`，纯索引返回 `undefined` 用 `<domain>DefinitionOf`。

## Registry 合并

- 内置先注册，用户 definition 后注册。
- 用户可使用自定义 key；覆盖内置 key 只有在明确设计为 override 时允许。
- 重复用户 key fail-loud，不静默 last-wins。
- registry 与 `defineXxx` 入口只校验注册表与定义级真实不变量（重复 key、内置冲突、保留名/已移除名、引用身份一致、受控词汇越界、能力矩阵/跨字段结构约束）；不做注册键、名称或描述文本的空串/空白防御校验，外部 JSON IR 入口继续由 Zod schema 守护。
- registry resolver 只负责合并、索引和 registry-level 冲突诊断；具体 provider lookup、fallback 与上下文失败诊断属于领域 `resolveXxx`。
- pipeline / compile 只在 context 初始化时取得有效 registry，并将其注入 `XxxResolveContext`；lower / layout / emit 不直接查询 provider。

## 内置实现

- 内置项也通过 `defineXxx()` 或同等 contract 入口创建。
- 名称、kind、type 使用 schema / shared vocabulary 成员，不写裸字符串。
- 内置 helper 若有可扩展配置项，使用 `options` 对象承载；不要把第三个及之后的位置参数作为未来扩展槽。
- helper 默认留在 provider 内部；跨层复用时再抽到 `shared`。
