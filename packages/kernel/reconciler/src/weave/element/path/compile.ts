import { bindPathTargets, compilePath, resolvePath } from '@retikz/core';
import type {
  PathResolution,
  PathTargetResolver,
  CompiledPath,
  PreparedPathCompilation,
  PreparedStrokePathEmit,
  PreparedStrokePathLayout,
  ScenePrimitive,
  CanonicalPathLabel,
  PreparedStrokeLabelLayout,
  PreparedStrokeLabelEmit,
} from '@retikz/core';
import { isObjectPropertiesEqual, isJsonStructurallyEqual } from '@retikz/foundation';

import {
  canDrawLiteralPath,
  createPathCompileContext,
  createPathResolveContext,
  doReferencesMatch,
  measuredPath,
} from '../../../execute';
import type { CompileRuntime, PendingPathEmission } from '../../../execute';
import { isTextBlockEqual, createWeaveObservation, restoreWeaveResources, retainWeaveReads } from '../../shared';
import type { WeaveObservation, WeaveStages, WeavePathState, WeaveReferenceRead } from '../../shared';
import {
  isPathResolutionEqual,
  isStrokeBindingsEqual,
  isCanonicalPathEqual,
  isPathStepGeometryEqual,
  isPathMarkContentEqual,
  retainPathResolution,
} from './compare';

// 只用于已确认无变换与外部目标的声明，不捕获命名空间、工作区或宿主回调
const literalResolver: PathTargetResolver = { pointOfTarget: target => (Array.isArray(target) ? target : null) };

/** 后台预热与首次同步读取共享同一份表；合法空表也只构建一次 */
const withDeferredTargets = (
  canon: PathResolution,
  compiled: CompiledPath,
  enqueue: (prepare: () => void) => void,
): CompiledPath => {
  let targetMap: CompiledPath['targetMap'] | undefined;
  const prepare = () => (targetMap ??= bindPathTargets(canon, { targetResolver: literalResolver }).targetMap);
  enqueue(prepare);
  return {
    ...compiled,
    get targetMap() {
      return prepare();
    },
  };
};

/** 不含引用、装饰或自定义定义的局部折线；整组复用可额外限定坐标精度 */
export const isLocalPolyline = (path: PathResolution, component?: (value: number) => boolean): boolean =>
  !!path.stroke &&
  !path.canonicalPath.arrow &&
  !path.canonicalPath.label?.length &&
  !path.canonicalPath.marks?.length &&
  !!path.canonicalPath.children?.every(
    step =>
      (step.kind === 'line' || step.kind === 'move') &&
      !('label' in step && step.label) &&
      Array.isArray(step.to) &&
      (!component || step.to.every(component)),
  );

