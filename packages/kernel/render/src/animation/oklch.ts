import { parseStaticCssColor } from '@retikz/foundation';
import { clamp, DEG_TO_RAD, RAD_TO_DEG } from '@retikz/math';

/** 线性 sRGB 三元组（各 0..1）+ alpha（0..1） */
type LinearRgb = { r: number; g: number; b: number; alpha: number };

/** oklch 三元组：L 0..1、C ≥0、H 角度（度）+ alpha（0..1） */
type Oklch = { L: number; C: number; H: number; alpha: number };

/** sRGB gamma 分量 → 线性分量 */
const gammaToLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** 线性分量 → sRGB gamma 分量 */
const linearToGamma = (c: number): number => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

const clamp01 = (n: number): number => clamp(n, 0, 1);

const CSS_DECIMAL_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

/** 严格解析 CSS alpha 分量（十进制 `0..1` 或百分比）；缺省返回 `1`，非法返回 `null` */
const parseAlpha = (raw: string | undefined): number | null => {
  if (raw === undefined) return 1;
  const isPercent = raw.endsWith('%');
  const numericText = isPercent ? raw.slice(0, -1) : raw;
  if (!CSS_DECIMAL_PATTERN.test(numericText)) return null;
  const value = Number(numericText);
  if (!Number.isFinite(value)) return null;
  return clamp01(isPercent ? value / 100 : value);
};

/** 解析 hex（含 `#rgba` / `#rrggbbaa`）/ rgb(a) 颜色串 → 线性 sRGB + alpha；无法解析返回 null */
const parseToLinear = (color: string): LinearRgb | null => {
  const value = color.trim();
  if (!value.startsWith('#') && !/^rgba?\(/.test(value)) return null;

  const parsed = parseStaticCssColor(value);
  if (!parsed) return null;
  return {
    r: gammaToLinear(parsed.r),
    g: gammaToLinear(parsed.g),
    b: gammaToLinear(parsed.b),
    alpha: parsed.a,
  };
};

/** 解析 `oklch(L C H[ / a])`（L 接受 0..1 或百分比；H 缺省 0；alpha 缺省 1）→ Oklch；非该形态返回 null */
const parseOklchLiteral = (color: string): Oklch | null => {
  const match = /^oklch\(([^)]+)\)$/i.exec(color.trim());
  if (!match) return null;

  const slashParts = match[1].split('/');
  if (slashParts.length > 2) return null;

  const channelParts = slashParts[0].trim().split(/\s+/).filter(Boolean);
  if (channelParts.length < 2 || channelParts.length > 3) return null;

  let alphaRaw: string | undefined;
  if (slashParts.length === 2) {
    const trimmedAlpha = slashParts[1].trim();
    if (trimmedAlpha.length === 0 || /\s/.test(trimmedAlpha)) return null;
    alphaRaw = trimmedAlpha;
  }

  const L = channelParts[0].endsWith('%') ? parseFloat(channelParts[0]) / 100 : parseFloat(channelParts[0]);
  const C = parseFloat(channelParts[1]);
  const H = channelParts.length >= 3 ? parseFloat(channelParts[2]) : 0;
  if (!Number.isFinite(L) || !Number.isFinite(C) || !Number.isFinite(H)) return null;

  const alpha = parseAlpha(alphaRaw);
  if (alpha === null) return null;

  return { L, C, H, alpha };
};

/** 线性 sRGB → oklch（保留 alpha） */
const linearToOklch = ({ r, g, b, alpha }: LinearRgb): Oklch => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const okL = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const okA = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const okB = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.hypot(okA, okB);
  const H = Math.atan2(okB, okA) * RAD_TO_DEG;

  return { L: okL, C, H: (H + 360) % 360, alpha };
};

/** byte（0..255）→ 两位 hex */
const byteToHex = (n: number): string =>
  Math.round(clamp01(n) * 255)
    .toString(16)
    .padStart(2, '0');

/** oklch → sRGB gamma hex（钳到 gamut）；alpha<1 时输出 `#rrggbbaa`，否则 `#rrggbb` */
const oklchToHex = ({ L, C, H, alpha }: Oklch): string => {
  const rad = H * DEG_TO_RAD;
  const a = C * Math.cos(rad);
  const b = C * Math.sin(rad);
  const l_ = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lr = 4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_;
  const lg = -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_;
  const lb = -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_;
  const toByte = (linear: number): string => byteToHex(linearToGamma(clamp01(linear)));
  const rgb = `#${toByte(lr)}${toByte(lg)}${toByte(lb)}`;

  return alpha < 1 ? `${rgb}${byteToHex(alpha)}` : rgb;
};

/** 解析任意支持的颜色串 → oklch；无法解析返回 null */
const colorToOklch = (color: string): Oklch | null => {
  const literal = parseOklchLiteral(color);
  if (literal) return literal;

  const linear = parseToLinear(color);

  return linear ? linearToOklch(linear) : null;
};

/** 取 from→to 的最短色相差（处理 360° 环绕） */
const hueDelta = (from: number, to: number): number => {
  const diff = ((((to - from) % 360) + 540) % 360) - 180;
  return diff;
};

/** 在 oklch 空间按 t 插值两端点（含 L/C/H 环绕 + alpha） */
const lerpOklch = (a: Oklch, b: Oklch, t: number): Oklch => ({
  L: a.L + (b.L - a.L) * t,
  C: a.C + (b.C - a.C) * t,
  H: a.H + hueDelta(a.H, b.H) * t,
  alpha: a.alpha + (b.alpha - a.alpha) * t,
});

/** 创建复用的 OKLCH 颜色插值器，预解析两端点避免在采样循环中重复解析 */
export const createColorOklchInterpolator = (from: string, to: string): ((t: number) => string) => {
  const a = colorToOklch(from);
  const b = colorToOklch(to);
  if (!a || !b) return t => (t < 0.5 ? from : to);

  const dL = b.L - a.L;
  const dC = b.C - a.C;
  const dH = hueDelta(a.H, b.H);
  const dAlpha = b.alpha - a.alpha;
  return t => oklchToHex({ L: a.L + dL * t, C: a.C + dC * t, H: a.H + dH * t, alpha: a.alpha + dAlpha * t });
};

/**
 * 在 OKLCH 颜色空间内插值两个颜色，返回十六进制 sRGB 颜色（含透明度时输出 `#rrggbbaa`）
 * @description 若任一端点无法解析为 OKLCH（如命名色或 HSL），则回退为离散切换：`t < 0.5` 返回 `from`，否则返回 `to`
 * @param from 起始颜色字符串
 * @param to 目标颜色字符串
 * @param t 归一化插值进度（`[0, 1]`）
 * @returns 插值后的颜色字符串
 */
export const lerpColorOklch = (from: string, to: string, t: number): string => {
  const a = colorToOklch(from);
  const b = colorToOklch(to);
  if (!a || !b) return t < 0.5 ? from : to;

  return oklchToHex(lerpOklch(a, b, t));
};
