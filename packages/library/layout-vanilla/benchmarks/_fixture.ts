import { layoutGuides } from '@retikz/layout';
import { flexLayout, gridLayout, overlayLayout, trackLayout } from '@retikz/layout-vanilla';
import { node, scene } from '@retikz/vanilla';

const cell = (id: string) => ({ key: id, child: node({ id, position: [0, 0] }) });

/** 单子项扁平布局夹具：单层 Flex 容器 + n 个叶子节点，无嵌套与 runtimeInputs */
export function singleChildFlatFixture(ids: ReadonlyArray<string>) {
  return scene([flexLayout({ children: ids.map(cell) })]);
}

/** 多槽扁平布局夹具：单层 Track 容器 + n 行（每行含空槽、裸槽、包装槽），无嵌套与 runtimeInputs */
export function trackFlatFixture(ids: ReadonlyArray<string>) {
  return scene([
    trackLayout({
      children: ids.map(id => ({
        key: id,
        slots: [
          null,
          node({ id, position: [0, 0] }),
          { justify: 'end', child: node({ id: id + '-val', position: [0, 0] }) },
        ],
      })),
    }),
  ]);
}

/** 深层嵌套与跨层 runtimeInputs 重映射夹具：1 个 Track + 每行 3 个嵌套容器（共 3n+1 容器）+ n 条 guides 绑定 */
export function nestedRuntimeInputsFixture(ids: ReadonlyArray<string>) {
  return scene([
    trackLayout({
      children: ids.map(id => ({
        key: id,
        slots: [
          null,
          flexLayout({ children: [cell(id)] }),
          {
            justify: 'end',
            child: gridLayout({
              guides: layoutGuides,
              columns: [{ kind: 'fixed', value: 24 }],
              children: [
                {
                  child: overlayLayout({
                    children: [{ child: node({ id: id + '-mark', position: [0, 0] }) }],
                  }),
                },
              ],
            }),
          },
        ],
      })),
    }),
  ]);
}
