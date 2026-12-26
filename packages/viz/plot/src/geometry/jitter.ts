/** 稳定的 32 位伪随机序列；只由显式 seed 与调用顺序决定，相差 `2 ** 32` 的 seed 产出逐比特相同序列 */
export const createDeterministicRandom = (seed: number): (() => number) => {
  let state = seed | 0;
  return () => {
    // 每次更新保持 32 位环绕，避免长序列累加越过安全整数范围
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);

    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

/** 以有限项近似标准正态分布累积分布函数，供截断正态的分位数求解使用 */
const calculateNormalCdf = (value: number, sigma: number): number => {
  const normalizedValue = value / sigma;
  const sign = normalizedValue < 0 ? -1 : 1;
  const absoluteValue = Math.abs(normalizedValue);
  const t = 1 / (1 + 0.2316419 * absoluteValue);
  const density = 0.3989422804014327 * Math.exp(-(absoluteValue * absoluteValue) / 2);
  const tail = density * ((((1.330274429 * t - 1.821255978) * t + 1.781477937) * t - 0.356563782) * t + 0.31938153) * t;
  const probability = 1 - tail;

  return sign === 1 ? probability : 1 - probability;
};

/** 用固定次数二分求解 `[-1, 1]` 支持域内的截断正态分位数 */
export const sampleTruncatedNormal = (unit: number, sigma: number): number => {
  const lowerProbability = calculateNormalCdf(-1, sigma);
  const upperProbability = calculateNormalCdf(1, sigma);
  const probability = lowerProbability + unit * (upperProbability - lowerProbability);
  let lower = -1;
  let upper = 1;

  for (let iteration = 0; iteration < 32; iteration += 1) {
    const midpoint = (lower + upper) / 2;
    if (calculateNormalCdf(midpoint, sigma) < probability) {
      lower = midpoint;
    } else {
      upper = midpoint;
    }
  }

  return (lower + upper) / 2;
};
