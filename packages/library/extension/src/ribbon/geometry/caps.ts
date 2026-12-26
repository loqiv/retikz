import { commandEndpoint, commandArcStart } from '@retikz/core';
import type { IRPosition, PathCommand } from '@retikz/core';
import { point, vector2 } from '@retikz/math';
import type { Vector2 } from '@retikz/math';

import { RetikzExtensionError, RetikzExtensionErrorCode } from '../../errors';
import type { RibbonCapDefinition } from '../cap-contract';
import type { IRRibbonCap } from '../schema';
import { commandBoundsPoints } from './commands';
import type { RibbonCrossSection } from './types';

/** 端点端帽解析后的几何信息与两侧边衔接坐标 */
export type RibbonEndpointGeometry = {
  /** 延伸位移之前的原始端面中点坐标 */
  center: IRPosition;
  /** 垂直于端面并指向带状区域外部的单位向量 */
  outward: Vector2;
  /** 应用端帽外延距离后，与左侧轮廓边衔接的端点坐标 */
  left: IRPosition;
  /** 应用端帽外延距离后，与右侧轮廓边衔接的端点坐标 */
  right: IRPosition;
  /** 连接左右侧接点以构成端帽外形的开放路径命令序列 */
  commands: Array<PathCommand>;
};

/** 端点端帽几何解析所需的横截面、配置与注册表输入 */
type InputEndpointCapResolution = Readonly<{
  /** 待解析的端点位置 */
  endpoint: 'start' | 'end';
  /** 该端点处的原始横截面几何 */
  section: RibbonCrossSection;
  /** 端点采用的端帽名称与参数配置 */
  cap: IRRibbonCap;
  /** 当前编译上下文可用的端帽定义注册表 */
  registry: ReadonlyMap<string, RibbonCapDefinition>;
  /** 统一处理输出坐标精度的取整函数 */
  round: (value: number) => number;
}>;

/** 按注册表中的端帽定义解析端点几何并校验接点连续性与圆弧连通性。端帽未注册、参数校验失败或路径几何不连续时抛出 `RetikzExtensionError` */
export const resolveEndpointCap = (input: InputEndpointCapResolution): RibbonEndpointGeometry => {
  const { endpoint, section, cap, registry, round } = input;
  const definition = registry.get(cap.name);
  if (definition === undefined) {
    const available = [...registry.keys()].sort();
    throw new RetikzExtensionError({
      code: RetikzExtensionErrorCode.ResolveInvalid,
      message: `Unknown Ribbon cap '${cap.name}' at ${endpoint}.cap (available: ${available.join(', ')}).`,
      details: { endpoint, name: cap.name, path: `${endpoint}.cap`, available },
    });
  }

  const parsedParams = definition.paramsSchema.safeParse(cap.params ?? {});
  if (!parsedParams.success) {
    const issues = parsedParams.error.issues.map(issue => {
      const subPath = issue.path.map(String).join('.');
      const fullPath = subPath.length > 0 ? `${endpoint}.cap.params.${subPath}` : `${endpoint}.cap.params`;
      return { path: fullPath, message: issue.message };
    });
    const firstIssue = issues.at(0);
    const issuePath = firstIssue?.path ?? `${endpoint}.cap.params`;
    throw new RetikzExtensionError({
      code: RetikzExtensionErrorCode.AuthoringInvalid,
      message: `Ribbon ${endpoint} cap '${cap.name}' params are invalid at ${issuePath}${firstIssue === undefined ? '' : `: ${firstIssue.message}`}`,
      details: { endpoint, name: cap.name, path: issuePath, issues },
      cause: parsedParams.error,
    });
  }

  const center: IRPosition = [(section.left[0] + section.right[0]) / 2, (section.left[1] + section.right[1]) / 2];
  const sectionAxis = section.axis;
  let outward: Vector2 = vector2.normal(sectionAxis);
  const dot = outward[0] * section.tangent[0] + outward[1] * section.tangent[1];
  if ((endpoint === 'start' && dot > 0) || (endpoint === 'end' && dot < 0)) outward = [-outward[0], -outward[1]];

  try {
    const params = parsedParams.data;
    const geometry = definition.resolve({ endpoint, center, sectionAxis, outward, width: section.width, params });
    if (!Number.isFinite(geometry.extension))
      throw new RetikzExtensionError({
        code: RetikzExtensionErrorCode.GeometryInvalid,
        message: 'Ribbon cap extension must be finite.',
        details: { endpoint, name: cap.name, path: `${endpoint}.cap` },
      });

    const shift = (position: IRPosition): IRPosition => [
      round(position[0] + outward[0] * geometry.extension),
      round(position[1] + outward[1] * geometry.extension),
    ];
    const left = shift(section.left);
    const right = shift(section.right);
    const commands = [...geometry.commands];
    const first = commands[0];
    const last = commands.at(-1);
    const expectedFrom = endpoint === 'end' ? left : right;
    const expectedTo = endpoint === 'end' ? right : left;
    const same = (a: IRPosition, b: IRPosition): boolean => round(a[0]) === round(b[0]) && round(a[1]) === round(b[1]);
    const lastPoint = last === undefined ? null : commandEndpoint(last);
    if (
      commands.length === 0 ||
      first.kind !== 'move' ||
      lastPoint === null ||
      !same(first.to, expectedFrom) ||
      !same(lastPoint, expectedTo) ||
      commands.slice(1).some(command => command.kind === 'move' || command.kind === 'close')
    ) {
      throw new RetikzExtensionError({
        code: RetikzExtensionErrorCode.GeometryInvalid,
        message: 'Ribbon cap must be a single open chain joining its side points.',
        details: { endpoint, name: cap.name, path: `${endpoint}.cap` },
      });
    }

    commandBoundsPoints(commands);
    let cursor = first.to;

    for (const command of commands.slice(1)) {
      if (command.kind === 'arc' || command.kind === 'ellipseArc') {
        const start = commandArcStart(command);
        if (point.distance(start, cursor) > 0.01)
          throw new RetikzExtensionError({
            code: RetikzExtensionErrorCode.GeometryInvalid,
            message: 'Ribbon cap arc is disconnected.',
            details: { endpoint, name: cap.name, path: `${endpoint}.cap` },
          });
      }

      cursor = commandEndpoint(command) ?? cursor;
    }

    return { center, outward, left, right, commands };
  } catch (cause) {
    if (cause instanceof RetikzExtensionError) throw cause;
    throw new RetikzExtensionError({
      code: RetikzExtensionErrorCode.GeometryInvalid,
      message: `Ribbon ${endpoint} cap '${cap.name}' failed at ${endpoint}.cap: ${cause instanceof Error ? cause.message : String(cause)}`,
      details: { endpoint, name: cap.name, path: `${endpoint}.cap` },
      cause,
    });
  }
};
