import { assertPlainDataContainers, cloneAndFreezeJson } from '@retikz/foundation';

import { RetikzLinkError, RetikzLinkErrorCode } from '../../errors';
import type {
  InputFlowLayoutContainer,
  FlowLayoutDefinition,
  FlowLayoutExecutionContext,
  InputFlowLayoutComputation,
  FlowLayoutOutput,
} from '../contract';
import type { PlacementRecord } from './layout-output';
import {
  invalidOutput,
  flattenElements,
  assertPlacementInput,
  canonicalizePlacementOutput,
  assertRecordedPlacements,
  canonicalizeFlowLayoutOutput,
} from './layout-output';

const FLOW_LAYOUT_PASSTHROUGH_ERROR_CODES: ReadonlySet<string> = new Set([
  RetikzLinkErrorCode.FlowLayoutOutputInvalid,
  RetikzLinkErrorCode.FlowMaterializationFailed,
  RetikzLinkErrorCode.FlowBezierRouteUnavailable,
  RetikzLinkErrorCode.FlowConstraintUnsatisfiable,
]);

const callbackFailed = (definition: FlowLayoutDefinition, reason: string, cause?: unknown): never => {
  throw new RetikzLinkError({
    code: RetikzLinkErrorCode.ProviderDefinitionCallbackFailed,
    message: `Flow Layout Definition '${definition.name}' callback failed: ${reason}`,
    details: { capability: 'flow-layout', definition: definition.name, reason },
    cause,
  });
};

