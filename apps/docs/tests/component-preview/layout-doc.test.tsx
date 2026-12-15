import { FlexLayout, FlexLayoutItem, GridLayout, GridLayoutItem } from '@retikz/layout-react';
import { Layout, Node } from '@retikz/react';
import { Legend, LegendItem, LegendTitle } from '@retikz/standard-react/presentation';
import { createGrid, LegendContentKind } from '@retikz/standard/presentation';
import type { FC } from 'react';
import { describe, expect, it } from 'vitest';

import { getPreviewControlFields } from '../../src/modules/docs/components/component-preview/controls';
import { resolvePreviewControlContract } from '../../src/modules/docs/components/component-preview/registry';
import { buildPreviewIR } from '../../src/modules/docs/components/component-preview/utils';
import { buildVanillaPreview } from '../../src/modules/docs/components/component-preview/vanilla-preview';
import * as flexGeometryDemo from '../../src/modules/docs/contents/library/layout/flex-layout/usage/flex-geometry';
import {
  createPreviewControlContract as createFlexGeometryContract,
  previewControlContract as flexGeometryZhContract,
} from '../../src/modules/docs/contents/library/layout/flex-layout/usage/flex-geometry.controls';
import LayoutNestedDemo from '../../src/modules/docs/contents/library/layout/introduction/layout-nested';
import * as overlayEntryDemo from '../../src/modules/docs/contents/library/layout/overlay-layout/entry';

const flexGeometryEnContract = createFlexGeometryContract('en');

const FlexGeometryCanonical: FC = () => flexGeometryDemo.previewSource.canonicalRender!();

const NestedZhDemo: FC = () => <LayoutNestedDemo lang="zh" />;

const NestedEnDemo: FC = () => <LayoutNestedDemo lang="en" />;

const LegendWithNestedStandardDemo: FC = () => (
  <Layout width={220} height={140}>
    <Legend kind={LegendContentKind.Items}>
      <LegendTitle>
        <Node position={[0, 0]} text="Legend" />
      </LegendTitle>
      <LegendItem
        itemKey="nested-grid"
        sample={
          <FlexLayout>
            <FlexLayoutItem
              itemKey="grid"
              ir={createGrid({ bounds: { start: [0, 0], end: [20, 20] }, line: { spacing: 10 } })}
            />
          </FlexLayout>
        }
      >
        <Node position={[0, 0]} text="Nested" />
      </LegendItem>
    </Legend>
  </Layout>
);

const demos: ReadonlyArray<Readonly<{ name: string; Component: FC }>> = [
  { name: 'flex geometry', Component: FlexGeometryCanonical },
  { name: 'nested zh', Component: NestedZhDemo },
  { name: 'nested en', Component: NestedEnDemo },
];

describe('Layout 文档演示', () => {
  it('加载 Legend Vanilla 预览的传递嵌套 Standard 定义', () => {
    const preview = buildPreviewIR(LegendWithNestedStandardDemo);
    const vanilla = buildVanillaPreview(preview);

    expect(vanilla.code).toContain('legend({');
    expect(vanilla.code).toContain('const compile = { composites: [gridDefinition, flexLayoutDefinition] };');
    expect(vanilla.code).not.toContain('legendDefinition');
    expect(vanilla.code).not.toContain('Unsupported Layout composite');
    expect(vanilla.svg).toContain('<svg');
    expect(vanilla.svg).toContain('Nested');
  });

  it('保持 Flex 控件在跨语言结构上保持一致', () => {
    expect(flexGeometryEnContract.canonicalValues).toEqual(flexGeometryZhContract.canonicalValues);
    expect(flexGeometryEnContract.relatedApis).toEqual(flexGeometryZhContract.relatedApis);
    expect(getPreviewControlFields(flexGeometryEnContract.controls).map(control => control.id)).toEqual(
      getPreviewControlFields(flexGeometryZhContract.controls).map(control => control.id),
    );
  });

  it.each([
    ['flex zh', flexGeometryZhContract],
    ['flex en', flexGeometryEnContract],
  ])('解析 %s 控件契约', (_name, contract) => {
    expect(resolvePreviewControlContract({ previewControlContract: contract })).toBe(contract);
  });

  it.each(demos)('为 $name 派生规范的 IR 和真实的 Vanilla SVG', ({ Component }) => {
    const preview = buildPreviewIR(Component);
    const vanilla = buildVanillaPreview(preview);

    expect(preview.ir.children).toHaveLength(1);
    expect(preview.ir.children[0]).toMatchObject({ namespace: 'layout' });
    expect(vanilla.code).not.toContain('Failed to generate Vanilla preview');
    expect(vanilla.code).not.toContain('Unsupported Layout composite');
    expect(vanilla.svg).toContain('<svg');
  });

  it('从 Flex 示例生成 Vanilla 布局调用', () => {
    const preview = buildPreviewIR(FlexGeometryCanonical);
    expect(buildVanillaPreview(preview).code).toContain('flexLayout(');
  });

  it('在包含 layout.grid 与 standard.grid 时按命名空间隔离定义且正常渲染', () => {
    const GridWithNestedStandardGrid: FC = () => (
      <Layout width={160} height={100}>
        <GridLayout columns={[{ kind: 'fixed', value: 80 }]}>
          <GridLayoutItem
            itemKey="grid"
            ir={createGrid({ bounds: { start: [0, 0], end: [40, 40] }, line: { spacing: 20 } })}
          />
        </GridLayout>
      </Layout>
    );

    const preview = buildPreviewIR(GridWithNestedStandardGrid);
    const vanilla = buildVanillaPreview(preview);

    expect(vanilla.code).toContain('gridLayout(');
    expect(vanilla.code).toContain('const compile = { composites: [gridDefinition] };');
    expect(vanilla.code).not.toContain('gridLayoutDefinition');
    expect(vanilla.svg).toContain('<svg');
  });

  it('在 Vanilla 预览中保留布局 guides 源码与辅助线绘制，纯 IR 视图不带 guides', () => {
    const OverlayEntryCanonical: FC = () => overlayEntryDemo.previewSource.canonicalRender!('zh');
    const preview = buildPreviewIR(OverlayEntryCanonical);
    const vanilla = buildVanillaPreview(preview);
    const pureIr = buildVanillaPreview({ ...preview, runtimeInputs: undefined });

    expect(preview.runtimeInputs?.length).toBeGreaterThan(0);
    expect(vanilla.code).toContain("import { layoutGuides } from '@retikz/layout';");
    expect(vanilla.code).toContain('guides: layoutGuides');
    expect(vanilla.svg).toContain('stroke-dasharray');

    expect(pureIr.code).not.toContain('layoutGuides');
    expect(pureIr.svg).not.toContain('stroke-dasharray');
  });

  it('在 Vanilla 预览中保留子树 guides 配置对象与导入', () => {
    const preview = buildPreviewIR(NestedZhDemo);
    const vanilla = buildVanillaPreview(preview);

    expect(vanilla.code).toContain('layoutGuides');
    expect(vanilla.code).toContain("scope: 'subtree'");
    expect(vanilla.svg).toContain('stroke-dasharray');
  });
});
