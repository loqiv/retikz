# Standard Schema

## IR 与 Canonical

- 只有可持久化 Source IR 定义 Zod。允许省略默认字段的 `IRXxx` 从 `z.input` 派生，解析结果从 `z.output` / `z.infer` 派生；显式标注 `ZodType`（如 `lazy` 递归 schema）须声明双泛型 `ZodType<Output, Input>`（同型写 `ZodType<T, T>`），禁止单参 `ZodType<T>` 令 Zod 4 `z.input` 退化为 `unknown`；确有 `preprocess` 等宽输入时再复用已有精确字段类型。`XxxSchema` 不加 IR 前缀，Canonical、Input 和 compile 消费态不设平行 schema
- `CanonicalXxx` 是由 `IRXxx` 用 `Omit`、`Pick`、交叉或字段替换派生的本领域确定形态，定义在纵向领域 `resolve/<domain>/types.ts`。`InputXxx` 表示 TypeScript 输入契约，由实际 owner 持有；其中 authoring 输入归 Vanilla API 包。Input 不设平行 schema，也不作为持久化格式
- unknown JSON 在 owner schema / parse 边界校验；直接 parse 产出默认已物化的快照。类型化 factory 保留作者输入；resolve 在继承合并后应用同一 schema 的默认值，不将已变换输出再次作为原始输入解析

retikz schema 是 IR 契约的单一真源：字段、默认语义、JSON 可序列化边界、派生 TS 类型和文档 API 表都应从 schema 出发。改 schema 前先确认这是 IR 层契约，不是 provider / compile / adapter 的运行时能力。

## 核心准则

- IR 必须 100% JSON 可序列化，不接收函数、ReactNode、class 实例或 renderer 专属对象。
- 公开 IR 类型从同一 schema 的输入或输出派生，不手写平行字段定义。
- 枚举与名称类型以 const object 为真源：封闭枚举用 `ValueOf<typeof Xxx>`，开放名称用 `OpenString<BuiltinXxx>`，受限子集从常量类型精确提取或排除，不绕经 schema 推导；对应 schema 复用同一常量。对象、数组、结构联合及含转换或品牌约束的类型仍从 schema 派生，不得因简化类型而改变值域。
- 静态默认值使用真实 `.default()`，供运行时、JSON Schema 与 LLM 共享；resolver 读取权威字段 schema 的缺省结果，不复制默认常量。上下文默认仍由 resolver 确定。
- 嵌套对象省略时若与传入 `{}` 等价，优先用 `.default(() => InnerSchema.parse({}))` 从子字段推导完整默认值，不重复手写；省略有独立语义时保留显式默认值。
- 仅在缺省输入需要经过内部解析时使用 `.prefault()`。替换 `.default()` 前核对运行时结果、输入输出类型、JSON Schema 默认值及文档必填标记与默认值展示。
- 继承合并消费原始配置，缺省与 undefined 不覆盖父级。直接 parse 结果中的默认字段视为显式值，JSON 往返不恢复省略意图。需要继承的 ZodDefault 字段用 `.unwrap().optional()` 精确投影，不重复约束和 describe；不得叠加 `.default(x).optional()`：Zod 4 中外层 `.optional()` 仍可保留运行时默认值，却会将输出类型放宽为可选。
- schema 负责 Source IR 契约、静态默认与可在 Source IR 表达的跨字段校验；`resolve/` 负责 context lookup、优先级、默认应用时机、Canonical 化后不变量和值转换；pipeline / compile 负责 context 生命周期、调度、lowering 与 emit
- JSON、持久化配置等外部数据只在 owner schema / parse 入口用 Zod 完成一次校验，并直接使用 `parse` / `safeParse` 的成功结果（`result.data`，不在 `.success` 后对原值 `as T` 强转）作为 Source IR；不得在 schema 前后增加通用 JSON walker、`undefined` 过滤、字段清理、结构优化、克隆、冻结或第二次通用 JSON schema 复核。Vanilla API 的 `normalizeXxx` 只把 `InputXxx` 组装为 IR，纵向领域 `resolveXxx` 将 IR 与当前 context 确定为 Canonical / Resolution。不要在内部重复做 schema 已覆盖的类型判断，或为 TypeScript 已经排除的类型错误增加 `throw`
- Schema 运行时解析用于外部数据入口，内部调用与跨包传递不重复执行结构校验；例如 Core 已生成的 Scene 交给官方 renderer 时不重新 parse，外部反序列化的 Scene 则在入口校验。已类型化的 Tier 2 封装和扩展回调由作者负责满足契约，不强制 Schema 解析；用户编写的代码不等同于外部数据。内部可复用 schema 派生类型、读取权威默认值，但不因此重新解析完整对象；仅检查当前阶段新增的领域不变量和上下文约束。
- 只有独立的 runtime callback 变异隔离或公开 immutable output 契约，才可在精确 schema parse 之后单独复制或冻结；这类操作不属于 Source IR 校验，内部 canonical 数据和中间对象不额外复制或冻结
- 闭合对象 schema 优先用 `z.strictObject({...})`；不要新增 `z.object({...}).strict()`，除非已有链式组合无法直接表达。
- 闭合 `strictObject` IR Schema 承载开放式扩展键时，使用显式扩展槽（如 `channels?: Record<...>`）替代 `.catchall(...)`，并在解析期拒绝内置键进入扩展槽，避免 `ZodInput` 退化、被迫补 `Omit`/`never()` 或形成新旧双轨。
- 字段级约束写在字段 schema 上；跨字段、跨 kind 规则放在最终 schema 上，按诊断需求选择校验方式。
- schema 改动影响公开 IR / DSL / docs demo 时，同步 docs、schema registry、测试和示例。
- 修改或审阅 Zod schema 时，扫描受影响 workspace 与关联 docs demo 中当前安装版本标记为 `@deprecated` 的 API；替换前确认输入契约不变。Zod 4 的 `z.number()` 默认拒绝无穷值，不使用无行为差异的 `.finite()`。

