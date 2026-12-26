// @vitest-environment jsdom
import { createElement } from 'react';
import type { FC } from 'react';
import { describe, expect, it } from 'vitest';

import { mountedMarkup } from '../../../../packages/kernel/react/tests/helpers/mounted-markup';
import type { Lang } from '../../src/i18n';
import type {
  PreviewControlContract,
  PreviewControlsDefinition,
  PreviewControlValues,
} from '../../src/modules/docs/components/component-preview';
import { PreviewControlStateContext } from '../../src/modules/docs/components/component-preview/context';
import { getPreviewControlFields } from '../../src/modules/docs/components/component-preview/controls';
import { PreviewThemeProvider } from '../../src/modules/docs/components/component-preview/theme';
import ExtensionRegressionDemo from '../../src/modules/docs/contents/viz/data/transform/extensions/extension-regression';
import { createPreviewControlContract as createExtensionRegressionContract } from '../../src/modules/docs/contents/viz/data/transform/extensions/extension-regression.controls';
import ExtensionStatisticsDemo from '../../src/modules/docs/contents/viz/data/transform/extensions/extension-statistics';
import { createPreviewControlContract as createExtensionStatisticsContract } from '../../src/modules/docs/contents/viz/data/transform/extensions/extension-statistics.controls';
import { extensionStatisticsResultOf } from '../../src/modules/docs/contents/viz/data/transform/extensions/extension-statistics.data';
import ExtensionTransformDemo from '../../src/modules/docs/contents/viz/data/transform/extensions/extension-transform';
import { createPreviewControlContract as createExtensionTransformContract } from '../../src/modules/docs/contents/viz/data/transform/extensions/extension-transform.controls';
import { scaleFieldResultOf } from '../../src/modules/docs/contents/viz/data/transform/extensions/extension-transform.data';
import ExecutionDemo from '../../src/modules/docs/contents/viz/data/transform/operations/transform-execution';
import OverviewDemo from '../../src/modules/docs/contents/viz/data/transform/operations/transform-overview';
import PipelineDemo from '../../src/modules/docs/contents/viz/data/transform/operations/transform-pipeline-example';
import ReducerDemo from '../../src/modules/docs/contents/viz/data/transform/statistics/reducer-example';
import SelectorDemo from '../../src/modules/docs/contents/viz/data/transform/statistics/selector-example';
import StatisticsExecutionDemo from '../../src/modules/docs/contents/viz/data/transform/statistics/statistics-execution';
import StatisticsOverviewDemo from '../../src/modules/docs/contents/viz/data/transform/statistics/statistics-overview';

const comparableContract = (contract: PreviewControlContract) => ({
  controls: JSON.parse(
    JSON.stringify(contract.controls, (key, value) =>
      ['title', 'label', 'help', 'customLabel'].includes(key) ? undefined : value,
    ),
  ) as PreviewControlsDefinition,
  canonicalValues: contract.canonicalValues,
  presets: contract.presets?.map(preset => ({ id: preset.id, values: preset.values })),
  relatedApis: contract.relatedApis,
});

const expectCompletePanelContract = (contract: PreviewControlContract): void => {
  expect(contract.controls.presentation).toBe('panel');

  const writableIds = getPreviewControlFields(contract.controls)
    .map(control => control.id)
    .sort();

  expect(Object.keys(contract.canonicalValues).sort()).toEqual(writableIds);

  for (const preset of contract.presets ?? []) expect(Object.keys(preset.values).sort()).toEqual(writableIds);
};

const renderControlled = (
  Component: FC<{ lang?: Lang }>,
  contract: PreviewControlContract,
  values: PreviewControlValues,
  lang: Lang = 'zh',
): string =>
  mountedMarkup(
    createElement(
      PreviewControlStateContext.Provider,
      {
        value: {
          canonicalValues: contract.canonicalValues,
          values: { ...contract.canonicalValues, ...values },
          setValue: () => undefined,
          applyValues: () => undefined,
          reset: () => undefined,
        },
      },
      createElement(PreviewThemeProvider, null, createElement(Component, { lang })),
    ),
  );

const svgTextOf = (markup: string): string =>
  [...markup.matchAll(/<(?:tspan|text)[^>]*>([^<]+)<\/(?:tspan|text)>/g)].map(match => match[1]).join('|');

