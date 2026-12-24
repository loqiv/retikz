/** 链接公开属性的人工审阅英文说明 */
const translations: Partial<Record<string, string>> = {
  '连接图元 IR，用于绘制两点连线、参考线、图元关联路径或中心线丝带':
    'Link mark IR for paired endpoint connections, reference lines, mark-target paths, or centerline ribbons',
  'LinkMark 组件的 React 作者属性': 'React props for LinkMark',
  '根据当前数据行动态计算标签文本的运行时函数；启用时图元需配置 `id`':
    'Runtime callback computing label text from the current data row; requires mark `id`',
  使用简洁连线序列构造每行路径步骤的语法糖: 'Shorthand sequence constructing per-row link steps',
  '路径步骤的简洁连线简写（自动归一化为 `encodings.steps`）':
    'Shorthand connection sequence normalized into `encodings.steps`',
  '链接图元 IR：逐行 1-to-1 独立连接 / 显式步骤构造路径 / 中心线流带（不参与 series / order / curve / closure）':
    'Link mark IR: per-row 1-to-1 connection, explicit step-constructed path, or centerline ribbon (no series, order, curve, or closure)',
  '单行独立连接 / 构造路径 / 流带图元（1-to-1 link / steps / ribbon）':
    'Per-row independent connection, step-constructed path, or centerline ribbon mark (1-to-1)',
  '端点箭头配置，或用方向字符串快捷启用起点、终点或两端箭头':
    'Endpoint arrow configuration, or direction shorthand enabling start, end, or both arrows',
  '使用 PlotLinkStep 子元素构造逐行路径时的声明子项': 'PlotLinkStep children for constructing a per-row link path',
  '直接绑定的坐标视图 id': 'Coordinate view ID bound directly to this mark',
  '分面声明 id；构建 IRPlot 时展开为对应坐标视图':
    'Facet declaration ID, expanded into a coordinate view when building IRPlot',
  '共享轨道 id；构建 IRPlot 时展开为对应坐标视图':
    'Shared track ID, expanded into a coordinate view when building IRPlot',
  '适配器专用糖：把图元绑定到命名 x 轴；输出 IRPlot 前会展开为 `coordinateView`':
    'Adapter shorthand binding the mark to a named x axis; expanded to `coordinateView` before producing IRPlot',
  '适配器专用糖：把图元绑定到命名 y 轴；输出 IRPlot 前会展开为 `coordinateView`':
    'Adapter shorthand binding the mark to a named y axis; expanded to `coordinateView` before producing IRPlot',
  '按有效数据行生成标签文字的运行时回调，需配合 mark id 使用':
    'Runtime callback generating label text from valid data rows; requires a mark ID',
  使用简洁连线序列构造每行链接步骤的语法糖: 'Shorthand sequence constructing per-row link steps',
};
const missing = new Set<string>();

/** 翻译公开声明说明，保留代码标识符 */
export const translatePlotLink = (source: string): string => {
  if (!/[\u3400-\u9fff]/u.test(source)) return source;
  const translated = translations[source];
  if (translated !== undefined) return translated;
  missing.add(source);
  return source;
};

/** 缺少已审阅翻译时阻止英文参考写入 */
export const assertPlotLinkTranslated = (): void => {
  if (missing.size) throw new Error(`Missing link translations: ${JSON.stringify([...missing], null, 2)}`);
};
