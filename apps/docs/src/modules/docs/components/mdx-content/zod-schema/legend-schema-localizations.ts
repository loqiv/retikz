import { serializeSchemaPath } from './schema-path';
import type { SchemaPathSegment } from './types';

type DescriptionMap = Record<string, string>;

const field = (key: string): SchemaPathSegment => ({ kind: 'field', key });

const array = (): SchemaPathSegment => ({ kind: 'array' });

const union = (index: number): SchemaPathSegment => ({ kind: 'union', index });

const caseOf = (value: string): SchemaPathSegment => ({ kind: 'case', discriminator: 'kind', value });

const setDescription = (target: DescriptionMap, path: ReadonlyArray<SchemaPathSegment>, description: string): void => {
  target[serializeSchemaPath(path)] = description;
};

const childPath = (path: ReadonlyArray<SchemaPathSegment>, key: string): Array<SchemaPathSegment> => [
  ...path,
  field(key),
];

const addCompositeChildDescriptions = (target: DescriptionMap, path: ReadonlyArray<SchemaPathSegment>): void => {
  const composite = [...path, union(1)];
  setDescription(target, childPath(composite, 'paintOnly'), '绘制子树但不发布名称或布局贡献');
  setDescription(target, childPath(composite, 'pointerEvents'), '禁用子树命中，独立于布局');
  setDescription(target, childPath(composite, 'id'), '场景声明地址');
  setDescription(target, childPath(composite, 'class'), '可选语义类名或有序类名数组；命中 theme.classes 时叠加样式');
  setDescription(target, childPath(composite, 'key'), '同级子项的协调身份');
  setDescription(target, childPath(composite, 'namespace'), '内嵌 Tier 2 composite 的能力命名空间');
  setDescription(target, childPath(composite, 'type'), '内嵌 Tier 2 composite 的能力类型');
};

