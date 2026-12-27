import type { ShapeDefinition } from '../../contract';
import { BuiltinShape } from '../../schemas';
import { buildProviderRegistry } from '../registry';
import { ellipseShape } from './ellipse';
import { polygonShape } from './polygon';
import { rectangleShape } from './rectangle';

/** 内置 shape 预设保留名称，禁止通过自定义形状注册覆盖 */
const RESERVED_SHAPE_NAMES: ReadonlySet<string> = new Set([BuiltinShape.Circle, BuiltinShape.Diamond]);

/** 内置 shape provider 注册项；circle / diamond 是 IR 内置 shape preset，不占独立 provider key */
export const BUILTIN_SHAPES: ReadonlyMap<string, ShapeDefinition> = new Map([
  [rectangleShape.name, rectangleShape],
  [ellipseShape.name, ellipseShape],
  [polygonShape.name, polygonShape],
]);

/**
 * 构建节点形状（shape）定义注册表（内置形状先注册，自定义形状后注册）
 * @param shapes 可选的自定义节点形状定义列表
 * @returns 按名称索引的只读形状注册表
 * @throws 存在重复名称、覆盖内置形状或占用内置预设保留名（`circle`/`diamond`）时抛出 `RetikzCoreError`
 */
export const resolveShapeRegistry = (shapes?: ReadonlyArray<ShapeDefinition>): ReadonlyMap<string, ShapeDefinition> =>
  buildProviderRegistry({
    capability: 'shape',
    builtins: BUILTIN_SHAPES,
    reservedKeys: RESERVED_SHAPE_NAMES,
    custom: shapes,
    keyOf: definition => definition.name,
  });
