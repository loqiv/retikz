import type { OpenString } from '@retikz/foundation';
import type {
  IRPlotBandScale,
  IRPlotCustomScale,
  IRPlotDomainPadding,
  IRPlotLinearScale,
  IRPlotLogScale,
  IRPlotPointScale,
  IRPlotPowScale,
  IRPlotSymlogScale,
} from '@retikz/plot';

/** 位置比例尺可配置的坐标维度（内置 `x` / `y` 或自定义坐标系角色名） */
export type InputPlotScaleDimension = OpenString<'x' | 'y'>;

/** 作者侧内置的位置比例尺类型 */
export type InputPlotPositionScaleType =
  | 'linear'
  | 'time'
  | 'band'
  | 'point'
  | 'log'
  | 'pow'
  | 'sqrt'
  | 'symlog'
  | 'radial';

/** 支持连续定义域配置的内置位置比例尺类型 */
type InputPlotContinuousPositionScaleType = Exclude<InputPlotPositionScaleType, 'band' | 'point'>;

/** 位置比例尺定义域留白输入 */
type InputDomainPadding = IRPlotDomainPadding;

/** 位置比例尺公共输入字段 */
type InputScaleBase = {
  /** 绑定的定位维度；极坐标下 `x` 为角向，`y` 为径向，自定义坐标系可绑定任意角色名 */
  dimension: InputPlotScaleDimension;
  /** 位置留白；分类比例尺保留类别域并压缩输出范围 */
  domainPadding?: InputDomainPadding;
  /**
   * 是否反转输出映射方向；省略或 `false` 时保持原方向
   * @default false
   */
  reverse?: boolean;
};

/** 连续位置比例尺配置 */
type InputContinuousScale = InputScaleBase & {
  /** 显式数值或时间定义域；省略时从绑定数据推断 */
  domain?: IRPlotLinearScale['domain'];
  /** 单值定义域的展开跨度；省略时按比例尺类型默认处理 */
  singleValueSpan?: number;
} & (
    | {
        /** 对数位置比例尺 */
        type: 'log';
        /**
         * 对数底数
         * @default 10
         */
        base?: IRPlotLogScale['base'];
        constant?: never;
        exponent?: never;
      }
    | {
        /** 幂次位置比例尺 */
        type: 'pow';
        base?: never;
        constant?: never;
        /**
         * 幂次指数
         * @default 2
         */
        exponent?: IRPlotPowScale['exponent'];
      }
    | {
        /** 对称对数位置比例尺 */
        type: 'symlog';
        base?: never;
        /**
         * 线性区宽度常数
         * @default 1
         */
        constant?: IRPlotSymlogScale['constant'];
        exponent?: never;
      }
    | {
        /** 除 `log`、`pow` 与 `symlog` 外的连续位置比例尺 */
        type: Exclude<InputPlotContinuousPositionScaleType, 'log' | 'pow' | 'symlog'>;
        base?: never;
        constant?: never;
        exponent?: never;
      }
  );

/** 分类点位比例尺配置 */
type InputPointScale = InputScaleBase & {
  /** 分类点位比例尺类型 */
  type: 'point';
  /** 显式分类定义域优先。省略时按字段 `order` 排序，未指定排序时按首次出现顺序去重 */
  domain?: IRPlotPointScale['domain'];
  /**
   * 首尾外侧留白占步长的比例
   * @default 0.5
   */
  padding?: IRPlotPointScale['padding'];
  /**
   * 首尾留白在范围两端的分配比例
   * @default 0.5
   */
  align?: IRPlotPointScale['align'];
};

/** 分类带宽比例尺配置 */
type InputBandScale = InputScaleBase & {
  /** 分类带宽比例尺类型 */
  type: 'band';
  /** 显式分类定义域优先。省略时按字段 `order` 排序，未指定排序时按首次出现顺序去重 */
  domain?: IRPlotBandScale['domain'];
  /**
   * 相邻带宽间距占步长的比例
   * @default 0.1
   */
  paddingInner?: IRPlotBandScale['paddingInner'];
  /** 首尾外侧留白占步长的比例；省略时等于 `paddingInner` */
  paddingOuter?: IRPlotBandScale['paddingOuter'];
  /**
   * 首尾留白在范围两端的分配比例
   * @default 0.5
   */
  align?: IRPlotBandScale['align'];
};

/** 自定义比例尺配置（运行时须通过 `options.definitions.scales` 与 `positionScaleDescriptors` 注册） */
type InputCustomScale = InputScaleBase & {
  /** 自定义比例尺类型名 */
  type: string & {};
  /** 可选自定义定义域 */
  domain?: IRPlotCustomScale['domain'];
  /** 可选自定义值域 */
  range?: IRPlotCustomScale['range'];
  /** 透传给自定义 `ScaleDefinition.paramsSchema` 的 JSON 参数 */
  params?: IRPlotCustomScale['params'];
};

/** 声明某个坐标维度所用的位置比例尺输入（支持内置与自定义比例尺及自定义坐标角色） */
export type InputPlotScale = InputContinuousScale | InputBandScale | InputPointScale | InputCustomScale;
