import { defineChannel, defineMarkLower, LegendForm } from '@retikz/plot';

/** 自定义 intensity 通道：纯数据映射，将字段值映射到 [0.3, 1] 并附带连续色带图例描述 */
export const intensityChannel = defineChannel<number>({
  channel: 'intensity',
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
        field: ctx.field.name,
        fieldType: ctx.field.type,
        legendForm: LegendForm.Ramp,
      },
    };
  },
});

/** 消费 intensity 通道的 Point 下沉补丁：在内置点下沉后将通道值写入节点总不透明度 */
export const intensityPointLower = defineMarkLower({
  name: 'intensity-point',
  mode: 'patch',
  marks: ['point'],
  patch: {
    node: (node, ctx) => {
      const intensity = ctx.channel('intensity');
      if (typeof intensity === 'number') {
        node.style = ctx.mergeGraphicStyle(node.style, { opacity: { overall: intensity } });
      }
    },
  },
});
