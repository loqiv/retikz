import { FlowEntities, FlowGroup, FlowLayout, FlowRelations } from '@retikz/diagram-react/flow';
import { BuiltinRelationRole } from '@retikz/graph';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  LogicFigureEntityKind,
  LogicFigureRelationKind,
  logicFigureGraphProps,
  logicFigureRelationKinds,
} from '@/modules/docs/components/logic-figure';

import { dataPipelineI18n } from './data-pipeline.i18n';

/** 简介页数据流转图的语言参数 */
export type DataPipelineProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' },
];

/** 展示 `@retikz/data` 的行处理主流程、规则与扩展汇入以及独立比例尺路径 */
const DataPipeline: FC<DataPipelineProps> = props => {
  const { lang = 'zh' } = props;
  const t = dataPipelineI18n[lang];

  return (
    <PreviewFlowDiagram
      {...logicFigureGraphProps()}
      relationKinds={logicFigureRelationKinds}
      style={{ maxWidth: '100%', height: 'auto' }}
    >
      <FlowLayout id="data-pipeline" kind="linear" direction="right" align="center" gap={32}>
        <FlowLayout id="data-paths" kind="linear" direction="down" align="end" gap={24}>
          <FlowLayout id="row-pipeline" kind="linear" direction="right" align="center">
            <FlowEntities items={[{ id: 'raw', role: 'activity', text: lines(t.raw) }]} />

            <FlowLayout
              id="prepare-col"
              kind="linear"
              direction="down"
              gap={24}
              align="center"
              excludeFromBounds={['prepare-inputs']}
            >
              <FlowGroup
                id="prepare-inputs"
                caption={{
                  side: 'top',
                  title: { text: t.inputsGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
                }}
                border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
                padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
                cornerRadius={6}
              >
                <FlowLayout id="prepare-input-items" kind="linear" direction="right" gap={10}>
                  <FlowEntities
                    items={[
                      {
                        id: 'rules',
                        role: 'activity',
                        kind: LogicFigureEntityKind.Secondary,
                        text: lines(t.rules),
                      },
                      {
                        id: 'extensions',
                        role: 'activity',
                        kind: LogicFigureEntityKind.Secondary,
                        text: lines(t.extensions),
                      },
                    ]}
                  />
                </FlowLayout>
              </FlowGroup>

              <FlowEntities
                items={[
                  {
                    id: 'prepare',
                    role: 'activity',
                    kind: LogicFigureEntityKind.Important,
                    text: lines(t.prepare),
                  },
                ]}
              />
            </FlowLayout>

            <FlowEntities items={[{ id: 'result', role: 'activity', text: lines(t.result) }]} />
          </FlowLayout>

          <FlowLayout id="scale-pipeline" kind="linear" direction="right" align="center">
            <FlowEntities
              items={[
                { id: 'scalar', role: 'activity', text: lines(t.scalar) },
                {
                  id: 'scale',
                  role: 'activity',
                  kind: LogicFigureEntityKind.Important,
                  text: lines(t.scale),
                },
              ]}
            />
          </FlowLayout>
        </FlowLayout>

        <FlowEntities items={[{ id: 'consumers', role: 'activity', text: lines(t.consumers) }]} />
      </FlowLayout>

      <FlowRelations
        items={[
          { source: 'raw', target: 'prepare' },
          {
            source: { id: 'prepare-inputs', side: 'bottom' },
            target: { id: 'prepare', side: 'top' },
            role: BuiltinRelationRole.Dependency,
            kind: LogicFigureRelationKind.Secondary,
          },
          { source: 'prepare', target: 'result' },
          { source: 'scalar', target: 'scale' },
          {
            source: { id: 'result', side: 'right' },
            target: { id: 'consumers', side: 'left', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'scale', side: 'right' },
            target: { id: 'consumers', side: 'left', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default DataPipeline;
