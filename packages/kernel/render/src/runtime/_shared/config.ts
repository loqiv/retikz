import type { HydrationHandlers } from '../../_hydration';
import type { RenderWarning } from '../../_shared';
import { isRetikzRenderError, RetikzRenderError, RetikzRenderErrorCode } from '../../error';

/** 按注册序号叠加的交互事件处理器贡献项 */
export type RenderHandlerContribution = Readonly<{
  /** 视图内单调递增的非负整数注册序号，决定同事件回调的执行顺序 */
  registration: number;
  /** 本次贡献的图元事件处理器映射表 */
  handlers: HydrationHandlers;
}>;

/**
 * Canvas 渲染器的逻辑显示尺寸配置（CSS 像素）
 * @description 省略宽度或高度时按最近提交场景的布局尺寸与宽高比推导
 */
export type RenderRuntimeCanvasConfig = Readonly<{
  /** 画布显示宽度（CSS 像素），须为非负有限数 */
  width?: number;
  /** 画布显示高度（CSS 像素），须为非负有限数 */
  height?: number;
}>;

/** 可随运行时提交原子更新的渲染器运行配置 */
export type InputRenderRuntimeConfig = Readonly<{
  /** 按注册序号升序合并的事件处理器贡献列表 */
  handlerContributions?: ReadonlyArray<RenderHandlerContribution>;
  /** 动画运行配置 */
  animation?: Readonly<{
    /** 是否启用实时动画；省略时遵循渲染器默认行为 */
    enabled?: boolean;
    /** 静态截帧采样时刻（毫秒，非负有限数）；指定后优先按该时刻定格渲染 */
    snapshotAt?: number;
  }>;
  /** Canvas 逻辑显示尺寸配置，仅对 Canvas 渲染器生效 */
  canvas?: RenderRuntimeCanvasConfig;
  /** 统一渲染降级告警回调（透传至 SVG / Canvas 后端） */
  onWarn?: (warning: RenderWarning) => void;
}>;

const invalidRuntimeInput = (cause: unknown): never => {
  throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeInputInvalid, cause });
};

/** 校验数值与注册序号合法性，仅在贡献项乱序时返回重新排序后的配置 */
export const prepareRuntimeConfig = (input: InputRenderRuntimeConfig): InputRenderRuntimeConfig => {
  try {
    const { animation, canvas, handlerContributions } = input;
    if (animation?.snapshotAt !== undefined && (!Number.isFinite(animation.snapshotAt) || animation.snapshotAt < 0)) {
      return invalidRuntimeInput(animation);
    }
    for (const dimension of [canvas?.width, canvas?.height]) {
      if (dimension !== undefined && (!Number.isFinite(dimension) || dimension < 0)) return invalidRuntimeInput(canvas);
    }
    if (!handlerContributions) return input;
    const registrations = new Set<number>();
    let previous = -1;
    let ordered = true;
    for (const contribution of handlerContributions) {
      const { registration } = contribution;
      if (!Number.isSafeInteger(registration) || registration < 0 || registrations.has(registration)) {
        return invalidRuntimeInput(contribution);
      }
      registrations.add(registration);
      if (registration < previous) ordered = false;
      previous = registration;
    }
    if (ordered) return input;
    return {
      ...input,
      handlerContributions: [...handlerContributions].sort((left, right) => left.registration - right.registration),
    };
  } catch (cause) {
    if (isRetikzRenderError(cause) && cause.code === RetikzRenderErrorCode.RuntimeInputInvalid) throw cause;
    return invalidRuntimeInput(cause);
  }
};
