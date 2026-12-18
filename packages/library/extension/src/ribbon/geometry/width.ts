import { RetikzExtensionError, RetikzExtensionErrorCode } from '../../errors';
import type { CanonicalRibbonSampling, RibbonWidthResolution } from '../resolve';

/** 计算标准三次平滑插值权重，用于平滑过渡带宽变化 */
const smoothstep = (t: number): number => t * t * (3 - 2 * t);

/** 断言计算得到的带宽为有限非负数，否则抛出 `GeometryInvalid` 错误 */
const assertRibbonWidth = (width: number, source: string): void => {
  if (!Number.isFinite(width) || width < 0) {
    throw new RetikzExtensionError({
      code: RetikzExtensionErrorCode.GeometryInvalid,
      message: `Ribbon width ${source} produced ${String(width)}; width must be a finite nonnegative number.`,
      details: { source, width },
    });
  }
};

/** 区间带宽插值的输入参数 */
type InputRibbonWidthInterpolation = {
  /** 区间起点的带宽值 */
  from: number;
  /** 区间终点的带宽值 */
  to: number;
  /** 区间内的插值比例，通常位于 0 到 1 之间；超出范围时按插值公式直接外推而不做裁剪 */
  t: number;
  /** 插值方式：`linear` 为线性过渡，`smooth` 为三次平滑过渡，`step` 保持起点宽度不变 */
  mode: 'linear' | 'smooth' | 'step';
};

/** 按 `step`、`linear` 或 `smooth` 模式插值区间带宽。`step` 恒返回起点宽度，`linear`/`smooth` 对超出 `[0, 1]` 的 `t` 不自动裁剪 */
export const interpolate = ({ from, to, t, mode }: InputRibbonWidthInterpolation): number => {
  if (mode === 'step') return from;
  const u = mode === 'smooth' ? smoothstep(t) : t;
  return from + (to - from) * u;
};

/** 将已解析的带宽配置编译为按 `[0, 1]` 归一化弧长求值的带宽函数（支持 `fixed`/`taper`/`stops`/`profile`）。轮廓回调异常或返回非法宽度时抛出 `RetikzExtensionError` */
export const widthFunction = (resolution: RibbonWidthResolution, totalLength: number): ((offset: number) => number) => {
  if ('definition' in resolution) {
    const { width, definition: profile, params } = resolution;
    return offset => {
      let rawWidth: number;

      try {
        rawWidth = profile.widthAt({ offset, length: totalLength, params });
      } catch (cause) {
        if (cause instanceof RetikzExtensionError) throw cause;

        throw new RetikzExtensionError({
          code: RetikzExtensionErrorCode.ResolveInvalid,
          message: `Ribbon width profile '${width.name}' widthAt failed at offset ${String(offset)}.`,
          details: { length: totalLength, offset, profile: width.name },
          cause,
        });
      }

      assertRibbonWidth(rawWidth, `profile "${width.name}" at offset ${offset}`);
      return rawWidth;
    };
  }

  const { width } = resolution;
  if (width.kind === 'fixed') return () => width.value;
  if (width.kind === 'taper')
    return offset => interpolate({ from: width.start, to: width.end, t: offset, mode: width.interpolation });

  const stops = width.stops;
  const mode = width.interpolation;

  return offset => {
    if (offset === 1) return stops[stops.length - 1].value;
    if (offset <= stops[0].offset) return stops[0].value;

    for (let i = 1; i < stops.length; i += 1) {
      const prev = stops[i - 1];
      const next = stops[i];
      if (offset <= next.offset) {
        if (mode !== 'step') {
          if (offset === next.offset) return next.value;
          if (offset === prev.offset) return prev.value;
        }
        const span = next.offset - prev.offset;
        const localT = span === 0 ? 1 : (offset - prev.offset) / span;
        const interpolated = interpolate({ from: prev.value, to: next.value, t: localT, mode });
        assertRibbonWidth(interpolated, `stops profile at offset ${offset}`);
        return interpolated;
      }
    }

    return stops[stops.length - 1].value;
  };
};

/** 计算包含起终点在内的中心线采样点数。`fixed` 直接取配置值，`adaptive` 按总长与误差估算并钳制在 `[2, maxSamples]` 内 */
export const calculateSampleCount = (sampling: CanonicalRibbonSampling, totalLength: number): number => {
  if (sampling.kind === 'fixed') return sampling.samples;
  return Math.max(2, Math.min(sampling.maxSamples, Math.ceil(totalLength / sampling.tolerance) + 1));
};
