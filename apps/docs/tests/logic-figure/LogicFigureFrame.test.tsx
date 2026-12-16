import { ScopeSchema } from '@retikz/core';
import { convertReactToInputScene, Node } from '@retikz/react';
import { SurfaceSchema } from '@retikz/standard/presentation';
import { normalizeScene } from '@retikz/vanilla';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import {
  LogicFigureFrame,
  LogicFigureFrameDescription,
  LogicFigureFrameTitle,
} from '@/modules/docs/components/logic-figure';

const readFrame = (element: ReactNode) => {
  const input = convertReactToInputScene(element);
  const scope = ScopeSchema.parse(normalizeScene(input).ir.children[0]);
  const surface = SurfaceSchema.parse(scope.children[0]);
  return { scope, surface };
};

const normalizeReactNode = (element: ReactNode) => {
  const input = convertReactToInputScene(element);
  return normalizeScene(input);
};

describe('LogicFigureFrame', () => {
  it('提供逻辑图 Surface 默认值和语义标题部分', () => {
    const { scope, surface } = readFrame(
      <LogicFigureFrame id="core">
        <LogicFigureFrameTitle>Core</LogicFigureFrameTitle>
        <LogicFigureFrameDescription>IR → Scene</LogicFigureFrameDescription>
        <Node id="compile" position={[0, 0]}>
          SceneReconciler
        </Node>
      </LogicFigureFrame>,
    );

    expect(scope.id).toBe('core');
    expect(surface).toMatchObject({
      namespace: 'standard',
      type: 'surface',
      background: { fill: 'lightgray', opacity: { fill: 0.04 } },
      border: {
        stroke: 'lightgray',
        dashPattern: [4, 3],
      },
      cornerRadius: 4,
      padding: 10,
    });
    const serialized = JSON.stringify(surface.child);
    expect(serialized).toContain('Core');
    expect(serialized).toContain('IR → Scene');
    expect(serialized).toContain('SceneReconciler');
  });

  it('让显式的 Surface 外观替换默认值，同时浅层合并字幕字体', () => {
    const { surface } = readFrame(
      <LogicFigureFrame
        id="custom"
        background={{ fill: 'darkorange', opacity: { fill: 0.12 } }}
        border={{ stroke: 'darkorange', dashPattern: undefined }}
        cornerRadius={0}
        padding={{ x: 16, y: 8 }}
      >
        <LogicFigureFrameTitle textColor="currentColor" font={{ weight: 700 }}>
          Custom
        </LogicFigureFrameTitle>
        <LogicFigureFrameDescription opacity={0.9} font={{ family: 'serif' }}>
          Description
        </LogicFigureFrameDescription>
        <Node position={[0, 0]}>Body</Node>
      </LogicFigureFrame>,
    );

    expect(surface).toMatchObject({
      background: { fill: 'darkorange', opacity: { fill: 0.12 } },
      border: {
        stroke: 'darkorange',
      },
      cornerRadius: 0,
      padding: { x: 16, y: 8 },
    });
    expect(surface.border?.dashPattern).toBeUndefined();
    const serialized = JSON.stringify(surface.child);
    expect(serialized).toContain('"weight":700');
    expect(serialized).toContain('"family":"serif"');
  });

  it('拒绝在 LogicFigureFrame 之外使用的语义头部部分', () => {
    expect(() => normalizeReactNode(<LogicFigureFrameTitle>Standalone</LogicFigureFrameTitle>)).toThrow(
      /direct child of LogicFigureFrame/i,
    );
    expect(() => normalizeReactNode(<LogicFigureFrameDescription>Standalone</LogicFigureFrameDescription>)).toThrow(
      /direct child of LogicFigureFrame/i,
    );
  });
});
