import { FlexLayout, FlexLayoutItem } from '@retikz/layout-react';
import { Draw, Layout } from '@retikz/react';
import { FunctionBlock, TypeBlock } from '@retikz/standard-react/block';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { operatorPlanCacheI18n } from './operator-plan-cache.i18n';

/** 单阶段算子缓存与阶段产物结构图的语言参数 */
export type OperatorPlanCacheProps = Readonly<{ lang?: Lang }>;

/** 用 FunctionBlock 与 TypeBlock 展示单阶段算子解析缓存如何产出 DataTransformStage */
const OperatorPlanCache: FC<OperatorPlanCacheProps> = props => {
  const { lang = 'zh' } = props;
  const t = operatorPlanCacheI18n[lang];

  return (
    <Layout style={{ maxWidth: '100%', height: 'auto' }}>
      <FlexLayout direction="row" gap={92} alignItems="start">
        <FlexLayoutItem>
          <FunctionBlock
            id="fn-plan-reducer"
            size={{ x: { kind: 'fixed', value: 300 } }}
            name="resolvePlannedReducer"
            description={t.fnDesc}
            sectionTitles={{ params: 'Params', body: t.fnBodyTitle }}
            sectionFootnotes={{ body: t.fnFoot }}
            params={[
              { name: 'operation', type: 'IRDataReducerOperation' },
              { name: 'context', type: 'ScopedRegistries' },
            ]}
            returns={{ id: 'ret-op', text: 'DataReducerOperator' }}
            body={[t.stepLookup, t.stepHit, t.stepMiss]}
          />
        </FlexLayoutItem>

        <FlexLayoutItem>
          <TypeBlock
            id="type-stage"
            size={{ x: { kind: 'fixed', value: 290 } }}
            name="DataTransformStage"
            description={t.stageDesc}
            hiddenSectionTitles={true}
            sectionFieldDirections={{ attributes: 'column' }}
            attributes={[
              { name: 'definition', type: t.fDef },
              { name: 'operation', type: t.fOp },
              { id: 'field-ops', name: 'operators', type: t.fOps },
              { name: 'outputModel', type: t.fOut },
              { name: 'dataExecution?', type: t.fExec },
            ]}
          />
        </FlexLayoutItem>
      </FlexLayout>

      <Draw
        way={[
          { id: 'ret-op', anchor: 'out' },
          { label: { text: t.edgeLabel, position: 'midway', side: 'center', textColor: 'gray', font: { size: 12 } } },
          '-|-',
          { id: 'field-ops', anchor: 'in' },
        ]}
        arrow="->"
        style={{ stroke: 'gray' }}
      />
    </Layout>
  );
};

export default OperatorPlanCache;
