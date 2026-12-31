# Plot TODO

- TODO-视口范围裁切与缩放: 支持静态固定可见范围（小于或大于数据范围）与交互缩放/平移，以 `Scale.domain` 为唯一范围真源，复用 Core `Scope.clip` 由 `CoordinateFrame` 产出 `plotArea` 裁切（仅裁 Mark 层并评估单 Mark 豁免），并评估可选坐标反投影（`invert`）、离散比例尺窗口与大数据量保斜率预裁剪；一并统一评估坐标轴基线范围/截断（原 `axis.line.extent` 与 `AxisLineExtentTarget` 已先移除，后续按范围真源与截断语义统一设计）。
- TODO-笛卡尔固定纵横比: 评估在 `Cartesian2D` 上支持数据单位级固定纵横比（`aspectRatio`，如 1:1 等比例数学图、正方形热力图与分面一致性），明确按绘图区收缩或按数据域扩展的布局解算策略。
- TODO-极坐标非整圆包络布局: 评估 `Polar2D` / `Polar1D` 在非 360° 扇形角度区间（如半圆仪表盘、四分之一扇形）下按实际扫角与 `innerRadius` 包络自动计算圆心与最大可用外半径，并评估是否需要显式 `outerRadius` / `center` 覆盖。
- TODO-Placement 扩展与 Label Placement: 在既有 Mark Placement 管线之上补齐内置 `screen-space` 排布算法（蜂群 `beeswarm`、碰撞避让与像素偏移），并实现视图级跨 Mark 的 Label Placement（以已排布 Mark 几何为障碍物执行文本标签防重叠、候选方位切换、遮挡隐藏与引导线，不改动数据、统计变换与轴域，与轴刻度抽稀保持分离）。
- TODO-网格投影范围与目标选择器: 审查 `AxisGridApplyTo`（`local` / `all` / `none` / `selected`）、`grid.select`（`ViewTargetSelectorSchema`）与 `view.policy.grid` 的默认策略及多视图/分面/轨道投放语义，决定精简收敛还是补齐完整设计、文档示例与边界契约。
- TODO-默认分类调色板对齐Kernel主题: 较后版本协作 Kernel 主题系统，将 Plot 默认分类调色板（当前为 d3-scale-chromatic schemeCategory10）与 Kernel 主题体系一起调整统一。
- TODO-统一图元自动留白协议: 将 Point 专属的 `PointAutoPaddingKind` / `autoPadding` 泛化为跨 Mark（含 `interval` / `path` / `link` 及自定义 `mark.lower`）统一的自动留白契约，评估基于非对称局部 extent 或 Core 节点/路径/Scope 包络测量支持文本、标签、描边与复合图元的自动留白，保持与 `compile -> lower` 分层及 `Scale.domainPadding` 的边界一致，并同步更新 Chart 与文档