## 文件分层

默认按语义单文件组织，将同一概念的常量、Schema 与派生类型就近放置；单一消费领域或职责强相关的概念归入同一领域目录。目录归属看 owner 内的语义职责，上层通过公共入口复用不决定内部归组。只有内容较多且职责或依赖确需独立维护时才拆 `constants.ts` / `schema.ts` / `types.ts`，不套固定模板、不设机械行数阈值、不保留转发文件。目录聚合不自动扩大公共导出。
同文件内顶层声明统一按五段顺序组织，不穿插混排：① **常量与词汇块**（普通常量在前，`const` 枚举与其 `ValueOf` / `OpenString` 伴生类型**逐个紧邻**，不拆成先全常量后全枚举类型）；② **Schema 前置 helper 块**（按需：仅放被本文件 Schema 顶层求值直接引用的复用 `refine*` 或工厂函数）；③ **Schema 块**（按运行时值依赖序：私有子 Schema → 导出 Schema → 依赖前面 Schema 的聚合常量表，中间不穿插任何 `type`，递归 `lazy()` 与显式类型标注直接引用底部类型）；④ **类型块**（统一收底：所有 Schema 衍生 `IR*` / 产物类型及标注/helper 辅助类型，取消 `Schema + IR*` 紧邻配对）；⑤ **后置导出函数**（按需：消费本文件 Schema 的对外工厂）。私有 Schema 统一 `PascalCase*Schema` 命名，Zod 导入别名统一用 `enum as zodEnum`、`infer as ZodInfer`、`input as ZodInput`、`RefinementCtx`；不在纯 `schema.ts` 中混入运行时 parse/assert/业务守卫函数。
不要把 IR schema 放到 `contract` / `providers` / `compile`。新增 shared 内容先读 [shared](shared.md)。

## 命名

目录、文件和符号名以 [命名规范](../naming/SKILL.md) 为唯一真源。本层只定义 Source IR 的 `XxxSchema` 与 schema 派生 `IRXxx`；不要在 schema owner 定义 Canonical、Input 或 compile 消费态类型。

## LLM 友好契约

- 字段名语义化，避免 `t`、`v`、`mode2` 等需要额外解释的缩写。
- `type` / `kind` 值短、稳定、区分度大；同一 union 内不要出现易混判别名。
- 字段描述用英文说明契约，不写 renderer 实现细节。字段结构优先于长说明。能用字段名、discriminator、union 拆分表达清楚的，不靠长 `.describe(...)` 补救。
- 开放式自定义字段要说明边界：provider name、custom kind，还是普通 string。
- 同一概念在不同 schema 中保持同名同义。
- 支持 Registry 扩展且内置项带参数的 IR 引用，采用「内置强类型判别分支 + 自定义开放 `params: JsonObject`」双轨结构（`ClipSchema` 范式）；禁止把内置参数隐藏为黑盒 `JsonObject`，也禁止把特定内置专属字段平铺到共享顶层而剥夺自定义 `params` 通道。`createOpenStringSchema` 仅收录裸字符串可直接合法解析的值；需必填参数的内置项走对象分支，不放入裸字符串建议列表。
- 带默认行为的持久化 IR 与扩展参数 Schema 均须用 Zod `.default(...)` 声明真源，不得仅用 `.optional()` + 代码侧 `??` 兜底；禁止在纯可选覆盖对象上使用 `z.toJSONSchema` 不可见的 `.refine(...)` 拒绝空对象 `{}`（确需“至少一项”时用互斥联合结构）；`CompositeDefinition.schema` 及公开组合 Schema 须保持 `z.toJSONSchema` 静态可序列化，不得外包 `unknown().transform(...)`。