describe('可视化数据转换扩展表格对照', () => {
  const controlledDemos = [
    ['extension-transform', createExtensionTransformContract],
    ['extension-statistics', createExtensionStatisticsContract],
    ['extension-regression', createExtensionRegressionContract],
  ] as const;

  it.each(controlledDemos)('%s 保持双语契约结构相同和完整', (_name, createContract) => {
    const zh = createContract('zh');
    const en = createContract('en');

    expect(comparableContract(zh)).toEqual(comparableContract(en));
    expectCompletePanelContract(zh);
    expectCompletePanelContract(en);
  });

  it('自定义变换、归约器与选择器产出预期数据行', () => {
    expect(scaleFieldResultOf({ factor: 2 }).map(row => row.scaledX)).toEqual([2, 4, 6, 8, 10]);
    expect(extensionStatisticsResultOf({ operator: 'reducer' })).toEqual([
      { group: 'A', midpoint: 76.5 },
      { group: 'B', midpoint: 72 },
      { group: 'C', midpoint: 82 },
    ]);
    expect(extensionStatisticsResultOf({ operator: 'selector' })).toEqual([
      { group: 'A', score: 74 },
      { group: 'B', score: 77 },
      { group: 'C', score: 81 },
    ]);
  });

  it('通过受控参数更新左右表格对照', () => {
    const transformContract = createExtensionTransformContract('zh');
    const factor1 = renderControlled(ExtensionTransformDemo, transformContract, { factor: 1 });
    const factor3 = renderControlled(ExtensionTransformDemo, transformContract, { factor: 3 });
    expect(factor3).toContain('data-retikz-id="source"');
    expect(factor3).toContain('data-retikz-id="result"');
    expect(svgTextOf(factor3)).toContain('scaledX');
    expect(svgTextOf(factor3)).not.toBe(svgTextOf(factor1));

    const statsContract = createExtensionStatisticsContract('zh');
    const reducerSvg = renderControlled(ExtensionStatisticsDemo, statsContract, { operator: 'reducer' });
    const selectorSvg = renderControlled(ExtensionStatisticsDemo, statsContract, { operator: 'selector' });
    expect(svgTextOf(reducerSvg)).toContain('76.5');
    expect(svgTextOf(selectorSvg)).toContain('closest-to-mean');
    expect(svgTextOf(selectorSvg)).not.toBe(svgTextOf(reducerSvg));

    const regContract = createExtensionRegressionContract('zh');
    const offset0 = renderControlled(ExtensionRegressionDemo, regContract, { offset: 0 });
    const offset3 = renderControlled(ExtensionRegressionDemo, regContract, { offset: 3 });
    expect(offset3).toContain('data-retikz-id="source"');
    expect(offset3).toContain('data-retikz-id="result"');
    expect(svgTextOf(offset3)).toContain('through-origin');
    expect(svgTextOf(offset3)).not.toBe(svgTextOf(offset0));
  });
});

describe('数据机制表比较', () => {
  it('以两种语言呈现计算摘要和选择', () => {
    for (const lang of ['zh', 'en'] as const) {
      for (const Demo of [PipelineDemo, ReducerDemo, SelectorDemo]) {
        const markup = mountedMarkup(
          <PreviewThemeProvider>
            <Demo lang={lang} />
          </PreviewThemeProvider>,
        );
        expect(markup).toContain('data-retikz-id="before"');
        expect(markup).toContain('data-retikz-id="after"');
        expect(markup).toContain(lang === 'zh' ? '变换前' : 'Before');
        expect(markup).toContain(lang === 'zh' ? '变换后' : 'After');
      }
    }
    const summary = mountedMarkup(
      <PreviewThemeProvider>
        <ReducerDemo />
      </PreviewThemeProvider>,
    );
    const selection = mountedMarkup(
      <PreviewThemeProvider>
        <SelectorDemo />
      </PreviewThemeProvider>,
    );
    expect(summary).toContain('total');
    expect(summary).toContain('>60<');
    expect(selection).not.toContain('total');
    expect(selection.match(/>a2</g)).toHaveLength(2);
    expect(selection.match(/>a1</g)).toHaveLength(1);
  });
});

it('使用两种语言的注册词汇来渲染所有机制流程', () => {
  for (const Demo of [OverviewDemo, ExecutionDemo, StatisticsOverviewDemo, StatisticsExecutionDemo]) {
    for (const lang of ['zh', 'en'] as const) {
      expect(
        mountedMarkup(
          <PreviewThemeProvider>
            <Demo lang={lang} />
          </PreviewThemeProvider>,
        ),
      ).toContain('<svg');
    }
  }
});
