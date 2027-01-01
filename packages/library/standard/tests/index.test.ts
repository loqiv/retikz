import { readFileSync } from 'node:fs';

import type { IRScene } from '@retikz/core';
import { trackLayoutDefinition } from '@retikz/layout';
import { describe, expect, it } from 'vitest';

import * as standardExports from '../src';
import { RetikzStandardError } from '../src';
import * as blockExports from '../src/block';
import { StandardBlockType } from '../src/block';
import * as collectionExports from '../src/collection';
import { StandardCollectionType } from '../src/collection';
import * as presentationExports from '../src/presentation';
import {
  axesDefinition,
  createGrid,
  createLegend,
  gridDefinition,
  legendDefinition,
  LegendSchema,
  StandardPresentationType,
  surfaceDefinition,
} from '../src/presentation';
import * as ribbonExports from '../src/ribbon';
import { StandardRibbonType } from '../src/ribbon';
import * as shapeExports from '../src/shape';
import { StandardShapeType } from '../src/shape';
import { compileTestResult } from './helpers/compilation';

type PackageManifest = {
  exports: Record<string, unknown>;
  publishConfig: {
    exports: Record<string, unknown>;
  };
};

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as PackageManifest;

const gridScene: IRScene = {
  type: 'scene',
  version: 1,
  children: [createGrid({ bounds: { start: [0, 0], end: [10, 10] }, line: { spacing: 10 } })],
};

describe('@retikz/standard 公开出口与直接定义加载', () => {
  it('包 manifest 与 publishConfig 公开根入口及五个组件家族子路径', () => {
    const entries = ['.', './shape', './presentation', './collection', './block', './ribbon'];
    expect(Object.keys(manifest.exports)).toEqual(entries);
    expect(Object.keys(manifest.publishConfig.exports)).toEqual(entries);
  });

  it('各家族入口保持职责隔离，不跨家族或向根入口泄漏定义，且跨家族类型标识在 standard 命名空间内全局唯一', () => {
    expect(standardExports).toHaveProperty('RetikzStandardError', RetikzStandardError);
    expect(standardExports).not.toHaveProperty('StandardType');
    expect(standardExports).not.toHaveProperty('gridDefinition');
    expect(standardExports).not.toHaveProperty('ribbonDefinition');
    expect(collectionExports).not.toHaveProperty('gridDefinition');
    expect(shapeExports).not.toHaveProperty('gridDefinition');
    expect(ribbonExports).not.toHaveProperty('gridDefinition');
    expect(ribbonExports).toHaveProperty('ribbonDefinition');
    expect(blockExports).toHaveProperty('createBlock');

    const allTypes = [
      ...Object.values(StandardBlockType),
      ...Object.values(StandardCollectionType),
      ...Object.values(StandardPresentationType),
      ...Object.values(StandardRibbonType),
      ...Object.values(StandardShapeType),
    ];
    expect(new Set(allTypes).size).toBe(allTypes.length);

    expect(axesDefinition).toBe(presentationExports.axesDefinition);
    expect(surfaceDefinition).toBe(presentationExports.surfaceDefinition);
    expect(gridDefinition).toBe(presentationExports.gridDefinition);
    expect(legendDefinition).toBe(presentationExports.legendDefinition);
    expect(legendDefinition.schema).toBe(LegendSchema);
    expect(legendDefinition.artifactSchema).toBeUndefined();
  });

  it('通过 Core 编译选项直接编译选定的 Standard 复合组件，未注册时保留 Core 警告', () => {
    const direct = compileTestResult(gridScene, { composites: [gridDefinition] });
    expect(direct.scene.primitives).not.toHaveLength(0);

    const warningCodes: Array<string> = [];
    compileTestResult(gridScene, { onWarn: warning => warningCodes.push(warning.code) });
    expect(warningCodes).toContain('COMPOSITE_NOT_REGISTERED');
  });

  it('重复注册同一复合键由 Core 注册表诊断', () => {
    expect(() => compileTestResult(gridScene, { composites: [gridDefinition, gridDefinition] })).toThrow(
      /duplicate composite registration.*standard\.grid/i,
    );
  });

  it('直接编译非空离散图例须显式注册 layout.track，且不隐式收集嵌套 Standard 样本定义', () => {
    const simpleLegend = createLegend({
      content: { kind: 'items', items: [{ key: 'one', sample: { type: 'node', position: [0, 0] } }] },
    });
    expect(() =>
      compileTestResult({ type: 'scene', version: 1, children: [simpleLegend] }, { composites: [legendDefinition] }),
    ).toThrow(/layout\.track/);

    const nestedLegend = createLegend({
      content: {
        kind: 'items',
        items: [
          { key: 'grid', sample: createGrid({ bounds: { start: [0, 0], end: [10, 10] }, line: { spacing: 10 } }) },
        ],
      },
    });
    expect(() =>
      compileTestResult(
        { type: 'scene', version: 1, children: [nestedLegend] },
        { composites: [trackLayoutDefinition, legendDefinition] },
      ),
    ).toThrow(/standard\.grid|composite.*not registered/i);
  });
});