const createLegendSchemaDescriptions = (): Readonly<DescriptionMap> => {
  const descriptions: DescriptionMap = {};
  setDescription(descriptions, [field('defaults'), field('style')], '后代共享的级联视觉属性');
  setDescription(descriptions, [field('defaults')], '后代默认值通道与继承屏障');
  setDescription(descriptions, [field('namespace')], 'Standard 绘图能力使用的 composite 命名空间');
  setDescription(descriptions, [field('type')], '已解析视觉图例使用的 composite 类型');
  setDescription(descriptions, [field('id')], '用于引用整个图例 Scope 的可选标识');
  setDescription(descriptions, [field('class')], '可选语义类名或有序类名数组；命中 theme.classes 时叠加样式');
  setDescription(descriptions, [field('localNamespace')], '是否将子级标识保持在当前 Scope 的本地命名空间');
  setDescription(descriptions, [field('transforms')], '按编写顺序应用于所有图例子级的局部变换');
  setDescription(descriptions, [field('position')], '图例在父坐标系中的位置');
  setDescription(descriptions, [field('defaults'), field('position')], '当前 Scope 内定位的默认配置');
  setDescription(descriptions, [field('defaults'), field('node')], '当前 Scope 内 Node 的默认样式');
  setDescription(descriptions, [field('defaults'), field('path')], '当前 Scope 内路径图元的默认样式');
  setDescription(descriptions, [field('defaults'), field('reset')], '重置继承样式通道的边界');
  setDescription(descriptions, [field('zIndex')], '图例 Scope 在兄弟 IR 子级中的堆叠顺序');
  setDescription(descriptions, [field('clip')], '当前 Scope 局部坐标中的裁切区域');
  setDescription(descriptions, [field('key')], '同级子项的协调身份');
  setDescription(descriptions, [field('boundingShape')], '为图例 Scope 标识生成的矩形或圆形包络');
  setDescription(descriptions, [field('meta')], '随图例携带并保持不透明的 JSON 元数据');
  setDescription(descriptions, [field('paintOnly')], '绘制子树但不发布名称或布局贡献');
  setDescription(descriptions, [field('pointerEvents')], '禁用子树命中，独立于布局');
  setDescription(descriptions, [field('animations')], '声明式动画轨道；不参与布局');
  setDescription(descriptions, [field('title')], '显示在图例主体上方的可选纯文本或 JSON-safe Core child');
  setDescription(descriptions, [field('titleGap')], '仅在标题与非空主体同时存在时使用的垂直间距');
  setDescription(descriptions, [field('contentAlign')], '标题与主体结构块在 Legend 内容框物理 x 轴上的独立对齐方式');
  setDescription(descriptions, [field('size')], '包含内边距的容器分配尺寸');
  setDescription(descriptions, [field('padding')], '从分配框到内容框的内边距');
  setDescription(descriptions, [field('overflow')], '容器的视觉溢出策略');
  setDescription(descriptions, [field('content')], '已解析的离散或连续图例呈现');

  const size = [field('size')];
  (['x', 'y'] as const).forEach(axis => {
    const axisPath = childPath(size, axis);
    setDescription(descriptions, axisPath, axis === 'x' ? '水平分配尺寸策略' : '垂直分配尺寸策略');
  });

  const items = [field('content'), caseOf('items')];
  setDescription(descriptions, childPath(items, 'kind'), '离散样本与标签列表的判别字段');
  setDescription(descriptions, childPath(items, 'direction'), '按编写顺序放置条目的物理主轴方向');
  setDescription(descriptions, childPath(items, 'wrap'), '受约束时条目是否形成额外的行或列');
  const gap = childPath(items, 'gap');
  setDescription(descriptions, gap, '相邻行列之间的物理间距；标量同时应用于两轴');
  const gapObject = [...gap, union(1)];
  setDescription(descriptions, childPath(gapObject, 'row'), '相邻物理行之间的垂直间距');
  setDescription(descriptions, childPath(gapObject, 'column'), '相邻物理列之间的水平间距');
  setDescription(descriptions, childPath(items, 'sampleGap'), '单个条目中样本与标签的水平间距');
  setDescription(descriptions, childPath(items, 'sampleAlign'), '单个条目中样本与标签在 y 轴上的对齐方式');
  const itemList = childPath(items, 'items');
  setDescription(descriptions, itemList, '按稳定编写顺序保存的离散图例条目');
  const item = [...itemList, array()];
  setDescription(descriptions, childPath(item, 'key'), '当前 Legend 容器内可选的稳定唯一条目标识；省略时自动生成');
  const itemSample = childPath(item, 'sample');
  setDescription(descriptions, itemSample, '直观展示该条目含义的 JSON-safe Core child');
  addCompositeChildDescriptions(descriptions, itemSample);
  setDescription(descriptions, childPath(item, 'label'), '解释样本含义的可选纯文本或 JSON-safe Core child');

  const ramp = [field('content'), caseOf('ramp')];
  setDescription(descriptions, childPath(ramp, 'kind'), '连续样本与归一化刻度的判别字段');
  setDescription(descriptions, childPath(ramp, 'direction'), '解析归一化刻度位置的物理轴');
  const rampSample = childPath(ramp, 'sample');
  setDescription(descriptions, rampSample, '显示连续视觉变化的 JSON-safe Core child');
  addCompositeChildDescriptions(descriptions, rampSample);
  setDescription(descriptions, childPath(ramp, 'sampleGap'), '连续样本与可选刻度标签区域之间的间距');
  const tickList = childPath(ramp, 'ticks');
  setDescription(descriptions, tickList, '按非递减编写顺序保存的归一化刻度');
  const tick = [...tickList, array()];
  setDescription(descriptions, childPath(tick, 'key'), '当前 Legend 容器内可选的稳定唯一刻度标识；省略时自动生成');
  setDescription(descriptions, childPath(tick, 'offset'), '沿样本主轴的归一化编写位置，范围为 0 到 1');
  setDescription(descriptions, childPath(tick, 'label'), '解释刻度位置的可选纯文本或 JSON-safe Core child');

  return Object.freeze(descriptions);
};

/** Legend 输入 schema 的中文 docs 本地化 */
export const LegendSchemaZhLocalization = Object.freeze({
  description: '可序列化、已解析呈现语义的 Standard Legend composite',
  descriptions: createLegendSchemaDescriptions(),
});
