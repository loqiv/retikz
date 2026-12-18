import type { IRTarget } from '@retikz/core';
import type { InputPath, InputTarget } from '@retikz/vanilla';
import { normalizePathArrow, parseTargetSugar } from '@retikz/vanilla';

/** 支持 Vanilla 路径简写语法的形状属性子集，目前包含 `arrow` 箭头配置 */
type InputShapeProperties = Pick<InputPath, 'arrow'>;

/**
 * 将持久化形状 IR 类型映射为对应的 Vanilla 输入类型
 * @description 分布式保留原联合类型的全部几何分支，省略固定的 `type` 与 `namespace` 标识字段，替换 `arrow` 以支持路径箭头简写；对于 `center`、`corner1` 与 `corner2` 字段，仅当原分支完整接受 `IRTarget` 时开放 `InputTarget` 简写，其余分支保留原有的字面坐标约束
 * @template TSource 持久化形状的 IR 类型，决定保留的几何分支及允许使用目标简写的定位字段
 */
export type InputShape<TSource> = TSource extends object
  ? {
      [
        TKey in keyof TSource as TKey extends 'type' | 'namespace' | keyof InputShapeProperties ? never : TKey
      ]: TKey extends 'center' | 'corner1' | 'corner2'
        ? IRTarget extends TSource[TKey]
          ? InputTarget
          : TSource[TKey]
        : TSource[TKey];
    } & InputShapeProperties
  : never;

/** 移除 `namespace` 与 `type` 固定标识字段后的持久化形状属性类型 */
type ShapeProperties<TSource> = TSource extends object ? Omit<TSource, 'namespace' | 'type'> : never;

/** 将 Vanilla 形状输入中的 `arrow` 与 `center`/`corner1`/`corner2` 目标简写归一化为标准形状 IR 属性对象，并剔除 `undefined` 字段 */
export const normalizeShapeInput = <TSource>(
  input: InputShape<TSource> & { id?: string },
): ShapeProperties<TSource> => {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (value === undefined) continue;
    if (key === 'arrow') {
      const arrow = normalizePathArrow(value as InputPath['arrow']);
      if (arrow !== undefined) result.arrow = arrow;
      continue;
    }
    result[key] =
      key === 'center' || key === 'corner1' || key === 'corner2' ? parseTargetSugar(value as InputTarget) : value;
  }
  return result as ShapeProperties<TSource>;
};