### 一级语义分组

- 字段较多且能形成稳定关注点时，使用 [命名规范](../naming/SKILL.md) 固定的 `style`、`layout`、`theme`、`presentation`、`encoding`、`defaults`、`routing` 分组；不得为同义概念另造一级属性名。
- 根对象保留 discriminator、identity、主要领域事实和结构入口。`position`、`shape`、`coordinate`、`data`、`children`、显式 `route` 等高频核心语义不得只为减少一级属性数而下沉。
- 分组保持浅层，通常不超过两至三层有意义对象；小型 leaf schema 继续扁平。只有子字段仍形成稳定、可复用且不会增加选择歧义的独立概念时才继续拆分。
- 分组对象必须由命名 schema/type 承载并作为单一真源复用；不得同时保留扁平字段、兼容 alias、平行持久化 schema 或只供 LLM 的第二套 Source 表示。
- 领域 `defaultXxx` 按目标类型组织稀疏 Source 片段；Theme definition 生成默认时复用同一字段路径、值域与覆盖粒度，条件规则独立。点路径只用于诊断或 inspection，不建立平行 token / xxxTheme 输入。
- 一级属性数量只作审计信号，不设机械上限；是否分组只由长期语义边界、字段共变关系与复用契约决定。

### 场景特化属性收敛

高抽象通用实体承载仅在特定场景生效的字段时，按以下顺序收敛，禁止将特化开关与专属参数直接平铺在通用顶层：

1. **优先由上游变换或已有原语表达**：可由数据变换或既有位置/样式原语组合产出的语义不进入目标 Schema。
2. **真同构则泛化**：跨坐标系或跨模式本质相同的能力抽象为统一语义属性；假同构不强行硬凑。
3. **主形态大面积互斥则拆联合**：按主形态拆为 `discriminatedUnion` / 互斥 `union`，不在顶层平铺后再用长 `superRefine` 逐项互禁（不对多正交维度做笛卡尔积）。
4. **特定 Provider / 环境专属微调不按内置名硬编码在消费方 Schema**：依赖可插拔 Provider（如坐标系）的稀疏微调参数，在消费方提供统一透传槽（如 `projection`，可用聚合的“内置联合 | 开放 JSON 对象”保留提示与扩展性），具体校验 Schema 与伴生扩展通道归属对应 Provider Definition，由内置与自定义共用同一契约并统一 fail-loud，禁止同类专属字段部分报错、部分静默忽略。

## 对象字段顺序

- 顶层实体判别字段用 `type`，内部子变体用 `kind`，且放对象最前面。
- 共享 shape spread 紧跟判别字段；无判别字段时，spread 放对象开头。
- 模块自有字段放在 spread 之后，按语义分组排列。

这样写能让 discriminator 一眼可见，也避免共享 shape 在后面覆盖显式字段。

## BaseSchema 与 refinement

组合优先：按稳定语义复用值 schema 与命名字段片段，由 owner 组合完整实体；不要先继承宽泛对象再连续删改字段。

同一概念出现多个同前缀一级字段时，优先收敛成一个对象字段；对象子字段用命名 schema/type 承载，并通过 `shape` spread、`.extend()` 或对象 spread 复用，不重复声明同一份字段 shape。

当同一对象需要紧凑 Source IR 时，`XxxSchema` / `IRXxx` 可以保留 `number | object` 等等价联合，以维持持久化体积。schema parse 只校验并产出 Source IR；Vanilla API `normalizeXxx` 把 authoring `InputXxx` 组装为 Source IR，纵向领域 `resolve/<domain>/resolve.ts` 结合当前 context 展开为无等价联合的 `CanonicalXxx`。默认值、显式 `0`、字段 refinement 与 strict unknown-field 语义必须在 Source 与 Canonical 之间保持一致；pipeline / compile 只消费 Canonical / Resolution。

上层需要同义字段时，优先从允许依赖层的公开命名片段正向组合；单次领域投影、判别变体及明确的默认覆盖仍可用 `.pick()`、`.omit()`、`.extend()`。重复投影相同子集时先审查原子边界，不机械禁止这些 API，也不为消除调用新增通用拼装框架。

