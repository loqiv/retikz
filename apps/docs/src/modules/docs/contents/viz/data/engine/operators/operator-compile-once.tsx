import { FlexLayout, FlexLayoutItem } from '@retikz/layout-react';
import { Draw, Layout } from '@retikz/react';
import { FunctionBlock } from '@retikz/standard-react/block';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { operatorCompileOnceI18n } from './operator-compile-once.i18n';

/** 算子分组外提预编译图的语言参数 */
export type OperatorCompileOnceProps = Readonly<{ lang?: Lang }>;

/** 用双 FunctionBlock 展示 resolveReducerComputation 如何把校验外提到分组循环外 */
const OperatorCompileOnce: FC<OperatorCompileOnceProps> = props => {
  const { lang = 'zh' } = props;
  const t = operatorCompileOnceI18n[lang];

  return (
    <Layout style={{ maxWidth: '100%', height: 'auto' }}>
      <FlexLayout direction="row" gap={104} alignItems="start">
        <FlexLayoutItem>
          <FunctionBlock
            id="fn-resolve-reducer"
            size={{ x: { kind: 'fixed', value: 300 } }}
            name="resolveReducerComputation"
            description={t.resDesc}
            sectionTitles={{ params: 'Params', body: t.resBodyTitle }}
            sectionFootnotes={{ body: t.resFoot }}
            params={[
              { name: 'operation', type: 'IRDataReducerOperation' },
              { name: 'context', type: 'DataReducerExecutionContext' },
            ]}
            returns={{ id: 'ret-fn', text: '(rows: Array<DataRecord>) => DataRecord' }}
            body={[t.resStep1, t.resStep2, t.resStep3]}
          />
        </FlexLayoutItem>

        <FlexLayoutItem>
          <FunctionBlock
            id="fn-group-run"
            size={{ x: { kind: 'fixed', value: 290 } }}
            name="groupReducer"
            description={t.runDesc}
            sectionTitles={{ params: 'Params', body: t.runBodyTitle }}
            params={[{ id: 'param-rows', name: 'rows', type: 'Array<DataRecord>' }]}
            returns={{ text: 'DataRecord' }}
            body={[t.runStep1, t.runStep2, t.runStep3]}
          />
        </FlexLayoutItem>
      </FlexLayout>

      <Draw
        way={[
          { id: 'ret-fn', anchor: 'out' },
          { label: { text: t.edgeReuse, position: 'midway', side: 'center', textColor: 'gray', font: { size: 12 } } },
          '-|-',
          { id: 'fn-group-run', anchor: 'left' },
        ]}
        arrow="->"
        style={{ stroke: 'gray' }}
      />
    </Layout>
  );
};

export default OperatorCompileOnce;
