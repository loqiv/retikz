import { assertPlainDataContainers, mergeDefinedProperties } from '@retikz/foundation';
import type { PropertyPath, JsonObject, JsonValue } from '@retikz/foundation';

import type { ShapeDefinition } from '../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import type { ProviderRegistry } from '../../providers';
import { requireProviderDefinition } from '../../providers';
import type { IRNode, IRShapeRef } from '../../schemas';
import { BuiltinShape } from '../../schemas';
import { parseProviderPayload, guardProviderOutput } from '../provider';
import type { CanonicalNodeShape } from './types';

/** 节点形状解析所需的输入与缩放参数 */
type InputNodeShapeResolve = {
  /** 待解析节点 */
  node: Pick<IRNode, 'shape' | 'cornerRadius'>;
  /** 形状定义注册表 */
  shapeRegistry: ProviderRegistry<ShapeDefinition>;
  /** x 轴缩放 */
  scaleX: number;
  /** y 轴缩放 */
  scaleY: number;
  /** 当前节点的 IR 路径，用于形状参数校验错误定位 */
  irPath?: PropertyPath;
};

/** 形状简写展开后的定义名称与参数 */
type NodeShapePresetResolution = {
  /** 实际查询的形状定义名称 */
  type: string;
  /** 交给形状定义解析的 JSON 参数对象 */
  params: JsonObject;
};

/** 将节点形状简写展开为定义名称与参数，缺省形状为矩形；若注册表中存在自定义同名定义则优先命中自定义注册项 */
export const resolveNodeShapePreset = (
  shape: IRNode['shape'],
  shapeRegistry: ProviderRegistry<ShapeDefinition>,
): NodeShapePresetResolution => {
  if (shape === undefined) return { type: BuiltinShape.Rectangle, params: {} };
  if (typeof shape === 'string') {
    if (shapeRegistry.has(shape)) return { type: shape, params: {} };
    if (shape === BuiltinShape.Circle) return { type: BuiltinShape.Ellipse, params: { circumscribe: 'equal' } };
    if (shape === BuiltinShape.Diamond) return { type: BuiltinShape.Polygon, params: { sides: 4, rotate: 0 } };
    return { type: shape, params: {} };
  }

  const ref: IRShapeRef = shape;
  if (shapeRegistry.has(ref.type)) return { type: ref.type, params: ref.params ?? {} };

  if (ref.type === BuiltinShape.Circle) {
    const rawParams: Record<string, unknown> = ref.params ?? {};
    const unsupported = Object.keys(rawParams).filter(key => rawParams[key] !== undefined);
    if (unsupported.length > 0) {
      throw new RetikzCoreError(
        RetikzCoreErrorCode.Resolve,
        `Circle shape preset does not accept params; received ${unsupported.join(', ')}`,
      );
    }

    return { type: BuiltinShape.Ellipse, params: { circumscribe: 'equal' } };
  }

  if (ref.type === BuiltinShape.Diamond) {
    const rawParams = ref.params ?? {};
    const definedParams = mergeDefinedProperties<JsonObject>([rawParams]) as JsonObject;
    const unsupported = Object.keys(definedParams).filter(key => key !== 'aspectRatio' && key !== 'cornerRadius');
    if (unsupported.length > 0) {
      throw new RetikzCoreError(
        RetikzCoreErrorCode.Resolve,
        `Diamond shape only accepts aspectRatio and cornerRadius; received ${unsupported.join(', ')}`,
      );
    }

    return { type: BuiltinShape.Polygon, params: { sides: 4, rotate: 0, ...definedParams } };
  }

  return { type: ref.type, params: ref.params ?? {} };
};

/** 递归将 JSON 值里的数值叶子乘以 factor */
const scaleJsonNumbers = (value: JsonValue, factor: number): JsonValue => {
  if (typeof value === 'number') return value * factor;
  if (Array.isArray(value)) return value.map(childValue => scaleJsonNumbers(childValue, factor));
  if (value !== null && typeof value === 'object') {
    const out: Record<string, JsonValue> = {};
    for (const [key, childValue] of Object.entries(value)) {
      const scaled = scaleJsonNumbers(childValue, factor);
      if (key === '__proto__') {
        Object.defineProperty(out, key, { value: scaled, enumerable: true, configurable: true, writable: true });
      } else {
        out[key] = scaled;
      }
    }
    return out;
  }

  return value;
};

/** 查找节点形状定义、解析参数并应用节点缩放；未提供 `scaleParams` 时将参数内数值乘以两轴缩放几何均值 */
export const resolveNodeShape = (input: InputNodeShapeResolve): CanonicalNodeShape => {
  const { node, shapeRegistry, scaleX, scaleY, irPath = [] } = input;
  const { type: shapeName, params: rawShapeParams } = resolveNodeShapePreset(node.shape, shapeRegistry);
  const shapeParamsPath = [...irPath, 'shape', 'params'];
  const shapeDefinition = requireProviderDefinition(shapeRegistry, shapeName);
  const parsedShapeParams: JsonObject = parseProviderPayload({
    capability: 'shape',
    providerName: shapeName,
    irPath: shapeParamsPath,
    payloadName: 'params',
    schema: shapeDefinition.paramsSchema,
    value: rawShapeParams,
  });
  const mergedShapeParams: JsonObject =
    (shapeName === BuiltinShape.Rectangle || shapeName === BuiltinShape.Polygon) &&
    node.cornerRadius !== undefined &&
    (parsedShapeParams as Record<string, unknown>).cornerRadius === undefined
      ? { ...parsedShapeParams, cornerRadius: node.cornerRadius }
      : parsedShapeParams;

  const shapeScale =
    scaleX === scaleY
      ? scaleX
      : Number.isFinite(scaleX * scaleY)
        ? Math.sqrt(scaleX * scaleY)
        : Math.sqrt(scaleX) * Math.sqrt(scaleY);
  const noScale = scaleX === 1 && scaleY === 1;
  let shapeParams: JsonObject;
  if (noScale) {
    shapeParams = mergedShapeParams;
  } else if (shapeDefinition.scaleParams === undefined) {
    shapeParams = Object.fromEntries(
      Object.entries(mergedShapeParams).map(([key, childValue]) => [key, scaleJsonNumbers(childValue, shapeScale)]),
    );
  } else {
    const scaleParams = shapeDefinition.scaleParams;
    shapeParams = guardProviderOutput(`Shape '${shapeName}' scaleParams`, () => {
      const scaled = scaleParams.call(shapeDefinition, mergedShapeParams, scaleX, scaleY);
      // 保留扩展输出容器的致命错误边界，不对已解析字段重跑 Source 转换
      assertPlainDataContainers(scaled);
      return scaled;
    });
  }

  return { name: shapeName, definition: shapeDefinition, params: shapeParams };
};
