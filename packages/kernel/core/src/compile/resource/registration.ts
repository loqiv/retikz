import type { PaintRegistry, RegisterPaint } from './paint';

// 只有标准注册表能按原精度直接接管局部内容
const canonicalRegistrars = new WeakMap<
  RegisterPaint,
  { round: (value: number) => number; importResource: PaintRegistry['importResource'] }
>();

/** 登记标准 PaintRegistry 的 `register` 回调及其导入入口，供沿线标记直接接管局部资源 */
export const recordCanonicalRegistrar = (
  register: RegisterPaint,
  round: (value: number) => number,
  importResource: PaintRegistry['importResource'],
): void => {
  canonicalRegistrars.set(register, { round, importResource });
};

/** 查找与指定 `register` 和舍入函数匹配的标准资源导入器，不匹配时返回 `undefined` */
export const findCanonicalImporter = (register: RegisterPaint, round: (value: number) => number) => {
  const info = canonicalRegistrars.get(register);
  return info?.round === round ? info.importResource : undefined;
};
