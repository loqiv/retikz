import { describe, expect, it } from 'vitest';
import { literal, number, object, string } from 'zod';

import type { AnyCoordinateDefinition } from '../../src/contract';
import {
  bindCoordinateScaleNames,
  createCoordinateFrame,
  defineCoordinate,
  readCoordinateScaleNames,
} from '../../src/contract';
import { BUILTIN_COORDINATES, resolveCoordinateRegistry } from '../../src/providers';
import { BuiltinPlotCoordinate } from '../../src/schemas';

const archDefinition = defineCoordinate({
  type: 'arch',
  schema: object({
    type: literal('arch').describe('Discriminator: custom arch coordinate operation'),
    archHeight: number().positive().describe('Arch height in user units'),
  }).describe('Arch coordinate operation'),
  roles: ['x'],
  layout: (_operation, ctx) => ({
    plotArea: { x: 0, y: 0, width: ctx.size.width, height: ctx.size.height },
    ranges: { x: [0, ctx.size.width] },
  }),
  createFrame: (operation, layout, ctx) => {
    const scale = ctx.scales.x!;
    return createCoordinateFrame(
      'arch',
      { x: { scale } },
      {
        mapRoles: ([value]) => {
          const x = scale.coordinate(value);
          return Number.isFinite(x) ? [x] : null;
        },
        projectPoint: ([x]) => (Number.isFinite(x) ? [x, layout.plotArea.height - operation.archHeight] : null),
      },
    );
  },
});

describe('坐标注册与比例尺绑定契约', () => {
  it('坐标比例尺绑定默认使用与角色同名的操作字段', () => {
    const definition = resolveCoordinateRegistry().get(BuiltinPlotCoordinate.Cartesian2D);

    expect(definition).toBeDefined();

    if (definition === undefined) return;

    const operation = { type: BuiltinPlotCoordinate.Cartesian2D, x: 'horizontal' } as const;

    expect(readCoordinateScaleNames(definition, operation)).toEqual({ x: 'horizontal' });
    expect(bindCoordinateScaleNames(definition, operation, { y: 'vertical' })).toEqual({
      type: BuiltinPlotCoordinate.Cartesian2D,
      x: 'horizontal',
      y: 'vertical',
    });
  });

  it('在读取和重新绑定比例时保留精确的操作转换', () => {
    const definition = defineCoordinate({
      ...archDefinition,
      schema: object({ type: literal('arch'), archHeight: number(), x: string().optional() }).transform(operation => ({
        ...operation,
        archHeight: operation.archHeight + 10,
      })),
    });
    const source = { type: 'arch' as const, archHeight: 20, x: 'original' };
    const operation = definition.schema.parse(source);
    expect(readCoordinateScaleNames(definition, operation)).toEqual({ x: 'original' });
    const bound = bindCoordinateScaleNames(definition, source, { x: 'replacement' });
    expect(bound).toEqual({ ...source, x: 'replacement' });
    expect(definition.schema.parse(bound)).toEqual({ type: 'arch', archHeight: 30, x: 'replacement' });
  });

  it('极坐标比例尺绑定直接使用与 x、y 角色同名的操作字段', () => {
    const definition = resolveCoordinateRegistry().get(BuiltinPlotCoordinate.Polar2D);

    expect(definition).toBeDefined();

    if (definition === undefined) return;

    const operation = {
      type: BuiltinPlotCoordinate.Polar2D,
      startAngle: 0,
      endAngle: 360,
      innerRadius: 0,
    } as const;
    const bound = bindCoordinateScaleNames(definition, operation, { x: 'angle-scale', y: 'radius-scale' });

    expect(bound).toMatchObject({ x: 'angle-scale', y: 'radius-scale' });
    expect(readCoordinateScaleNames(definition, bound)).toEqual({ x: 'angle-scale', y: 'radius-scale' });
  });

  it('自定义比例尺绑定拥有角色映射并保留无关操作字段', () => {
    const definition = defineCoordinate({
      type: 'named-scale',
      schema: object({ type: literal('named-scale'), x: number(), horizontalScale: string().optional() }),
      roles: ['x'],
      scaleBinding: {
        read: operation => ({ x: operation.horizontalScale }),
        bind: (operation, scaleNames) => ({
          ...operation,
          ...(scaleNames.x === undefined ? {} : { horizontalScale: scaleNames.x }),
        }),
      },
      layout: () => {
        throw new Error('Scale binding contract test does not resolve coordinate geometry');
      },
      createFrame: () => {
        throw new Error('Scale binding contract test does not resolve coordinate geometry');
      },
    });
    const operation = { type: 'named-scale' as const, x: 42 };

    expect(readCoordinateScaleNames(definition, operation)).toEqual({});
    expect(bindCoordinateScaleNames(definition, operation, { x: 'horizontal' })).toEqual({
      type: 'named-scale',
      x: 42,
      horizontalScale: 'horizontal',
    });
  });

  it('resolveCoordinateRegistry 接受自定义 definition 数组并按 type 注册', () => {
    const registry = resolveCoordinateRegistry([archDefinition]);

    expect(registry.get('arch')).toBe(archDefinition);
  });

  it('内置坐标定义覆盖公共内置类型', () => {
    expect(BUILTIN_COORDINATES.map(def => def.type).sort()).toEqual(Object.values(BuiltinPlotCoordinate).sort());
  });

  it('重复自定义或碰撞内置坐标类型均抛出错误', () => {
    expect(() => resolveCoordinateRegistry([archDefinition, archDefinition])).toThrow(
      /duplicate coordinate registration: "arch"/,
    );

    const malformed: AnyCoordinateDefinition = {
      type: BuiltinPlotCoordinate.Cartesian2D,
      schema: object({
        type: literal(BuiltinPlotCoordinate.Cartesian2D).describe('Collides with a built-in coordinate'),
      }),
      roles: ['x'],
      layout: archDefinition.layout,
      createFrame: archDefinition.createFrame,
    };

    expect(() => resolveCoordinateRegistry([malformed])).toThrow(/duplicate coordinate registration: "cartesian2D"/);
  });

  it('重复或非规范前缀坐标角色抛出', () => {
    const duplicate = { ...archDefinition, roles: ['x', 'x'] } as unknown as AnyCoordinateDefinition;
    expect(() => resolveCoordinateRegistry([duplicate])).toThrow(/duplicate coordinate role: "x"/);

    for (const badRoles of [[], ['y'], ['y', 'x'], ['x', 'z']]) {
      const malformed = { ...archDefinition, roles: badRoles } as unknown as AnyCoordinateDefinition;
      expect(() => resolveCoordinateRegistry([malformed])).toThrow(/canonical prefix of \[x, y, z\]/);
    }

    const coord3d = { ...archDefinition, type: 'arch-3d', roles: ['x', 'y', 'z'] as const } as AnyCoordinateDefinition;
    expect(resolveCoordinateRegistry([coord3d]).get('arch-3d')).toBe(coord3d);
  });

  it('2D createCoordinateFrame 保留规范前缀两段投影', () => {
    const frame2d = createCoordinateFrame(
      'custom2d',
      { x: {}, y: {} },
      {
        mapRoles: ([x, y]) => [Number(x), Number(y)],
        projectPoint: ([x, y]) => [x, y],
      },
    );

    const mapped = frame2d.mapRoles([3, 4]);
    expect(mapped).toEqual([3, 4]);
    expect(frame2d.projectPoint(mapped!)).toEqual([3, 4]);
  });
});
