import type { BenchmarkBudget, BenchmarkScenario } from '../../../../scripts/benchmarks/types';
import { sceneFrameBudget } from '../../_benchmarks/scene-scales';

const parsePrimaryCount = (label: string | undefined, id: string): number => {
  const match = /\d+/.exec(label ?? '');
  const count = match ? Number.parseInt(match[0], 10) : Number.NaN;
  if (!(count > 0)) throw new Error('Missing Render benchmark scale: ' + id);
  return count;
};

/** 统一管理 Render 静态与宿主渲染 P50 消费预算；新增未分类场景显式报错 */
export const resolveRenderBudget = (scenario: BenchmarkScenario): BenchmarkBudget | undefined => {
  const { id, dimensions = [] } = scenario;
  const leafId = id.slice(id.lastIndexOf(' > ') + 3);
  if (leafId.endsWith('/single')) return undefined;

  // 1. 静态 SVG 字符串（对齐 sceneFrameBudget）
  if (leafId.startsWith('static/svg/string/')) {
    return sceneFrameBudget(parsePrimaryCount(dimensions.at(-1), leafId));
  }

  // 2. 静态 SVG 文档树构建（剥离序列化开销）
  if (leafId.startsWith('static/svg/document/')) {
    const count = parsePrimaryCount(dimensions.at(-1), leafId);
    const [warningMs, errorMs] = count <= 100 ? [4, 8] : count <= 1000 ? [25, 50] : [100, 250];
    return {
      kind: 'workload',
      metric: 'p50',
      warningMs,
      errorMs,
      rationale: '静态 SvgNode 描述树构建不含字符串序列化与 DOM 挂载，按整图帧预算的半档预分配',
    };
  }

  // 3. 静态 Canvas 2D 浏览器绘制（对齐 sceneFrameBudget）
  if (leafId.startsWith('static/canvas/draw/')) {
    return sceneFrameBudget(parsePrimaryCount(dimensions.at(-1), leafId));
  }

  // 4. Node Canvas 图片导出（含原生 Skia 栅格化与编码）
  if (leafId.startsWith('static/canvas/node-image/')) {
    const count = parsePrimaryCount(dimensions.at(-1), leafId);
    const highRes = leafId.includes('dpr2');
    const [warningMs, errorMs] = highRes ? [50, 100] : count <= 100 ? [25, 50] : count <= 1000 ? [50, 100] : [200, 500];
    return {
      kind: 'workload',
      metric: 'p50',
      warningMs,
      errorMs,
      rationale: 'Node 图片导出包含完整 Canvas 绘制与原生图像压缩，按离线/交互导出响应时间分档预分配',
    };
  }

  // 5. Canvas 坐标命中测试
  if (leafId.startsWith('canvas/hit/')) {
    const count = parsePrimaryCount(dimensions.at(-1), leafId);
    const [warningMs, errorMs] = count <= 1000 ? [1, 4] : [16.6, 50];
    return {
      kind: 'workload',
      metric: 'p50',
      warningMs,
      errorMs,
      rationale: '指针命中测试属于高频交互查询：千级及以下控制在 1/4ms，万级线性扫描按单帧至三帧设限',
    };
  }

  // 6. 静态动画求值与 OKLCH 插值（对齐 core 单实体微操预算）
  if (leafId.startsWith('static/animation/')) {
    if (leafId.startsWith('static/animation/sample/')) {
      const large = leafId.includes('16kf');
      return {
        kind: 'workload',
        metric: 'p50',
        warningMs: large ? 0.5 : 0.05,
        errorMs: large ? 2 : 0.2,
        rationale: '单轨道离线采样（每段 32 步），按 SVG 静态关键帧展开阶段的规划时间分档分配',
      };
    }
    return {
      kind: 'workload',
      metric: 'p50',
      warningMs: 0.01,
      errorMs: 0.05,
      rationale: '单次动画轨道求值或 OKLCH 颜色插值属于帧内高频原子操作，按千次调用不超过单帧预分配',
    };
  }

  // 7. 静态水合几何聚合
  if (leafId.startsWith('static/hydration/')) {
    if (leafId.startsWith('static/hydration/geometry-paths/')) {
      return {
        kind: 'workload',
        metric: 'p50',
        warningMs: 0.02,
        errorMs: 0.1,
        rationale: '按预索引路径定向聚合仅访问目标图元，应保持与背景规模无关的微秒级常数响应',
      };
    }
    const count = parsePrimaryCount(dimensions.at(-1), leafId);
    const [warningMs, errorMs] = count <= 100 ? [0.05, 0.2] : count <= 1000 ? [0.5, 2] : [4, 16.6];
    return {
      kind: 'workload',
      metric: 'p50',
      warningMs,
      errorMs,
      rationale: '按 ID 全树扫描聚合属于交互事件兜底路径，按场景规模线性预算控制在不阻塞单帧',
    };
  }

  // 8. 静态场景索引与色彩解析
  if (leafId.startsWith('static/shared/')) {
    if (leafId.startsWith('static/shared/resolve-color/')) {
      return {
        kind: 'workload',
        metric: 'p50',
        warningMs: 0.01,
        errorMs: 0.05,
        rationale: '单次颜色与 CSS var() 展开在每个图元绘制时调用，按单帧千次调用的微秒预算预分配',
      };
    }
    const count = parsePrimaryCount(dimensions.at(-1), leafId);
    const [warningMs, errorMs] = count <= 100 ? [0.1, 0.5] : count <= 1000 ? [1, 4] : [8, 16.6];
    return {
      kind: 'workload',
      metric: 'p50',
      warningMs,
      errorMs,
      rationale: 'prepareSceneContent 单趟资源与动画预索引是静态渲染前置成本，千级控制在 1/4ms，万级不超过单帧',
    };
  }

  // 9. 既有 Chromium 宿主渲染矩阵（全量 / 更新）
  const [backend, mode, , change, size] = dimensions;
  if ((backend === 'svg' || backend === 'canvas') && (mode === '全量' || mode === '更新')) {
    if (size === '10000') return undefined;
    const small = Number(size) <= 100;
    const [warningMs, errorMs] =
      change === '空提交' ? [1, 4] : mode === '更新' ? (small ? [4, 8] : [8, 16.6]) : small ? [4, 8] : [25, 50];
    return {
      kind: 'workload',
      metric: 'p50',
      warningMs,
      errorMs,
      rationale: '按一次同步宿主渲染所占交互时间预分配；同规模两后端使用相同预算',
    };
  }

  throw new Error('Missing Render benchmark budget: ' + leafId);
};
