# 综合绘图题：Standard（不参与单包效率对照）

5 题，每题交付一张图。以下对照表供评审使用，不发给作答者。观察对象不是必选实现，等价手绘按相同的可见结果验收。

| 家族         | 题目                                            | 主要绘制难点                                             | 可接受的等价做法                                     | 能出图但不通过的反例                           |
| ------------ | ----------------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------- |
| Shape        | [型刀校准板](cutting-gauge.json)                | 按同一标尺构造七种刀样，区分弧、弓形与环形扇片           | 手算弧端点，用直弦闭合弓形                           | 把弓形两端连到圆心                             |
| Presentation | [场地复测](survey-traverse.json)                | 对齐偏心原点、主次网格、改线与两种图例                   | 用同一标尺换算网格和点位，另按高程着色               | 把色带上的 0、2、7.5、10 等距排列              |
| Collection   | [同一棵树，第五个访问谁？](tree-traversal.json) | 将同一输入分成两路，核对访问记录、待处理状态与最终名次   | 手排分格和方向箭头，队首 E、栈顶 G 与两行第 5 名一致 | 访问记录正确，却把 H 放在栈顶，表里仍写 G 第五 |
| Block        | [馆藏标本卡](specimen-labels.json)              | 对齐异长字段，分开采集注记、保存说明和署名，裁切圆角插图 | 用普通文字与分区描边排卡，独立裁切岩样               | 将复核人混入采集区，或条带越过圆角             |
| Block        | [缓存定义与快照](cache-snapshot.json)           | 从公开入口追到实例，区分声明、实值与缺省规则             | 用带图例的符号表示成员权限，用引线标出实际命中规则   | 把缺省 ttl 写成 0，或将 created 画成实例属性   |

## 能力观察点

- **Shape**：底板与刀样对应 Rectangle、Circle、Ellipse、Polygon、Star、Arc、Sector。
- **Presentation**：Grid 与 Axes 共用坐标基准；Legend 分别解释类别与连续量，Surface 承托图例面板。
- **Collection**：Tree 与 Map 表示同一份父子关系；Chain 表示分流和汇合。Array 记录已访问顺序，Queue 和 Stack 表示暂停时的待处理项，Matrix 按节点而非访问顺序对照名次。
- **Block**：标本卡观察 Block、BlockHeader、BlockTitle、BlockDescription、BlockContent、BlockSection、BlockField、BlockFooter。缓存题沿 PackageBlock、ModuleBlock 追到 FunctionBlock 和 LogicBlock，再对照 TypeBlock 与 ObjectBlock、ClassBlock 与 InstanceBlock。

是否采用组件看最终源 IR。仅查询 Schema、加载依赖或由其他组件内部展开，不计为作答者直接采用。
