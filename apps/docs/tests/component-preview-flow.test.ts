import type { IRScene } from '@retikz/core';
import { resolveCoreProviderDependencies, ThemeMode } from '@retikz/core';
import { BranchDiagramSchema, createBranchDiagramProviderContribution } from '@retikz/lane/branch';
import { createFlowDiagramProviderContribution, FlowDiagramSchema } from '@retikz/link/flow';
import { renderToSvg } from '@retikz/vanilla';
import type { FC } from 'react';
import { describe, expect, it } from 'vitest';

import { getPreviewControlFields } from '../src/modules/docs/components/component-preview/controls';
import { PreviewThemeDefinitionBundle } from '../src/modules/docs/components/component-preview/theme';
import type { PreviewIR } from '../src/modules/docs/components/component-preview/utils';
import { buildPreviewIR, irToVanillaCode } from '../src/modules/docs/components/component-preview/utils';
import { buildVanillaPreview } from '../src/modules/docs/components/component-preview/vanilla-preview';
import IrCentricDemo from '../src/modules/docs/contents/about/blog/core-philosophy/pipeline';
import { renderFlowCompoundPreview } from '../src/modules/docs/contents/diagram/link/flow/extended/flow-compound';
import { createPreviewControlContract as createCompoundContract } from '../src/modules/docs/contents/diagram/link/flow/extended/flow-compound.controls';
import { renderFlowOrthogonalPreview } from '../src/modules/docs/contents/diagram/link/flow/extended/flow-orthogonal.preview';
import {
  previewSource as FlowThemePreviewSource,
  renderFlowThemePreview,
} from '../src/modules/docs/contents/diagram/link/flow/extended/flow-theme';
import { createPreviewControlContract as createThemeContract } from '../src/modules/docs/contents/diagram/link/flow/extended/flow-theme.controls';
import {
  previewSource as FlowBasicPreviewSource,
  renderFlowBasicPreview,
} from '../src/modules/docs/contents/diagram/link/flow/usage/flow-basic';
import { createPreviewControlContract as createBasicContract } from '../src/modules/docs/contents/diagram/link/flow/usage/flow-basic.controls';
import type { PreviewControlContract } from '../src/modules/docs/preview';
import { compileTestResult } from './helpers/compilation';

const source = FlowDiagramSchema.parse({
  namespace: 'link',
  type: 'flow',
  nodes: [
    { id: 'source', text: 'Source' },
    { id: 'target', text: 'Target' },
  ],
  groups: [],
  layouts: [],
  children: ['source', 'target'],
  edges: [{ source: 'source', target: 'target' }],
});

const scene: IRScene = { type: 'scene', version: 1, children: [source] };

const FlowBasicCanonicalDemo: FC = () => FlowBasicPreviewSource.canonicalRender?.() ?? null;

const FlowThemeCanonicalDemo: FC = () => FlowThemePreviewSource.canonicalRender?.() ?? null;

const FlowThemeEnCanonicalDemo: FC = () => renderFlowThemePreview(createThemeContract('en').canonicalValues, 'en');