/** 在深拷贝并冻结的输入隔离环境下同步执行 Flow 布局定义，校验元素边界、固定容器调用记录与关系路由约束并返回深冻结结果。回调异常或输出违反契约时抛出 `RetikzLinkError` */
export const executeFlowLayout = (
  definition: FlowLayoutDefinition,
  input: InputFlowLayoutComputation,
  placementContext?: FlowLayoutExecutionContext,
): FlowLayoutOutput => {
  const inputSnapshot = cloneAndFreezeJson(input, `Flow Layout Definition '${definition.name}' input`);
  const layouts = new Map(
    flattenElements(inputSnapshot.elements)
      .filter((element): element is InputFlowLayoutContainer => element.kind === 'layout')
      .map(element => [element.id, element]),
  );
  const placements = new Map<string, PlacementRecord>();

  const executionContext: FlowLayoutExecutionContext = Object.freeze({
    resolveEndpoint: query => {
      if (placementContext === undefined)
        return invalidOutput(definition, ['edges'], 'Endpoint query context is unavailable.');
      return cloneAndFreezeJson(placementContext.resolveEndpoint(query));
    },
    resolveRoutePoints: query => {
      if (placementContext === undefined)
        return invalidOutput(definition, ['edges'], 'Route point query context is unavailable.');
      return cloneAndFreezeJson(placementContext.resolveRoutePoints(query));
    },
    placeLayout: value => {
      const layoutId = value.layout.id;
      const expected = layouts.get(layoutId);
      if (expected === undefined) {
        return invalidOutput(definition, ['layouts', layoutId], 'placeLayout referenced an unknown Layout.', [
          layoutId,
        ]);
      }

      if (placements.has(layoutId)) {
        return invalidOutput(
          definition,
          ['layouts', layoutId],
          'each authored Layout must call placeLayout exactly once.',
          [layoutId],
        );
      }

      assertPlacementInput(definition, expected, value);
      if (placementContext === undefined) {
        return invalidOutput(definition, ['layouts', layoutId], 'Layout placement context is unavailable.', [layoutId]);
      }

      const placementInput = cloneAndFreezeJson(value, `Flow Layout '${layoutId}' placement input`);
      const output = cloneAndFreezeJson(
        canonicalizePlacementOutput(definition, placementInput, placementContext.placeLayout(placementInput)),
        `Flow Layout '${layoutId}' placement output`,
      );
      placements.set(layoutId, { input: placementInput, output });

      return output;
    },
  });

  let callbackOutput: FlowLayoutOutput;

  try {
    callbackOutput = definition.layout(inputSnapshot, executionContext);
  } catch (cause) {
    if (cause instanceof RetikzLinkError && FLOW_LAYOUT_PASSTHROUGH_ERROR_CODES.has(cause.code)) throw cause;

    return callbackFailed(definition, 'layout callback threw.', cause);
  }

  try {
    assertPlainDataContainers(callbackOutput, `Flow Layout Definition '${definition.name}' output`);
  } catch (cause) {
    return invalidOutput(definition, [], 'output must contain only JSON-safe plain data.', undefined, cause);
  }

  let output: FlowLayoutOutput;
  try {
    output = cloneAndFreezeJson(
      canonicalizeFlowLayoutOutput(definition, inputSnapshot, callbackOutput, executionContext),
      `Flow Layout Definition '${definition.name}' output`,
    );
  } catch (cause) {
    if (cause instanceof RetikzLinkError) throw cause;
    return invalidOutput(definition, [], 'output must contain only JSON-safe plain data.', undefined, cause);
  }
  if (layouts.size > 0 || placements.size > 0) assertRecordedPlacements(definition, inputSnapshot, output, placements);

  for (const [index, relation] of inputSnapshot.edges.entries()) {
    const route = output.edges[index].route;
    if (relation.routing.kind === 'smooth') {
      const expected = executionContext.resolveRoutePoints({
        elements: output.elements,
        source: output.edges[index].source,
        target: output.edges[index].target,
        points: relation.routing.points,
      });
      if (
        route.kind !== 'smooth' ||
        route.tension !== relation.routing.tension ||
        route.points.length !== expected.length ||
        route.points.some(
          (point, pointIndex) => point[0] !== expected[pointIndex][0] || point[1] !== expected[pointIndex][1],
        )
      ) {
        invalidOutput(
          definition,
          ['edges', index, 'route'],
          'smooth route must preserve all resolved knots, order and tension.',
          [relation.source.id, relation.target.id],
        );
      }
      continue;
    }

    if (relation.routing.kind === 'curve' && relation.routing.control !== undefined) {
      const expectedControl = Array.isArray(relation.routing.control)
        ? relation.routing.control
        : executionContext.resolveRoutePoints({
            elements: output.elements,
            source: output.edges[index].source,
            target: output.edges[index].target,
            points: [relation.routing.control],
          })[1];
      if (
        route.kind !== 'curve' ||
        route.control[0] !== expectedControl[0] ||
        route.control[1] !== expectedControl[1]
      ) {
        invalidOutput(
          definition,
          ['edges', index, 'route', 'control'],
          'route parameters must preserve effective input.',
          [relation.source.id, relation.target.id],
        );
      }
      continue;
    }

    if (relation.routing.kind === 'cubic' && relation.routing.control1 !== undefined) {
      const [expectedControl1, expectedControl2] =
        Array.isArray(relation.routing.control1) && Array.isArray(relation.routing.control2)
          ? [relation.routing.control1, relation.routing.control2]
          : executionContext
              .resolveRoutePoints({
                elements: output.elements,
                source: output.edges[index].source,
                target: output.edges[index].target,
                points: [relation.routing.control1, relation.routing.control2],
              })
              .slice(1, 3);
      if (
        route.kind !== 'cubic' ||
        route.control1[0] !== expectedControl1[0] ||
        route.control1[1] !== expectedControl1[1] ||
        route.control2[0] !== expectedControl2[0] ||
        route.control2[1] !== expectedControl2[1]
      ) {
        invalidOutput(
          definition,
          [
            'edges',
            index,
            'route',
            route.kind === 'cubic' &&
            (route.control1[0] !== expectedControl1[0] || route.control1[1] !== expectedControl1[1])
              ? 'control1'
              : 'control2',
          ],
          'route parameters must preserve effective input.',
          [relation.source.id, relation.target.id],
        );
      }
    }
  }

  return output;
};