- 提取公共原子前必须整体 review：覆盖所有 packages 的定义、导出、组合与真实消费者，记录值域、单位 / 坐标系、缺省 / null、继承、失败与最终消费；引用次数仅作候选线索。流程与反例见[原子设计](../../../../notes/architecture/atomic-contract-design.md#整体-review-与抽象门禁)
- 片段按语义独立、字段尽量不重叠；共享值不强制共享 optional / default 包装。重名字段覆盖必须显式说明 owner 与行为差异，不依赖 spread 顺序静默覆盖
- `.shape` 只复用字段，不继承对象 refinement、transform 或 catchall；组合后由最终 owner 保留完整不变量和 unknown-key 策略。`.safeExtend()` 的类型可赋值性不能代替语义验证
- 等价重组与接受范围、默认、错误时机变化分开决策；不得为统一原子而放宽领域限制，或开放 lowering 不消费的字段

适用场景：

- 大部分字段共享，只是不同 `kind` / 模式有组合约束。
- 需要给 default schema、kind provider、docs registry 或测试复用同一份 base shape。
- 校验逻辑是跨字段的，例如互斥、某 kind 必填某字段、某字段只在某 kind 合法。

边界：

- 字段差异很大且判别闭合时，优先 `z.discriminatedUnion(...)`。
- 凡 2–3 个字段组互斥、或某字段仅在特定判别值下合法时，直接拆为 `z.discriminatedUnion(...)` / 互斥 `z.union(...)`（辅以 `never().optional()`），仅将集合唯一性、数值不等式与跨引用一致性保留给 `.superRefine()`；整数约束使用 `z.number().int()`，不手写 `.refine(Number.isInteger)`。
- 能等价表达时优先用 Zod 原生约束。单条 `custom` 错误且路径固定（含根路径）时优先用 `.refine()`；需一次报告多条错误、动态路径、特定错误码或自定义错误输入时用 `.superRefine()`。
- 未被复用的 `.refine()` / `.superRefine()` 默认直接内联在目标 Schema 上，不为单次校验额外引入 `*BaseSchema`、`Input*Refinement` 或 `RefinementCtx` 导入；仅被 ≥ 2 个 Schema 复用，或受 TS 类型标注 / 递归限制、超长（> ~60 行）多段校验时才拆用具名私有 `refine*` / `*BaseSchema`（长校验优先抽分子规则 helper，外层尽量保持内联）。
- `*BaseSchema` / `*FieldsSchema` 仅在被 ≥ 2 处复用、自引用默认解析（`.default(() => Base.parse({}))`）或显式类型边界需要时命名。

## Union 拆分

- `z.union([...])` 中复杂 object 先命名成 `XxxYyySchema`，再引用。
- 带 `kind` 判别、字段较多、需要独立 `.describe(...)` 或后续复用的对象都应拆出稳定名字。
- 简单字面量、数字、字符串或一行小 schema 可直接放在 union 中。

## describe 与 JSDoc

- schema 字段 `.describe(...)` 用英文，面向 LLM / schema registry 说明 IR 契约。
- `.describe(...)` 保持短而准确：字段含义、允许值 / custom 扩展、默认语义、compile/runtime 边界。
- 避免重复 `.min()` / `.optional()` 等 schema 已表达的约束。
- 对 discriminator 字段，说明它是 discriminator 以及该值对应的变体语义。
- 对 provider 名称、custom key、fallback 策略，明确“可自定义”与“未注册在领域 resolve 期处理”的边界。
- 不写实现故事、历史背景、ADR、renderer 细节或长示例。
- 按符号职责组织说明，不按文件名区分：Schema 与字段契约使用英文 `.describe(...)`，必要中文 JSDoc 简述用途；非 Schema 导出类型、常量和重要 helper 默认写中文 JSDoc，纯推断 / 重命名别名（如 `ValueOf`、`z.infer`）可省略。

非 schema 符号的公共注释按 [JSDoc](../../docs/standard/jsdoc.md)；不重复维护 tag 写法。

## Refinement 与 vocabulary

- refinement 错误 `path` 指向用户应修改的具体字段；message 写当前契约，不写实现细节。
- 闭合枚举字段用 `z.enum(ConstObject)` 或 `z.literal(Const.Member)`，不用 `z.nativeEnum`。
- 开放式 provider 名称只校验 JSON 形态和非空字符串；是否注册通常在领域 resolve 阶段 fail-loud。
- 消费 shared / schema vocabulary 时使用 const object enum 成员，不写裸字符串；只有输入样例、错误负例和文档说明可以保留字符串字面量。
- 不要从当前 schema 模块转手 export shared vocabulary；消费方直接从 shared barrel 导入。
