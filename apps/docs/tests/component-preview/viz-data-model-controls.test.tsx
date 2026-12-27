// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { createElement } from 'react';
import type { FC } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { mountedMarkup } from '../../../../packages/kernel/react/tests/helpers/mounted-markup';
import i18n from '../../src/i18n';
import type { Lang } from '../../src/i18n';
import type {
  PreviewControlContract,
  PreviewControlsDefinition,
  PreviewControlValues,
  PreviewOverlayControlField,
  PreviewPanelControlItem,
} from '../../src/modules/docs/components/component-preview';
import { PreviewControlStateContext } from '../../src/modules/docs/components/component-preview/context';
import { getPreviewControlFields } from '../../src/modules/docs/components/component-preview/controls';
import { PreviewThemeProvider } from '../../src/modules/docs/components/component-preview/theme';
import ExtensionFormatDemo from '../../src/modules/docs/contents/viz/data/model/extensions/extension-format';
import ExtensionOrderDemo from '../../src/modules/docs/contents/viz/data/model/extensions/extension-order';
import { createPreviewControlContract as createExtensionOrderContract } from '../../src/modules/docs/contents/viz/data/model/extensions/extension-order.controls';
import ExtensionResolverDemo from '../../src/modules/docs/contents/viz/data/model/extensions/extension-resolver';
import OrderDemo from '../../src/modules/docs/contents/viz/data/model/intake/data-model-order';
import { createPreviewControlContract as createOrderContract } from '../../src/modules/docs/contents/viz/data/model/intake/data-model-order.controls';
import SourceBindingDemo from '../../src/modules/docs/contents/viz/data/model/intake/source-binding';
import { createPreviewControlContract as createSourceBindingContract } from '../../src/modules/docs/contents/viz/data/model/intake/source-binding.controls';
import ValidationDemo from '../../src/modules/docs/contents/viz/data/model/intake/validation-policy';
import { createPreviewControlContract as createValidationContract } from '../../src/modules/docs/contents/viz/data/model/intake/validation-policy.controls';
import ValueParsingDemo from '../../src/modules/docs/contents/viz/data/model/intake/value-parsing';
import { createPreviewControlContract as createValueParsingContract } from '../../src/modules/docs/contents/viz/data/model/intake/value-parsing.controls';
import VersionOrderDemo from '../../src/modules/docs/contents/viz/data/model/intake/version-order';
import { createPreviewControlContract as createVersionOrderContract } from '../../src/modules/docs/contents/viz/data/model/intake/version-order.controls';

const roots: Array<ReturnType<typeof createRoot>> = [];

beforeAll(async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null);
  await i18n.changeLanguage('zh');
});

afterEach(() => {
  roots.splice(0).forEach(root => act(() => root.unmount()));
});

const controlShape = (control: PreviewPanelControlItem | PreviewOverlayControlField) => ({
  kind: control.kind,
  id: control.id,
  visibleWhen: control.visibleWhen,
  options: control.kind === 'select' ? control.options.map(option => option.value) : undefined,
  defaultValue: 'defaultValue' in control ? control.defaultValue : undefined,
  min: 'min' in control ? control.min : undefined,
  max: 'max' in control ? control.max : undefined,
  step: 'step' in control ? control.step : undefined,
});

const controlsShape = (definition: PreviewControlsDefinition) => {
  if (definition.presentation !== 'panel') {
    return { presentation: definition.presentation, controls: definition.controls.map(controlShape) };
  }

  return {
    presentation: definition.presentation,
    defaultSize: definition.defaultSize,
    sections: definition.sections.map(section => ({
      defaultCollapsed: section.defaultCollapsed,
      visibleWhen: section.visibleWhen,
      controls: section.controls.map(controlShape),
    })),
  };
};

