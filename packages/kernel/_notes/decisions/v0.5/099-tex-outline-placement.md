---
description: 将 TeX 填充字形轮廓与摆放变换分开，使独立 SVG 能跨公式共享几何。
keywords: TeX、LoweredTexPath、Transform、reusePaths、SVG、Canvas
---

# ADR-099：TeX 字形的局部坐标与静态 SVG 复用

- 状态：Accepted
- 关联：[ADR-006：TeX 数学语法兼容](./006-tex-math-syntax-compatibility.md)

把字号、上下标缩放和偏移写入每个控制点后，同一字形的不同实例不再有相同路径。Core 的 `LoweredTexPath` 新增可选的 `transforms?: Array<Transform>`：命令及绘制属性以路径局部坐标表示，经有序分组变换进入公式坐标。缺省或空数组表示单位变换，公式的宽、高、深度仍以绘图单位给出。Core 不保存原始 SVG、字体缓存 ID 或第二份变换后的命令。

Tex 对 MathJax 的纯填充字形保留轮廓加平移、缩放；装饰、可见描边和非轴对齐仿射仍按原几何策略展开，失败诊断不变。SVG 和 Canvas 消费同一组 Scene 图元；缩放因子不能当作绘图坐标舍入。

SVG 字符串导出选项 `RenderToStringOptions.reusePaths?: boolean` 缺省为 false，保留与交互宿主相同的结构。独立文件可开启文档内共享：重复且有净体积收益的匿名填充路径以本图的定义及引用输出。颜色、透明度和位置仍属于实例。CLI 导出 SVG 时开启，无需更改 IR 或命令行。保持排版与几何，不保证与按点舍入的旧 SVG 逐像素一致。
