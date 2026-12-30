import { CSS_NAMED_COLOR_HEX } from './color-names';
import { RetikzFoundationError, RetikzFoundationErrorCode } from './error';

const NUMBER_SOURCE = String.raw`[+-]?(?:\d+\.\d+|\.\d+|\d+)(?:[eE][+-]?\d+)?`;

const NUMBER_PATTERN = new RegExp(`^${NUMBER_SOURCE}$`);

const PERCENTAGE_PATTERN = new RegExp(`^(${NUMBER_SOURCE})%$`);

const ANGLE_PATTERN = new RegExp(`^(${NUMBER_SOURCE})(deg|grad|rad|turn)?$`);

const ASCII_WHITESPACE_PATTERN = /[\t\n\f\r ]+/;

const ASCII_TRIM_START_PATTERN = /^[\t\n\f\r ]+/;

const ASCII_TRIM_END_PATTERN = /[\t\n\f\r ]+$/;

const ASCII_UPPER_PATTERN = /[A-Z]/g;

const HEX_COLOR_PATTERN = /^(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/;

const COLOR_FUNCTION_PATTERN = /^([a-z]+)\(([\s\S]*)\)$/;

const OKLCH_CHROMA_PERCENT_SCALE = 0.4;

/** 标准 CSS Color 4 命名颜色关键字联合 */
export type CssNamedColor = keyof typeof CSS_NAMED_COLOR_HEX;

/** 归一化的 sRGB 颜色与不透明度 */
export type ParsedCssColor = {
  /** 红色通道，范围 `[0, 1]` */
  r: number;
  /** 绿色通道，范围 `[0, 1]` */
  g: number;
  /** 蓝色通道，范围 `[0, 1]` */
  b: number;
  /** 不透明度，范围 `[0, 1]` */
  a: number;
};

type ColorFunctionKind = 'rgb' | 'hsl' | 'oklch';

/** 仅按 ASCII 范围折叠大写字母，避免 Unicode 大小写映射误接受非 ASCII 字符 */
const toAsciiLowerCase = (value: string): string =>
  value.replace(ASCII_UPPER_PATTERN, char => String.fromCharCode(char.charCodeAt(0) + 32));

/** 只移除 CSS 语法允许的 ASCII whitespace */
const trimAsciiWhitespace = (value: string): string =>
  value.replace(ASCII_TRIM_START_PATTERN, '').replace(ASCII_TRIM_END_PATTERN, '');

/** 把数值限制到闭区间 */
const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** 将线性 sRGB 分量转为 gamma 编码的 sRGB 分量 */
const linearToSrgb = (channel: number): number => {
  if (channel <= 0) return 0;
  if (channel >= 1) return 1;
  return channel <= 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055;
};

/** 解析有限 CSS number */
const parseNumber = (token: string): number | null => {
  if (!NUMBER_PATTERN.test(token)) return null;
  const value = Number(token);
  return Number.isFinite(value) ? value : null;
};

/** 解析 CSS percentage */
const parsePercentage = (token: string): number | null => {
  const match = PERCENTAGE_PATTERN.exec(token);
  if (!match) return null;

  const value = Number(match[1]);

  return Number.isFinite(value) ? value : null;
};

/** 解析并归一化 alpha */
const parseAlpha = (token: string, allowNone: boolean): number | null => {
  if (allowNone && token === 'none') return 0;

  const percentage = parsePercentage(token);
  if (percentage !== null) return clamp(percentage / 100, 0, 1);

  const number = parseNumber(token);

  return number === null ? null : clamp(number, 0, 1);
};

/** 解析 RGB 通道；旧逗号语法要求三通道同为数值或同为百分比，现代空格语法允许混用数值、百分比与 `none` */
const parseRgbChannels = (tokens: ReadonlyArray<string>, allowModern: boolean): [number, number, number] | null => {
  if (tokens.length !== 3) return null;

  if (!allowModern) {
    const p0 = parsePercentage(tokens[0]);
    const p1 = parsePercentage(tokens[1]);
    const p2 = parsePercentage(tokens[2]);
    if (p0 !== null && p1 !== null && p2 !== null) {
      return [clamp(p0 / 100, 0, 1), clamp(p1 / 100, 0, 1), clamp(p2 / 100, 0, 1)];
    }

    const n0 = parseNumber(tokens[0]);
    const n1 = parseNumber(tokens[1]);
    const n2 = parseNumber(tokens[2]);
    if (n0 !== null && n1 !== null && n2 !== null) {
      return [clamp(n0 / 255, 0, 1), clamp(n1 / 255, 0, 1), clamp(n2 / 255, 0, 1)];
    }

    return null;
  }

  const parsed: Array<number> = [];
  for (const token of tokens) {
    if (token === 'none') {
      parsed.push(0);
      continue;
    }
    const percentage = parsePercentage(token);
    if (percentage !== null) {
      parsed.push(clamp(percentage / 100, 0, 1));
      continue;
    }
    const number = parseNumber(token);
    if (number !== null) {
      parsed.push(clamp(number / 255, 0, 1));
      continue;
    }
    return null;
  }

  return [parsed[0], parsed[1], parsed[2]];
};

/** 解析 hue 并归一化到 0~360 度 */
const parseHue = (token: string, allowNone: boolean): number | null => {
  if (allowNone && token === 'none') return 0;

  const match = ANGLE_PATTERN.exec(token);
  if (!match) return null;

  const raw = Number(match[1]);
  if (!Number.isFinite(raw)) return null;

  const unit = match.at(2);
  let degrees: number;
  switch (unit) {
    case 'turn':
      degrees = (raw % 1) * 360;
      break;
    case 'rad':
      degrees = ((raw % (2 * Math.PI)) * 180) / Math.PI;
      break;
    case 'grad':
      degrees = (raw % 400) * 0.9;
      break;
    default:
      degrees = raw % 360;
      break;
  }

  return ((degrees % 360) + 360) % 360;
};

/** 按 CSS HSL 算法转换为归一化 sRGB */
const hslToRgb = (hue: number, saturation: number, lightness: number): [number, number, number] => {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const sector = hue / 60;
  const intermediate = chroma * (1 - Math.abs((sector % 2) - 1));
  let channels: [number, number, number];
  if (sector < 1) channels = [chroma, intermediate, 0];
  else if (sector < 2) channels = [intermediate, chroma, 0];
  else if (sector < 3) channels = [0, chroma, intermediate];
  else if (sector < 4) channels = [0, intermediate, chroma];
  else if (sector < 5) channels = [intermediate, 0, chroma];
  else channels = [chroma, 0, intermediate];

  const offset = lightness - chroma / 2;

  return [clamp(channels[0] + offset, 0, 1), clamp(channels[1] + offset, 0, 1), clamp(channels[2] + offset, 0, 1)];
};

/** 解析 HSL 的饱和度或亮度通道；现代空格语法额外支持无单位数值（`0..100`）与 `none` */
const parseHslComponent = (token: string, allowModern: boolean): number | null => {
  if (allowModern && token === 'none') return 0;

  const percentage = parsePercentage(token);
  if (percentage !== null) return clamp(percentage / 100, 0, 1);

  if (allowModern) {
    const number = parseNumber(token);
    if (number !== null) return clamp(number / 100, 0, 1);
  }

  return null;
};

/** 解析 HSL 三通道 */
const parseHslChannels = (tokens: ReadonlyArray<string>, allowModern: boolean): [number, number, number] | null => {
  if (tokens.length !== 3) return null;

  const hue = parseHue(tokens[0], allowModern);
  const saturation = parseHslComponent(tokens[1], allowModern);
  const lightness = parseHslComponent(tokens[2], allowModern);
  if (hue === null || saturation === null || lightness === null) return null;

  return hslToRgb(hue, saturation, lightness);
};

/** 按 CSS Color 4 将 OKLCH 转换为归一化 sRGB，超出色域的线性分量夹紧到 `[0, 1]` */
const oklchToSrgb = (lightness: number, chroma: number, hueDeg: number): [number, number, number] => {
  if (chroma === 0) {
    const channel = linearToSrgb(lightness ** 3);
    return [channel, channel, channel];
  }
  const rad = (hueDeg * Math.PI) / 180;
  const a = chroma * Math.cos(rad);
  const b = chroma * Math.sin(rad);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linearR = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const linearG = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const linearB = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  return [linearToSrgb(linearR), linearToSrgb(linearG), linearToSrgb(linearB)];
};

/** 解析 CSS Color 4 `oklch(L C H)` 三通道（支持 `none`、百分比与角度单位） */
const parseOklchChannels = (tokens: ReadonlyArray<string>): [number, number, number] | null => {
  if (tokens.length !== 3) return null;

  let lightness: number | null;
  if (tokens[0] === 'none') {
    lightness = 0;
  } else {
    const percentage = parsePercentage(tokens[0]);
    if (percentage !== null) {
      lightness = clamp(percentage / 100, 0, 1);
    } else {
      const number = parseNumber(tokens[0]);
      lightness = number === null ? null : clamp(number, 0, 1);
    }
  }

  let chroma: number | null;
  if (tokens[1] === 'none') {
    chroma = 0;
  } else {
    const percentage = parsePercentage(tokens[1]);
    if (percentage !== null) {
      chroma = Math.max(0, (percentage / 100) * OKLCH_CHROMA_PERCENT_SCALE);
    } else {
      const number = parseNumber(tokens[1]);
      chroma = number === null ? null : Math.max(0, number);
    }
  }

  const hue = parseHue(tokens[2], true);
  if (lightness === null || chroma === null || hue === null) return null;

  return oklchToSrgb(lightness, chroma, hue);
};

/** 解析 legacy 逗号函数（仅支持 `rgb`/`rgba`/`hsl`/`hsla`） */
const parseLegacyFunction = (kind: Exclude<ColorFunctionKind, 'oklch'>, body: string): ParsedCssColor | null => {
  if (body.includes('/')) return null;

  const tokens = body.split(',').map(trimAsciiWhitespace);
  if ((tokens.length !== 3 && tokens.length !== 4) || tokens.some(token => token.length === 0)) return null;

  const channels =
    kind === 'rgb' ? parseRgbChannels(tokens.slice(0, 3), false) : parseHslChannels(tokens.slice(0, 3), false);
  if (!channels) return null;

  const alpha = tokens.length === 4 ? parseAlpha(tokens[3], false) : 1;

  return alpha === null ? null : { r: channels[0], g: channels[1], b: channels[2], a: alpha };
};

/** 解析现代空格分隔函数（支持 `rgb`/`rgba`/`hsl`/`hsla`/`oklch`） */
const parseModernFunction = (kind: ColorFunctionKind, body: string): ParsedCssColor | null => {
  const slashParts = body.split('/');
  if (slashParts.length > 2) return null;

  const channelText = trimAsciiWhitespace(slashParts[0]);
  const tokens = channelText.length === 0 ? [] : channelText.split(ASCII_WHITESPACE_PATTERN);
  let channels: [number, number, number] | null;
  switch (kind) {
    case 'rgb':
      channels = parseRgbChannels(tokens, true);
      break;
    case 'hsl':
      channels = parseHslChannels(tokens, true);
      break;
    case 'oklch':
      channels = parseOklchChannels(tokens);
      break;
  }
  if (!channels) return null;

  const alphaToken = slashParts.length === 2 ? trimAsciiWhitespace(slashParts[1]) : undefined;
  if (alphaToken !== undefined && alphaToken.length === 0) return null;

  const alpha = alphaToken === undefined ? 1 : parseAlpha(alphaToken, true);

  return alpha === null ? null : { r: channels[0], g: channels[1], b: channels[2], a: alpha };
};

/** 解析十六进制 CSS color */
const parseHexColor = (value: string): ParsedCssColor | null => {
  const hex = value.slice(1);
  if (!HEX_COLOR_PATTERN.test(hex)) return null;

  const expanded = hex.length <= 4 ? [...hex].map(char => `${char}${char}`).join('') : hex;
  const hasAlpha = expanded.length === 8;

  return {
    r: Number.parseInt(expanded.slice(0, 2), 16) / 255,
    g: Number.parseInt(expanded.slice(2, 4), 16) / 255,
    b: Number.parseInt(expanded.slice(4, 6), 16) / 255,
    a: hasAlpha ? Number.parseInt(expanded.slice(6, 8), 16) / 255 : 1,
  };
};

/**
 * 解析不依赖宿主环境的静态 CSS 颜色字符串
 * @description 支持命名颜色、`transparent`、十六进制，逗号或空格分隔的 `rgb`/`rgba`/`hsl`/`hsla`（现代空格语法支持混合单位与 `none`），以及 CSS Color 4 的 `oklch(...)`（超 sRGB 色域分量按 `[0, 1]` 夹紧）；不解析 `currentColor` 或 `var(...)` 等依赖运行环境的表达式
 * @param input 静态 CSS 颜色字符串
 * @returns 归一化的 sRGB 通道与不透明度；无效或不支持时返回 `null`
 */
export const parseStaticCssColor = (input: string): ParsedCssColor | null => {
  const value = toAsciiLowerCase(trimAsciiWhitespace(input));
  if (value.length === 0) return null;
  if (value === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  if (value.startsWith('#')) return parseHexColor(value);
  if (Object.hasOwn(CSS_NAMED_COLOR_HEX, value)) {
    const named = (CSS_NAMED_COLOR_HEX as Readonly<Record<string, number>>)[value];
    return {
      r: ((named >> 16) & 0xff) / 255,
      g: ((named >> 8) & 0xff) / 255,
      b: (named & 0xff) / 255,
      a: 1,
    };
  }

  const functionMatch = COLOR_FUNCTION_PATTERN.exec(value);
  if (!functionMatch) return null;

  const name = functionMatch[1];
  const body = functionMatch[2];
  let kind: ColorFunctionKind;
  if (name === 'rgb' || name === 'rgba') kind = 'rgb';
  else if (name === 'hsl' || name === 'hsla') kind = 'hsl';
  else if (name === 'oklch') kind = 'oklch';
  else return null;

  if (body.includes(',')) {
    return kind === 'oklch' ? null : parseLegacyFunction(kind, body);
  }
  return parseModernFunction(kind, body);
};

/**
 * 将静态 CSS 前景色按权重预合成到不透明底色上
 * @description 前景自身不透明度与 `weight` 相乘作为有效不透明度，再按 sRGB source-over 与 `backdrop` 混合，得到不含透明度的颜色
 * @param foreground 可含透明度的静态 CSS 前景色
 * @param backdrop 必须完全不透明的静态 CSS 底色
 * @param weight 闭区间 `[0, 1]` 内的有限合成权重
 * @returns 六位小写十六进制不透明颜色
 * @throws 颜色不支持、底色含透明度或权重越界时抛出 `RetikzFoundationError`
 */
export const compositeOpaqueColor = (foreground: string, backdrop: string, weight: number): `#${string}` => {
  // 创建颜色原子输入错误
  const createColorError = (
    input: 'foreground' | 'backdrop' | 'weight',
    value: string | number,
    message: string,
  ): RetikzFoundationError =>
    new RetikzFoundationError({
      code: RetikzFoundationErrorCode.Color,
      message,
      details: { input, value },
    });

  // 把归一化 sRGB 通道格式化为两位小写十六进制，补偿浮点归一化在半整数边界的向下漂移
  const formatChannel = (channel: number): string =>
    Math.round(clamp(channel, 0, 1) * 255 + 1e-12)
      .toString(16)
      .padStart(2, '0');

  if (!Number.isFinite(weight) || weight < 0 || weight > 1) {
    throw createColorError('weight', weight, 'compositeOpaqueColor: weight must be a finite number in [0, 1].');
  }

  const parsedForeground = parseStaticCssColor(foreground);
  if (parsedForeground === null) {
    throw createColorError(
      'foreground',
      foreground,
      `compositeOpaqueColor: unsupported static foreground '${foreground}'.`,
    );
  }

  const parsedBackdrop = parseStaticCssColor(backdrop);
  if (parsedBackdrop === null) {
    throw createColorError('backdrop', backdrop, `compositeOpaqueColor: unsupported static backdrop '${backdrop}'.`);
  }

  if (parsedBackdrop.a !== 1) {
    throw createColorError('backdrop', backdrop, `compositeOpaqueColor: backdrop '${backdrop}' must be opaque.`);
  }

  const effectiveAlpha = parsedForeground.a * weight;
  const red = parsedForeground.r * effectiveAlpha + parsedBackdrop.r * (1 - effectiveAlpha);
  const green = parsedForeground.g * effectiveAlpha + parsedBackdrop.g * (1 - effectiveAlpha);
  const blue = parsedForeground.b * effectiveAlpha + parsedBackdrop.b * (1 - effectiveAlpha);

  return `#${formatChannel(red)}${formatChannel(green)}${formatChannel(blue)}`;
};
