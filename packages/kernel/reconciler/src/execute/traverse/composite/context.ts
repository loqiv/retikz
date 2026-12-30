import type {
  CompositeBoundChild,
  CompositeContextKey,
  CompositeCompileChild,
  CompositeStructureContext,
  CompositeChildHandle,
  CompositeLayoutContext,
  CompositeLayoutProjection,
  CompositeOutputContext,
  CompositeLayout,
  CompositeRuntimeInputContext,
  CompositeContext,
  IRScopeProperties,
} from '@retikz/core';
import {
  assertCompositeContextKey,
  captureCompositeInputScope,
  createContractViolationError,
  measureTextBlock,
  readOwnCompositeDefaults,
  resolveScopeInheritance,
  selectCompositeInputScope,
} from '@retikz/core';
import type { PropertyPath } from '@retikz/foundation';
import { encodePropertyPath, readPropertyPath } from '@retikz/foundation';

import type {
  CompositeEntry,
  ContextEnvironment,
  LayoutDependencyRecorder,
  LayoutInstance,
  ProvidedInputs,
} from '../../runtime';
import { readBinding } from '../../runtime';
import { attachCompileWarningPublishHook, isInheritanceEqual } from '../../shared';
import type { SubtreeCompileFrame } from '../subtree';
import { raiseLayoutChildFailure } from './failure';
import { createCompositeBoundChild, createCompositeScopeChild, readCompositeChild } from './handle';
import { createChildQueries } from './measurement';
import type { CompositeProbeContext } from './probe';

/** 回调基础只读访问器的初始化参数 */
type CallbackPropertiesInit = Pick<CompositeContext, 'theme' | 'defaults' | 'classes' | 'compositeDefaults'> & {
  check: () => void;
  input: CompositeRuntimeInputContext['runtimeInput'];
};

/** 输出阶段只读访问器的初始化参数 */
type OutputPropertiesInit = CallbackPropertiesInit & {
  patch: boolean;
  capture: boolean;
};

/** 共享访问器，避免为每个提案反复重定义属性，离开回调后连只读入口也失效 */
class CallbackProperties {
  protected readonly checkActive: () => void;
  #theme: CompositeStructureContext['theme'];
  #defaults: CompositeStructureContext['defaults'];
  #classes: CallbackPropertiesInit['classes'];
  #compositeDefaults: CallbackPropertiesInit['compositeDefaults'];
  #input: CompositeRuntimeInputContext['runtimeInput'];

  get theme() {
    this.checkActive();
    return this.#theme;
  }

  get defaults() {
    this.checkActive();
    return this.#defaults;
  }

  get classes() {
    this.checkActive();
    return this.#classes;
  }

  get compositeDefaults() {
    this.checkActive();
    return this.#compositeDefaults;
  }

  get runtimeInput() {
    this.checkActive();
    return this.#input;
  }

  constructor(init: CallbackPropertiesInit) {
    this.checkActive = init.check;
    this.#theme = init.theme;
    this.#defaults = init.defaults;
    this.#classes = init.classes;
    this.#compositeDefaults = init.compositeDefaults;
    this.#input = init.input;
  }
}

class OutputProperties extends CallbackProperties {
  #patch: boolean;
  #capture: boolean;

  get canPatch() {
    this.checkActive();
    return this.#patch;
  }

  get shouldCaptureArtifacts() {
    this.checkActive();
    return this.#capture;
  }

  constructor(init: OutputPropertiesInit) {
    super(init);
    this.#patch = init.patch;
    this.#capture = init.capture;
  }
}

/** 创建复合组件回调上下文时的阶段与补丁选项 */
export type CompositeCallbackContextOptions = {
  irPath: PropertyPath;
  phase: 'structure' | 'layout' | 'output';
  selection?: CompositeLayout<unknown>;
  canPatch?: boolean;
  /** `layout` 阶段独占的依赖录制器，脱离共享 `LayoutInstance` */
  recorder?: LayoutDependencyRecorder;
};

