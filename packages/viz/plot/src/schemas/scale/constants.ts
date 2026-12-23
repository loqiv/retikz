import { BuiltinDataScale } from '@retikz/data';
import type { ValueOf } from '@retikz/foundation';

/** 内置比例尺类型集合，用于自定义比例尺排除内置保留标识 */
export const BUILTIN_SCALE_TYPES: ReadonlySet<string> = new Set<string>(Object.values(BuiltinDataScale));

/** 连续位置比例尺定义域留白单位常量 */
export const PlotDomainPaddingKind = {
  /** 按比例尺输出范围单位计算留白 */
  Range: 'range',
  /** 按源定义域跨度的比例计算留白 */
  Ratio: 'ratio',
} as const;

/** 位置比例尺定义域留白单位取值 */
export type PlotDomainPaddingKind = ValueOf<typeof PlotDomainPaddingKind>;

/** 内置命名配色方案名 */
export const BuiltinPlotColorScheme = {
  /** 单色顺序蓝色阶 */
  Blues: 'blues',
  /** 单色顺序绿色阶 */
  Greens: 'greens',
  /** 单色顺序灰色阶 */
  Greys: 'greys',
  /** 单色顺序橙色阶 */
  Oranges: 'oranges',
  /** 单色顺序紫色阶 */
  Purples: 'purples',
  /** 单色顺序红色阶 */
  Reds: 'reds',
  /** 感知均匀紫蓝绿黄顺序色阶 Viridis */
  Viridis: 'viridis',
  /** 感知均匀黑紫橙黄顺序色阶 Magma */
  Magma: 'magma',
  /** 感知均匀黑紫红黄顺序色阶 Inferno */
  Inferno: 'inferno',
  /** 感知均匀蓝紫橙黄顺序色阶 Plasma */
  Plasma: 'plasma',
  /** 色觉无障碍蓝黄顺序色阶 Cividis */
  Cividis: 'cividis',
  /** 改进型彩虹顺序色阶 Turbo */
  Turbo: 'turbo',
  /** 棕绿发散色阶 BrBG */
  BrBG: 'brbg',
  /** 紫绿发散色阶 PRGn */
  PRGn: 'prgn',
  /** 粉绿发散色阶 PiYG */
  PiYG: 'piyg',
  /** 紫橙发散色阶 PuOr */
  PuOr: 'puor',
  /** 红蓝发散色阶 RdBu */
  RdBu: 'rdbu',
  /** 红灰发散色阶 RdGy */
  RdGy: 'rdgy',
  /** 红黄蓝发散色阶 RdYlBu */
  RdYlBu: 'rdylbu',
  /** 红黄绿发散色阶 RdYlGn */
  RdYlGn: 'rdylgn',
  /** 光谱发散色阶 Spectral */
  Spectral: 'spectral',
} as const;

/** 内置命名配色方案名取值 */
export type BuiltinPlotColorScheme = ValueOf<typeof BuiltinPlotColorScheme>;