const contractShape = (contract: PreviewControlContract) => ({
  controls: controlsShape(contract.controls),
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

  for (const preset of contract.presets ?? []) {
    expect(Object.keys(preset.values).sort()).toEqual(writableIds);
  }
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

describe('可视化数据模型表格对照演示', () => {
  const controlledDemos = [
    ['source-binding', createSourceBindingContract],
    ['value-parsing', createValueParsingContract],
    ['data-model-order', createOrderContract],
    ['version-order', createVersionOrderContract],
    ['validation-policy', createValidationContract],
    ['extension-order', createExtensionOrderContract],
  ] as const;

  it.each(controlledDemos)('%s 保持双语契约结构相同和完整', (_name, createContract) => {
    const zh = createContract('zh');
    const en = createContract('en');

    expect(contractShape(zh)).toEqual(contractShape(en));
    expectCompletePanelContract(zh);
    expectCompletePanelContract(en);
  });

  it('所有数据模型演示均使用紧凑中等预览与 showcase 容器', () => {
    const pagePreviews = [
      ['model/field-types', 0],
      ['model/intake', 5],
      ['model/extensions', 3],
    ] as const;

    for (const [page, previewCount] of pagePreviews) {
      for (const locale of ['zh', 'en']) {
        const source = readFileSync(resolve(`src/modules/docs/contents/viz/data/${page}/index.${locale}.mdx`), 'utf8');

        const functionalPreviews = (source.match(/<ComponentPreview\b[\s\S]*?\/>/g) ?? []).filter(
          preview => !/type="(?:flow|illustration)"/.test(preview),
        );
        expect(functionalPreviews).toHaveLength(previewCount);
        for (const preview of functionalPreviews) {
          expect(preview).toContain('size="md"');
          expect(preview).toContain('mode="showcase"');
        }
      }
    }
  });

  it('通过规范控件更新输入输出表格对照', () => {
    const sourceContract = createSourceBindingContract('zh');
    const currentSvg = renderControlled(SourceBindingDemo, sourceContract, { source: 'current' });
    const financeSvg = renderControlled(SourceBindingDemo, sourceContract, { source: 'finance' });
    const nestedSvg = renderControlled(SourceBindingDemo, sourceContract, { source: 'nested' });
    expect(financeSvg).toContain('data-retikz-id="source"');
    expect(financeSvg).toContain('data-retikz-id="result"');
    expect(svgTextOf(financeSvg)).toContain('period');
    expect(svgTextOf(financeSvg)).toContain('month');
    expect(svgTextOf(nestedSvg)).toContain('{ amount: 125 }');
    expect(svgTextOf(nestedSvg)).toContain('125');
    expect(svgTextOf(financeSvg)).not.toBe(svgTextOf(currentSvg));
    expect(svgTextOf(nestedSvg)).not.toBe(svgTextOf(financeSvg));

    const parseContract = createValueParsingContract('zh');
    const mixedSvg = renderControlled(ValueParsingDemo, parseContract, { inputShape: 'mixed' });
    const reportSvg = renderControlled(ValueParsingDemo, parseContract, { inputShape: 'report' });
    expect(svgTextOf(reportSvg)).toContain('0.62');
    expect(svgTextOf(reportSvg)).not.toBe(svgTextOf(mixedSvg));

    const orderContract = createOrderContract('zh');
    const appearanceSvg = renderControlled(OrderDemo, orderContract, { orderMode: 'appearance' });
    const businessSvg = renderControlled(OrderDemo, orderContract, { orderMode: 'business' });
    expect(svgTextOf(businessSvg)).not.toBe(svgTextOf(appearanceSvg));

    const versionContract = createVersionOrderContract('zh');
    const naturalSvg = renderControlled(VersionOrderDemo, versionContract, { order: 'naturalAscending' });
    const alphaSvg = renderControlled(VersionOrderDemo, versionContract, { order: 'ascending' });
    expect(svgTextOf(alphaSvg)).not.toBe(svgTextOf(naturalSvg));

    const extOrderContract = createExtensionOrderContract('zh');
    const customOrderSvg = renderControlled(ExtensionOrderDemo, extOrderContract, { order: 'labelLength' });
    expect(customOrderSvg).toContain('data-retikz-id="result"');
    expect(svgTextOf(customOrderSvg)).toContain('labelLength');
  });

  it('渲染自定义格式与运行时字段解析的静态表格对照', () => {
    const formatSvg = mountedMarkup(createElement(PreviewThemeProvider, null, createElement(ExtensionFormatDemo)));
    expect(formatSvg).toContain('data-retikz-id="source"');
    expect(formatSvg).toContain('data-retikz-id="result"');
    expect(svgTextOf(formatSvg)).toContain('1.2K');
    expect(svgTextOf(formatSvg)).toContain('1200');

    const resolverSvg = mountedMarkup(createElement(PreviewThemeProvider, null, createElement(ExtensionResolverDemo)));
    expect(resolverSvg).toContain('data-retikz-id="source"');
    expect(resolverSvg).toContain('data-retikz-id="result"');
    expect(svgTextOf(resolverSvg)).toContain('2026Q1');
    expect(svgTextOf(resolverSvg)).toContain(String(Date.UTC(2026, 0, 1)));
  });

  it('展示真实校验错误并在切回跳过策略时恢复', async () => {
    const previousActEnv = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const container = document.createElement('div');
    const root = createRoot(container);
    const contract = createValidationContract('zh');
    roots.push(root);

    const render = (values: Record<string, string>) =>
      act(() =>
        root.render(
          <PreviewControlStateContext.Provider
            value={{
              canonicalValues: contract.canonicalValues,
              values,
              setValue: () => undefined,
              applyValues: () => undefined,
              reset: () => undefined,
            }}
          >
            <PreviewThemeProvider>
              <ValidationDemo lang="zh" />
            </PreviewThemeProvider>
          </PreviewControlStateContext.Provider>,
        ),
      );

    try {
      await render({ dataset: 'allInvalid', policy: 'sample' });
      expect(container.textContent).toContain('校验失败');
      expect(container.textContent).toContain('has no valid values in the sampled data');
      expect(container.querySelector('svg')).not.toBeNull();

      await render({ dataset: 'dirty', policy: 'error' });
      expect(container.textContent).toContain('missing or invalid at row 1');

      await render({ dataset: 'dirty', policy: 'skip' });
      expect(container.textContent).not.toContain('校验失败');
      expect(container.querySelector('svg')).not.toBeNull();
    } finally {
      Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: previousActEnv });
    }
  });
});