/** 装配一次 Composite 作者回调的环境，派生作用域共享句柄与探测序号 */
export const createCompositeCallbackContext = (
  callable: CompositeEntry,
  frame: Pick<SubtreeCompileFrame, 'context'>,
  probeContext: CompositeProbeContext,
  instance: LayoutInstance,
  options: CompositeCallbackContextOptions,
) => {
  const { irPath: compositeIrPath, phase, selection, canPatch = false, recorder } = options;
  const { runtime } = probeContext;
  const { source: child, classes, selfKey } = callable;
  // 每次作者回调都有独立凭据，各轮只共享声明地址，不能把旧放置权带进预检
  const owner: typeof probeContext.owner =
    phase === 'output' ? probeContext.owner : { label: probeContext.owner.label };
  let rights: Map<object, { used: boolean; source: object }> | undefined;
  const getOrCreatePlacementRight = (source: object) => {
    const map = (rights ??= new Map());
    let token = map.get(source);
    if (!token) {
      token = { source, used: false };
      map.set(source, token);
    }
    return token;
  };
  const sourceInputs = frame.context.compositeInput ?? { source: child, bindings: [] };
  const parentObserve = frame.context.subtreeContext?.observe;
  const environment: ContextEnvironment =
    phase === 'layout' && recorder !== undefined
      ? {
          bindings: frame.context.subtreeContext?.bindings,
          observe: (bindingKey, binding) => {
            parentObserve?.(bindingKey, binding);
            recorder.observeContextRead(bindingKey, binding);
          },
        }
      : { ...frame.context.subtreeContext };
  let declaringKeys: Set<string> | undefined;
  let authoredChildren: Map<string, CompositeBoundChild> | undefined;
  const sameChildKind = (original: unknown, generated: unknown): boolean => {
    const authored = readCompositeChild(owner.label, original, 'transfer source');
    const target = readCompositeChild(owner.label, generated, 'transfer target');
    return (
      authored.type === target.type &&
      ('namespace' in authored ? authored.namespace : undefined) ===
        ('namespace' in target ? target.namespace : undefined)
    );
  };
  const runtimeInputContext: Omit<CompositeRuntimeInputContext, 'runtimeInput'> = {
    selectSourceChild: path => {
      check();
      const pathKey = encodePropertyPath(path);
      const existing = authoredChildren?.get(pathKey);
      if (existing !== undefined) return existing;

      const input = instance.selectSource(sourceInputs, path, pathKey);
      const selected = createCompositeBoundChild(
        runtime.state.composite,
        owner,
        // 直接输出的兄弟名称取决于本次声明顺序，身份用于预检，不跨不同输出复用执行环境
        phase === 'output' ? { ...input } : input,
        phase === 'output' ? getOrCreatePlacementRight(input) : { used: false, source: input },
      );
      (authoredChildren ??= new Map()).set(pathKey, selected);

      return selected;
    },
    transferChild: (nextChild, slots) => {
      check();
      const transferred = new Set<string>();
      const inputs = slots.flatMap(({ from, to }) => {
        const selected = selectCompositeInputScope(sourceInputs, from);
        if (!sameChildKind(selected.source, readPropertyPath(nextChild, to)))
          throw createContractViolationError('Transferred slots must reference corresponding children.');
        return selected.bindings.map(binding => {
          const key = encodePropertyPath([...from, ...binding.path]);
          if (transferred.has(key))
            throw createContractViolationError('An authored input cannot be transferred to two slots.');
          transferred.add(key);
          const path = [...to, ...binding.path];
          if (!sameChildKind(readPropertyPath(selected.source, binding.path), readPropertyPath(nextChild, path)))
            throw createContractViolationError('Transferred inputs must retain their composite provider.');
          return { path, input: binding.input };
        });
      });
      return createCompositeBoundChild(runtime.state.composite, owner, captureCompositeInputScope(nextChild, inputs));
    },
    bindChild: (nextChild, inputs) => {
      check();
      return createCompositeBoundChild(runtime.state.composite, owner, captureCompositeInputScope(nextChild, inputs));
    },
  };
  let active = true;
  let readStructureContext = false;
  const check = () => {
    if (!active) throw createContractViolationError(owner.label + ' used an expired ' + phase + ' context');
  };
  const queries =
    phase === 'structure'
      ? undefined
      : createChildQueries(phase === 'layout' ? { ...probeContext, owner } : probeContext, instance, {
          transformChains: frame.context.transformChains,
          environment,
          assertActive: check,
          getOrCreatePlacementRight,
          selection,
          recorder,
        });
  type View = CompositeLayoutContext | CompositeStructureContext | CompositeOutputContext;
  const createLayoutContext = (
    inheritance = frame.context.inheritance,
    scopes: ReadonlyArray<Pick<IRScopeProperties, 'defaults' | 'class'>> = [],
  ): View => {
    const withScope = ({ defaults, class: classValue }: Pick<IRScopeProperties, 'defaults' | 'class'>): View => {
      check();
      if (defaults === undefined && classValue === undefined) return view;
      const override = { defaults, class: classValue };
      const next = resolveScopeInheritance(
        override,
        inheritance,
        runtime.env.registries.compositeRegistry,
        compositeIrPath,
      );
      return createLayoutContext(next, [...scopes, override]);
    };
    const common: Omit<CompositeStructureContext, keyof CallbackProperties | 'getOrCreateChild' | 'withScope'> = {
      selectSourceChild: runtimeInputContext.selectSourceChild,
      transferChild: runtimeInputContext.transferChild,
      bindChild: runtimeInputContext.bindChild,
      readContext: <TValue>(key: CompositeContextKey<TValue>) => {
        check();
        assertCompositeContextKey(key);
        if (phase === 'structure') readStructureContext = true;
        if (phase === 'layout') recorder?.recordLayoutContextRead(environment, key);
        return readBinding(environment, key) as TValue | undefined;
      },
      provideContext: (nextChild, key, value) => {
        check();
        assertCompositeContextKey(key);
        const entry = runtime.state.composite.outputChildren.get(nextChild);
        if (entry && (entry.owner !== owner || entry.used || entry.placement?.used || entry.child.kind !== 'bound'))
          throw createContractViolationError('provideContext requires an unconsumed input child from this callback.');
        const inputs: ProvidedInputs =
          entry?.child.kind === 'bound'
            ? entry.child.runtimeInputs
            : { source: readCompositeChild(owner.label, nextChild, 'context child'), bindings: [] };
        const provided = new Map(inputs.provided);
        provided.set(key, value);
        return createCompositeBoundChild(
          runtime.state.composite,
          owner,
          {
            ...inputs,
            provided,
            transparentScope:
              inputs.transparentScope ??
              (!entry && 'type' in nextChild && nextChild.type === 'scope' && !('namespace' in nextChild)
                ? true
                : undefined),
          },
          entry?.placement ?? entry,
        );
      },

      warn: (code, message, subPath, warnOptions) => {
        check();
        const warning = {
          code,
          message,
          path: subPath === undefined || subPath.length === 0 ? compositeIrPath : [...compositeIrPath, ...subPath],
        };
        attachCompileWarningPublishHook(warning, warnOptions?.onPublish);
        (probeContext.checkWarning ?? runtime.state.workspace.diagnosticCollector.collect)(warning);
      },
    };
    const getOrCreateChild: CompositeStructureContext['getOrCreateChild'] = (key, create) => {
      check();
      if (typeof key !== 'string' || !key) throw createContractViolationError('Expected a nonempty child key.');
      recorder?.markTransient();
      const known = instance.slotsByKey.get(key);
      if (known) {
        if (!isInheritanceEqual(known.inheritance, inheritance))
          throw createContractViolationError('Child already declared under a different entry environment: ' + key);
        return known.handle;
      }
      if (declaringKeys?.has(key)) throw createContractViolationError('Recursive child declaration: ' + key);
      (declaringKeys ??= new Set()).add(key);
      let source: ReturnType<typeof create>;
      try {
        source = create();
      } finally {
        declaringKeys.delete(key);
      }
      const bound = runtime.state.composite.outputChildren.get(source);
      if (bound && (bound.owner !== owner || bound.used || bound.child.kind !== 'bound'))
        throw createContractViolationError('Expected a bound child from this callback.');
      const inputs: ProvidedInputs =
        bound?.child.kind === 'bound'
          ? { ...bound.child.runtimeInputs }
          : { source: readCompositeChild(owner.label, source, 'child declaration'), bindings: [] };
      const handle = Object.freeze({}) as CompositeChildHandle;
      const position = {
        key,
        handle,
        child: readCompositeChild(owner.label, inputs.source, 'declaration'),
        inputs,
        placement: bound?.placement?.source ?? bound?.placement ?? bound ?? handle,
        inheritance,
        scopes,
        index: instance.slotsByKey.size,
      };
      instance.slotsByKey.set(key, position);
      instance.slotsByHandle.set(handle, position);
      return handle;
    };
    const input = sourceInputs.bindings.find(binding => binding.path.length === 0)?.input;
    const properties: CallbackPropertiesInit = {
      check,
      theme: inheritance.theme,
      defaults: inheritance.defaults,
      classes,
      compositeDefaults: readOwnCompositeDefaults(inheritance.defaults.composites, selfKey),
      input,
    };
    type SharedKeys = keyof typeof common | keyof NonNullable<typeof queries>['read'];
    let view: View;
    if (phase === 'structure')
      view = Object.assign(new CallbackProperties(properties), common, {
        getOrCreateChild,
        withScope: withScope as CompositeStructureContext['withScope'],
      });
    else if (phase === 'output') {
      const outputView: Omit<CompositeOutputContext, keyof OutputProperties | SharedKeys> = {
        placeChild: handle => {
          check();
          return queries!.output.placeChild(handle);
        },
        measureVisualBounds: queries!.output.measureVisualBounds,
        withScope: withScope as CompositeOutputContext['withScope'],

        keyed: (key, output) => {
          check();
          const handle = Object.freeze({}) as CompositeCompileChild;
          (owner.keys ??= new WeakMap()).set(handle, { key, child: output });
          return handle;
        },
        createScope: (props, children) => {
          check();
          return createCompositeScopeChild(runtime.state.composite, owner, props, children);
        },
      };
      view = Object.assign(
        new OutputProperties({
          ...properties,
          patch: canPatch,
          capture: runtime.context.shouldCaptureArtifacts && !frame.context.paintOnly,
        }),
        common,
        queries!.read,
        outputView,
      );
    } else {
      const layout: Omit<CompositeLayoutContext, keyof CallbackProperties | SharedKeys> = {
        getOrCreateChild,
        tryMeasureChild: queries!.layout.tryMeasureChild,
        tryLayoutChild: queries!.layout.tryLayoutChild,
        tryMeasureVisualBounds: queries!.layout.tryMeasureVisualBounds,
        measureTextBlock: textInput => {
          check();
          return measureTextBlock(textInput, {
            measureText: runtime.env.host.measureText,
            lowerTex: runtime.env.host.lowerTex,
            theme: inheritance.theme,
            scopeDefaults: inheritance.defaults,
          });
        },
        withScope: withScope as CompositeLayoutContext['withScope'],
        createLayoutProjection: (key, value) => {
          check();
          assertCompositeContextKey(key);
          recorder?.markTransient();
          const result = Object.freeze({}) as CompositeLayoutProjection;
          (instance.projections ??= new WeakMap()).set(result, { key, value });
          return result;
        },
        getOrCreateLayoutFact: (key, inputs, create) => {
          check();
          return instance.getOrCreateFact(
            { key, inputs, create },
            {
              inheritance,
              evidence: queries!.getOrCreateLayoutEvidence(),
              recorder: recorder!,
              warn: probeContext.checkWarning,
            },
          );
        },
        raise: failure => {
          check();
          return raiseLayoutChildFailure(runtime.state.composite.failures, owner, failure);
        },
      };
      view = Object.assign(new CallbackProperties(properties), common, queries!.read, layout);
    }
    return view;
  };
  return {
    view: createLayoutContext(),
    didReadStructureContext() {
      return readStructureContext;
    },
    finish: () => {
      active = false;
    },
    queries,
  };
};
