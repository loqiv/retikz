# Standard 单包题

同题 SVG 交付，以下观察点不发给作答者。对照[公开组件索引](../skills/retikz-standard/manifest.json)，34 个组件分属四组。计算单元按给定顺序各计一次，不按展开后图元数加权。

| 题目                               | 计算单元（分母）                                  | 对应组件                                                                                                | 可见反例                                   |
| ---------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| [几何轮廓](measured-outlines.json) | 顺序八个轮廓（8）                                 | rectangle、circle、ellipse、polygon、star、arc × 2、sector                                              | 弦闭合画成扇形                             |
| [刻度方格](scaled-grid.json)       | 网线含加重、两轴含刻度（3）                       | grid、axes                                                                                              | 粗线从边界而非原点起算                     |
| [两种图例](legend-pair.json)       | 离散项排列、色带刻度定位、两个内容自适应边框（4） | legend × 2、surface × 2                                                                                 | 四个标值等距                               |
| [JSON 集合](json-collections.json) | 数组含下标、映射、矩阵、队列与栈含进出箭头（5）   | array、map、matrix、queue、stack                                                                        | 栈从底部出入                               |
| [两种分支](ordered-branches.json)  | 树排布及亲子边、链分流及汇合（2）                 | tree、chain                                                                                             | 两支各自复制终点                           |
| [记录卡](record-card.json)         | 卡头、正文分区、两组字段对齐、页脚（5）           | block、blockHeader、blockTitle、blockDescription、blockContent、blockSection、blockField、blockFooter   | 值与字段错行                               |
| [实体卡](entity-cards.json)        | 八个实体各自的结构与字段排版（8）                 | packageBlock、moduleBlock、typeBlock、objectBlock、classBlock、instanceBlock、functionBlock、logicBlock | 用字符串拼接整段签名和成员手排，或丢失零值 |

只在计算替代统计中区分等价手绘与组件实现。图例由作者给归一化比例，组件计算像素位置；整体摆放不算内部手排。集合另记直接传 JSON、转换为有序项或逐格绘制。[原综合题](../../tasks/standard/README.md)单列。
