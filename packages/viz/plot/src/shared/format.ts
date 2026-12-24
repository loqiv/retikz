import { format as d3Format } from 'd3-format';
import { utcFormat as d3UtcFormat } from 'd3-time-format';

/** 按格式串构造数值或 UTC 时间戳格式化函数；格式串非法时直接抛错，由调用方决定报错或回退 */
export const createScalarFormatter = (specifier: string, isTemporal: boolean): ((value: number) => string) => {
  if (isTemporal) {
    const formatter = d3UtcFormat(specifier);
    return value => formatter(new Date(value));
  }
  const formatter = d3Format(specifier);
  return value => formatter(value);
};
