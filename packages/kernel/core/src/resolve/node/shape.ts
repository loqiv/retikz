import { assertPlainDataContainers, mergeDefinedProperties } from '@retikz/foundation';
import type { PropertyPath, JsonObject } from '@retikz/foundation';

import type { CanonicalTheme, ShapeDefinition } from '../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import type { ProviderRegistry } from '../../providers';
import { requireProviderDefinition } from '../../providers';
import type { IRNode, IRShapeRef } from '../../schemas';
import { BuiltinShape } from '../../schemas';
import { parseProviderPayload, guardProviderOutput } from '../provider';
import { DEFAULT_CANONICAL_THEME } from '../theme';
import { resolveRadiusToken } from '../theme-tokens';
import type { CanonicalNodeShape } from './types';

/** 节点形状解析所需的输入与缩放参数 */
type InputNodeShapeResolution = {
  /** 待解析节点 */
  node: Pick<IRNode, 'shape'>;
  /** 形状定义注册表 */
  shapeRegistry: ProviderRegistry<ShapeDefinition>;
  /** x 轴缩放 */
  scaleX: number;
  /** y 轴缩放 */
  scaleY: number;
  /** 当前节点的 IR 路径，用于形状参数校验错误定位 */
  irPath?: PropertyPath;
  /** 当前场景全局主题（用于解析内置形状参数中的 `$radius.*`） */
  theme?: CanonicalTheme;
};

/** 形状简写展开后的定义名称与参数 */
type NodeShapePresetResolution = {
  /** 实际查询的形状定义名称 */
  type: string;
  /** 交给形状定义解析的 JSON 参数对象 */
  params: JsonObject;
};

/** 将节点形状简写展开为定义名称与参数，缺省形状为矩形；内置预设 `circle` / `diamond` 始终按保留语义展开 */
export const resolveNodeShapePreset = (shape: IRNode['shape']): NodeShapePresetResolution => {
  if (shape === undefined) return { type: BuiltinShape.Rectangle, params: {} };
  if (typeof shape === 'string') {
    if (shape === BuiltinShape.Circle) return { type: BuiltinShape.Ellipse, params: { circumscribe: 'equal' } };
    if (shape === BuiltinShape.Diamond) return { type: BuiltinShape.Polygon, params: { sides: 4, rotate: 0 } };
    return { type: shape, params: {} };
  }

  const ref: IRShapeRef = shape;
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

/** 为内置矩形与多边形形状物化字符串 `$radius.*` 圆角 Token，其余形状或非字符串原样透传 */
export const materializeShapeCornerRadius = (
  shapeName: string,
  rawParams: JsonObject,
  theme: CanonicalTheme,
  paramsPath: PropertyPath,
): JsonObject =>
  (shapeName === BuiltinShape.Rectangle || shapeName === BuiltinShape.Polygon) &&
  typeof rawParams.cornerRadius === 'string'
    ? {
        ...rawParams,
        cornerRadius: resolveRadiusToken(rawParams.cornerRadius, theme.tokens.radius, [...paramsPath, 'cornerRadius']),
      }
    : rawParams;

/** 查找节点形状定义、解析参数并在提供 `scaleParams` 时执行节点缩放；未提供 `scaleParams` 时保持参数不变 */
export const resolveNodeShape = (input: InputNodeShapeResolution): CanonicalNodeShape => {
  const { node, shapeRegistry, scaleX, scaleY, irPath = [], theme = DEFAULT_CANONICAL_THEME } = input;
  const { type: shapeName, params: rawShapeParams } = resolveNodeShapePreset(node.shape);
  const shapeParamsPath = [...irPath, 'shape', 'params'];
  const materializedShapeParams = materializeShapeCornerRadius(shapeName, rawShapeParams, theme, shapeParamsPath);
  const shapeDefinition = requireProviderDefinition(shapeRegistry, shapeName);
  const parsedShapeParams: JsonObject = parseProviderPayload({
    capability: 'shape',
    providerName: shapeName,
    irPath: shapeParamsPath,
    payloadName: 'params',
    schema: shapeDefinition.paramsSchema,
    value: materializedShapeParams,
  });

  const noScale = scaleX === 1 && scaleY === 1;
  let shapeParams: JsonObject;
  if (noScale || shapeDefinition.scaleParams === undefined) {
    shapeParams = parsedShapeParams;
  } else {
    const scaleParams = shapeDefinition.scaleParams;
    shapeParams = guardProviderOutput(`Shape '${shapeName}' scaleParams`, () => {
      const scaled = scaleParams.call(shapeDefinition, parsedShapeParams, scaleX, scaleY);
      // 保留扩展输出容器的致命错误边界，不对已解析字段重跑 Source 转换
      assertPlainDataContainers(scaled);
      return scaled;
    });
  }

  return { name: shapeName, definition: shapeDefinition, params: shapeParams };
};