/** 选择仍有效的标准描边原子产物；Definition 回调始终由 Core 执行 */
export const preparePathCompilation = (
  previous: { canon: PathResolution; compiled: CompiledPath },
  current: PathResolution,
  referencesValid = true,
): { prepared: PreparedPathCompilation; primitives: Array<ScenePrimitive> } => {
  const prepared: PreparedPathCompilation = {};
  const primitives: Array<ScenePrimitive> = [];
  const old = previous.canon;
  const cached = previous.compiled.stroke;
  if (old.definition !== current.definition) return { prepared, primitives };
  const targetsEqual =
    referencesValid && isPathStepGeometryEqual(old.canonicalPath.children, current.canonicalPath.children);
  if (targetsEqual) prepared.targetMap = previous.compiled.targetMap;
  // 不调用标准描边的扩展也能保留目标与已求布局，描边启用、线宽、扩展原始载荷和标记输入均为几何事实
  if (
    targetsEqual &&
    isCanonicalPathEqual(old.canonicalPath, current.canonicalPath, { includePaint: false }) &&
    isJsonStructurallyEqual(old.definitionPath, current.definitionPath) &&
    isStrokeBindingsEqual(old.stroke, current.stroke)
  ) {
    prepared.layout = previous.compiled.layout;
  }
  if (!cached) return { prepared, primitives };
  const geometryEqual = targetsEqual && old.canonicalPath.cornerRadius === current.canonicalPath.cornerRadius;
  const layout = cached.layout;
  const emit = cached.emit;
  const nextLayout: PreparedStrokePathLayout = {};
  const nextEmit: PreparedStrokePathEmit = {};
  if (targetsEqual) nextLayout.originalMetrics = layout?.positions?.original;
  if (geometryEqual) {
    nextLayout.geometry = layout?.geometry;
    nextLayout.metrics = layout?.metrics;
    nextLayout.positions = layout?.positions;
  }
  const opacityEqual = old.canonicalPath.opacity === current.canonicalPath.opacity;
  const labelSlots = (
    kind: 'host' | 'steps',
    before: Array<CanonicalPathLabel | undefined>,
    after: Array<CanonicalPathLabel | undefined>,
  ) => {
    const layouts: Array<PreparedStrokeLabelLayout> = [];
    const emits: Array<PreparedStrokeLabelEmit> = [];
    for (const [index, label] of after.entries()) {
      const prior = before[index];
      const oldLayout = layout?.labels?.[kind]?.[index];
      const oldEmit = emit?.labels?.[kind]?.[index];
      const nextLabelLayout: PreparedStrokeLabelLayout = {};
      const nextLabelEmit: PreparedStrokeLabelEmit = {};
      if (prior !== undefined && label !== undefined) {
        const textEqual = isTextBlockEqual(prior.text, label.text);
        if (textEqual) nextLabelLayout.measurement = oldLayout?.measurement;
        if (textEqual && opacityEqual && prior.opacity === label.opacity) nextLabelEmit.content = oldEmit?.content;
        if (geometryEqual && isJsonStructurallyEqual(prior, label)) {
          nextLabelLayout.placement = oldLayout?.placement;
          if (opacityEqual) nextLabelEmit.overall = oldEmit?.overall;
        }
      }
      if (nextLabelEmit.overall != null) primitives.push(nextLabelEmit.overall);
      else if (nextLabelEmit.content !== undefined) primitives.push(...nextLabelEmit.content);
      layouts.push(nextLabelLayout);
      emits.push(nextLabelEmit);
    }
    return { layouts, emits };
  };
  const stepLabels = (path: PathResolution) =>
    (path.canonicalPath.children ?? []).map(step => ('label' in step ? step.label : undefined));
  const hosts = labelSlots('host', old.canonicalPath.label ?? [], current.canonicalPath.label ?? []);
  const steps = labelSlots('steps', stepLabels(old), stepLabels(current));
  nextLayout.labels = { host: hosts.layouts, steps: steps.layouts };
  nextEmit.labels = { host: hosts.emits, steps: steps.emits };
  const oldMarks = old.canonicalPath.marks ?? [];
  nextLayout.marks = [];
  nextEmit.marks = (current.canonicalPath.marks ?? []).map((mark, index) => {
    const prior = oldMarks.at(index);
    const priorBinding = prior === undefined ? undefined : old.stroke?.markMap.get(prior);
    const binding = current.stroke?.markMap.get(mark);
    const contentEqual =
      priorBinding !== undefined && binding !== undefined && isPathMarkContentEqual(priorBinding, binding);
    const content = contentEqual ? emit?.marks?.[index]?.content : undefined;
    if (content !== undefined) primitives.push(...content);
    // 放置只依赖当前位置与几何，局部内容不保存位置历史
    nextLayout.marks!.push(
      geometryEqual &&
        prior !== undefined &&
        isJsonStructurallyEqual(prior, mark) &&
        old.canonicalPath.strokeWidth === current.canonicalPath.strokeWidth &&
        isObjectPropertiesEqual(priorBinding?.geometry, binding?.geometry, { depth: 2 })
        ? {
            placement: layout?.marks?.[index]?.placement,
            visual: contentEqual ? layout?.marks?.[index]?.visual : undefined,
          }
        : { visual: contentEqual ? layout?.marks?.[index]?.visual : undefined },
    );
    return { content };
  });
  // 填色和描边色只影响绘制；保留箭头绑定与打断标签等主体布局依赖
  const bodyLayoutEqual =
    geometryEqual &&
    isCanonicalPathEqual(old.canonicalPath, current.canonicalPath, { includeMarks: false, includePaint: false }) &&
    isStrokeBindingsEqual(old.stroke, current.stroke, false);
  if (bodyLayoutEqual) nextLayout.body = layout?.body;
  if (bodyLayoutEqual && isCanonicalPathEqual(old.canonicalPath, current.canonicalPath, { includeMarks: false })) {
    nextEmit.body = emit?.body;
    nextEmit.arrows = emit?.arrows;
    if (nextEmit.body !== undefined) primitives.push(nextEmit.body);
  }
  prepared.stroke = { layout: nextLayout, emit: nextEmit };
  // 自定义 Definition 可能本轮不调用 emitStroke，不能预导入尚未实际消费的旧绘制资源
  if (current.stroke === undefined) {
    prepared.stroke.emit = undefined;
    primitives.length = 0;
  }
  return { prepared, primitives };
};

