import { defineTheme } from '@retikz/core';
import { Layout } from '@retikz/react';
import {
  CodeBlockFieldsSchema,
  CodeLogicSchema,
  createBlockDescription,
  createBlockField,
  createBlockHeader,
  createBlockSection,
  createBlockTitle,
  createCodeBlockProviderContribution,
  defineCodeBlock,
} from '@retikz/standard/block';
import type { InputEmbedAdapter } from '@retikz/vanilla';
import type { FC } from 'react';
import type { infer as ZodInfer } from 'zod';
import { literal } from 'zod';

import type { Lang } from '@/i18n';

import { codeBlockExtensionI18n } from './code-block-extension.i18n';

const ServiceSchema = CodeBlockFieldsSchema.safeExtend({
  namespace: literal('example'),
  type: literal('serviceBlock'),
  logic: CodeLogicSchema,
});

type ServiceSource = ZodInfer<typeof ServiceSchema>;

const service = defineCodeBlock({
  namespace: 'example',
  type: 'serviceBlock',
  schema: ServiceSchema,
  resolveTokens: theme => ({
    textColor: theme.mode === 'dark' ? ('#e2e8f0' as const) : ('#0f172a' as const),
    sectionBackground: { fill: theme.mode === 'dark' ? ('#243047' as const) : ('#eaf0f8' as const) },
  }),
  compose: (source, { codeBlockTokens: tokens }) => [
    createBlockHeader({
      prefix:
        source.icon === null
          ? undefined
          : (source.icon ?? { type: 'node', text: 'S', style: { textColor: tokens.accentColor } }),
      suffix: source.trail === null ? undefined : (source.trail ?? { type: 'node', text: 'service' }),
      children: [
        createBlockTitle({ text: source.name, style: { textColor: tokens.textColor } }),
        ...(source.description ? [createBlockDescription({ text: source.description })] : []),
      ],
    }),
    createBlockSection({
      id: source.logic.id,
      title: source.logic.title,
      background: tokens.sectionBackground,
      children: (source.logic.body.kind === 'text'
        ? [source.logic.body.text]
        : source.logic.body.steps.map((step, i) => i + 1 + '. ' + step)
      ).map(text =>
        createBlockField({
          value: { text, style: { textColor: tokens.textColor, font: { family: tokens.codeFontFamily } } },
        }),
      ),
    }),
  ],
});

const coreStyle = defineTheme({ name: 'service-example', resolve: () => ({}) });
const contribution = createCodeBlockProviderContribution(service);

const adapter: InputEmbedAdapter<ServiceSource> = {
  kind: 'example.serviceBlock',
  lower: source => ({ node: { ...source }, providerDependencies: contribution }),
};

const ServiceView: FC<ServiceSource> = () => null;

const ServiceBlock = Object.assign(ServiceView, {
  displayName: 'ServiceBlock',
  isTier2Embeddable: true,
  inputEmbedAdapter: adapter,
});

// This custom entity has no Docs Vanilla converter; keep the complete React source.
export const previewSource = { deriveIR: false };

/** Language used for the example content. */
export type CodeBlockExtensionProps = { lang?: Lang };

/** Compose the same entity under local light and dark themes. */
const Demo: FC<CodeBlockExtensionProps> = props => {
  const { lang } = props;
  const i18n = codeBlockExtensionI18n[lang ?? 'zh'];

  return (
    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
      {(['light', 'dark'] as const).map(mode => (
        <Layout
          key={mode}
          theme={{ name: coreStyle.name, mode }}
          viewBox={{ x: -12, y: -12, width: 294, height: 190 }}
          compile={{ themeDefinitions: [coreStyle] }}
        >
          <ServiceBlock
            namespace="example"
            type="serviceBlock"
            id={mode}
            localNamespace
            name="UserService"
            description={i18n.description}
            size={{ x: { kind: 'fixed', value: 270 }, y: { kind: 'content' } }}
            position={[0, 0]}
            logic={{
              id: 'logic',
              title: i18n.title,
              body: { kind: 'steps', steps: i18n.steps },
            }}
          />
        </Layout>
      ))}
    </div>
  );
};

export default Demo;
