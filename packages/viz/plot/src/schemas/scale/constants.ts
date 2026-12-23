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
  Blues: 'blues',
  Greens: 'greens',
  Greys: 'greys',
  Oranges: 'oranges',
  Purples: 'purples',
  Reds: 'reds',
  Viridis: 'viridis',
  Magma: 'magma',
  Inferno: 'inferno',
  Plasma: 'plasma',
  Cividis: 'cividis',
  Turbo: 'turbo',
  BrBG: 'brbg',
  PRGn: 'prgn',
  PiYG: 'piyg',
  PuOr: 'puor',
  RdBu: 'rdbu',
  RdGy: 'rdgy',
  RdYlBu: 'rdylbu',
  RdYlGn: 'rdylgn',
  Spectral: 'spectral',
} as const;

/** 内置命名配色方案名取值 */
export type BuiltinPlotColorScheme = ValueOf<typeof BuiltinPlotColorScheme>;