describe('Flow Diagram 的 ComponentPreview 预览', () => {
  it('将最高级别的 Flow Source 保留在可执行 Vanilla 代码中', () => {
    const code = irToVanillaCode(scene);

    expect(code).toContain('flowDiagram({');
    expect(code).toContain('flowDiagram(');
    expect(code).toContain('PreviewThemeDefinitionBundle.flow');
    expect(code).toContain('nodes:');
    expect(code).toContain('groups: []');
    expect(code).toContain('layouts: []');
    expect(code).toContain("children: ['source', 'target']");
    expect(code).not.toContain("type: 'entity'");
    expect(code).toContain('position: [0, 0]');
    expect(code).not.toContain("namespace: 'graph'");
  });

  it('通过 Vanilla 预览路径渲染相同的 Flow Source', () => {
    const preview: PreviewIR = {
      ir: scene,
      sourceIr: scene,
      contributions: [
        createFlowDiagramProviderContribution({
          flowThemeDefinitions: [],
        }),
      ],
      width: 420,
      height: 240,
    };
    const result = buildVanillaPreview(preview, {
      measureText: text => ({ width: text.length * 8, height: 12, ascent: 9, descent: 3 }),
    });

    expect(result.code).toContain('flowDiagram({');
    expect(result.svg).toContain('<svg');
    expect(result.svg).toContain('Source');
    expect(result.svg).toContain('Target');
  });

  it('通过文档逻辑主题渲染 Group 与 Node 外观', () => {
    const themedSource = FlowDiagramSchema.parse({
      namespace: 'link',
      type: 'flow',
      nodes: [
        { id: 'worker', text: 'Worker' },
        { id: 'api', text: 'API' },
      ],
      groups: [{ id: 'runtime', caption: { title: { text: 'Runtime' } }, children: ['worker'] }],
      layouts: [],
      children: ['runtime', 'api'],
    });
    const themedScene: IRScene = { type: 'scene', version: 1, children: [themedSource] };
    const preview: PreviewIR = {
      ir: themedScene,
      sourceIr: themedScene,
      contributions: [],
      width: 520,
      height: 280,
    };
    const result = buildVanillaPreview(preview, {
      theme: { name: 'docs.logic', mode: ThemeMode.Light },
      measureText: text => ({ width: text.length * 8, height: 12, ascent: 9, descent: 3 }),
    });

    expect(result.svg, result.code).toBeDefined();
    expect(result.svg).toContain('Worker');
    expect(result.svg).toContain('API');
    expect(result.code).toContain('PreviewThemeDefinitionBundle.flow');
    expect(result.code).toContain('PreviewThemeDefinitionBundle.link');
  });

  it.each([
    ['basic', FlowBasicCanonicalDemo],
    ['IR-centric', IrCentricDemo],
  ] as const)('将 %s React 演示推导为不含宿主 props 或几何信息的 Flow Source', (_name, Demo) => {
    const preview = buildPreviewIR(Demo);
    const serialized = JSON.stringify(preview.sourceIr);
    const vanilla = buildVanillaPreview(preview, {
      measureText: text => ({ width: text.length * 8, height: 12, ascent: 9, descent: 3 }),
    });

    expect(serialized).toContain('"namespace":"link","type":"flow"');

    const flow = FlowDiagramSchema.parse(preview.sourceIr.children[0]);

    expect(flow.nodes.every(node => !Object.hasOwn(node, 'position'))).toBe(true);
    expect(serialized).not.toContain('"width":720');
    expect(serialized).not.toContain('"width":760');
    expect(vanilla.svg).toContain('<svg');
    expect(vanilla.code).toContain('flowDiagram(');
  });

  it('使用双语控件更改真实 Flow Source 中的前端表单形状、配色、富文本、块排版和边样式', () => {
    const chinese = createBasicContract('zh');
    const english = createBasicContract('en');

    expect(
      getPreviewControlFields(chinese.controls).map(field => ({
        kind: field.kind,
        id: field.id,
        defaultValue: field.defaultValue,
      })),
    ).toEqual([
      { kind: 'select', id: 'formShape', defaultValue: 'rectangle' },
      { kind: 'select', id: 'formColor', defaultValue: 'none' },
      { kind: 'text', id: 'formText', defaultValue: '前端表单' },
      { kind: 'text', id: 'formSubtitle', defaultValue: '填写用户信息' },
      { kind: 'select', id: 'formSubtitleSize', defaultValue: 'sm' },
      { kind: 'color', id: 'formSubtitleColor', defaultValue: '#6b7280' },
      { kind: 'select', id: 'formTextAlign', defaultValue: 'middle' },
      { kind: 'range', id: 'formLineHeight', defaultValue: 18 },
      { kind: 'range', id: 'formMaxTextWidth', defaultValue: 160 },
      { kind: 'select', id: 'edgeDirection', defaultValue: 'forward' },
      { kind: 'select', id: 'edgeStroke', defaultValue: 'none' },
    ]);
    expect(chinese.canonicalValues).toEqual({
      formShape: 'rectangle',
      formColor: 'none',
      formText: '前端表单',
      formSubtitle: '填写用户信息',
      formSubtitleSize: 'sm',
      formSubtitleColor: '#6b7280',
      formTextAlign: 'middle',
      formLineHeight: 18,
      formMaxTextWidth: 160,
      edgeDirection: 'forward',
      edgeStroke: 'none',
    });
    expect(english.canonicalValues).toEqual({
      formShape: 'rectangle',
      formColor: 'none',
      formText: 'Frontend form',
      formSubtitle: 'Complete user details',
      formSubtitleSize: 'sm',
      formSubtitleColor: '#6b7280',
      formTextAlign: 'middle',
      formLineHeight: 18,
      formMaxTextWidth: 160,
      edgeDirection: 'forward',
      edgeStroke: 'none',
    });
    expect(english.relatedApis).toEqual(chinese.relatedApis);
    expect(getPreviewControlFields(chinese.controls).find(field => field.id === 'formText')).toMatchObject({
      kind: 'text',
      multiline: true,
    });
    expect(getPreviewControlFields(english.controls).find(field => field.id === 'formText')).toMatchObject({
      kind: 'text',
      multiline: true,
    });
    expect(getPreviewControlFields(chinese.controls).find(field => field.id === 'formSubtitle')).toMatchObject({
      kind: 'text',
      multiline: false,
    });
    expect(
      getPreviewControlFields(chinese.controls).map(field => ({
        kind: field.kind,
        id: field.id,
        min: 'min' in field ? field.min : undefined,
        max: 'max' in field ? field.max : undefined,
        step: 'step' in field ? field.step : undefined,
        options: 'options' in field ? field.options.map(option => option.value) : undefined,
      })),
    ).toEqual(
      getPreviewControlFields(english.controls).map(field => ({
        kind: field.kind,
        id: field.id,
        min: 'min' in field ? field.min : undefined,
        max: 'max' in field ? field.max : undefined,
        step: 'step' in field ? field.step : undefined,
        options: 'options' in field ? field.options.map(option => option.value) : undefined,
      })),
    );
    expect(getPreviewControlFields(chinese.controls).map(field => field.label)).toEqual([
      '节点形状',
      '节点主题色',
      '文本',
      '副标题',
      '副标题字号',
      '副标题颜色',
      '文本对齐',
      '行距',
      '最大文本宽度',
      '边方向',
      '边颜色',
    ]);
    expect(getPreviewControlFields(english.controls).map(field => field.label)).toEqual([
      'Node shape',
      'Node accent color',
      'Text',
      'Subtitle',
      'Subtitle size',
      'Subtitle color',
      'Text alignment',
      'Line height',
      'Maximum text width',
      'Edge direction',
      'Edge stroke',
    ]);

    const values = {
      formShape: 'ellipse',
      formColor: '#3b9b63',
      formText: '前端\n表单',
      formSubtitle: '补充说明',
      formSubtitleSize: 'lg',
      formSubtitleColor: 'darkorange' as const,
      formTextAlign: 'start',
      formLineHeight: 24,
      formMaxTextWidth: 120,
      edgeDirection: 'both',
      edgeStroke: '#d97706',
    };
    const preview = buildPreviewIR(() => renderFlowBasicPreview(values, 'zh'));
    const flow = FlowDiagramSchema.parse(preview.sourceIr.children[0]);

    expect(flow.nodes).toEqual([
      { id: 'user-input', text: '用户输入' },
      {
        id: 'frontend-form',
        text: ['前端', '表单', { text: '补充说明', fill: 'darkorange', font: { size: 'lg' } }],
        shape: 'ellipse',
        style: { color: '#3b9b63' },
        layout: { textAlign: 'start', lineHeight: 24, maxTextWidth: 120 },
      },
      { id: 'backend-validation', text: '后端服务' },
      { id: 'database-input', text: '数据库输入' },
    ]);
    expect(flow.groups).toEqual([]);
    expect(flow.children).toEqual(['user-input', 'frontend-form', 'backend-validation', 'database-input']);
    expect(flow.edges).toEqual([
      { source: 'user-input', target: 'frontend-form', direction: 'both', style: { stroke: '#d97706' } },
      { source: 'frontend-form', target: 'backend-validation', direction: 'both', style: { stroke: '#d97706' } },
      { source: 'backend-validation', target: 'database-input', direction: 'both', style: { stroke: '#d97706' } },
    ]);
    expect(
      buildVanillaPreview(preview, {
        measureText: text => ({ width: text.length * 8, height: 12, ascent: 9, descent: 3 }),
      }).svg,
    ).toContain('darkorange');

    const withoutSubtitle = FlowDiagramSchema.parse(
      buildPreviewIR(() =>
        renderFlowBasicPreview(
          {
            ...values,
            formText: '前端表单',
            formSubtitle: '   ',
            formColor: 'none',
            edgeDirection: 'forward',
            edgeStroke: 'none',
          },
          'zh',
        ),
      ).sourceIr.children[0],
    );

    expect(withoutSubtitle.nodes[1]).toMatchObject({ text: ['前端表单'] });
  });

  it('使用双语控件通过 Flow 主题应用全局 Entity 和 Relation 样式', () => {
    const chinese = createThemeContract('zh');
    const english = createThemeContract('en');

    const fieldsOf = (contract: PreviewControlContract) =>
      getPreviewControlFields(contract.controls).map(field => ({
        kind: field.kind,
        id: field.id,
        defaultValue: field.defaultValue,
        min: 'min' in field ? field.min : undefined,
        max: 'max' in field ? field.max : undefined,
        step: 'step' in field ? field.step : undefined,
      }));

    expect(fieldsOf(chinese)).toEqual([
      {
        kind: 'color',
        id: 'nodeColor',
        defaultValue: '#334155',
        min: undefined,
        max: undefined,
        step: undefined,
      },
      { kind: 'range', id: 'nodeFillOpacity', defaultValue: 1, min: 0.2, max: 1, step: 0.1 },
      { kind: 'range', id: 'nodeStrokeWidth', defaultValue: 1, min: 1, max: 4, step: 0.5 },
      { kind: 'color', id: 'edgeStroke', defaultValue: '#64748b', min: undefined, max: undefined, step: undefined },
      { kind: 'range', id: 'edgeStrokeWidth', defaultValue: 1, min: 1, max: 4, step: 0.5 },
      { kind: 'range', id: 'edgeStrokeOpacity', defaultValue: 0.9, min: 0.2, max: 1, step: 0.1 },
    ]);
    expect(fieldsOf(english)).toEqual(fieldsOf(chinese));
    expect(chinese.canonicalValues).toEqual({
      nodeColor: '#334155',
      nodeFillOpacity: 1,
      nodeStrokeWidth: 1,
      edgeStroke: '#64748b',
      edgeStrokeWidth: 1,
      edgeStrokeOpacity: 0.9,
    });
    expect(english.canonicalValues).toEqual(chinese.canonicalValues);

    for (const Demo of [FlowThemeCanonicalDemo, FlowThemeEnCanonicalDemo]) {
      const preview = buildPreviewIR(Demo);
      const flow = FlowDiagramSchema.parse(preview.sourceIr.children[0]);

      expect(flow.defaultFlow).toEqual({
        node: { style: { color: '#334155', strokeWidth: 1, opacity: { fill: 1 } } },
        edge: { style: { stroke: '#64748b', strokeWidth: 1, opacity: { stroke: 0.9 } } },
      });
      expect(flow.nodes).toHaveLength(3);
      expect(flow.edges).toEqual([
        { source: 'draft', target: 'review' },
        { source: 'review', target: 'publish' },
      ]);
      expect(() =>
        buildVanillaPreview(preview, {
          measureText: text => ({ width: text.length * 8, height: 12, ascent: 9, descent: 3 }),
        }),
      ).not.toThrow();
    }
  });

  it('通过双语控件修改可见 Group 的布局意图及无外壳 Layout 的放置方式', () => {
    const chinese = createCompoundContract('zh');
    const english = createCompoundContract('en');

    const fieldsOf = (contract: PreviewControlContract) =>
      getPreviewControlFields(contract.controls).map(field => ({
        kind: field.kind,
        id: field.id,
        defaultValue: field.defaultValue,
        min: 'min' in field ? field.min : undefined,
        max: 'max' in field ? field.max : undefined,
        step: 'step' in field ? field.step : undefined,
        options: 'options' in field ? field.options.map(option => option.value) : undefined,
      }));

    expect(fieldsOf(chinese)).toEqual([
      {
        kind: 'select',
        id: 'groupDirection',
        defaultValue: 'right',
        min: undefined,
        max: undefined,
        step: undefined,
        options: ['up', 'right', 'down', 'left'],
      },
      {
        kind: 'range',
        id: 'groupNodeGap',
        defaultValue: 20,
        min: 12,
        max: 32,
        step: 4,
        options: undefined,
      },
      {
        kind: 'range',
        id: 'groupRankGap',
        defaultValue: 36,
        min: 24,
        max: 48,
        step: 4,
        options: undefined,
      },
      {
        kind: 'select',
        id: 'layoutDirection',
        defaultValue: 'right',
        min: undefined,
        max: undefined,
        step: undefined,
        options: ['up', 'right', 'down', 'left'],
      },
      {
        kind: 'range',
        id: 'layoutGap',
        defaultValue: 24,
        min: 12,
        max: 32,
        step: 4,
        options: undefined,
      },
    ]);
    expect(fieldsOf(english)).toEqual(fieldsOf(chinese));
    expect(chinese.canonicalValues).toEqual({
      groupDirection: 'right',
      groupNodeGap: 20,
      groupRankGap: 36,
      layoutDirection: 'right',
      layoutGap: 24,
    });
    expect(english.canonicalValues).toEqual(chinese.canonicalValues);
    expect(english.relatedApis).toEqual(chinese.relatedApis);

    const values = {
      groupDirection: 'left',
      groupNodeGap: 32,
      groupRankGap: 48,
      layoutDirection: 'down',
      layoutGap: 28,
    };
    const chineseFlow = FlowDiagramSchema.parse(
      buildPreviewIR(() => renderFlowCompoundPreview(values, 'zh')).sourceIr.children[0],
    );
    const englishFlow = FlowDiagramSchema.parse(
      buildPreviewIR(() => renderFlowCompoundPreview(values, 'en')).sourceIr.children[0],
    );

    for (const flow of [chineseFlow, englishFlow]) {
      expect(flow.groups.find(group => group.id === 'service')).toMatchObject({
        layout: { direction: 'left', nodeGap: 32, rankGap: 48 },
      });
      expect(flow.layouts.find(layout => layout.id === 'storage')).toMatchObject({
        direction: 'down',
        gap: 28,
      });
    }
  });

  it('Vanilla 预览保留 Flow 自定义布局贡献，与 React 渲染结果一致并在源码中诊断不可静态导入的布局', () => {
    const measureText = (text: string) => ({ width: text.length * 8, height: 12, ascent: 9, descent: 3 });
    const previewA = buildPreviewIR(() =>
      renderFlowOrthogonalPreview({ obstacleX: 220, obstacleY: 80, turnPosition: 'auto' }, 'en'),
    );
    const previewB = buildPreviewIR(() =>
      renderFlowOrthogonalPreview({ obstacleX: 340, obstacleY: 130, turnPosition: 'auto' }, 'en'),
    );

    const reactCompileA = compileTestResult(previewA.ir, {
      ...resolveCoreProviderDependencies({ contributions: previewA.contributions }),
      themeDefinitions: PreviewThemeDefinitionBundle.core,
      measureText,
    });
    const expectedSvgA = renderToSvg(reactCompileA.scene, {
      output: {
        ...(typeof previewA.width === 'number' ? { width: previewA.width } : {}),
        ...(typeof previewA.height === 'number' ? { height: previewA.height } : {}),
      },
    });

    const vanillaA = buildVanillaPreview(previewA, { measureText });
    const vanillaB = buildVanillaPreview(previewB, { measureText });

    expect(vanillaA.svg).toBe(expectedSvgA);
    expect(vanillaB.svg).not.toBe(vanillaA.svg);
    expect(vanillaA.code).toContain('obstacle-playground');
  });

  it('Vanilla 预览在完整场景树原位置保留嵌套 Scope 与同级 Core 图元（Flow 与 Branch）', () => {
    const measureText = (text: string) => ({ width: text.length * 8, height: 12, ascent: 9, descent: 3 });
    const embeddedFlowScene: IRScene = {
      type: 'scene',
      version: 1,
      children: [
        {
          type: 'path',
          style: { stroke: '#0ea5e9' },
          children: [
            { type: 'step', kind: 'move', to: [0, 0] },
            { type: 'step', kind: 'line', to: [120, 0] },
          ],
        },
        {
          type: 'scope',
          transforms: [{ kind: 'translate', x: 80, y: 40 }],
          defaults: { path: { style: { stroke: '#c026d3' } } },
          children: [
            source,
            {
              type: 'path',
              children: [
                { type: 'step', kind: 'move', to: [0, 0] },
                { type: 'step', kind: 'line', to: [24, 0] },
              ],
            },
          ],
        },
      ],
    };
    const flowVanilla = buildVanillaPreview(
      {
        ir: embeddedFlowScene,
        sourceIr: embeddedFlowScene,
        contributions: [createFlowDiagramProviderContribution()],
      },
      { measureText },
    );

    expect(flowVanilla.svg).toContain('#0ea5e9');
    expect(flowVanilla.svg).toContain('#c026d3');
    expect(flowVanilla.svg).toContain('data-retikz-id="source"');
    expect(flowVanilla.svg).toContain('translate(80');
    expect(flowVanilla.code).toContain('path(');
    expect(flowVanilla.code).toContain('scope(');
    expect(flowVanilla.code).toContain('flowDiagram(');

    const branchSource = BranchDiagramSchema.parse({
      namespace: 'lane',
      type: 'branch',
      nodes: [{ id: 'a' }, { id: 'b' }],
      branches: [{ id: 'main', nodes: ['a', 'b'] }],
    });
    const embeddedBranchScene: IRScene = {
      type: 'scene',
      version: 1,
      children: [
        { type: 'node', id: 'banner', position: [0, 0], text: 'SiblingBanner' },
        {
          type: 'scope',
          transforms: [{ kind: 'translate', x: 64, y: 32 }],
          defaults: { path: { style: { stroke: '#16a34a' } } },
          children: [branchSource],
        },
      ],
    };
    const branchVanilla = buildVanillaPreview(
      {
        ir: embeddedBranchScene,
        sourceIr: embeddedBranchScene,
        contributions: [createBranchDiagramProviderContribution()],
      },
      { measureText },
    );

    expect(branchVanilla.svg).toContain('SiblingBanner');
    expect(branchVanilla.svg).toContain('#16a34a');
    expect(branchVanilla.svg).toContain('translate(64');
    expect(branchVanilla.code).toContain('node(');
    expect(branchVanilla.code).toContain('scope(');
    expect(branchVanilla.code).toContain('branchDiagram(');
  });
});
