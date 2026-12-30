# 代码结构范式

本规范约束 Retikz 的状态生命周期分层、函数式传参固定命名、抽象形态选型、环境参数透传与异步安全红线。角色命名见[文件与阶段](naming/files-and-stages.md#上下文状态与运行时)，变量与形参规范见[变量与角色](naming/variables.md)，文件内声明排版与写法见[声明组织](organization/declarations.md)，快照与冻结边界见[分层与所有权](organization/boundaries.md#可变数据与快照边界)。

## 四层生命周期与固定传参命名

函数式管线按 **「可变性（只读 / 可变）× 作用域（全局 / 局部）」** 正交划分为四个固定形参与分桶名——`env`（全局只读）、`context`（局部只读）、`store`（全局 / 按键可变仓库）、`state`（局部 / 过程可变态），禁止把不同生命周期的数据拍扁混装：

| 固定名        | 对应层级与类型角色                                                                   | 承载含义与红线                                                                                                                                                                                                                                                 |
| ------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`env`**     | L0 / L1 恒定只读环境（`<Domain>Env`、只读查询表 `<Domain>Index`）                    | 入口一次归一化、单次编译或渲染周期内恒定不变的只读根环境（如根 `theme`、`registries`、`round`、`measureText`、`options`、`resources`、`mode`）。严禁混入可变状态、未归一化原始 `Options` 或随子树局部覆写的字段                                                |
| **`context`** | L2 局部 / 作用域只读上下文（`<Domain>Context`、公开回调窄 `*Context`）               | 随树遍历、作用域局部覆写或收敛迭代变化的不可变局部条件（如 `irPath`、`scopeDefaults`、局部覆写 `theme`、`transformChains`、`hostId`、`contextStroke`、`isResourceContent`）。整体作为不可变参数传递，严禁捕获进 `env` 闭包，严禁原地 `push/pop` 或覆写共享字段 |
| **`state`**   | L3 单次执行过程可变态（`<Domain>State` / `Collector` / `Workspace` / `Transaction`） | 强依赖执行顺序、设备状态或单次试算（probe）生命周期的过程工作态、追踪器、计数、诊断流与只写累积结果；试算失败或重跑时整块丢弃。严禁挂在不可变阶段产物（如 `*Plan` / `*Resolution`）上，产物不得携带活体未封存收集器                                            |
| **`store`**   | L3 / L4 按键存储与缓存仓库（`<Domain>Store` / `Registry` / `Cache`）                 | 以 Key 寻址、去重登记或跨节点 / 跨帧复用为核心的存储、资源注册表与缓存池（如 `boundaryStore`、资源 ID 映射、纹理 / 字体 / 路径缓存）。明确生命周期作用域，不与顺序过程态 `state` 或只读 `env` 混装                                                             |

- **判定与裁剪边界**：`env` 看全局、`context` 看当下（`<Scope>` 等局部覆写走 `context`，永不回写 `env`）；按 Key 查存 / 去重归 `store`，按执行顺序推进 / 追踪或累积归 `state`。四者**按需存在、绝不硬凑**——无副作用只传 `(env, context)`，仅有过程态用 `{ env, state }`，仅有按键仓库用 `{ env, store }`
- **`runtime` 与 `frame` 边界**：`runtime` 是横跨整次执行的稳态底座（聚合 `{ env, state?, store? }`，周期引用不变，绝不混入局部 `context`）或 L4 长期运行时实例；`frame` 专留给图形 / 渲染领域本体（如 `SceneFrame`、`CoordinateFrame`、`NodeFrameLayout`）以及进层建、出层收的真实栈帧容器（如 `NamespaceFrame`、自带本层局部输出收集的子树帧），不作纯只读局部传参 `context` 的代称
- **L4 跨帧 / 跨批运行时**：持跨渲染状态机、`prepare / commit / rollback / dispose` 或外部资源（DOM / Timer）的长期实例，使用 `<Domain>Reconciler` / `Renderer` / `Controller` / `Runtime` / `Session`
- **公开扩展契约边界**：公开扩展 / Provider 回调窄契约（如 `CompositeLayoutContext`、`ChannelBindingContext`）继续使用窄 `*Context`，不泄漏内部编译 `env`、`state` 或 `store`

## 抽象选型（Class 与闭包工厂）

- 以下 L3 / L4 有状态抽象优先使用 `class`（而非闭包工厂返回方法对象）：
  - 具有明确生命周期、阶段状态机或重入 / 释放守卫的控制器与管理器（如 `*Controller`、`*Manager`、`*Reconciler`、`*Clock`）
  - 维护提交 / 回滚不变量的事务、编辑器或变更日志（如 `*Transaction`、`*Editor`、`*Journal`）
  - 需通过私有字段协同维护不变量或高频实例化的存储、索引、栈与队列（如 `*Store`、`*Index`、`*Stack`、`*Queue`）
  - 遍历或构建期间持续累积内部状态并最终产出的收集器、追踪器与游标（如 `*Collector`、`*Tracker`、`*Cursor`、`*Emitter`）
- **不引入纯只读 `class`**：无状态转换、纯函数管道、单回调柯里化闭包（如 `createRound` / `createProjector`）、只读 `env` 绑定闭包工厂（换 `env` 即重建，不做响应式回调）、仅需强隔离的冻结对外句柄，以及跨文件多阶段编排均不使用 `class`；对外暴露契约仍需稳定 `this` 或冻结视图时，可在外部薄工厂或边界层包装内部类实例
- 极简 L3 收集器可使用有状态闭包工厂；不引入通用跨包 Env / DI / Session 运行时基类框架（以 TS `Readonly<T>` + 薄闭包工厂 + 既有容器工具表达）

## 参数收拢、稳态分桶与只读 Env 透传

- 函数与方法位置参数一般不超过 3 个；超过 5 个视为规范错误（审查判 BLOCKING），仅受公开契约稳定要求或已证实的热路径零分配约束且说明依据时例外
- **稳态分桶 + 局部上下文二元传递**：禁止把 `env / context / state / store` 拆成 4–5 个平级位置参数；按是否随递归变化最多保留两个上下文参数：
  - **稳态桶**（整次编译 / 渲染周期引用不变）：纯计算直接传 `env`；同时含 `env` 与 `state` / `store` 时，按固定字段名分桶聚合为稳态对象 `runtime: { readonly env, readonly state?, readonly store? }`（省略不存在的子桶，不凑齐空桶、不拍扁、严禁混入随遍历变化的 `context`）
  - **动态局部上下文**（随树遍历或迭代变化）：作为独立不可变 `context` **整体透传**，不在内部 helper 中拆散为多个零散字段位置参数（如 `hostId` / `contextStroke` / `elementId`）；未变更时直接复用原 `context` 引用
- 收拢多参数优先保留独立顶层函数与按需组合能力，不把跨文件编排强行合并为巨型 `class`；按成因选用对应模式：
  - **只读 `env` 透传分级**（防止过度封装，底层纯算法叶函数保持独立导出且不耦合 `env`）：
    - 深度 ≤ 2 或纯算法叶函数：保持顶层纯函数直接传参
    - 单文件内多层 helper：优先外层纯函数入口 + 局部嵌套闭包共享只读参数
    - 已有稳态桶承载 `env` / `state` / `store`、仅需隔离局部遍历上下文的管线：保持**顶层函数 + 稳态分桶 `runtime` + 整体不可变 `context`**，不为套范式强加闭包工厂壳
    - 跨文件深层裸传多个零散恒定只读参数（深度 ≥ 3）或热循环内反复重拼恒定环境：构造期显式注入只读 `<Domain>Env` 的**薄**闭包工厂，统一以 `make<Domain><Role>` 命名且后缀对齐阶段词（如 `makeCoreSession(env)`、`makeNodeResolver(env)`，见[函数命名](naming/functions.md)）；严禁把整文件上百行实现塞进巨型闭包体（避免用闭包手写退化的 `class`）
  - **跨文件有状态多阶段编排**：共享显式稳态桶（`runtime: { env, state?, store? }`），顶层阶段函数直接 `import` 互调，不用互连闭包工厂把可变阶段函数当作回调字段注入上下文
  - **多个可选尾参或布尔开关（≥ 2 个）**：收拢为尾置 `options` 对象，禁止调用点出现 `undefined, undefined` 占位
  - **已有窄上下文的能力透传**：用 `Pick<MainContext, ...>` 结构子类型零拷贝透传，不解构拆散后再逐个位置传递
  - **同步读写的平行数组或同源字段组**：聚合为具名结果容器或输入结构（纯数学 / 几何标量函数除外）

## 异步与时间切片安全红线

以下模式阻碍未来异步 / 时间切片与浏览器 / SSR 同构，审查判 BLOCKING：

- 禁止维护全局或隐式同步调用栈传递 `env`、`context`、诊断或录制状态
- 只读闭包工厂严禁私藏不可重入的可变游标或临时状态槽
- 禁止在共享 `runtime` / `state` / `context` 对象上做“原地覆写字段 + `finally` 还原”（如覆写 `hostId`、`warn`、`irPath`、回调槽等），统一改为显式不可变 `context` 或独立事务状态传递
