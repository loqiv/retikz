# 源码命名

先确定 owner、职责与可观察行为，再选择语义词。命名不能代替分层决策，也不应通过重命名导入掩盖定义处的冲突。

- 既有命名规范与核心契约中的术语各自带有固定的行为语义（如 Core 的 `Dependency`、各阶段动词与专用角色词）；若目标行为不属于该术语的既有语义，必须避开复用，改用贴合当前领域的准确名称。
- 各核心领域包专有的领域词汇与包级命名约束记录在对应包 `AGENTS.md` 的「领域术语与包级命名」一节，不堆入全局命名 skill；不重复记录本 skill 已覆盖的阶段前缀（`IR*`/`Canonical*`/`Compiled*`）、类型后缀（`Input*`/`*Options`/`*Props`/`*Definition`）与一级字段语义（`style`/`layout`/`presentation`/`encoding`/`defaultXxx`/`appearance`/`routing`），无独立领域词的薄适配包与基础工具包不单设该小节。修改包内公开 Schema、API 或内部契约前须先核对对应小节。

| 当前对象                           | 选读                              |
| ---------------------------------- | --------------------------------- |
| 通用命名、错误码、泛型、大小写     | [符号与角色](symbols.md)          |
| 函数、谓词与阶段动词               | [函数](functions.md)              |
| 变量、集合、参数与属性             | [变量](variables.md)              |
| 类型名组合、具名类型引用与参数形态 | [类型](types.md)                  |
| 文件、目录、阶段产物与上下文       | [文件与阶段](files-and-stages.md) |
| Source IR 一级字段与 defaults 通道 | [字段语义](source-fields.md)      |
