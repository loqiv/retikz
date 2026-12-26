import { defineChannel } from '@retikz/plot';

/** 自定义 intensity 通道：字段值映射到 opacity，固定透明度使用 properties.opacity */
export const intensityChannel = defineChannel<number>({
  channel: 'intensity',
  legend: 'ramp',
  bind: ctx => {
    const values = ctx.dataView.rows.map(row => Number(ctx.read(row))).filter(Number.isFinite);
    if (values.length === 0) return undefined;

    const mapping = ctx.mapping.attribute({
      operation: { type: 'linear', name: 'intensity', range: [0.3, 1], clamp: true },
      values,
    });
    const map = (value: number): number => Number(mapping.map(value));

    return {
      evaluate: row => {
        const value = Number(ctx.read(row));
        return Number.isFinite(value) ? map(value) : undefined;
      },
      descriptor: {
        channel: 'intensity',
        scaleType: 'linear',
        domain: mapping.domain,
        range: mapping.range,
        mapping,
        field: ctx.field,
        fieldType: ctx.fieldType,
      },
    };
  },
  deliver: {
    node: (node, value, { mergeGraphicStyle }) => {
      node.style = mergeGraphicStyle(node.style, { opacity: value });
    },
  },
});
