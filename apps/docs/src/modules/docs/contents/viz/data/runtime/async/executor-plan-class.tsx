import { FlexLayout, FlexLayoutItem } from '@retikz/layout-react';
import { Draw, Layout } from '@retikz/react';
import { ClassBlock } from '@retikz/standard-react/block';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { executorPlanClassI18n } from './executor-plan-class.i18n';

/** 执行计划与单次执行句柄类关系图的语言参数 */
export type ExecutorPlanClassProps = Readonly<{ lang?: Lang }>;

/** 用双 ClassBlock 展示 PreparedTransformPlan 的可复用 bind 与 TransformExecution 的一次性消费契约 */
const ExecutorPlanClass: FC<ExecutorPlanClassProps> = props => {
  const { lang = 'zh' } = props;
  const t = executorPlanClassI18n[lang];

  return (
    <Layout style={{ maxWidth: '100%', height: 'auto' }}>
      <FlexLayout direction="row" gap={100} alignItems="start">
        <FlexLayoutItem>
          <ClassBlock
            id="cls-plan"
            size={{ x: { kind: 'fixed', value: 300 } }}
            name="PreparedTransformPlan"
            description={t.planDesc}
            hiddenSectionTitles={true}
            sectionFieldDirections={{ attributes: 'column' }}
            attributes={[
              { name: 'resolution', type: 'DataTransformResolution' },
              { name: 'selected', type: 'DataTransformStageImplementation[]' },
              { name: 'localStages', type: 'ReadonlySet<number>' },
              { name: 'requirements', type: 'DataTransformExecutionRequirements' },
            ]}
            methods={[
              { id: 'm-bind', name: 'bind', params: ['input'], returns: 'DataTransformExecution' },
              { name: 'materialize', params: ['sourceInput'], returns: 'Promise<DataTransformResult>' },
            ]}
          />
        </FlexLayoutItem>

        <FlexLayoutItem>
          <ClassBlock
            id="cls-exec"
            size={{ x: { kind: 'fixed', value: 295 } }}
            name="TransformExecution"
            description={t.execDesc}
            hiddenSectionTitles={true}
            sectionFieldDirections={{ attributes: 'column' }}
            attributes={[
              { name: 'consumed', type: 'boolean (false → true)' },
              { name: 'plan', type: 'TransformExecutionPlan' },
              { name: 'input', type: 'InputDataTransformStage' },
            ]}
            methods={[{ name: 'execute', returns: 'Promise<DataTransformResult>' }]}
          />
        </FlexLayoutItem>
      </FlexLayout>

      <Draw
        way={[
          { id: 'm-bind', anchor: 'out' },
          { label: { text: t.edgeBind, position: 'midway', side: 'center', textColor: 'gray', font: { size: 12 } } },
          '-|-',
          { id: 'cls-exec', anchor: 'left' },
        ]}
        arrow="->"
        style={{ stroke: 'gray' }}
      />
    </Layout>
  );
};

export default ExecutorPlanClass;
