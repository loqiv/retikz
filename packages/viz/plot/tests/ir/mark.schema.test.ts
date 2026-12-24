import { describe, expect, it } from 'vitest';

import { Polar2DCellProjectionSchema, Polar2DSegmentProjectionSchema } from '../../src/schemas/coordinate';
import { IntervalBoundEncodingSchema, MarkSchema } from '../../src/schemas/mark';

const gradientPaint = {
  kind: 'linearGradient',
  angle: 90,
  stops: [
    { offset: 0, color: '#38bdf8' },
    { offset: 1, color: '#0f172a' },
  ],
};

describe('MarkSchema (contract)', () => {
  it('点方向契约可 JSON round-trip，非法方向声明被拒绝', () => {
    const mark = {
      type: 'point',
      encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
      properties: { orientation: { kind: 'coordinate', role: 'x', align: 'normal' } },
    };
    const parsed = MarkSchema.parse(mark);
    expect(MarkSchema.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed);
    for (const orientation of [
      { kind: 'coordinate', role: '', align: 'normal' },
      { kind: 'coordinate', role: 'x' },
      { kind: 'screen', role: 'x' },
    ]) {
      expect(MarkSchema.safeParse({ ...mark, orientation }).success).toBe(false);
    }
  });
  // Happy path
  it('标记点有效', () => {
    const m = {
      type: 'point',
      encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
      properties: { autoPadding: 'max-radius' },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('标记顺序有效的路径', () => {
    const m = {
      type: 'path',
      id: 'trend',
      encodings: { order: 'month', position: { x: { field: 'month' }, y: { field: 'revenue' } } },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  // 边界
  it('标记路径省略顺序有效', () => {
    const m = { type: 'path', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('标记 id 可省略', () => {
    const withId = {
      type: 'point',
      id: 'p',
      encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
      properties: { autoPadding: 'max-radius' },
    };
    const noId = {
      type: 'point',
      encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
      properties: { autoPadding: 'max-radius' },
    };

    expect(MarkSchema.parse(withId)).toEqual({ ...withId, contributeToDomain: true });
    expect(MarkSchema.parse(noId)).toEqual({ ...noId, contributeToDomain: true });
  });

  it('标记默认颜色组是 json 安全且非空白', () => {
    const mark = {
      type: 'point',
      defaultColorGroup: 'observations',
      encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
      properties: { autoPadding: 'max-radius' },
    };

    expect(MarkSchema.parse(JSON.parse(JSON.stringify(mark)))).toEqual({ ...mark, contributeToDomain: true });
    expect(() =>
      MarkSchema.parse({
        ...mark,
        defaultColorGroup: '   ',
      }),
    ).toThrow();
  });

  // 错误路径
  it('标记接受图层 zIndex', () => {
    const mark = {
      type: 'point',
      zIndex: 120,
      encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
      properties: { autoPadding: 'max-radius' },
    };

    expect(MarkSchema.parse(mark)).toEqual({ ...mark, contributeToDomain: true });
  });

  it('标记拒绝分数 zIndex', () => {
    expect(() =>
      MarkSchema.parse({
        type: 'point',
        zIndex: 1.5,
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        properties: { autoPadding: 'max-radius' },
      }),
    ).toThrow();
  });

  it('标记未知类型被拒绝', () => {
    expect(() => MarkSchema.parse({ type: 'bar', kind: 'data' })).toThrow();
  });

  it('标记缺失类型被拒绝', () => {
    expect(() => MarkSchema.parse({ kind: 'data' })).toThrow();
  });

  // 交互：两 mark 各自 encoding 互不依赖
  it('标记不同的编码有效', () => {
    const path = { type: 'path', encodings: { position: { x: { field: 'a' }, y: { field: 'b' } } } };
    const point = {
      type: 'point',
      encodings: { position: { y: { value: 0 }, x: { field: 'c' } } },
      properties: { autoPadding: 'max-radius' },
    };

    expect(MarkSchema.parse(path)).toEqual({ ...path, contributeToDomain: true });
    expect(MarkSchema.parse(point)).toEqual({ ...point, contributeToDomain: true });
  });

  // contract：interval(bar)
  it('标记间隔有效', () => {
    const m = { type: 'interval', encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } } };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('标记 id 有效的区间', () => {
    const m = { type: 'interval', id: 'bars', encodings: { position: { x: { field: 'm' }, y: { field: 'r' } } } };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('interval 标记省略编码时交由几何解析处理', () => {
    expect(() => MarkSchema.parse({ type: 'interval' })).not.toThrow();
  });

  // contract：relation（series / bounds）
  it('标记区间系列闪避有效', () => {
    const m = {
      type: 'interval',
      encodings: {
        series: 'product',
        bounds: { x: { group: 'product' } },
        position: { x: { field: 'm' }, y: { field: 'r' } },
      },
      properties: { connection: 'coordinate' },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('标记区间堆叠有效', () => {
    const m = {
      type: 'interval',
      encodings: {
        series: 'product',
        bounds: { y: { from: { field: 'lo' }, to: { field: 'hi' } } },
        position: { x: { field: 'm' } },
      },
      properties: { connection: 'coordinate' },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('拒绝已移除的 properties.bounds 字段', () => {
    expect(() =>
      MarkSchema.parse({
        type: 'interval',
        encodings: { position: { x: { field: 'm' }, y: { field: 'r' } } },
        properties: { connection: 'coordinate', bounds: { x: { kind: 'band' } } },
      }),
    ).toThrow();
  });

  it('IntervalBoundEncodingSchema 强校验 from/to 与 group 互斥并拒绝不完整或废弃 weight', () => {
    expect(IntervalBoundEncodingSchema.safeParse({ from: { field: 'lo' }, to: { field: 'hi' } }).success).toBe(true);
    expect(IntervalBoundEncodingSchema.safeParse({ from: { edge: 'start' }, to: { edge: 'end' } }).success).toBe(true);
    expect(IntervalBoundEncodingSchema.safeParse({ group: 'series' }).success).toBe(true);

    for (const bad of [
      {},
      { from: { field: 'lo' } },
      { to: { field: 'hi' } },
      { from: { field: 'lo' }, to: { field: 'hi' }, group: 'series' },
      { weight: 'gdp' },
      { group: '   ' },
      { group: 'series', extra: true },
    ]) {
      expect(IntervalBoundEncodingSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('标记间隔边界，空白或非 x/y 角色被拒绝', () => {
    expect(() =>
      MarkSchema.parse({
        type: 'interval',
        encodings: { bounds: { '   ': { from: { edge: 'start' }, to: { edge: 'end' } } } },
      }),
    ).toThrow();
  });

  // contract：histogram 连续 x 区间柱（显式 [from, to]）
  it('标记区间范围直方图有效', () => {
    const m = {
      type: 'interval',
      encodings: {
        bounds: { x: { from: { field: 'binStart' }, to: { field: 'binEnd' } } },
        position: { y: { field: 'binCount' } },
      },
      properties: { connection: 'coordinate' },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('将间隔范围标记为空，以免被拒绝', () => {
    expect(() =>
      MarkSchema.parse({
        type: 'interval',
        encodings: {
          bounds: { x: { from: { field: '' }, to: { field: 'binEnd' } } },
          position: { y: { field: 'r' } },
        },
        properties: { connection: 'coordinate' },
      }),
    ).toThrow();
  });

  it('标记路径系列有效', () => {
    const m = {
      type: 'path',
      encodings: { series: 'city', order: 't', position: { x: { field: 't' }, y: { field: 'v' } } },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  // contract：sector(pie / donut) → interval (x 显式累积角度 × y edge 满径向)
  const fullY = { from: { edge: 'start' as const }, to: { edge: 'end' as const } };

  it('标记扇区有效', () => {
    const m = {
      type: 'interval',
      encodings: { bounds: { x: { from: { field: 'y0' }, to: { field: 'y1' } }, y: fullY }, color: 'label' },
      properties: { connection: 'coordinate' },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('标记扇区自定义绑定字段有效', () => {
    const m = {
      type: 'interval',
      encodings: { bounds: { x: { from: { field: 'lo' }, to: { field: 'hi' } }, y: fullY }, color: 'label' },
      properties: { connection: 'coordinate' },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('标记 id 有效的扇区', () => {
    const m = {
      type: 'interval',
      id: 'pie',
      encodings: { bounds: { x: { from: { field: 'y0' }, to: { field: 'y1' } }, y: fullY }, color: 'label' },
      properties: { connection: 'coordinate' },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('标记扇区联合判别', () => {
    const parsed = MarkSchema.parse({
      type: 'interval',
      encodings: { bounds: { x: { from: { field: 'lo' }, to: { field: 'hi' } }, y: fullY }, color: '#333' },
      properties: { connection: 'coordinate' },
    });

    expect(parsed.type).toBe('interval');
    if (parsed.type === 'interval') {
      expect(parsed.encodings?.bounds).toMatchObject({ x: { from: { field: 'lo' } } });
    }
  });

  it('标记扇区 json 往返', () => {
    const m = {
      type: 'interval',
      encodings: { bounds: { x: { from: { field: 'y0' }, to: { field: 'y1' } }, y: fullY }, color: 'label' },
      properties: { connection: 'coordinate' },
    };

    expect(MarkSchema.parse(JSON.parse(JSON.stringify(m)))).toEqual({
      ...m,
      contributeToDomain: true,
    });
  });

  it('标志扇区 projection.pull 常数有效', () => {
    const m = {
      type: 'interval',
      encodings: { bounds: { x: { from: { field: 'y0' }, to: { field: 'y1' } }, y: fullY }, color: 'label' },
      properties: { connection: 'coordinate', projection: { pull: 12 } },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('标记扇区 channels["polar.pull"] 字段 json 往返', () => {
    const m = {
      type: 'interval',
      encodings: {
        bounds: { x: { from: { field: 'y0' }, to: { field: 'y1' } }, y: fullY },
        channels: { 'polar.pull': 'offset' },
        color: 'label',
      },
      properties: { connection: 'coordinate' },
    };

    expect(MarkSchema.parse(JSON.parse(JSON.stringify(m)))).toEqual({
      ...m,
      contributeToDomain: true,
    });
  });

  it('Polar2D 投影 Schema 校验合法值并拒绝负 pull、负 padAngle 与未知键', () => {
    expect(Polar2DCellProjectionSchema.parse({ pull: 12, padAngle: 4, interpolation: 'chord' })).toEqual({
      pull: 12,
      padAngle: 4,
      interpolation: 'chord',
    });
    expect(Polar2DSegmentProjectionSchema.parse({ interpolation: 'polar' })).toEqual({ interpolation: 'polar' });
    expect(Polar2DCellProjectionSchema.safeParse({ pull: -1 }).success).toBe(false);
    expect(Polar2DCellProjectionSchema.safeParse({ padAngle: -1 }).success).toBe(false);
    expect(Polar2DCellProjectionSchema.safeParse({ interpolation: 'spline' }).success).toBe(false);
    expect(Polar2DSegmentProjectionSchema.safeParse({ padAngle: 2 }).success).toBe(false);
  });

  it('IntervalMark 拒绝顶层平铺极坐标属性与旧 polar 槽位', () => {
    for (const bad of [
      { type: 'interval', properties: { padAngle: 4 } },
      { type: 'interval', properties: { pull: 8 } },
      { type: 'interval', properties: { interpolation: 'chord' } },
      { type: 'interval', properties: { polar: { pull: 8 } } },
      { type: 'interval', encodings: { polar: { pull: 'a' } } },
    ]) {
      expect(() => MarkSchema.parse(bad)).toThrow();
    }
  });

  it('标记扇区省略编码是左到几何解析结果', () => {
    expect(() =>
      MarkSchema.parse({
        type: 'interval',
        encodings: { bounds: { x: { from: { field: 'y0' }, to: { field: 'y1' } }, y: fullY } },
        properties: { connection: 'coordinate' },
      }),
    ).not.toThrow();
  });

  it('标记扇区拼写错误类型被拒绝', () => {
    expect(() => MarkSchema.parse({ type: 'sektor', encodings: { color: 'label' } })).toThrow();
  });

  it('标记扇区空起始字段被拒绝', () => {
    expect(() =>
      MarkSchema.parse({
        type: 'interval',
        encodings: { bounds: { x: { from: { field: '' }, to: { field: 'y1' } }, y: fullY }, color: 'label' },
        properties: { connection: 'coordinate' },
      }),
    ).toThrow();
  });

  // 错误路径：baseline 必须有限（.finite 防 Infinity 破坏 JSON round-trip）

  // contract：path 加 closed（雷达多边形）
  it('接受 Path 标记的 closed 配置', () => {
    const m = {
      type: 'path',
      encodings: { position: { x: { field: 'dim' }, y: { field: 'value' } } },
      properties: { closed: true },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('Path 标记可省略 closed', () => {
    const m = { type: 'path', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } };
    const parsed = MarkSchema.parse(m);

    expect(parsed).not.toHaveProperty('closed');
  });

  it('拒绝 Path 标记中类型错误的 closed', () => {
    expect(() =>
      MarkSchema.parse({
        type: 'path',
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        properties: { closed: 'yes' },
      }),
    ).toThrow();
  });

  it('标记路径封闭的 json 往返', () => {
    const m = {
      type: 'path',
      encodings: { order: 'dim', position: { x: { field: 'dim' }, y: { field: 'value' } } },
      properties: { closed: true },
    };

    expect(MarkSchema.parse(JSON.parse(JSON.stringify(m)))).toEqual({
      ...m,
      contributeToDomain: true,
    });
  });

  it('标记路径连接空值有效', () => {
    const m = {
      type: 'path',
      encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
      properties: { connectNulls: true },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('缺值连接对象补齐默认虚线，拒绝非描边属性和非法值', () => {
    const mark = { type: 'path', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } };
    const parsed = MarkSchema.parse({ ...mark, properties: { connectNulls: {} } });

    expect(parsed).toMatchObject({ properties: { connectNulls: { dashPattern: [6, 4] } } });
    expect(MarkSchema.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed);

    for (const connectNulls of [
      { fill: 'red' },
      { opacity: 2 },
      { strokeOpacity: 0.5 },
      { strokeWidth: -1 },
      { dashPattern: [] },
    ]) {
      expect(() => MarkSchema.parse({ ...mark, properties: { connectNulls } })).toThrow();
    }
  });

  it('标记路径闭合循环有效', () => {
    const m = {
      type: 'path',
      encodings: { position: { x: { field: 'dim' }, y: { field: 'value' } } },
      properties: { closure: { kind: 'cycle' } },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('标记路径闭合基线有效', () => {
    const m = {
      type: 'path',
      encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } },
      properties: { closure: { kind: 'baseline', baseline: 5 } },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('标记路径闭合堆叠有效（仅通过 encodings.closure.baseline 声明）', () => {
    const m = {
      type: 'path',
      encodings: { closure: { baseline: 'y0' }, position: { x: { field: 'month' }, y: { field: 'y1' } } },
      properties: {},
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('标记路径闭合堆叠拒绝已移除的 properties.closure.kind=stack 与双声明冲突', () => {
    expect(() =>
      MarkSchema.parse({
        type: 'path',
        encodings: { closure: { baseline: '' }, position: { x: { field: 'month' }, y: { field: 'y1' } } },
        properties: {},
      }),
    ).toThrow();
    expect(() =>
      MarkSchema.parse({
        type: 'path',
        encodings: { closure: { baseline: 'y0' }, position: { x: { field: 'month' }, y: { field: 'y1' } } },
        properties: { closure: { kind: 'stack' } },
      }),
    ).toThrow();
    expect(() =>
      MarkSchema.parse({
        type: 'path',
        encodings: { closure: { baseline: 'y0' }, position: { x: { field: 'month' }, y: { field: 'y1' } } },
        properties: { closure: { kind: 'baseline' } },
      }),
    ).toThrow();
  });

  it('标记路径闭合基线 nan 被拒绝', () => {
    expect(() =>
      MarkSchema.parse({
        type: 'path',
        encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } },
        properties: { closure: { kind: 'baseline', baseline: Number.NaN } },
      }),
    ).toThrow();
  });

  // contract：size 通道仅 PointMark
  it('尺寸字段有效的标记点', () => {
    const m = {
      type: 'point',
      encodings: { size: 'pop', position: { x: { field: 'lng' }, y: { field: 'lat' } } },
      properties: { autoPadding: 'max-radius' },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('尺寸值有效的标记点', () => {
    const m = {
      type: 'point',
      encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
      properties: { autoPadding: 'max-radius', size: 6 },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('标记间隔拒绝未知位置角色大小', () => {
    const parsed = MarkSchema.safeParse({
      type: 'interval',
      encodings: { position: { x: { field: 'c' }, y: { field: 'v' }, size: { field: 'p' } } },
    });

    expect(parsed.success).toBe(false);
  });

  // contract：opacity 通道仅 PointMark
  it('不透明度有效的标记点', () => {
    const m = {
      type: 'point',
      encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, opacity: { overall: 'd' } },
      properties: { autoPadding: 'max-radius' },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('标记间隔拒绝未知位置角色不透明度', () => {
    const parsed = MarkSchema.safeParse({
      type: 'interval',
      encodings: { position: { x: { field: 'c' }, y: { field: 'v' }, opacity: { field: 'd' } } },
    });

    expect(parsed.success).toBe(false);
  });

  // contract：shape 通道仅 PointMark
  it('形状有效的标记点', () => {
    const m = {
      type: 'point',
      encodings: { shape: 'cat', position: { x: { field: 'x' }, y: { field: 'y' } } },
      properties: { autoPadding: 'max-radius' },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('常量节点样式的标记点有效', () => {
    const m = {
      type: 'point',
      encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
      properties: {
        autoPadding: 'max-radius',
        fill: '#f8fafc',
        stroke: '#0f172a',
        strokeWidth: 1.5,
        rotate: 45,
        padding: 2,
        minimumSize: { default: 14, width: 16, height: 12 },
        scale: { default: 1, x: 1.2 },
        zIndex: 3,
        opacity: { fill: 0.7, stroke: 0.9, overall: 0.8 },
      },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('Point 标记接受描边通道', () => {
    const m = {
      type: 'point',
      encodings: {
        position: { x: { field: 'x' }, y: { field: 'y' } },
        stroke: 'region',
        strokeWidth: 'density',
        opacity: { overall: 'density' },
      },
      properties: { autoPadding: 'max-radius' },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('Point 标记接受绘制资源填充和描边', () => {
    const m = {
      type: 'point',
      encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
      properties: { autoPadding: 'max-radius', fill: gradientPaint, stroke: gradientPaint },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('标记间隔，节点样式通道有效', () => {
    const m = {
      type: 'interval',
      encodings: {
        strokeWidth: 'density',
        position: { x: { field: 'c' }, y: { field: 'v' } },
        opacity: { fill: 'fillAlpha' },
      },
      properties: { connection: 'coordinate', opacity: { overall: 0.8 } },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('标记区间拒绝未知位置角色形状', () => {
    const parsed = MarkSchema.safeParse({
      type: 'interval',
      encodings: { position: { x: { field: 'c' }, y: { field: 'v' }, shape: { field: 'cat' } } },
    });

    expect(parsed.success).toBe(false);
  });

  // contract：rect(heatmap) → interval (band×band)
  it('将颜色标记为有效的矩形', () => {
    const m = {
      type: 'interval',
      encodings: {
        color: { field: 'value', scale: 'heat' },
        position: { x: { field: 'rowKey' }, y: { field: 'colKey' } },
      },
      properties: { connection: 'coordinate' },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('标记没有颜色的矩形有效', () => {
    // 缺 color → 纯网格（值映射可选）；x / y 必填性 + band 约束下放 lowering，schema 仅解析通过
    const m = {
      type: 'interval',
      encodings: { position: { x: { field: 'day' }, y: { field: 'hour' } } },
      properties: { connection: 'coordinate' },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('将 id 有效的矩形标记为有效', () => {
    const m = {
      type: 'interval',
      id: 'heat',
      encodings: { position: { x: { field: 'r' }, y: { field: 'c' } } },
      properties: { connection: 'coordinate' },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('rect 标记省略编码时交由几何解析处理', () => {
    expect(() =>
      MarkSchema.parse({
        type: 'interval',
        properties: { connection: 'coordinate' },
      }),
    ).not.toThrow();
  });

  it('标记拒绝的拼写错误类型', () => {
    expect(() =>
      MarkSchema.parse({ type: 'rekt', encodings: { position: { x: { field: 'r' }, y: { field: 'c' } } } }),
    ).toThrow();
  });

  it('标记直联判别', () => {
    const parsed = MarkSchema.parse({
      type: 'interval',
      encodings: { position: { x: { field: 'r' }, y: { field: 'c' } } },
      properties: { connection: 'coordinate' },
    });

    expect(parsed.type).toBe('interval');
  });

  it('标记矩形拒绝未知位置角色大小', () => {
    const parsed = MarkSchema.safeParse({
      type: 'interval',
      encodings: { position: { x: { field: 'r' }, y: { field: 'c' }, size: { field: 'p' } } },
      properties: { connection: 'coordinate' },
    });

    expect(parsed.success).toBe(false);
  });

  it('标记矩形 json 往返', () => {
    const m = {
      type: 'interval',
      id: 'heat',
      encodings: { color: { field: 'v', scale: 'heat' }, position: { x: { field: 'r' }, y: { field: 'c' } } },
      properties: { connection: 'coordinate' },
    };

    expect(MarkSchema.parse(JSON.parse(JSON.stringify(m)))).toEqual({
      ...m,
      contributeToDomain: true,
    });
  });

  it('拒绝不支持的内置标记判别字段', () => {
    expect(MarkSchema.safeParse({ type: 'reference', properties: { position: { y: { value: 70 } } } }).success).toBe(
      false,
    );
  });

  // contract：text → point (encoding.text) + 位置 mark label
  it('标记文本联合判别', () => {
    const parsed = MarkSchema.parse({
      type: 'point',
      encodings: { text: 'label', position: { x: { field: 'px' }, y: { field: 'py' } } },
      properties: { autoPadding: 'max-radius' },
    });

    expect(parsed.type).toBe('point');
  });

  it('标记文本 dx dy 有效', () => {
    const m = {
      type: 'point',
      encodings: { text: 'lbl', position: { x: { field: 'px' }, y: { field: 'py' } } },
      properties: { autoPadding: 'max-radius', dx: 4, dy: -8 },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('标记文本通道均被拒绝', () => {
    expect(() =>
      MarkSchema.parse({
        type: 'point',
        encodings: { text: { field: 'a', value: 'x' }, position: { x: { field: 'px' }, y: { field: 'py' } } },
        properties: { autoPadding: 'max-radius' },
      }),
    ).toThrow();
  });

  it('标记拒绝的文本拼写错误类型', () => {
    expect(() =>
      MarkSchema.parse({ type: 'txt', encodings: { text: 'a', position: { x: { field: 'px' }, y: { field: 'py' } } } }),
    ).toThrow();
  });

  it('标记文本 json 往返', () => {
    const m = {
      type: 'point',
      id: 't',
      encodings: { text: 'label', position: { x: { field: 'px' }, y: { field: 'py' } } },
      properties: { autoPadding: 'max-radius', dx: 2, dy: 3, color: '#333', displayFormat: ',.0f' },
    };

    expect(MarkSchema.parse(JSON.parse(JSON.stringify(m)))).toEqual({
      ...m,
      contributeToDomain: true,
    });
  });

  it('标记间隔标签有效', () => {
    const m = {
      type: 'interval',
      encodings: { label: { text: 'revenue' }, position: { x: { field: 'month' }, y: { field: 'revenue' } } },
      properties: {
        connection: 'coordinate',
        label: { displayFormat: ',.0f', position: 'top', distance: 6, pin: true },
      },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('标记路径宿主几何标签有效', () => {
    const m = {
      type: 'path',
      encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
      properties: {
        label: { text: 'trend', position: 'midway', side: 'top', sloped: true },
      },
    };

    expect(MarkSchema.parse(m)).toEqual({
      ...m,
      contributeToDomain: true,
      properties: { ...m.properties, label: { ...m.properties.label, side: 'top' } },
    });
  });

  it('标记标签核心样式字段有效', () => {
    const m = {
      type: 'interval',
      encodings: { label: { text: 'revenue' }, position: { x: { field: 'month' }, y: { field: 'revenue' } } },
      properties: {
        connection: 'coordinate',
        label: {
          textColor: '#334155',
          opacity: 0.75,
          font: { family: 'serif', size: 12, weight: 'bold', style: 'italic' },
          rotate: 'tangent',
          keepUpright: true,
          pin: { stroke: '#64748b', strokeWidth: 1.5, dashPattern: [2, 2] },
        },
      },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('标记具有核心路径样式通道的路径有效', () => {
    const m = {
      type: 'path',
      encodings: {
        dashPattern: 'dash',
        position: { x: { field: 'x' }, y: { field: 'y' } },
        strokeWidth: 'weight',
      },
      properties: { lineCap: 'round', lineJoin: 'bevel', opacity: { overall: 0.9 } },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('Path 标记接受绘制资源填充和描边', () => {
    const m = {
      type: 'path',
      encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
      properties: { fill: gradientPaint, stroke: gradientPaint },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('interval 标记接受绘制资源填充和描边', () => {
    const m = {
      type: 'interval',
      encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } },
      properties: { connection: 'coordinate', fill: gradientPaint, stroke: gradientPaint },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('标记样式颜色拒绝仅包含空格的字符串', () => {
    expect(
      MarkSchema.safeParse({
        type: 'point',
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        properties: { autoPadding: 'max-radius', color: '   ' },
      }).success,
    ).toBe(false);
    expect(
      MarkSchema.safeParse({
        type: 'path',
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        properties: { fill: '   ' },
      }).success,
    ).toBe(false);
    expect(
      MarkSchema.safeParse({
        type: 'interval',
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        properties: { connection: 'coordinate', label: { text: 'label', pin: { stroke: '   ' } } },
      }).success,
    ).toBe(false);
  });

  it('标记点标签数字位置有效', () => {
    const m = {
      type: 'point',
      encodings: { position: { x: { field: 'px' }, y: { field: 'py' } } },
      properties: { autoPadding: 'max-radius', label: { text: 'x', position: 30 } },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('标记标签内容既不拒绝', () => {
    expect(() =>
      MarkSchema.parse({
        type: 'interval',
        encodings: { position: { x: { field: 'm' }, y: { field: 'r' } } },
        properties: { connection: 'coordinate', label: { text: {} } },
      }),
    ).toThrow();
  });

  it('标记路径拒绝仅节点标签 pin', () => {
    expect(() =>
      MarkSchema.parse({
        type: 'path',
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        properties: { label: { text: 'trend', pin: true } },
      }),
    ).toThrow();
  });

  it('mark_point_accepts_local_transform', () => {
    const m = {
      type: 'point',
      transforms: [{ operation: { kind: 'sort', params: { field: 'score', order: 'descending' } } }],
      encodings: { position: { x: { field: 'x' }, y: { field: 'score' } } },
      properties: { autoPadding: 'max-radius' },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });

  it('标记路径接受本地变换', () => {
    const m = {
      type: 'path',
      transforms: [
        {
          operation: {
            kind: 'summarize',
            params: {
              groupBy: ['series'],
              metrics: [{ kind: 'sum', field: 'value', as: 'total' }],
            },
          },
        },
      ],
      encodings: { order: 'series', position: { x: { field: 'series' }, y: { field: 'total' } } },
    };

    expect(MarkSchema.parse(m)).toEqual({ ...m, contributeToDomain: true });
  });
});

describe('Coordinate projection mark contract', () => {
  it.each(['path', 'interval'] as const)('rejects legacy polar or top-level %s interpolation', type => {
    const encodings = { position: { x: { field: 'x' }, y: { field: 'y' } } };

    expect(() => MarkSchema.parse({ type, encodings, properties: { polar: { interpolation: 'polar' } } })).toThrow();
    expect(() => MarkSchema.parse({ type, encodings, properties: { interpolation: 'polar' } })).toThrow();
    expect(MarkSchema.parse({ type, encodings, properties: { projection: { interpolation: 'chord' } } })).toMatchObject(
      { type, properties: { projection: { interpolation: 'chord' } } },
    );
  });

  it('rejects legacy polar or top-level link interpolation', () => {
    const encodings = {
      from: { x: { field: 'x1' }, y: { field: 'y1' } },
      to: { x: { field: 'x2' }, y: { field: 'y2' } },
    };

    expect(() =>
      MarkSchema.parse({ type: 'link', encodings, properties: { polar: { interpolation: 'chord' } } }),
    ).toThrow();
    expect(() => MarkSchema.parse({ type: 'link', encodings, properties: { interpolation: 'polar' } })).toThrow();
  });
});

describe('PathMark vs LinkMark contract boundary', () => {
  const endpointA = { x: { field: 'x1' }, y: { field: 'y1' } };
  const endpointB = { x: { field: 'x2' }, y: { field: 'y2' } };

  it('PathMark rejects 1-to-1 link and ribbon properties/encodings', () => {
    for (const invalid of [
      { type: 'path', encodings: { from: endpointA, to: endpointB } },
      { type: 'path', encodings: { steps: [{ kind: 'move', to: [0, 0] }] } },
      { type: 'path', encodings: { position: endpointA, ribbon: { width: 'w' } } },
      { type: 'path', encodings: { position: endpointA }, properties: { kind: 'ribbon', ribbon: { width: 8 } } },
      { type: 'path', encodings: { position: endpointA }, properties: { connection: 'coordinate' } },
    ]) {
      expect(MarkSchema.safeParse(invalid).success).toBe(false);
    }
  });

  it('LinkMark accepts stroke/ribbon + from/to or steps and rejects trajectory-only fields', () => {
    const strokeLink = {
      type: 'link',
      encodings: { from: endpointA, to: endpointB, strokeWidth: 'w' },
      properties: { connection: 'coordinate', projection: { interpolation: 'chord' }, arrow: { end: { length: 7 } } },
    };
    expect(MarkSchema.parse(JSON.parse(JSON.stringify(strokeLink)))).toEqual({
      ...strokeLink,
      contributeToDomain: true,
    });

    const ribbonLink = {
      type: 'link',
      encodings: { from: endpointA, to: endpointB, ribbon: { width: 'w', endWidth: 'w2' } },
      properties: { kind: 'ribbon', ribbon: { width: { kind: 'taper', start: 10, end: 6 } } },
    };
    expect(MarkSchema.parse(JSON.parse(JSON.stringify(ribbonLink)))).toMatchObject({
      ...ribbonLink,
      contributeToDomain: true,
    });

    for (const invalid of [
      { type: 'link', encodings: { position: endpointA } },
      { type: 'link', encodings: { from: endpointA, to: endpointB, series: 'g' } },
      { type: 'link', encodings: { from: endpointA, to: endpointB, order: 't' } },
      { type: 'link', encodings: { from: endpointA, to: endpointB, closure: { baseline: 'y0' } } },
      {
        type: 'link',
        encodings: { from: endpointA, to: endpointB, steps: [{ kind: 'move', to: [0, 0] }] },
      },
      { type: 'link', encodings: { from: endpointA, to: endpointB }, properties: { curve: 'linear' } },
      { type: 'link', encodings: { from: endpointA, to: endpointB }, properties: { closed: true } },
      { type: 'link', encodings: { from: endpointA, to: endpointB }, properties: { closure: { kind: 'cycle' } } },
      { type: 'link', encodings: { from: endpointA, to: endpointB }, properties: { connectNulls: true } },
      {
        type: 'link',
        encodings: { from: endpointA, to: endpointB },
        properties: { kind: 'ribbon', arrow: { end: { length: 7 } } },
      },
      {
        type: 'link',
        encodings: { from: endpointA, to: endpointB },
        properties: { kind: 'stroke', ribbon: { width: { kind: 'fixed', value: 8 } } },
      },
      {
        type: 'link',
        encodings: { steps: [{ kind: 'move', to: [0, 0] }] },
        properties: { connection: 'straight' },
      },
      {
        type: 'link',
        encodings: { steps: [{ kind: 'move', to: [0, 0] }] },
        properties: { projection: { interpolation: 'chord' } },
      },
    ]) {
      expect(MarkSchema.safeParse(invalid).success).toBe(false);
    }
  });
});

describe('Mark anchorId contract', () => {
  const basePoint = {
    type: 'point' as const,
    encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
  };

  it('accepts exclusive field, template, and generator forms on mark root', () => {
    for (const anchorId of [
      { field: 'id' },
      { field: 'id', prefix: 'pt' },
      { template: 'pt.{field:id}' },
      { generator: 'custom' },
      { generator: 'custom', prefix: 'pt' },
    ]) {
      expect(MarkSchema.parse({ ...basePoint, anchorId })).toEqual({
        ...basePoint,
        anchorId,
        contributeToDomain: true,
      });
    }
  });

  it('rejects incomplete, mixed, or legacy nested anchorId forms', () => {
    for (const invalid of [
      { ...basePoint, anchorId: {} },
      { ...basePoint, anchorId: { prefix: 'pt' } },
      { ...basePoint, anchorId: { field: 'id', template: 'pt.{field:id}' } },
      { ...basePoint, anchorId: { template: 'pt.{field:id}', prefix: 'pt' } },
      { ...basePoint, anchorId: { template: 'pt.{field:id}', generator: 'custom' } },
      { ...basePoint, properties: { anchorId: { prefix: 'pt' } } },
    ]) {
      expect(() => MarkSchema.parse(invalid)).toThrow();
    }
  });
});
