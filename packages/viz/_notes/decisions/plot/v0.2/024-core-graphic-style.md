---
description: Plot 样式复用 Core 图形原子，补齐描边能力、上下文颜色及透明度简写，并保持字段编码与固定属性分离
keywords: 样式、graphic、描边、opacity、上下文颜色、通道
---

# ADR-024：统一 Core 图形样式消费

- 状态：Accepted
- 决策日期：2026-10-23
- 关联：[020](./020-mark-encoding-properties.md)、[022](./022-label-encoding.md)
- 修订：[068](../settled/scale-mapping.md) 的宿主描边能力范围

## 背景与目标

Core 已提供独立的颜色、填充、描边、透明度、效果和文本布局契约。Plot 重复包装这些值域容易遗漏新字段，并使同一图形样式在不同宿主之间不一致。

## 决策

固定样式复用 Core 的值域和语义片段，Plot 只拥有数据编码、属性覆盖与几何构造语义。Point、Interval、Path 及关系几何共享适用的固定描边、盒模型、排版、变换与特效字段（如 `dashOffset`、`lineCap`、`lineJoin`、`cornerRadius`、`dotted`、`fillRule`、`padding`、`margin`、`minimumSize`、`scale`、`font`、`boundary`、`textAlign`、`lineHeight`、`maxTextWidth`、`shadow`、`blendMode` 及路径 `rotate`）。基础 Mark 的 `dashOffset` 支持有限正负数；Point/Interval 的 `lineCap`、`lineJoin` 与 Core Node 对齐。未设置时继续继承既有默认，不人为物化新的缺省值。

内置视觉 `encodings` 收敛为直接承载数据表达的核心通道：共享 `VisualEncodingSchema` 仅内置 `color`、`fill`、`stroke`、`strokeWidth`、`opacity`（`overall`/`fill`/`stroke`）、`dashPattern`、`zIndex`；`NodeEncodingSchema` 追加节点虚线预设 `dashed` 与 `label`；`PathEncodingSchema` 追加 `label`；`PointMarkEncodingSchema` 追加 `text`、`textColor`、`size`、`shape`、`rotate`。上述固定外观、排版与工艺属性不再作为内置通道保留；如需按数据行映射，通过 `defineNodeChannel` / `definePathChannel` 自定义注册。

固定 fill、stroke 支持 Core PaintValue，即 CSS 颜色、归一化上下文颜色权重或结构化 Paint。文字颜色复用 ContextualColor；数值表示相对最终有效主色的权重，不能当作数据尺度输入。字段颜色仍经 Plot 颜色比例尺解析。

固定 opacity 支持数值或 { overall?, fill?, stroke? }，数值等价于 overall。字段编码同样支持顶层通道简写（等价于 `{ overall }`）或独立因子对象 `{ overall?, fill?, stroke? }`，只覆盖同名因子；未编码因子仍保留固定配置及继承。最终透明度遵循 Core 的因子乘积语义。

样式、布局、变换与装饰按职责组合，不改变 encodings/properties 的外部组织方式，不将所有 Core 字段无约束开放给所有 Mark。无独立语义的样式 schema 别名删除，消费者直接使用权威原子，不保留兼容导出。

Guide 复用适用的 Core 文本、描边与透明度片段（纯线条使用 `GraphicElementOpacitySchema`，形状刻度使用 `GraphicFillSchema` + `GraphicStrokeSchema` + `GraphicOpacitySchema`），不再保留平铺的 `drawOpacity` 或重复的线条样式别名。Table 内容默认样式复用 Core 级联样式字段，保持稀疏配置与 null 清除低优先级默认的语义；边框虚线仍要求正数，不因复用改变值域。

## 行为与接入

JSON、Vanilla、React 表达同一契约。非法固定值在外部 schema 入口失败；字段读取与尺度校验继续由 Plot 通道完成。通道覆盖固定值、默认色分配、几何拓扑与数据实例数量保持原语义。Core 拥有最终绘图与渲染行为，Viz 不建立平行样式模型。