/** 按输入、编译上下文与引用依赖复用路径产物，变化时保留有效的 prepared 槽位 */
export const executeWeavePath = (
  runtime: CompileRuntime,
  pending: PendingPathEmission,
  previous?: WeaveStages<WeavePathState>,
): {
  resolve: NonNullable<WeavePathState['resolve']>;
  compile: NonNullable<WeavePathState['compile']>;
  referenceReads: ReadonlyArray<WeaveReferenceRead>;
  reused: boolean;
} => {
  // 排队只在过滤动画时改写 path；解析不依赖 Node 默认值或主题外壳
  const resolveInputs = { path: pending.path, pathDefaults: pending.scopeDefaults.path, theme: pending.theme };
  const compileInputs = { scopeChain: pending.scopeChain };
  const previousCompile = previous?.compile;
  const previousReads = previous?.referenceReads ?? [];
  const priorResolve = previous?.resolve;
  const before = priorResolve?.value;
  let observation: WeaveObservation | undefined;
  let canon = before;

  const sameTheme =
    priorResolve?.context.theme === resolveInputs.theme ||
    isJsonStructurallyEqual(priorResolve?.context.theme, resolveInputs.theme);

  // 1. 未命中解析阶段时才创建资源与诊断收集器
  if (
    priorResolve?.value == null ||
    previousCompile?.diagnostics.length !== 0 ||
    !sameTheme ||
    !isJsonStructurallyEqual(priorResolve.context.pathDefaults, resolveInputs.pathDefaults) ||
    !isJsonStructurallyEqual(priorResolve.input, resolveInputs.path)
  ) {
    observation = createWeaveObservation(runtime, 'output');
    canon = retainPathResolution(
      before,
      resolvePath(pending.path, createPathResolveContext(observation.runtime, pending)),
    );
  } else {
    canon = priorResolve.value;
  }

  // 2. 核对引用、编译上下文与解析结果，并要求新旧诊断均允许整体复用
  const referencesValid =
    previousCompile !== undefined && doReferencesMatch(previousReads, runtime.state.execution.namespaceStack);
  const canPrepare =
    previousCompile?.diagnostics.length === 0 &&
    sameTheme &&
    isJsonStructurallyEqual(previousCompile.context.scopeChain, compileInputs.scopeChain);
  // 派生 Path 与手工标签可独立读取宿主默认值，外层显式颜色相同不能证明这些部件仍有效
  const canRetain =
    canPrepare &&
    (canon.stroke !== undefined ||
      (priorResolve !== undefined &&
        isJsonStructurallyEqual(priorResolve.context.pathDefaults, resolveInputs.pathDefaults)));
  // 刷新世界参考点；只有本轮反投影后的局部点仍相等，才复用已有描边
  let placed: CompiledPath | undefined;
  if (
    !canPrepare &&
    before === canon &&
    previousCompile?.diagnostics.length === 0 &&
    !previousReads.length &&
    isLocalPolyline(canon)
  ) {
    const { targetResolver } = createPathCompileContext(runtime, pending);
    const targetMap = new Map(previousCompile.value.targetMap);
    let same = true;
    for (const [key, prior] of targetMap) {
      const bound = targetResolver.bindTarget?.(prior.target, pending.scopeChain);
      if (!bound || !isJsonStructurallyEqual(bound.point, prior.point)) {
        same = false;
        break;
      }
      targetMap.set(key, bound);
    }
    if (same) placed = { ...previousCompile.value, targetMap };
  }
  if (
    before != null &&
    previousCompile?.value != null &&
    (canRetain || placed !== undefined) &&
    referencesValid &&
    !observation?.diagnostics.length &&
    isPathResolutionEqual(before, canon)
  ) {
    restoreWeaveResources(runtime, previousCompile.resources);
    return {
      resolve: {
        input: pending.path,
        context: { pathDefaults: resolveInputs.pathDefaults, theme: resolveInputs.theme },
        value: canon,
      },
      compile: { ...previousCompile, context: compileInputs, value: placed ?? previousCompile.value },
      referenceReads: previousReads,
      reused: true,
    };
  }

  observation ??= createWeaveObservation(runtime, 'output');
  // 3. 整体不能复用时，选择有效 prepared 槽位并恢复其使用的绘制资源
  const selected =
    before != null && previousCompile?.value != null && canPrepare
      ? preparePathCompilation({ canon: before, compiled: previousCompile.value }, canon, referencesValid)
      : undefined;
  if (selected && !canRetain) selected.prepared.layout = undefined;
  if (selected !== undefined)
    restoreWeaveResources(observation.runtime, previousCompile!.resources, selected.primitives);
  const enqueue = runtime.context.deferPathTargets;
  const current = runtime.state.execution.namespaceStack.observeReferences(observation.read, () =>
    measuredPath(runtime, pending),
  );
  const deferred = !current && !previousCompile && enqueue && canDrawLiteralPath(canon, pending.scopeChain);
  const compiled = runtime.state.execution.namespaceStack.observeReferences(observation.read, () =>
    compilePath(
      current?.resolution ?? canon,
      createPathCompileContext(observation.runtime, pending),
      current?.prepared ?? (deferred ? { targetMap: new Map() } : selected?.prepared),
    ),
  );
  // 仅当复用了旧 targetMap 跳过目标求值时，保留仍有效的依赖事实
  if (!current && referencesValid && selected?.prepared.targetMap !== undefined)
    retainWeaveReads(observation.reads, previousReads);
  return {
    resolve: {
      input: pending.path,
      context: { pathDefaults: resolveInputs.pathDefaults, theme: resolveInputs.theme },
      value: current?.resolution ?? canon,
    },
    compile: {
      ...observation.facts(),
      context: compileInputs,
      value: deferred ? withDeferredTargets(canon, compiled, enqueue) : compiled,
    },
    referenceReads: observation.reads,
    reused: false,
  };
};
