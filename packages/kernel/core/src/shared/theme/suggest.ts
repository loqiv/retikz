/** 构造 Token 诊断消息时的附加定位与补充提示 */
export type FormatInvalidTokenOptions = Readonly<{
  /** 诊断关联的字段路径字符串 */
  location?: string;
  /** 附在候选列表之后的补充指引 */
  extraHint?: string;
}>;

/** 计算两段短字符串的 Levenshtein 编辑距离，用于 Token 拼写自愈建议 */
const calculateEditDistance = (source: string, target: string): number => {
  if (source === target) return 0;
  const sourceLength = source.length;
  const targetLength = target.length;
  if (sourceLength === 0) return targetLength;
  if (targetLength === 0) return sourceLength;

  let previousRow = new Array<number>(targetLength + 1);
  let currentRow = new Array<number>(targetLength + 1);
  for (let j = 0; j <= targetLength; j++) previousRow[j] = j;

  for (let i = 1; i <= sourceLength; i++) {
    currentRow[0] = i;
    const sourceCode = source.charCodeAt(i - 1);
    for (let j = 1; j <= targetLength; j++) {
      const cost = sourceCode === target.charCodeAt(j - 1) ? 0 : 1;
      currentRow[j] = Math.min(previousRow[j] + 1, currentRow[j - 1] + 1, previousRow[j - 1] + cost);
    }
    const swap = previousRow;
    previousRow = currentRow;
    currentRow = swap;
  }

  return previousRow[targetLength];
};

/** 从候选列表中查找编辑距离最近的建议项，跳过与原输入完全相同的候选项，无足够相近项时返回 `undefined` */
export const findClosestTokenCandidate = (
  input: string,
  candidates: ReadonlyArray<string>,
  maxDistance = 3,
): string | undefined => {
  const normalized = input.trim();
  let best: string | undefined;
  let bestDistance = maxDistance + 1;

  for (const candidate of candidates) {
    const distance = calculateEditDistance(normalized, candidate);
    if (distance > 0 && distance < bestDistance) {
      bestDistance = distance;
      best = candidate;
    }
  }

  return best;
};

/** 严格解析 `$palette.<name>.<index>` 形式的色板引用，格式非法时返回 `null` */
export const parsePaletteTokenRef = (
  ref: string,
): Readonly<{ name: string; index: number; indexText: string }> | null => {
  if (!ref.startsWith('$palette.')) return null;
  const body = ref.slice('$palette.'.length);
  const parts = body.split('.');
  if (parts.length !== 2) return null;
  const [name, indexText] = parts;
  if (name.length === 0 || !/^(?:0|[1-9]\d*)$/.test(indexText)) return null;
  return { name, index: Number(indexText), indexText };
};

/** 构造包含原始非法引用、拼写建议与可用候选表的自愈诊断消息 */
export const formatInvalidTokenMessage = (
  domain: string,
  rawValue: string,
  candidates: ReadonlyArray<string>,
  options?: FormatInvalidTokenOptions,
): string => {
  const trimmed = rawValue.trim();
  const suggestion = findClosestTokenCandidate(trimmed, candidates);
  const where = options?.location === undefined ? '' : ` at '${options.location}'`;
  const didYouMean = suggestion === undefined ? '' : ` Did you mean '${suggestion}'?`;
  const available =
    candidates.length > 0 ? ` Available ${domain} tokens: ${candidates.join(', ')}.` : ` No ${domain} tokens defined.`;
  const hint = options?.extraHint === undefined ? '' : ` ${options.extraHint}`;
  return `Invalid ${domain} token '${rawValue}'${where}.${didYouMean}${available}${hint}`;
};

/** 构造色板名缺失时的自愈诊断消息（仅按色板名计算拼写距离，并保留原始合法索引） */
export const formatInvalidPaletteTokenMessage = (
  rawValue: string,
  paletteName: string,
  indexText: string,
  paletteNames: ReadonlyArray<string>,
  options?: Readonly<{ location?: string }>,
): string => {
  const closestName = paletteName.length > 0 ? findClosestTokenCandidate(paletteName, paletteNames) : undefined;
  const suggestedIndex = /^(?:0|[1-9]\d*)$/.test(indexText) ? indexText : '0';
  const where = options?.location === undefined ? '' : ` at '${options.location}'`;
  const didYouMean = closestName === undefined ? '' : ` Did you mean '$palette.${closestName}.${suggestedIndex}'?`;
  const available =
    paletteNames.length > 0 ? ` Available palettes: ${paletteNames.join(', ')}.` : ' No palettes defined.';
  return `Invalid palette token '${rawValue}'${where}.${didYouMean}${available}`;
};
