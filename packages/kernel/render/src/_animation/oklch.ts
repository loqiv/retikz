import { parseStaticCssColor } from '@retikz/foundation';
import { clamp, DEG_TO_RAD, RAD_TO_DEG } from '@retikz/math';

/** 线性 sRGB 三元组（各 0..1）+ alpha（0..1） */
type LinearRgb = { r: number; g: number; b: number; alpha: number };

/** oklch 三元组：L 0..1、C ≥0、H 角度（度）+ alpha（0..1） */
type Oklch = { L: number; C: number; H: number; alpha: number };

/** 将 sRGB gamma 分量转为线性光分量 */
const gammaToLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** 将线性光分量转为 sRGB gamma 分量 */
const linearToGamma = (c: number): number => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

const clamp01 = (n: number): number => clamp(n, 0, 1);

const CSS_DECIMAL_PATTERN = /^[+-]?(?:\d+\.\d+|\.\d+|\d+)(?:e[+-]?\d+)?$/i;
const ACHROMATIC_CHROMA_EPSILON = 1e-6;

const parseDecimal = (raw: string): number | null => {
  if (!CSS_DECIMAL_PATTERN.test(raw)) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
};

/** 严格解析 CSS alpha 分量（十进制 `0..1` 或百分比）；缺省返回 `1`，非法返回 `null` */
const parseAlpha = (raw: string | undefined): number | null => {
  if (raw === undefined) return 1;
  const isPercent = raw.endsWith('%');
  const value = parseDecimal(isPercent ? raw.slice(0, -1) : raw);
  if (value === null) return null;
  return clamp01(isPercent ? value / 100 : value);
};

/** 将静态 CSS 颜色字符串解析为线性 sRGB 与透明度；无法解析时返回 `null` */
const parseToLinear = (color: string): LinearRgb | null => {
  const parsed = parseStaticCssColor(color);
  if (!parsed) return null;
  return {
    r: gammaToLinear(parsed.r),
    g: gammaToLinear(parsed.g),
    b: gammaToLinear(parsed.b),
    alpha: parsed.a,
  };
};

/** 解析 `oklch(L C H [/ a])` 字面量；非合法格式返回 `null` */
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

  const lPart = channelParts[0];
  const lIsPercent = lPart.endsWith('%');
  const parsedL = parseDecimal(lIsPercent ? lPart.slice(0, -1) : lPart);
  const parsedC = parseDecimal(channelParts[1]);
  const H = channelParts.length >= 3 ? parseDecimal(channelParts[2]) : 0;
  if (parsedL === null || parsedC === null || H === null) return null;
  const L = clamp01(lIsPercent ? parsedL / 100 : parsedL);
  const C = Math.max(0, parsedC);

  const alpha = parseAlpha(alphaRaw);
  if (alpha === null) return null;

  return { L, C, H, alpha };
};

/** 将线性 sRGB 颜色转换为 OKLCH 并保留透明度 */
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

/** 将归一化通道值转为两位十六进制字符串 */
const byteToHex = (n: number): string =>
  Math.round(clamp01(n) * 255)
    .toString(16)
    .padStart(2, '0');

/** 将 OKLCH 颜色转为十六进制 sRGB 字符串；含透明度时输出 `#rrggbbaa` */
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

/** 将任意受支持的颜色字符串解析为 OKLCH；无法解析时返回 `null` */
const colorToOklch = (color: string): Oklch | null => {
  const literal = parseOklchLiteral(color);
  if (literal) return literal;

  const linear = parseToLinear(color);

  return linear ? linearToOklch(linear) : null;
};

/** 计算两个色相角之间的最短角度差（处理 360° 环绕） */
const calculateHueDelta = (from: number, to: number): number => ((((to - from) % 360) + 540) % 360) - 180;

/** 创建复用的 OKLCH 颜色插值器，预解析两端点避免在采样循环中重复解析 */
export const makeColorOklchInterpolator = (from: string, to: string): ((t: number) => string) => {
  const a = colorToOklch(from);
  const b = colorToOklch(to);
  if (!a || !b) return t => (t < 0.5 ? from : to);

  const aAchromatic = a.C <= ACHROMATIC_CHROMA_EPSILON;
  const bAchromatic = b.C <= ACHROMATIC_CHROMA_EPSILON;
  const startH = aAchromatic ? b.H : a.H;
  const endH = bAchromatic ? a.H : b.H;
  const dL = b.L - a.L;
  const dC = b.C - a.C;
  const dH = aAchromatic || bAchromatic ? 0 : calculateHueDelta(startH, endH);
  const dAlpha = b.alpha - a.alpha;
  return t =>
    oklchToHex({
      L: clamp01(a.L + dL * t),
      C: Math.max(0, a.C + dC * t),
      H: startH + dH * t,
      alpha: clamp01(a.alpha + dAlpha * t),
    });
};

/** 在 OKLCH 空间内插值两个颜色并输出十六进制 sRGB 字符串；任一端点无法静态解析时在中点离散切换 */
export const lerpColorOklch = (from: string, to: string, t: number): string => makeColorOklchInterpolator(from, to)(t);
