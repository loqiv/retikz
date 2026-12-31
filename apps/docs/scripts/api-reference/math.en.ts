/** @retikz/math 中文 JSDoc 的审阅后英文投影 */
const translations: Readonly<Record<string, string>> = {
  '将数值钳制到有序闭区间 `[min, max]` 内': 'Clamps a number into the ordered closed interval `[min, max]`',
  '调用方须保证 `min <= max`；任一输入为 `NaN` 时返回 `NaN`':
    'Callers must ensure `min <= max`; returns `NaN` when any input is `NaN`',
  待钳制的数值: 'Number to clamp',
  '区间下界（须满足 `min <= max`）': 'Lower bound (must satisfy `min <= max`)',
  区间上界: 'Upper bound',
  '落入 `[min, max]` 内的数值；任一输入为 `NaN` 时返回 `NaN`':
    'Number clamped into `[min, max]`, or `NaN` if any input is `NaN`',
  '一段曲线的只读累计长度模型，独立于查询位置':
    'Read-only cumulative length model for a curve, independent of query position',
  '原始曲线，不得在模型生命周期内修改': 'Original curve, which must not be modified during the model lifetime',
  自适应区间边界的参数: 'Parameters at adaptive interval boundaries',
  对应参数边界的累计长度: 'Cumulative lengths at the parameter boundaries',
  全曲线长度: 'Total curve length',
  局部距离查询的绝对容差: 'Absolute tolerance for local distance queries',
  曲线长度准备与无状态位置查询: 'Curve length preparation and stateless position queries',
  '准备可反复查询的曲线长度模型；非有限或细分预算耗尽时返回 null':
    'Prepare a reusable curve length model; return null for non-finite results or an exhausted subdivision budget',
  '复用单调度量表，计算曲线参数对应的前缀长度':
    'Reuse the monotone metric table to compute prefix length at a curve parameter',
  '先二分累计表，再在命中区间内反解距离，不重新测量整条曲线':
    'Binary-search the cumulative table, then invert distance within the matching interval without remeasuring the curve',
  '空数组返回空数组；单顶点产生自连接线段，双顶点产生方向相反的两段\n  保留输入绕向与重复顶点，线段端点复用输入坐标，不修改或复制坐标':
    'An empty array returns an empty array; one vertex creates a self-loop, and two vertices create opposite segments. Input winding and repeated vertices are preserved. Segment endpoints reuse the input coordinates without modifying or copying them',
  '按顶点顺序构造闭合有向线段环，末段连接最后一个顶点与首个顶点':
    'Build a closed ring of directed segments in vertex order, joining the final vertex to the first',
  '曲线在给定向量上的标量投影范围，包含内部极值':
    'Scalar projection range of a curve along a vector, including interior extrema',
  '曲线沿给定向量的精确投影极值；向量无需单位化，复杂度 O(1)':
    'Exact curve projection extrema along a vector; the vector need not be normalized. Complexity: O(1)',

  返回椭圆中心的新坐标元组: 'Returns the ellipse center as a new coordinate tuple',
  待包围矩形盒的半宽与半高: 'Half-width and half-height of the box to enclose',
  "半轴策略；默认 'proportional'": "Semiaxis strategy; defaults to 'proportional'",
  '包住矩形盒的椭圆半轴，新建对象': 'A new object containing the semiaxes of the enclosing ellipse',
  '返回 origin + direction × length 对应的新坐标': 'Returns new coordinates at origin + direction × length',
  '不自动单位化 direction；只有 direction 为单位向量时，实际位移长度才等于 length 的绝对值':
    'Does not normalize direction; the displacement magnitude equals the absolute value of length only for a unit direction vector',
  '返回 origin - direction × length 对应的新坐标': 'Returns new coordinates at origin - direction × length',
  用于距离反解的曲线段: 'Curve segment used to invert the distance',
  '沿曲线的距离，会限制到 0 至完整曲线长度': 'Distance along the curve, clamped from zero to the full curve length',
  '反解配置；默认 {}，采用字段各自的默认值': 'Inversion options; defaults to {}, using each field default',
  '0..1 范围内的曲线参数；完整长度非有限或不大于 DEFAULT_EPSILON 时返回 0':
    'Curve parameter in 0..1; returns 0 when the full length is non-finite or no greater than DEFAULT_EPSILON',
  两条直线各自的两个定义点: 'Two defining points for each infinite line',
  两条线段各自的端点: 'Endpoints of the two line segments',
  '直线原点、方向与圆心、半径': 'Line origin and direction, and circle center and radius',
  两个圆各自的圆心和半径: 'Center and radius of each circle',
  '二维向量运算；不修改输入，单位化退化时可返回传入的 fallback 引用':
    'Vector operations without input mutation; degenerate normalization may return the supplied fallback reference',
  '点的位置关系运算；不修改输入，移动距离为零或两点重合时可返回原点引用':
    'Point operations without input mutation; zero movement or coincident points may return the original point reference',
  'fallback 默认 [1, 0]，epsilon 默认 DEFAULT_EPSILON；长度小于 epsilon 时返回 fallback 原引用':
    'fallback defaults to [1, 0] and epsilon to DEFAULT_EPSILON; returns the original fallback reference when length is less than epsilon',
  'epsilon 默认 0；长度非有限或小于等于 epsilon 时返回 null':
    'epsilon defaults to 0; returns null for non-finite lengths or lengths less than or equal to epsilon',
  '覆盖输入点集的最小圆；空集返回 null。epsilon 默认 DEFAULT_EPSILON，用于判断点是否落在圆内':
    'Smallest circle enclosing the input points; returns null for empty input. epsilon defaults to DEFAULT_EPSILON for point containment checks',
  '覆盖输入点集的最小圆；空集返回 null': 'Smallest circle enclosing the input points; returns null for empty input',
  'line 与圆弧使用解析长度；Bezier 与椭圆弧按 `sampleCount` 采样':
    'Lines and circular arcs use analytic lengths; Bézier curves and elliptical arcs use `sampleCount` samples',
  '输入不足 2 个 knot 时返回空数组；每段终点严格命中下一个 knot':
    'Returns an empty array for fewer than two knots; each segment ends exactly at the next knot',
  '使用与 `approximateLength` 相同的离散长度模型；传入 `totalLength` 时必须与相同 sample count 对应。当中点的近似长度与目标距离相差不超过默认几何容差时提前返回':
    'Uses the same discrete length model as `approximateLength`; supplied `totalLength` must use the same sample count. Returns early when the midpoint length is within the default geometry tolerance of the target distance',
  '参数会 clamp 到 `[0, 1]`；零导数回退为确定的 `[1, 0]` 切线':
    'Clamps the parameter to `[0, 1]`; a zero derivative uses the deterministic tangent `[1, 0]`',
  '参数先 clamp 并升序排列；Bezier 使用 De Casteljau，圆弧和椭圆弧保留有向角扫描':
    'Clamps and sorts parameters in ascending order; uses De Casteljau for Bézier curves and preserves directed sweeps for arcs',
  '退化椭圆返回中心，避免零半轴除法':
    'Returns the center for a degenerate ellipse, avoiding division by zero half-axes',
  '`proportional` 保持内部盒宽高比例，`equal` 使用等轴圆包住内部盒':
    '`proportional` preserves the inner box aspect ratio; `equal` encloses the box in a circle',
  '边界点结果未定义，调用方需按自身语义处理':
    'Boundary-point results are unspecified; callers must choose their own boundary policy',
  '三点共线（面积≈0）返回 null': 'Returns null when the three points are collinear (approximately zero area)',
  '三点共线或退化时返回 null': 'Returns null for collinear or degenerate points',
  待计算的二维点集: 'Two-dimensional point set to evaluate',
  待判定的动态值: 'Dynamic value to test',
  待计算的二维仿射矩阵: 'Two-dimensional affine matrix to evaluate',
  轴对齐的最小与最大坐标: 'Axis-aligned minimum and maximum coordinates',
  矩形位置及宽高: 'Rectangle position and dimensions',
  '几何输入参数，字段含义见对应类型': 'Geometry input parameters; see the corresponding type for field semantics',
  形状中心与可选旋转弧度: 'Shape center and optional rotation in radians',
  '点集外接范围；空集返回 undefined': 'Bounds of the point set, or undefined for empty input',
  '待合并的范围，忽略 undefined': 'Bounds to merge, skipping undefined',
  '新建的合并范围；没有有效范围时返回 undefined': 'New merged bounds, or undefined when no defined bounds are provided',
  '依次返回左上、右上、左下、右下角点':
    'Returns top-left, top-right, bottom-left, and bottom-right corners in that order',
  '各边外扩距离；负值表示内缩': 'Expansion for each side; negative values shrink the bounds',
  '插值参数；不限制在 0..1，区间外执行外插': 'Interpolation parameter; values outside 0..1 extrapolate',
  以形状中心为原点的本地坐标: 'Local coordinates relative to the shape center',
  待转换的世界坐标: 'World coordinates to transform',
  后应用的外层矩阵: 'Outer matrix applied second',
  先应用的内层矩阵: 'Inner matrix applied first',
  待映射的二维点: 'Two-dimensional point to transform',

  '点集的最小外接圆（Welzl 迭代式）': 'Smallest enclosing circle of a point set (iterative Welzl algorithm)',
  '用确定的等参数 polyline 近似曲线长度': 'Approximates curve length with a deterministic, uniformly sampled polyline',
  'centripetal Catmull-Rom（α=0.5）穿过 knots → 三次贝塞尔段链':
    'Converts centripetal Catmull-Rom (α=0.5) through knots into cubic Bézier segments',
  将沿曲线的距离反解为参数位置: 'Converts distance along a curve to its parameter',
  在曲线参数位置采样点和行进方向切线: 'Samples a point and forward tangent at a curve parameter',
  取曲线参数区间的保形子段: 'Extracts a shape-preserving segment over a parameter interval',
  从中心向目标方向的射线与椭圆的交点: 'Intersects an ellipse with a ray from its center toward a target',
  包住内部盒的椭圆外接半轴: 'Computes ellipse half-axes enclosing an inner box',
  '判断点是否在椭圆内，含边界': 'Tests whether a point is inside an ellipse, including its boundary',
  矩形盒的内接椭圆: 'Ellipse inscribed in a rectangular box',
  '圆 ∩ 圆，返回 0/1/2 交点（重合 / 内含 / 相离返回空）；外 / 内切（discriminant≈0）返回 2 个重合点，调用方自判':
    'Intersects circles; returns no points for coincident, contained, or disjoint circles, and two coincident points for tangency; callers handle duplicates',
  '直线（origin + direction，direction 不必单位化）∩ 圆，返回 0/1/2 交点；切线返回 2 个重合点，调用方自判':
    'Intersects a line with a circle without requiring a unit direction; tangency returns two coincident points for callers to deduplicate',
  '两条无限直线（各由两点定）的交点；平行 / 共线返回 null':
    'Intersects two infinite lines defined by point pairs; returns null for parallel or collinear lines',
  '线段 ∩ 线段：真交叉返回交点；平行 / 共线（含重叠）/ 不相交返回 null':
    'Intersects line segments; returns null for parallel, collinear (including overlapping), or disjoint segments',
  '从 origin 逆 direction 后退指定长度': 'Moves from origin opposite direction by the given scalar',
  '从 origin 沿 direction 前进指定长度': 'Moves from origin along direction by the given scalar',
  两点欧氏距离: 'Euclidean distance between two points',
  '精确相等比较，不使用容差': 'Exact equality comparison without tolerance',
  '将 sourcePoint 朝 targetPoint 移动指定距离': 'Moves sourcePoint toward targetPoint by the given distance',
  '点是否在简单多边形内（ray-casting 奇偶规则；顶点按序，不要求凹凸 / 绕向）':
    'Tests containment in a simple polygon using ray-casting parity; accepts ordered vertices of either winding and concavity',
  '外接圆（过三顶点的圆）': 'Circumcircle through all three vertices',
  '内切圆（与三边相切的圆）': 'Incircle tangent to all three sides',
  '向量加法：`a + b`': 'Vector addition: `a + b`',
  二维叉积标量: 'Scalar two-dimensional cross product',
  点积: 'Dot product',
  '角度（度）转单位向量': 'Converts an angle in degrees to a unit vector',
  向量长度: 'Vector length',
  '左手法向量 `[-y, x]`；不改变输入长度': 'Left normal `[-y, x]`, preserving the input length',
  '单位化向量；零长度时返回 fallback': 'Normalizes a vector; returns fallback for zero length',
  '单位化向量；零长度或非有限长度时返回 null': 'Normalizes a vector; returns null for zero or non-finite length',
  '标量乘法：`a * k`': 'Scalar multiplication: `a * k`',
  '向量减法：`a - b`': 'Vector subtraction: `a - b`',
  矩形盒高度: 'Height of the rectangular bounds',
  矩形盒宽度: 'Width of the rectangular bounds',
  '二分反解的最大迭代次数。向下取整后至少为 1，非安全整数使用默认值':
    'Maximum bisection iterations for inverse evaluation. The count is rounded down and clamped to at least 1. If the rounded value is outside the safe integer range or nonfinite, the default applies.',
  '已按相同 `sampleCount` 计算好的完整曲线长度；省略时即时计算':
    'Full curve length computed with the same `sampleCount`. Calculated on demand when omitted.',
  '沿本地 +x 的半轴长度': 'Semi-axis length along local +x',
  '沿本地 +y 的半轴长度': 'Semi-axis length along local +y',
  '射线方向，不要求单位化': 'Ray direction; normalization is not required',
  射线起点: 'Ray origin',
  正向参数容差: 'Tolerance for the forward parameter',
  圆心: 'Circle center',
  半径: 'Radius',
  '结束角度，单位为度': 'End angle in degrees',
  '起始角度，单位为度': 'Start angle in degrees',
  '待判定角度，单位为度': 'Angle to test in degrees',
  '角度容差，单位为度': 'Angle tolerance in degrees',
  '最大 x 坐标': 'Maximum x coordinate',
  '最大 y 坐标': 'Maximum y coordinate',
  '最小 x 坐标': 'Minimum x coordinate',
  '最小 y 坐标': 'Minimum y coordinate',
  'x 方向半宽': 'Half-width on the x axis',
  'y 方向半高': 'Half-height on the y axis',
  向下外扩距离: 'Downward expansion distance',
  向左外扩距离: 'Leftward expansion distance',
  向右外扩距离: 'Rightward expansion distance',
  向上外扩距离: 'Upward expansion distance',
  矩形高度: 'Rectangle height',
  矩形宽度: 'Rectangle width',
  '左上角 x 坐标': 'Top-left x coordinate',
  '左上角 y 坐标': 'Top-left y coordinate',
  '绕中心旋转弧度（可选，0 / 缺省 = 不旋转）':
    'Optional radians of rotation about the center; 0 or omitted means no rotation',
  中心横坐标: 'Center x coordinate',
  中心纵坐标: 'Center y coordinate',
  第一个圆心: 'First circle center',
  第二个圆心: 'Second circle center',
  第一个圆半径: 'First circle radius',
  第二个圆半径: 'Second circle radius',
  '是否逆时针扫描；省略时由起止角方向决定':
    'Whether to sweep counterclockwise; when omitted, the start and end angles determine the direction',
  '结束参数角，单位为度': 'End parameter angle in degrees',
  曲线种类: 'Curve kind',
  '起始参数角，单位为度': 'Start parameter angle in degrees',
  第一个控制点: 'First control point',
  第二个控制点: 'Second control point',
  起点: 'Start point',
  终点: 'End point',
  '贝塞尔曲线与椭圆弧的等参数折线采样数。向下取整后至少为 1，非安全整数使用默认值，每次折线测量至少分 4 段':
    'Uniform parameter samples for Bézier curves and elliptical arcs. The count is rounded down and clamped to at least 1. If the rounded value is outside the safe integer range or nonfinite, the default applies. Each polyline measurement uses at least 4 segments.',
  参数位置对应的点: 'Point at the parameter position',
  '沿曲线前进方向的单位切线；零导数回退为 `[1, 0]`':
    'Unit tangent in the direction of travel; falls back to `[1, 0]` for a zero derivative',
  '参数角，单位为度': 'Parameter angle in degrees',
  椭圆中心: 'Ellipse center',
  'x 方向半轴': 'Half-axis on the x axis',
  'y 方向半轴': 'Half-axis on the y axis',
  '本地 x 半轴': 'Local x half-axis',
  '本地 y 半轴': 'Local y half-axis',
  '本地椭圆相对世界坐标的旋转角，单位为度': 'Rotation of the local ellipse relative to world coordinates in degrees',
  '直线方向，不要求单位化': 'Line direction; normalization is not required',
  直线起点: 'Line origin',
  圆半径: 'Circle radius',
  第一条直线上的第一个点: 'First point on the first line',
  第一条直线上的第二个点: 'Second point on the first line',
  第二条直线上的第一个点: 'First point on the second line',
  第二条直线上的第二个点: 'Second point on the second line',
  控制点: 'Control point',
  'SVG / Canvas 同序的二维仿射矩阵 `[a,b,c,d,e,f]`':
    'Two-dimensional affine matrix `[a,b,c,d,e,f]` in SVG / Canvas order',
  圆弧外接候选点参数: 'Parameters for arc bounds candidates',
  圆弧角度区间判定参数: 'Parameters for testing an arc angle range',
  轴对齐外接范围: 'Axis-aligned bounds',
  轴对齐外接范围半轴: 'Half-axes of axis-aligned bounds',
  轴对齐外接范围外扩量: 'Expansion amounts for axis-aligned bounds',
  '左上角 + 尺寸表示的轴对齐外接矩形': 'Axis-aligned bounds rectangle expressed by top-left corner and size',
  以中心描述的矩形盒: 'Rectangle box described from its center',
  '任何"中心 + 可选旋转"形状的几何契约（rect / circle / ellipse / diamond 共用）':
    'Geometry contract shared by shapes with a center and optional rotation (rect, circle, ellipse, and diamond)',
  '圆：圆心 + 半径': 'Circle: center and radius',
  两圆求交参数: 'Parameters for intersecting two circles',
  圆弧曲线段: 'Circular arc curve segment',
  三次贝塞尔曲线段: 'Cubic Bézier curve segment',
  '一段三次贝塞尔：两控制点 + 终点（起点为上一段终点 / 首段为第一个 knot）':
    'One cubic Bézier segment: two control points and an endpoint (the start is the prior segment endpoint or the first knot)',
  曲线长度近似配置: 'Curve-length approximation configuration',
  曲线距离到参数反解的配置: 'Configuration for inverting curve distance to a parameter',
  '可参数化、可切片的零依赖曲线段': 'Zero-dependency curve segment that can be parameterized and sliced',
  曲线参数采样结果: 'Curve parameter sampling result',
  '椭圆：中心 + 半轴 + 可选旋转': 'Ellipse: center, half-axes, and optional rotation',
  椭圆弧参数点参数: 'Parameters for a point on an elliptical arc',
  椭圆弧外接候选点参数: 'Parameters for elliptical-arc bounds candidates',
  椭圆弧曲线段: 'Elliptical arc curve segment',
  椭圆外接内部盒的半轴策略: 'Half-axis strategy for the ellipse inner bounds box',
  直线与圆求交参数: 'Parameters for intersecting a line and a circle',
  直线曲线段: 'Line curve segment',
  两条无限直线求交参数: 'Parameters for intersecting two infinite lines',
  '笛卡尔坐标点，格式为 `[x, y]`': 'Cartesian point in `[x, y]` form',
  二次贝塞尔曲线段: 'Quadratic Bézier curve segment',
  射线与圆弧求交参数: 'Parameters for intersecting a ray and an arc',
  '二维向量，格式为 `[x, y]`': 'Two-dimensional vector in `[x, y]` form',
  运行时不可变的二维仿射单位矩阵: 'Runtime-immutable two-dimensional affine identity matrix',
  圆相关几何算法: 'Circle-related geometry algorithms',
  可参数化曲线的纯几何运算: 'Pure geometric operations for parameterized curves',
  几何工具默认容差: 'Default tolerance for geometry utilities',
  '基于中心、本地半轴和可选旋转的椭圆运算':
    'Ellipse operations based on a center, local half-axes, and optional rotation',
  '求交原语集（line / circle / segment），统一返回点（`Position | null` / `Array<Position>`）':
    'Intersection primitives for lines, circles, and segments, consistently returning points (`Position | null` / `Array<Position>`)',
  'ray∩arc 的返回值是沿射线的标量参数 `Array<number>`，因此由 `./arc-intersection` 单独导出':
    'ray∩arc returns scalar parameters along the ray as `Array<number>`, so it is exported separately from `./arc-intersection`.',
  '点的位置关系运算；所有方法都返回新 tuple，不修改输入':
    'Point positional operations. Every method returns a new tuple and does not mutate its input.',
  简单多边形运算: 'Simple polygon operations',
  三角形外接圆与内切圆构造: 'Triangle circumcircle and incircle construction',
  '二维向量运算；所有方法都返回新 tuple，不修改输入':
    'Two-dimensional vector operations. Every method returns a new tuple and does not mutate its input.',
  '按 SVG / Canvas 六元组公式把二维点映射到新坐标':
    'Maps a two-dimensional point to new coordinates with the SVG / Canvas six-value formula',
  点集的轴对齐外接范围: 'Axis-aligned bounds of a point set',
  '输入为空时返回 undefined；调用方按自身语义决定兜底、报错或忽略':
    'Returns undefined for empty input; callers decide whether to fall back, report an error, or ignore it.',
  '将 min/max bounds 转成左上角 + 尺寸矩形': 'Converts min/max bounds to a top-left-plus-size rectangle',
  '弧的 bbox 极值候选：起点、终点，加 [startAngle,endAngle] 内所有 90°·k 方向的圆周点':
    'Arc bounds extrema candidates: the start and end points plus points at every 90°·k direction inside `[startAngle, endAngle]`',
  '不去重；端角恰在 90°·k 上时由调用方处理':
    'Does not deduplicate candidates; callers handle endpoint angles that fall exactly on 90°·k.',
  '椭圆弧 bbox 极值候选：起点、终点，加 [start,end] 区间内所有 90°·k 参数角处的椭圆周点':
    'Elliptical-arc bounds extrema candidates: endpoints plus ellipse points at every 90°·k parameter angle inside `[start, end]`',
  '只处理轴对齐椭圆弧，候选点不去重': 'Handles only axis-aligned elliptical arcs and does not deduplicate candidates.',
  '角度 a（度）是否落在弧的角度区间 [startAngle, endAngle] 内（含端点，带容差）':
    'Whether angle `a` in degrees falls within the arc angle range `[startAngle, endAngle]`, including endpoints with tolerance',
  'start 到 end 为正时按屏幕顺时针扫描，为负时按逆时针扫描':
    'A positive start-to-end range sweeps clockwise on screen; a negative range sweeps counterclockwise.',
  '判断 bounds rect 四个字段是否都是 finite number':
    'Checks whether all four bounds-rectangle fields are finite numbers',
  判断二维仿射矩阵是否由有限数值组成且具有非零行列式:
    'Checks whether a two-dimensional affine matrix has finite values and a non-zero determinant',
  '判断 bounds rect 是否 finite 且宽高严格大于 0':
    'Checks whether a bounds rectangle is finite and has strictly positive width and height',
  '圆心、半径、角度（度，与 polar.toPosition 同约定）→ 圆周上对应点':
    'Maps a circle center, radius, and angle in degrees to the corresponding point on the circumference',
  '椭圆弧参数点：中心 + 半轴 rx/ry + 参数角（度）→ 椭圆周上点':
    'Maps an elliptical-arc center, half-axes `rx` / `ry`, and parameter angle in degrees to a point on the ellipse',
  '与 pointAtArcAngle 同角度约定；θ 是参数角，不一定等于真实极角':
    'Uses the same angle convention as `pointAtArcAngle`; θ is a parameter angle and not necessarily the true polar angle.',
  '本地坐标（以中心为原点）→ 世界坐标': 'Maps local coordinates with the center as origin to world coordinates',
  'rotate=0 / 缺省时退化为平移，否则绕中心旋转后再平移':
    'With `rotate = 0` or omitted, reduces to translation; otherwise rotates about the center before translating.',
  '世界坐标 → 本地坐标（`localToWorld` 逆变换）':
    'Maps world coordinates to local coordinates, the inverse of `localToWorld`',
  返回以形状中心和旋转为基准的本地坐标: 'Returns local coordinates relative to the shape center and rotation.',
  '复杂度：时间 O(n log n)，空间 O(n)，n 为输入点数': 'Complexity: O(n log n) time and O(n) space for n input points',
  轴对齐外接范围中心: 'Center of axis-aligned bounds',
  轴对齐外接范围的四个角点: 'Four corner points of axis-aligned bounds',
  "凸包（Andrew's monotone chain）": "Convex hull (Andrew's monotone chain)",
  '返回 CCW 顺序顶点、不含共线中间点；点数 < 3 时返回按 (x,y) 排序去重后的点。\n  全部点共线时退化为两端点':
    'Returns vertices in CCW order without intermediate collinear points. For fewer than three points, returns deduplicated points sorted by (x, y). All-collinear input degenerates to its two endpoints.',
  按四边外扩轴对齐外接范围: 'Expands axis-aligned bounds on all four sides',
  '返回仿射相似变换的统一缩放因子，不符合相似变换时返回 undefined':
    'Returns the uniform scale factor of an affine similarity transform, or undefined when it is not a similarity transform',
  '射线（origin + s·direction）∩ 圆弧（center, radius, [startAngle, endAngle]）':
    'Intersection of a ray (`origin + s·direction`) and an arc (`center`, `radius`, `[startAngle, endAngle]`)',
  '返回沿射线的正向参数 s，按升序排列；零方向或无有效交点时返回空数组':
    'Returns forward ray parameters `s` in ascending order; returns an empty array for a zero direction or no valid intersections.',
  '有限数值守卫，会排除 Infinity 和 NaN': 'Finite-number guard that excludes Infinity and NaN',
  有限二维点守卫: 'Finite two-dimensional point guard',
  '无限数值守卫，仅接受正负 Infinity': 'Infinite-number guard that accepts only positive or negative Infinity',
  '线性插值：a + (b - a) * t': 'Linear interpolation: `a + (b - a) * t`',
  '合并任意数量的外接矩形，返回覆盖全部矩形的最小轴对齐矩形':
    'Merges any number of bounding rectangles and returns the smallest axis-aligned rectangle covering them all',
  '待合并的外接矩形，忽略 `undefined`': 'Bounding rectangles to merge, ignoring `undefined`',
  '新建的合并矩形；没有有效矩形时返回 `undefined`':
    'Newly created merged rectangle, or `undefined` when no valid rectangle is provided',
  合并任意数量的轴对齐外接范围: 'Merges any number of axis-aligned bounds',
  复合二维仿射矩阵: 'Composes two-dimensional affine matrices',
  '返回 `outer × inner`，即对点先应用 `inner`，再应用 `outer`':
    'Returns `outer × inner`: apply `inner` to a point first, then `outer`.',
  '将左上角 + 尺寸矩形转成 min/max bounds': 'Converts a top-left-plus-size rectangle to min/max bounds',
  '角度区间（单位：度），用于描述沿屏幕坐标系的有向扫描范围':
    'An angle range in degrees describing a directed sweep in screen coordinates',
  '规范化后的终止角（度），落在起始角之后最多一整圈':
    'Normalized end angle in degrees, at most one full turn after the start',
  '起止角中分角（度）': 'Midpoint angle in degrees',
  '规范化后的起始角（度）': 'Normalized start angle in degrees',
  '圆弧段：圆心、半径、起末角（度）与扫描方向':
    'A circular arc defined by its center, radius, endpoint angles in degrees, and sweep direction',
  '圆心 [x, y]': 'Center [x, y]',
  '是否逆时针扫描；缺省 / false = CW（角度递增 / 屏幕顺时针）':
    'Whether to sweep counterclockwise; omitted or false means increasing angles, clockwise on screen',
  '终止角度（度）': 'End angle in degrees',
  鉴别字面量: 'Discriminator literal',
  '半径（user units）': 'Radius in user units',
  '起始角度（度，0=+x、90=+y 视觉下）': 'Start angle in degrees; 0 points along +x and 90 along screen-down +y',
  '中立轮廓命令，描述移动、直线、圆弧与闭合': 'Neutral contour commands describing moves, lines, arcs, and closure',
  '选择移动、直线、圆弧或闭合操作': 'Selects a move, line, arc, or close operation',
  移动或直线操作的目标坐标: 'Destination coordinate for a move or line',
  圆弧中心坐标: 'Arc center',
  '是否逆时针扫描；缺省 / false = CW': 'Whether to sweep counterclockwise; omitted or false means clockwise',
  '圆弧终止角，单位为度': 'Arc end angle in degrees',
  '圆弧半径，使用绘图坐标单位': 'Arc radius in coordinate units',
  '圆弧起始角，单位为度；0 指向水平正向': 'Arc start angle in degrees; 0 points right',
  '轮廓段：组成开放或闭合轮廓的直线或圆弧': 'A line or arc segment in an open or closed contour',
  '起点 [x, y]': 'Start point [x, y]',
  '终点 [x, y]': 'End point [x, y]',
  '一个接缝处 fillet 的解算结果': 'The fillet solution at one seam',
  'tangentInPoint = 前段被裁短到此点（前段新终点）；tangentOutPoint = 后段从此点起（后段新起点）；\n  圆心、半径与起末角描述连接两切点的圆弧。clampedToZero=true 表示该角夹紧后 r→0，不倒角（保持尖角）':
    'The incoming segment ends at tangentInPoint and the outgoing segment starts at tangentOutPoint. The center, radius, and endpoint angles describe the connecting arc. clampedToZero means the radius was clamped to zero and the corner remains sharp.',
  'fillet 圆心': 'Fillet center',
  '夹紧后 r→0，本角不倒（emit 走原尖角）': 'Whether the radius was clamped to zero, preserving the sharp corner',
  'fillet 弧是否逆时针': 'Whether the fillet arc sweeps counterclockwise',
  'fillet 弧终止角（度，从 center 看 tangentOutPoint）':
    'Fillet end angle in degrees, from the center toward tangentOutPoint',
  'fillet 半径': 'Fillet radius',
  'fillet 弧起始角（度，从 center 看 tangentInPoint）':
    'Fillet start angle in degrees, from the center toward tangentInPoint',
  '前段切点（前段新终点）': 'Incoming tangent point and new incoming-segment endpoint',
  '后段切点（后段新起点）': 'Outgoing tangent point and new outgoing-segment start point',
  '直线段：从 from 到 to 的有向线段': 'A directed line segment from from to to',
  '角度（degree）转弧度（radian）的乘数': 'Multiplier converting degrees to radians',
  '弧度（radian）转角度（degree）的乘数': 'Multiplier converting radians to degrees',
  '调整 endAngle，使 start -> end 沿指定方向扫描且跨度不超过一整圈':
    'Aligns the end angle to sweep from start in the requested direction by at most one full turn',
  将轮廓与已求解的圆角组装为中立路径命令: 'Builds neutral contour commands from segments and previously solved fillets',
  'fillets 为空时保留原轮廓；非空时必须与同一段序列及 closed 配对，逐段裁剪并插入相切圆弧。\n  夹紧到零的接缝保持尖角；closed 为 false 时不添加闭合命令':
    'An empty fillet list preserves the original contour. A nonempty list must match the same segment sequence and closed flag; segments are trimmed and tangent arcs inserted. Zero-radius seams remain sharp. No closing command is emitted when closed is false.',
  '从 rayOrigin 朝 toward 射线 ∩ fillet 后轮廓全部段，返回最近正向交点':
    'Intersects the ray from rayOrigin toward toward with the filleted contour, returning the nearest forward hit',
  'rayOrigin 显式传（不假设中心）；toward 是射线指向的目标点（方向 = toward − rayOrigin）。\n  遍历 fillet 后的有效段（缩短 line / 裁剪 arc / fillet arc），对每段求 ray∩段、取最小正参数命中点。\n  fillets 为空时查询原轮廓；非空时复用与同一段序列配对的圆角结果。无命中返回 undefined':
    'The explicit ray origin need not be the contour center; direction is toward minus rayOrigin. Tests trimmed lines, original arcs, and fillet arcs, selecting the smallest positive ray parameter. An empty fillet list queries the original contour; a nonempty list must match the segments. Returns undefined when no hit exists.',
  '规范化起止角：保证 start <= end <= start + 360，并给出中分角':
    'Normalizes endpoint angles so start <= end <= start + 360 and returns the midpoint angle',
  '角度沿屏幕系（角度递增 = 顺时针）从 start 扫到 end；end < start 视为跨过 360 度':
    'Sweeps from start to end with increasing angles, clockwise in screen coordinates; an end below start wraps across 360 degrees.',
  '把角度规范化到 [0, 360) 区间': 'Normalizes an angle to [0, 360)',
  '把角度规范化为最近表示，范围为 [-180, 180]':
    'Normalizes an angle to its nearest signed representation in [-180, 180]',
  '矩形 outline：两对角 → 顺时针 path 算子序列':
    'Builds clockwise rectangle contour commands from two opposite corners',
  'from/to 任意顺序，归一化 (x0,y0)=min、(x1,y1)=max。直角 = 3 line + close（起点左上 (x0,y0)）；\n  圆角 = 4 line + 4 quarter-arc + close（起点 (x0+r, y0)）。cornerRadius clamp 到 min(w,h)/2。\n  角度约定同 `@retikz/math` arc（y-down：0=+x, 90=+y/下, 180=-x, 270=-y/上）':
    'Accepts either corner order and derives the minimum and maximum coordinates. Sharp corners use three line commands plus close from the top-left corner. Rounded corners use four lines and four quarter-arcs plus close, starting at (x0+r, y0). The radius is clamped to half the shorter side. Angles follow screen coordinates: 0=right, 90=down, 180=left, 270=up.',
  '基础几何求交运算集（直线、圆与线段），统一返回交点坐标':
    'Basic geometric intersection utilities (lines, circles, and segments) returning intersection coordinates',
  高精度曲线弧长建表与正反查询工具集: 'High-precision curve arc-length tabulation and forward/inverse lookup utilities',
  '与 `curve.approximateLength` 的单次折线近似不同，本工具集先通过自适应积分预建累计表，再支持对同一曲线进行 O(log n) 的高精度距离/参数互查。调用方须在模型生命周期内保持输入曲线不变；`prepare` 在非有限结果或细分预算耗尽时返回 `null`，`distanceAt` / `parameterAt` 会钳制越界输入并在零长度曲线上返回 `0`':
    'Unlike the one-shot polyline estimate of `curve.approximateLength`, these utilities build an adaptive cumulative table for O(log n) high-precision distance and parameter lookups. Keep the input segment immutable during the model lifetime; `prepare` returns `null` on non-finite results or exhausted subdivision budgets, while `distanceAt` and `parameterAt` clamp out-of-range inputs and return `0` on zero-length curves.',
  '对轮廓的每个接缝做 fillet，返回 fillet 解算列表（与接缝一一对应，下标 i = 段 i 终点接段下一段起点）':
    'Solves one fillet per contour seam; index i joins the end of segment i to the next segment',
  'cornerRadius 省略 / ≤0 → 返回空数组；需要倒角的 arc-arc 接缝返回 undefined。\n  closed（缺省 true）= 闭合轮廓，含首尾环绕接缝（下标 n-1 = 段 n-1 终点接段 0 起点）；\n  closed=false = 开放折线，只倒内部接缝（下标 0..n-2），末位补一个 clampedToZero 占位使返回长度恒 = n，\n  下游轮廓构造与射线求交据 clampedToZero 跳过该「不存在的」环绕缝':
    'An omitted or nonpositive radius returns an empty list. Arc-to-arc seams requiring a fillet return undefined. closed defaults to true and includes the wraparound seam. For an open contour, only internal seams are rounded; a final clampedToZero placeholder preserves one result per segment so construction and intersection can skip the absent wraparound seam.',

  '与 SVG / Canvas 同序的二维仿射矩阵 `[a, b, c, d, e, f]`':
    'Two-dimensional affine matrix `[a, b, c, d, e, f]` in SVG / Canvas order',
  '将点 `(x, y)` 映射为 `(a*x + c*y + e, b*x + d*y + f)`': 'Maps a point `(x, y)` to `(a*x + c*y + e, b*x + d*y + f)`',
  '角度区间（单位：度），描述沿屏幕坐标系的有向扫描范围':
    'Angle range in degrees describing a directed sweep in screen coordinates',
  '规范化后的终止角（度），满足 `start <= end <= start + 360`':
    'Normalized end angle in degrees, satisfying `start <= end <= start + 360`',
  '起止角的中分角（度）': 'Midpoint angle in degrees',
  '圆弧段：由圆心、半径、起止角（度）与扫描方向定义':
    'Circular arc segment defined by its center, radius, start/end angles in degrees, and sweep direction',
  '圆心坐标 `[x, y]`': 'Center coordinate `[x, y]`',
  '是否沿屏幕坐标系逆时针扫描；省略时由起止角大小关系决定（`endAngleDeg < startAngleDeg` 为逆时针）':
    'Whether to sweep counterclockwise in screen coordinates; when omitted, determined by the ordering of start and end angles (`endAngleDeg < startAngleDeg` sweeps counterclockwise)',
  '是否沿屏幕坐标系逆时针扫描；`false` 或省略时为顺时针（角度递增）':
    'Whether to sweep counterclockwise in screen coordinates; `false` or omitted means clockwise (increasing angles)',
  '终止角（度）': 'End angle in degrees',
  段类型标识: 'Segment kind discriminator',
  '圆弧半径（使用当前绘图坐标单位）': 'Arc radius in current drawing coordinate units',
  '起始角（度；屏幕坐标系下 `0°` 指向 `+x`，`90°` 指向 `+y`）':
    'Start angle in degrees (`0°` points along `+x` and `90°` along `+y` in screen coordinates)',
  绕中心旋转的弧度: 'Rotation around the center in radians',
  '以中心坐标和可选旋转弧度描述的几何形状基类（矩形、圆、椭圆、菱形共用）':
    'Base geometry contract shared by centered shapes with optional rotation (rectangle, circle, ellipse, and diamond)',
  '是否逆时针扫描；省略时由起止角大小关系决定':
    'Whether to sweep counterclockwise; when omitted, determined by the ordering of start and end angles',
  '终止参数角（度）': 'End parameter angle in degrees',
  '起始参数角（度）': 'Start parameter angle in degrees',
  '渲染无关的轮廓路径命令，描述移动、直线、圆弧与闭合':
    'Renderer-agnostic contour path command describing move, line, arc, and close operations',
  '移动到目标坐标，不绘制线段': 'Moves to the target coordinate without drawing a segment',
  移动目标坐标: 'Target coordinate for the move',
  从当前点绘制直线到目标坐标: 'Draws a straight line from the current point to the target coordinate',
  直线终点坐标: 'Endpoint coordinate of the line',
  '是否沿屏幕坐标系逆时针扫描；`false` 或省略时为顺时针':
    'Whether to sweep counterclockwise in screen coordinates; `false` or omitted means clockwise',
  '圆弧终止角（度）': 'Arc end angle in degrees',
  绘制圆弧段: 'Draws a circular arc segment',
  '圆弧起始角（度；`0°` 指向 `+x`）': 'Arc start angle in degrees (`0°` points along `+x`)',
  闭合当前轮廓子路径: 'Closes the current contour subpath',
  '轮廓段：组成开放或闭合轮廓的直线段或圆弧段':
    'Contour segment: a line or circular arc forming an open or closed contour',
  '连续三次贝塞尔链中的单段数据（不含起点，起点由上一段终点或首点提供）':
    'Single segment in a continuous cubic Bézier chain (excluding the start point, which comes from the previous endpoint or first knot)',
  可参数化采样与切片的曲线段联合类型: 'Union of curve segments supporting parametric sampling and slicing',
  '椭圆相对世界坐标系的旋转角（度）': 'Rotation angle of the ellipse relative to world coordinates in degrees',
  参数位置对应的坐标点: 'Coordinate point at the parameter position',
  '沿曲线前进方向的单位切线；零导数时回退为 `[1, 0]`':
    'Unit tangent along the curve direction; falls back to `[1, 0]` for a zero derivative',
  '轮廓接缝处的圆角（fillet）求解结果': 'Fillet solution at a contour seam',
  圆角圆心坐标: 'Center coordinate of the fillet arc',
  圆角弧是否沿屏幕坐标系逆时针扫描: 'Whether the fillet arc sweeps counterclockwise in screen coordinates',
  '圆角弧终止角（度，从 `center` 指向 `tangentOutPoint`）':
    'End angle of the fillet arc in degrees (from `center` toward `tangentOutPoint`)',
  '为 `true` 时表示可用空间不足以倒角，该接缝保留原尖角':
    'When `true`, insufficient space prevents filleting and the seam remains a sharp corner',
  '实际生效的圆角半径（可能因相邻段长度不足而小于请求半径）':
    'Effective fillet radius (may be smaller than requested when adjacent segments are too short)',
  '圆角弧起始角（度，从 `center` 指向 `tangentInPoint`）':
    'Start angle of the fillet arc in degrees (from `center` toward `tangentInPoint`)',
  '前段切点（前段裁短后的新终点）': 'Incoming tangent point (new endpoint of the trimmed incoming segment)',
  '后段切点（后段裁短后的新起点）': 'Outgoing tangent point (new start point of the trimmed outgoing segment)',
  圆弧外接候选点的计算参数: 'Parameters for computing arc bounding-box candidate points',
  圆心坐标: 'Center coordinate',
  圆弧半径: 'Arc radius',
  '起始角（度）': 'Start angle in degrees',
  椭圆弧参数点计算的参数: 'Parameters for computing a point on an elliptical arc',
  '参数角（度）': 'Parameter angle in degrees',
  椭圆中心坐标: 'Ellipse center coordinate',
  'x 方向半轴长度': 'Semi-axis length along the x axis',
  'y 方向半轴长度': 'Semi-axis length along the y axis',
  椭圆弧外接候选点的计算参数: 'Parameters for computing elliptical-arc bounding-box candidate points',
  '计算覆盖二维点集的最小外接圆（Welzl 迭代式算法）':
    'Computes the minimum enclosing circle of a 2D point set (iterative Welzl algorithm)',
  '待包围的二维点集；不会修改输入数组或顺序':
    '2D point set to enclose; neither the input array nor its order is mutated',
  '判断点是否落在圆内的浮点容差，默认 `DEFAULT_EPSILON`':
    'Floating-point tolerance for point-in-circle checks, defaulting to `DEFAULT_EPSILON`',
  '最小外接圆；输入为空集时返回 `null`': 'Minimum enclosing circle, or `null` when the input is empty',
  可参数化曲线的几何运算集: 'Geometric operations for parameterized curves',
  估算曲线段的弧长: 'Estimates the arc length of a curve segment',
  '直线与圆弧直接返回解析长度；贝塞尔曲线与椭圆弧按 `sampleCount` 等参数折线近似；需要高精度或多次复用查询时请使用 `curveMetrics`':
    'Returns analytic lengths for lines and circular arcs, and uniform-parameter polyline approximations with `sampleCount` for Bézier curves and elliptical arcs; use `curveMetrics` for high precision or repeated queries',
  待测量的曲线段: 'Curve segment to measure',
  '采样配置；默认 `{}`（`sampleCount` 默认 `32`）':
    'Sampling options; defaults to `{}` (`sampleCount` defaults to `32`)',
  曲线估算长度: 'Estimated curve length',
  '将控制点序列转为向心 Catmull-Rom（α=0.5）三次贝塞尔段链，少于 2 点返回空数组且每段终点命中下一节点':
    'Converts a sequence of control points into a centripetal Catmull-Rom (α=0.5) cubic Bézier chain; returns an empty array for fewer than 2 points and hits each subsequent knot exactly',
  '输入少于 2 个点时返回空数组；每段终点严格经过下一个输入点':
    'Returns an empty array for fewer than 2 points; each segment ends exactly at the next input point',
  '将沿曲线的距离反解为归一化参数 `t`': 'Inverts a distance along a curve to a normalized parameter `t`',
  '与 `approximateLength` 使用一致的离散长度模型；传入 `totalLength` 时须与相同 `sampleCount` 匹配。当二分中点长度与目标距离之差不超过 `DEFAULT_EPSILON` 时提前返回':
    'Uses the same discrete length model as `approximateLength`; a supplied `totalLength` must match the same `sampleCount`. Returns early when the midpoint length is within `DEFAULT_EPSILON` of the target distance',
  '沿曲线的距离，超出范围时自动夹紧到 `[0, totalLength]`':
    'Distance along the curve, clamped to `[0, totalLength]` when out of range',
  '反解配置；默认 `{}`，采用各字段默认值': 'Inversion options; defaults to `{}`, using each field default',
  '`[0, 1]` 范围内的曲线参数；完整长度非有限或不大于 `DEFAULT_EPSILON` 时返回 `0`':
    'Curve parameter in `[0, 1]`; returns `0` when the total length is non-finite or no greater than `DEFAULT_EPSILON`',
  在指定归一化参数位置采样曲线坐标与前进方向切线:
    'Samples the curve point and forward unit tangent at a normalized parameter',
  '参数会自动夹紧到 `[0, 1]`；零导数时切线回退为 `[1, 0]`':
    'Clamps the parameter to `[0, 1]`; falls back to `[1, 0]` when the derivative is zero',
  待采样的曲线段: 'Curve segment to sample',
  '归一化参数（`0` 为起点，`1` 为终点）': 'Normalized parameter (`0` at start, `1` at end)',
  采样点与单位切线向量: 'Sampled point and unit tangent vector',
  '截取曲线在参数区间 `[fromParameter, toParameter]` 内的保形子段':
    'Extracts a shape-preserving subsegment over the parameter interval `[fromParameter, toParameter]`',
  '两个参数会先夹紧到 `[0, 1]` 并按升序排列；贝塞尔曲线使用 De Casteljau 精确分割，圆弧与椭圆弧保留原扫描方向':
    'Clamps both parameters to `[0, 1]` and orders them ascending; uses exact De Casteljau subdivision for Bézier curves and preserves sweep direction for arcs',
  原始曲线段: 'Original curve segment',
  区间一端参数: 'One endpoint parameter of the interval',
  区间另一端参数: 'Other endpoint parameter of the interval',
  截取后的同类型新曲线段: 'Sliced curve segment of the same kind',
  根据归一化参数查询从曲线起点到该处的累计弧长:
    'Queries the cumulative arc length from the start of the curve to a normalized parameter',
  '由 `curveMetrics.prepare` 构建的曲线长度模型': 'Curve length model built by `curveMetrics.prepare`',
  '归一化参数；小于等于 0 返回 `0`，大于等于 1 返回 `model.length`':
    'Normalized parameter; returns `0` for `<= 0` and `model.length` for `>= 1`',
  '从起点到 `parameter` 处的前缀弧长': 'Prefix arc length from the start to `parameter`',
  '根据沿曲线的累计距离反解归一化参数 `t`':
    'Inverts a cumulative distance along the curve to a normalized parameter `t`',
  '先在累计距离表中二分定位小区间，再在区间内高精度二分求解，不重新测量整条曲线':
    'Binary-searches the cumulative table to locate a subinterval, then solves with high-precision bisection inside that interval without remeasuring the whole curve',
  '沿曲线的距离；小于等于 0 或总长为 0 返回 `0`，大于等于总长返回 `1`':
    'Distance along the curve; returns `0` when `<= 0` or total length is `0`, and `1` when `>= totalLength`',
  '`[0, 1]` 范围内的归一化参数': 'Normalized parameter in `[0, 1]`',
  预构建可反复查询的高精度曲线长度模型: 'Prebuilds a reusable high-precision curve length model',
  '直线与圆弧直接解析建表；贝塞尔曲线与椭圆弧通过自适应 5 点 Gauss 求积细分区间，适合需要对同一条曲线多次执行弧长正反解的场景':
    'Tabulates lines and circular arcs analytically and refines Bézier curves and elliptical arcs via adaptive 5-point Gauss quadrature; ideal for repeated forward/inverse arc-length queries on the same curve',
  '待建表的曲线段；在模型使用期间不得原地修改':
    'Curve segment to tabulate; must not be mutated during the model lifetime',
  '曲线长度模型；若曲线长度非有限或细分预算耗尽，返回 `null`':
    'Curve length model, or `null` if the length is non-finite or the subdivision budget is exhausted',
  '默认几何数值容差（`1e-9`），用于浮点共线、零长度和边界判定':
    'Default geometric tolerance (`1e-9`) used for collinearity, zero-length, and boundary checks',
  计算从椭圆中心射向目标点的射线与椭圆边界的交点:
    'Computes the intersection between an ellipse boundary and a ray from its center toward a target point',
  '椭圆退化（半轴为 0）或目标点与中心重合时返回椭圆中心':
    'Returns the ellipse center when the ellipse is degenerate (zero semi-axis) or the target coincides with the center',
  椭圆定义: 'Ellipse definition',
  射线指向的目标点: 'Target point the ray is directed toward',
  椭圆边界上的交点坐标: 'Intersection coordinate on the ellipse boundary',
  计算两个圆的交点: 'Computes the intersection points of two circles',
  '同心、内含或相离时返回空数组；外切或内切时返回两个重合点，由调用方按需去重':
    'Returns an empty array when concentric, contained, or disjoint; returns two coincident points for tangency for callers to deduplicate if needed',
  '交点数组（0 个或 2 个点）': 'Array of intersection points (0 or 2 points)',
  计算无限直线与圆的交点: 'Computes the intersection points of an infinite line and a circle',
  '直线由 `origin` 与 `direction` 定义（`direction` 无需单位化）；相切时返回两个重合点，由调用方按需去重':
    'The line is defined by `origin` and `direction` (`direction` need not be unit length); tangency returns two coincident points for callers to deduplicate if needed',
  '交点数组（0 个或 2 个点）；方向退化或无交点时返回空数组':
    'Array of intersection points (0 or 2 points), or an empty array for a degenerate direction or no intersection',
  计算两条无限直线的交点: 'Computes the intersection point of two infinite lines',
  '唯一交点坐标；两直线平行或共线时返回 `null`':
    'Unique intersection point, or `null` when the lines are parallel or collinear',
  计算两条线段的交点: 'Computes the intersection point of two line segments',
  '含端点接触；平行、共线（含重叠）或不相交时返回 `null`':
    'Includes endpoint contact; returns `null` when parallel, collinear (including overlapping), or disjoint',
  '唯一交点坐标；不相交或共线时返回 `null`': 'Unique intersection point, or `null` when disjoint or collinear',
  '二维点运算；不修改输入，移动距离为 0 或两点重合时可能原样返回原点引用':
    '2D point operations without mutating inputs; may return the original point reference when the distance is 0 or points coincide',
  '沿给定反方向后退指定距离：`origin - direction * length`':
    'Moves backward opposite a given direction: `origin - direction * length`',
  '不会自动单位化 `direction`；仅当 `direction` 为单位向量时，实际位移距离等于 `|length|`':
    'Does not normalize `direction`; actual displacement equals `|length|` only when `direction` is a unit vector',
  '沿给定方向前进指定距离：`origin + direction * length`':
    'Moves forward along a given direction: `origin + direction * length`',
  计算两点之间的欧氏距离: 'Computes the Euclidean distance between two points',
  '判断两点坐标是否严格相等，不使用容差': 'Checks whether two points have strictly equal coordinates without tolerance',
  将起点朝目标点方向移动指定距离: 'Moves the source point toward the target point by the given distance',
  '`distance` 为 0 或两点重合时原样返回 `sourcePoint`；`distance` 为负时背离目标点移动':
    'Returns `sourcePoint` as-is when `distance` is 0 or points coincide; negative `distance` moves away from the target',
  '判断点是否位于简单多边形内部（射线奇偶规则）':
    'Tests whether a point lies inside a simple polygon (ray-casting parity rule)',
  '顶点按边界顺序提供即可，不限制凹凸性或顺逆时针绕向；点恰好落在边界上时结果未定义，调用方需按自身语义处理':
    'Vertices only need to follow boundary order regardless of convexity or winding; results for points exactly on the boundary are unspecified and left to the caller',
  '多边形顶点列表；少于 3 个顶点时恒返回 `false`':
    'Ordered polygon vertices; always returns `false` for fewer than 3 vertices',
  待判断的目标点: 'Target point to test',
  '点在多边形内部时返回 `true`': 'Returns `true` when the point lies inside the polygon',
  '计算三角形的外接圆（经过三个顶点的圆）':
    'Computes the circumcircle of a triangle (the circle passing through all three vertices)',
  第一个顶点: 'First vertex',
  第二个顶点: 'Second vertex',
  第三个顶点: 'Third vertex',
  '外接圆；三点共线或近似共线时返回 `null`':
    'Circumcircle, or `null` when the three vertices are collinear or nearly collinear',
  '计算三角形的内切圆（与三条边相切的圆）':
    'Computes the incircle of a triangle (the circle tangent to all three sides)',
  '内切圆；三点共线或退化时返回 `null`': 'Incircle, or `null` when the vertices are collinear or degenerate',
  '二维向量运算；不修改输入，单位化退化时可返回传入的 `fallback` 引用':
    '2D vector operations without mutating inputs; degenerate normalization may return the supplied `fallback` reference',
  '二维叉积标量（`a.x * b.y - a.y * b.x`）': 'Scalar 2D cross product (`a.x * b.y - a.y * b.x`)',
  向量点积: 'Vector dot product',
  '将角度（度）转换为单位方向向量': 'Converts an angle in degrees into a unit direction vector',
  '计算二维向量的角度（度，`0° = +x`，顺时针向 `+y`，范围 `(-180, 180]`）':
    'Computes the angle of a 2D vector in degrees (`0° = +x`, clockwise toward `+y`, in `(-180, 180]`)',
  '向量长度（欧氏范数）': 'Vector length (Euclidean norm)',
  '垂直法向量 `[-y, x]`，不改变向量长度': 'Perpendicular normal vector `[-y, x]`, preserving vector length',
  '将向量单位化；长度小于容差时返回兜底向量':
    'Normalizes a vector; returns the fallback vector when length is below tolerance',
  待单位化的向量: 'Vector to normalize',
  '向量退化时返回的兜底向量（原样返回引用），默认 `[1, 0]`':
    'Fallback vector returned by reference when degenerate, defaulting to `[1, 0]`',
  '判定为零向量的长度阈值，默认 `DEFAULT_EPSILON`':
    'Length threshold below which the vector is treated as zero, defaulting to `DEFAULT_EPSILON`',
  '单位向量或 `fallback`': 'Unit vector or `fallback`',
  '将向量单位化；长度为非有限数或不大于容差时返回 `null`':
    'Normalizes a vector; returns `null` when length is non-finite or no greater than tolerance',
  '判定为零向量的长度阈值，默认 `0`': 'Length threshold for treating the vector as zero, defaulting to `0`',
  '单位向量；退化时返回 `null`': 'Unit vector, or `null` when degenerate',
  '按指定扫描方向调整终止角，使 `start` 到 `end` 的跨度不超过一整圈':
    'Adjusts the end angle for the requested sweep direction so the span from `start` to `end` is at most one full turn',
  '`start === end` 时保持零跨度不变；跨度为 360° 的非零整数倍时，顺时针返回 `+360°`，逆时针返回 `-360°`':
    'Preserves zero span when `start === end`; for nonzero multiples of 360°, returns `+360°` clockwise and `-360°` counterclockwise',
  '原始终止角（度）': 'Original end angle in degrees',
  '是否沿屏幕坐标系逆时针（角度递减）扫描':
    'Whether to sweep counterclockwise (decreasing angles) in screen coordinates',
  对齐扫描方向后的起止角: 'Start and end angles aligned to the sweep direction',
  使用二维仿射矩阵变换指定坐标点: 'Transforms a 2D point using a 2D affine matrix',
  二维仿射矩阵: '2D affine matrix',
  待变换的二维点: '2D point to transform',
  变换后的新坐标点: 'Transformed 2D point',
  '将最小/最大坐标形式的外接范围转换为左上角加宽高矩形':
    'Converts min/max axis-aligned bounds to a top-left-plus-size rectangle',
  等价的矩形表示: 'Equivalent rectangle representation',
  将轮廓段与已求解的圆角组装为渲染无关的路径命令序列:
    'Assembles contour segments and solved fillets into renderer-agnostic path commands',
  '`fillets` 为空时直接输出原轮廓；非空时须与同一 `segments` 和 `closed` 配对（由 `solveContourFillets` 生成），逐段裁剪并在未夹零的接缝处插入圆角弧':
    'Emits the original contour when `fillets` is empty; otherwise `fillets` must match the same `segments` and `closed` flag (from `solveContourFillets`), trimming segments and inserting arcs at unclamped seams',
  轮廓段序列: 'Sequence of contour segments',
  '各接缝的圆角解列表，默认 `[]`': 'List of fillet solutions per seam, defaulting to `[]`',
  '是否在末尾追加 `close` 命令，默认 `true`': 'Whether to append a `close` command at the end, defaulting to `true`',
  '轮廓路径命令序列；`segments` 为空时返回空数组':
    'Sequence of contour path commands, or an empty array when `segments` is empty',
  计算轴对齐外接范围的中心坐标: 'Computes the center coordinate of axis-aligned bounds',
  收集圆弧计算外接矩形所需的极值候选点:
    'Collects extremal candidate points needed to compute the bounding box of a circular arc',
  '包含起点、终点，以及扫描区间内经过的所有坐标轴极值点（0°、90°、180°、270°）；会跳过与端点重合的轴向角，其余点不做去重':
    'Includes the start and end points plus all axis extrema (0°, 90°, 180°, 270°) crossed during the sweep; skips axis angles coinciding with endpoints without deduplicating other points',
  '圆弧的圆心、半径与起止角': 'Arc center, radius, and start/end angles',
  '候选点坐标列表，可直接传给 `boundsOf` 计算精确外接范围':
    'Candidate point list that can be passed directly to `boundsOf` for exact bounds',
  收集轴对齐椭圆弧计算外接矩形所需的极值候选点:
    'Collects extremal candidate points needed to compute the bounding box of an axis-aligned elliptical arc',
  '仅适用于未旋转的轴对齐椭圆弧；包含起终点及扫描区间内经过的 0°、90°、180°、270° 参数角点，跳过与端点重合的轴向角':
    'Applies only to unrotated axis-aligned elliptical arcs; includes endpoints and any 0°, 90°, 180°, 270° parameter angles crossed during the sweep, skipping those coinciding with endpoints',
  '椭圆中心、半轴长度与起止参数角': 'Ellipse center, semi-axes, and start/end parameter angles',
  '计算二维点集的凸包顶点（Andrew 单调链算法）':
    "Computes the convex hull vertices of a 2D point set (Andrew's monotone chain algorithm)",
  '返回不包含共线中间点的凸包顶点（数学坐标系下逆时针；屏幕 y 轴向下时视觉为顺时针）。点数少于 3 时返回按 `(x, y)` 排序去重后的点；全部点共线时退化为两端点':
    'Returns convex hull vertices excluding intermediate collinear points (CCW in mathematical coordinates; visually CW in y-down screen coordinates). For fewer than 3 points, returns deduplicated points sorted by `(x, y)`; all-collinear inputs degenerate to two endpoints',
  '待计算的二维点集；不会修改输入数组': '2D point set to evaluate; the input array is not mutated',
  凸包顶点列表: 'List of convex hull vertices',
  返回轴对齐外接范围的四个角点: 'Returns the four corner points of axis-aligned bounds',
  '依次为左上、右上、左下、右下四个角点': 'Top-left, top-right, bottom-left, and bottom-right corners in that order',
  '各边外扩距离；负值表示向内收缩': 'Expansion distance on each side; negative values shrink inward',
  提取仿射相似变换的统一缩放因子: 'Extracts the uniform scale factor of an affine similarity transform',
  '仅当矩阵表示相似变换（由等比缩放、旋转、平移或镜像组合，无非均匀拉伸与错切）时返回正缩放因子；否则返回 `undefined`':
    'Returns the positive scale factor only when the matrix represents a similarity transform (composed of uniform scale, rotation, translation, or reflection without non-uniform scale or shear); otherwise returns `undefined`',
  '统一缩放因子；非相似变换或奇异矩阵返回 `undefined`':
    'Uniform scale factor, or `undefined` for non-similarity or singular matrices',
  计算轴对齐外接范围的半宽与半高: 'Computes the half-width and half-height of axis-aligned bounds',
  '计算从起点射向目标点的射线与轮廓（含可选圆角）的最近正向交点':
    'Computes the nearest forward intersection of a ray from origin toward target with a contour (including optional fillets)',
  '射线方向为 `toward - rayOrigin`；`fillets` 为空时直接与原轮廓求交，非空时与圆角裁剪后的有效段及圆角弧求交，返回沿射线最近的正向交点':
    'The ray direction is `toward - rayOrigin`; intersects the original contour when `fillets` is empty, or the trimmed segments and fillet arcs otherwise, returning the nearest forward hit',
  射线起点坐标: 'Ray origin coordinate',
  '射线指向的目标点坐标（与 `rayOrigin` 重合时返回 `undefined`）':
    'Target coordinate the ray points toward (returns `undefined` if coincident with `rayOrigin`)',
  '与 `segments` 配对的圆角求解列表，默认 `[]`': 'Fillet solutions paired with `segments`, defaulting to `[]`',
  '最近正向交点坐标；无交点或方向退化时返回 `undefined`':
    'Nearest forward intersection coordinate, or `undefined` when there is no hit or the direction is degenerate',
  判断外接矩形的坐标与尺寸是否均为有限数:
    'Checks whether all coordinates and dimensions of a bounds rectangle are finite numbers',
  矩形位置与宽高: 'Rectangle position and dimensions',
  '四个字段均为有限数时返回 `true`': 'Returns `true` when all four fields are finite numbers',
  '判断二维仿射矩阵是否由有限数构成且可逆（行列式绝对值大于 `1e-12`）':
    'Checks whether a 2D affine matrix has finite entries and is invertible (absolute determinant greater than `1e-12`)',
  '矩阵有限且非奇异时返回 `true`': 'Returns `true` when the matrix is finite and non-singular',
  '判断值是否为有限数（排除 `Infinity`、`-Infinity` 和 `NaN`）':
    'Checks whether a value is a finite number (excluding `Infinity`, `-Infinity`, and `NaN`)',
  待判断的值: 'Value to test',
  '为有限数时返回 `true` 并收窄类型为 `number`': 'Returns `true` and narrows the type to `number` when finite',
  判断值是否为由两个有限数组成的二维坐标点: 'Checks whether a value is a 2D point tuple of two finite numbers',
  '为有效二维点时返回 `true` 并收窄类型为 `Position`':
    'Returns `true` and narrows the type to `Position` for a valid 2D point',
  '判断外接矩形是否为有限数且宽高均严格大于 0':
    'Checks whether a bounds rectangle is finite with strictly positive width and height',
  '坐标与尺寸均为有限数且 `width > 0 && height > 0` 时返回 `true`':
    'Returns `true` when coordinates and dimensions are finite and `width > 0 && height > 0`',
  '在两点之间执行线性插值：`a + (b - a) * t`': 'Performs linear interpolation between two points: `a + (b - a) * t`',
  起点坐标: 'Start point coordinate',
  终点坐标: 'End point coordinate',
  '插值参数；不限制在 `[0, 1]` 内，超出范围时执行线性外插':
    'Interpolation parameter; not clamped to `[0, 1]` and linearly extrapolates outside that range',
  插值得到的坐标点: 'Interpolated point coordinate',
  '将形状本地坐标（以形状中心为原点）转换为世界坐标':
    'Converts shape-local coordinates (centered at the shape origin) to world coordinates',
  '`rotate` 为 0 或省略时仅平移，否则先绕原点旋转再平移到形状中心':
    'Translates only when `rotate` is 0 or omitted; otherwise rotates around the origin before translating to the shape center',
  形状本地坐标: 'Shape-local coordinate',
  对应的世界坐标: 'Corresponding world coordinate',
  复合两个二维仿射矩阵: 'Composes two 2D affine matrices',
  '返回 `outer × inner`，等价于对点先应用 `inner`，再应用 `outer`':
    'Returns `outer × inner`, equivalent to applying `inner` first and then `outer`',
  复合后的新仿射矩阵: 'Newly composed affine matrix',
  '规范化起止角区间，保证 `start <= end <= start + 360` 并计算中分角':
    'Normalizes a start/end angle range so `start <= end <= start + 360` and computes the midpoint angle',
  '沿屏幕坐标系顺时针方向（角度递增）从 `startAngle` 扫到 `endAngle`；当 `endAngle < startAngle` 时视为跨过 360°':
    'Sweeps clockwise (increasing angles) in screen coordinates from `startAngle` to `endAngle`, wrapping across 360° when `endAngle < startAngle`',
  规范化后的起止角与中分角: 'Normalized start, end, and midpoint angles',
  '将角度规范化到 `[0, 360)` 区间': 'Normalizes an angle into `[0, 360)`',
  '输入角度（度）': 'Input angle in degrees',
  '等价的 `[0, 360)` 角度值': 'Equivalent angle in `[0, 360)`',
  计算圆周上指定角度处的坐标点: 'Computes the point on a circle circumference at the given angle',
  '屏幕坐标系下 `0°` 指向 `+x`，`90°` 指向 `+y`（向下）':
    'In screen coordinates, `0°` points along `+x` and `90°` points along `+y` (downward)',
  '角度（度）': 'Angle in degrees',
  圆周上的对应坐标: 'Corresponding point on the circumference',
  计算轴对齐椭圆上指定参数角处的坐标点: 'Computes the point on an axis-aligned ellipse at the given parameter angle',
  '角度方向与 `pointAtArcAngle` 一致；当 `radiusX !== radiusY` 时，参数角不一定等于从中心出发的真实极角':
    'Follows the same angle convention as `pointAtArcAngle`; when `radiusX !== radiusY`, the parameter angle may differ from the true polar angle from the center',
  '椭圆中心、半轴长度与参数角': 'Ellipse center, semi-axes, and parameter angle',
  椭圆周上的对应坐标: 'Corresponding point on the ellipse boundary',
  根据两个对角点生成顺时针方向的矩形轮廓命令序列:
    'Generates clockwise rectangle contour commands from two opposite corner points',
  '`from` 与 `to` 不限顺序，内部自动归一化为左上角和右下角。未指定圆角或 `cornerRadius <= 0` 时输出直角矩形；指定圆角时自动将半径夹紧至 `min(width, height) / 2`，并用四段 90° 圆弧连接四条边（屏幕坐标系下 `0°` 指向 `+x`、`90°` 指向 `+y`）':
    'Accepts `from` and `to` in either order and normalizes them to top-left and bottom-right. Emits sharp corners when `cornerRadius` is omitted or `<= 0`; otherwise clamps the radius to `min(width, height) / 2` and joins the four edges with four 90° arcs (`0°` along `+x`, `90°` along `+y` in screen coordinates)',
  第一个对角点: 'First opposite corner',
  第二个对角点: 'Second opposite corner',
  '可选圆角半径；省略或不大于 0 时生成直角矩形':
    'Optional corner radius; produces a sharp rectangle when omitted or `<= 0`',
  '闭合的顺时针 `ContourCommand` 序列': 'Closed clockwise sequence of `ContourCommand` items',
  '将左上角加宽高矩形转换为最小/最大坐标形式的外接范围':
    'Converts a top-left-plus-size rectangle to min/max axis-aligned bounds',
  等价的轴对齐外接范围: 'Equivalent axis-aligned bounds',
  为轮廓的每个接缝求解相切圆角: 'Solves a tangent fillet for each seam of a contour',
  '返回数组与接缝一一对应：下标 `i` 对应第 `i` 段终点与下一段起点之间的接缝。相邻段空间不足时会自动夹紧半径（极端情况标记 `isClampedToZero: true` 保留尖角）。当 `closed` 为 `false` 时，末位补充 `isClampedToZero: true` 占位，使返回长度恒等于 `segments.length`，便于直接传给 `buildContourCommands` 与 `intersectContourRay`':
    'Returns one entry per seam where index `i` connects the end of segment `i` to the start of the next segment. Automatically clamps radii when adjacent segments are too short (setting `isClampedToZero: true` to preserve sharp corners). When `closed` is `false`, appends an `isClampedToZero: true` placeholder so the length always equals `segments.length` for direct use with `buildContourCommands` and `intersectContourRay`',
  连续的轮廓段序列: 'Contiguous sequence of contour segments',
  '期望圆角半径；省略、不大于 0 或段数少于 2 时返回空数组':
    'Desired corner radius; returns an empty array when omitted, `<= 0`, or fewer than 2 segments exist',
  '是否为闭合轮廓（闭合时包含末段与首段的环绕接缝），默认 `true`':
    'Whether the contour is closed (including the wraparound seam from the last to the first segment), defaulting to `true`',
  '各接缝的圆角求解列表；遇到需要倒角的圆弧-圆弧接缝时返回 `undefined`':
    'List of fillet solutions per seam, or `undefined` when an arc-to-arc seam requires filleting',
  '空数组返回空数组；单顶点产生自连接线段，双顶点产生方向相反的两段。保留输入绕向与重复顶点，线段端点直接复用输入坐标引用':
    'Returns an empty array for empty input, a self-loop for one vertex, and two opposite segments for two vertices. Preserves input winding and duplicate vertices while reusing input point references directly',
  按边界顺序排列的顶点列表: 'Vertices ordered along the boundary',
  首尾相接的有向直线段数组: 'Head-to-tail array of directed line segments',
  '将世界坐标转换为形状本地坐标（`localToWorld` 的逆变换）':
    'Converts world coordinates to shape-local coordinates (the inverse of `localToWorld`)',
  以形状中心和旋转为基准的本地坐标: 'Local coordinates relative to the shape center and rotation',
  '计算曲线沿给定向量的精确标量投影极值范围（`min` 与 `max`）':
    'Computes the exact scalar projection range (`min` and `max`) of the curve along the given vector',
  '曲线上所有点与 `axis` 点积的最小值和最大值': 'Minimum and maximum dot products of points on the curve with `axis`',
  '用向心 Catmull-Rom 样条（`α = 0.5`）穿过给定控制点序列，转换为连续三次贝塞尔段链':
    'Interpolates the knots with a centripetal Catmull-Rom spline (`α = 0.5`) and converts it into a continuous chain of cubic Bézier segments',
  '长度为 `knots.length - 1` 的三次贝塞尔段数组': 'An array of `knots.length - 1` cubic Bézier segments',
  '判断两个轴对齐外接矩形是否相交（含边界接触）':
    'Tests whether two axis-aligned bounding rectangles intersect, including touching edges',
  '调用方须保证输入矩形的宽高非负；边界重合时返回 `true`':
    'Callers must ensure input widths and heights are non-negative; returns `true` when edges touch',
  第一个外接矩形: 'First bounding rectangle',
  第二个外接矩形: 'Second bounding rectangle',
  '两矩形在水平和垂直区间均重叠时返回 `true`，否则返回 `false`':
    'Returns `true` when the rectangles overlap on both axes, otherwise `false`',
  计算两个轴对齐外接矩形的交集矩形: 'Computes the intersection of two axis-aligned bounding rectangles',
  '调用方须保证输入矩形的宽高非负；仅边或角接触时返回宽或高为 `0` 的退化矩形，不相交时返回 `undefined`':
    'Callers must ensure input widths and heights are non-negative; returns a degenerate rectangle with zero width or height when only edges or corners touch, or `undefined` when disjoint',
  '新建的交集外接矩形；两矩形无重叠时返回 `undefined`':
    'A new intersection rectangle, or `undefined` when the rectangles do not overlap',
  '计算椭圆（支持可选旋转弧度）的轴对齐外接矩形':
    'Computes the axis-aligned bounding rectangle of an ellipse with optional rotation in radians',
  '`rotate` 省略或为 `0` 时直接返回局部未旋转外接矩形；否则按解析极值计算旋转后的精确轴对齐包围盒':
    'Returns the unrotated local bounding rectangle when `rotate` is omitted or `0`; otherwise computes the exact analytic axis-aligned bounds after rotation',
  '椭圆定义（`rotate` 单位为弧度）': 'Ellipse definition (`rotate` in radians)',
  新建的轴对齐外接矩形: 'A new axis-aligned bounding rectangle',
  '一维数值范围，格式为 `[start, end]`（端点不要求有序，支持递增或倒序区间）':
    'One-dimensional numeric range as `[start, end]` (endpoints need not be ordered; supports ascending or descending spans)',
  外接范围的中心坐标: 'Center coordinates of the bounding bounds',
  外扩后的新外接范围: 'New expanded bounding bounds',
  半宽与半高对象: 'Half-width and half-height object',
  有序二维点列的曲线插值模式常量: 'Curve interpolation mode constants for ordered 2D point sequences',
  折线直连: 'Straight polyline segments',
  中点阶梯线: 'Midpoint step polyline',
  前置阶梯线: 'Step-before polyline',
  后置阶梯线: 'Step-after polyline',
  'B 样条平滑曲线': 'Cubic uniform B-spline curve',
  基数样条曲线: 'Cardinal spline curve',
  '向心 Catmull-Rom 穿点平滑曲线': 'Centripetal Catmull-Rom interpolating spline curve',
  '沿 X 轴单调的三次插值曲线': 'Cubic spline monotone along the X axis',
  '沿 Y 轴单调的三次插值曲线': 'Cubic spline monotone along the Y axis',
  自然三次样条曲线: 'Natural cubic spline curve',
  有序二维点列的曲线插值模式: 'Curve interpolation mode for ordered 2D point sequences',
  正交阶梯折线的转折模式: 'Orthogonal step transition mode',
  '连续插值曲线链中的单步段（不含起点，起点由首点或上一段终点提供）':
    'Single step in a continuous interpolated curve chain (excluding the start point, which comes from the first point or previous endpoint)',
  直线段类型标识: 'Line segment kind discriminator',
  直线终点: 'Line segment endpoint',
  三次贝塞尔段类型标识: 'Cubic Bézier segment kind discriminator',
  有序二维点列曲线插值选项: 'Curve interpolation options for ordered 2D point sequences',
  是否将末点回连至首点形成闭合曲线: 'Whether to connect the last point back to the first to form a closed curve',
  '张力系数；`catmullRom` 默认 `1`（切线倍率，`0` 退化为折线），`cardinal` 默认 `0`（`k = (1 - tension) / 6`，`1` 退化为折线）；其余模式忽略':
    'Tension factor; defaults to `1` for `catmullRom` (tangent multiplier, `0` yields straight lines) and `0` for `cardinal` (`k = (1 - tension) / 6`, `1` yields straight lines); ignored by other modes',
  '用基数样条（Cardinal spline）穿过给定控制点序列，转换为连续三次贝塞尔段链':
    'Interpolates the knots with a cardinal spline and converts it into a continuous chain of cubic Bézier segments',
  '输入少于 2 个点时返回空数组；`tension` 默认 `0`（`k = (1 - tension) / 6`，`1` 退化为折线）':
    'Returns an empty array for fewer than 2 points; `tension` defaults to `0` (`k = (1 - tension) / 6`, `1` yields straight lines)',
  '张力系数，默认 `0`': 'Tension factor, defaulting to `0`',
  '用三次均匀 B 样条拟合给定控制点序列，转换为连续直线与三次贝塞尔步列':
    'Approximates the control points with a cubic uniform B-spline as continuous line and cubic Bézier steps',
  '输入少于 2 个点时返回空数组；首尾经过两端点，中间逼近控制多边形':
    'Returns an empty array for fewer than 2 points; passes through both endpoints and approximates the interior control polygon',
  控制点序列: 'Control point sequence',
  '连续曲线步列（隐式以首点为起点）': 'Continuous curve steps starting implicitly from the first point',
  '用 Fritsch-Carlson 单调三次插值沿指定主轴拟合给定点列，转换为连续三次贝塞尔段链':
    'Fits the points with Fritsch-Carlson monotone cubic interpolation along the specified primary axis as cubic Bézier segments',
  '输入少于 2 个点时返回空数组；保持相邻采样点间的局部单调性':
    'Returns an empty array for fewer than 2 points; preserves local monotonicity between adjacent samples',
  "保持单调性的主轴方向（`'x'` 或 `'y'`）": "Primary axis along which monotonicity is preserved (`'x'` or `'y'`)",
  '用自然三次样条（两端二阶导数为零）穿过给定控制点序列，转换为连续三次贝塞尔段链':
    'Interpolates the knots with a natural cubic spline (zero second derivatives at both ends) as cubic Bézier segments',
  '输入少于 2 个点时返回空数组；按均匀索引参数求解三对角线性系统':
    'Returns an empty array for fewer than 2 points; solves a tridiagonal linear system over uniform index parameters',
  在二维点列中按指定阶梯模式展开正交转折顶点: 'Expands orthogonal step transition vertices along a 2D point sequence',
  '输入少于 2 个点时返回点列拷贝；`closed` 为 `true` 时追加末点回连首点的中间转折点而不重复首点':
    'Returns a copied point list for fewer than 2 points; when `closed` is `true`, appends closing step corners back toward the first point without duplicating it',
  原始有序二维点列: 'Original ordered 2D point sequence',
  '阶梯转折模式（`step`、`stepBefore` 或 `stepAfter`）': 'Step transition mode (`step`, `stepBefore`, or `stepAfter`)',
  '是否展开末点回连首点的闭合阶梯段，默认 `false`':
    'Whether to expand closing step transitions back to the first point, defaulting to `false`',
  展开后的有序顶点数组: 'Expanded ordered vertex array',
  按指定插值模式将有序二维点列转换为连续曲线步列:
    'Converts an ordered 2D point sequence into continuous curve steps using the specified interpolation mode',
  '输入少于 2 个点时返回空数组；隐式以首点为起点，`closed` 为 `true` 时末步回到首点':
    'Returns an empty array for fewer than 2 points; starts implicitly at the first point and returns to it when `closed` is `true`',
  有序二维点列: 'Ordered 2D point sequence',
  '插值模式，默认 `CurveInterpolation.Linear`': 'Interpolation mode, defaulting to `CurveInterpolation.Linear`',
  闭合与张力选项: 'Closure and tension options',
  连续直线与三次贝塞尔步列: 'Continuous line and cubic Bézier steps',
};

/** 将中文 JSDoc 投影为英文文案，缺少审阅后的映射时终止生成 */
export const translateMathApiReference = (source: string): string => {
  if (!/[\u3400-\u9fff]/u.test(source)) return source;

  const translation = translations[source];
  if (translation) return translation;

  throw new Error(`缺少 @retikz/math API Reference 的审阅后英文翻译：${source}`);
};
