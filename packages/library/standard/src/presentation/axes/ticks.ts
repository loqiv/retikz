import { enumerateLattice } from '../_shared/lattice';
import { AxesTickExtent, AxesTickSourceKind } from './constants';

interface CanonicalAxesExtent {
  negative: number;
  positive: number;
}

type InputAxesExtent = number | CanonicalAxesExtent;

type InputAxesTickSource =
  | {
      kind: typeof AxesTickSourceKind.Spacing;
      spacing: number;
      extent: AxesTickExtent;
    }
  | {
      kind: typeof AxesTickSourceKind.Values;
      values: Array<number>;
    };

/** 将对称轴长简写展开为显式的正负方向长度 `{ negative, positive }` */
export const resolveAxesExtent = (extent: InputAxesExtent): CanonicalAxesExtent =>
  typeof extent === 'number' ? { negative: extent, positive: extent } : extent;

/** 计算规则刻度在单轴局部数学坐标系中实际覆盖的有符号数值闭区间 */
export const axesTickRangeOf = (
  extent: CanonicalAxesExtent,
  tickExtent: AxesTickExtent,
): { min: number; max: number } => ({
  min: tickExtent === AxesTickExtent.Positive ? 0 : -extent.negative,
  max: tickExtent === AxesTickExtent.Negative ? 0 : extent.positive,
});

/** 枚举单轴实际应绘制的刻度数值，间距模式以原点为基准并排除原点，均过滤距两端小于 `endpointGap` 的刻度；步长格点越界或超限时抛出 `SchemaInvariant` 错误 */
export const enumerateAxesTickValues = (
  source: InputAxesTickSource,
  extent: CanonicalAxesExtent,
  endpointGap: number,
): Array<number> => {
  const values =
    source.kind === AxesTickSourceKind.Values
      ? source.values
      : enumerateLattice({
          ...axesTickRangeOf(extent, source.extent),
          spacing: source.spacing,
          origin: 0,
          includeBoundary: false,
        })
          .filter(value => value.index !== 0)
          .map(value => value.value);

  return values.filter(value => value + extent.negative >= endpointGap && extent.positive - value >= endpointGap);
};
