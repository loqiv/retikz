import { bindPathTargets, compilePath, hasClassPathChannelColor, resolvePath } from '@retikz/core';
import type {
  PathResolution,
  PathTargetResolver,
  CompiledPath,
  PreparedPathCompilation,
  PreparedPathEmit,
  PreparedPathLayout,
  ScenePrimitive,
  CanonicalPathLabel,
  PreparedPathLabelLayout,
  PreparedPathLabelEmit,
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
import type { WeaveExecutionResult, WeaveObservation, WeaveStages, WeavePathState } from '../../shared';
import {
  isPathResolutionEqual,
  isPathBindingsEqual,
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

/** 不含引用或装饰的局部折线；整组复用可额外限定坐标精度 */
export const isLocalPolyline = (path: PathResolution, component?: (value: number) => boolean): boolean =>
  !path.canonicalPath.arrow &&
  !path.canonicalPath.label?.length &&
  !path.canonicalPath.marks?.length &&
  path.canonicalPath.children.every(
    step =>
      (step.kind === 'line' || step.kind === 'move') &&
      !('label' in step && step.label) &&
      Array.isArray(step.to) &&
      (!component || step.to.every(component)),
  );

/** 选择仍有效的路径布局与绘制产物 */
export const preparePathCompilation = (
  previous: { canon: PathResolution; compiled: CompiledPath },
  current: PathResolution,
  referencesValid = true,
): { prepared: PreparedPathCompilation; primitives: Array<ScenePrimitive> } => {
  const prepared: PreparedPathCompilation = {};
  const primitives: Array<ScenePrimitive> = [];
  const old = previous.canon;
  const { layout, emit } = previous.compiled;
  const nextLayout: PreparedPathLayout = {};
  const nextEmit: PreparedPathEmit = {};
  const targetsEqual =
    referencesValid && isPathStepGeometryEqual(old.canonicalPath.children, current.canonicalPath.children);
  if (targetsEqual) prepared.targetMap = previous.compiled.targetMap;
  const opacityEqual = old.canonicalPath.opacity === current.canonicalPath.opacity;
  // 宿主与标记的非零透明度相乘也可能下溢为零，改变整体包围盒和变换中心。
  const markVisibilityEqual =
    !current.canonicalPath.marks?.length ||
    (opacityEqual && (old.canonicalPath.stroke === 'none') === (current.canonicalPath.stroke === 'none'));
  if (
    targetsEqual &&
    markVisibilityEqual &&
    isCanonicalPathEqual(old.canonicalPath, current.canonicalPath, { includePaint: false }) &&
    isPathBindingsEqual(old, current)
  ) {
    nextLayout.overall = layout.overall;
  }
  const geometryEqual = targetsEqual && old.canonicalPath.cornerRadius === current.canonicalPath.cornerRadius;
  if (targetsEqual && !geometryEqual) nextLayout.originalMetrics = layout.positions?.original;
  if (geometryEqual) {
    nextLayout.geometry = layout.geometry;
    nextLayout.metrics = layout.metrics;
    nextLayout.positions = layout.positions;
  }
  const EMPTY_LABEL_LAYOUT: PreparedPathLabelLayout = {};
  const EMPTY_LABEL_EMIT: PreparedPathLabelEmit = {};
  const labelSlots = (
    kind: 'host' | 'steps',
    before: ReadonlyArray<CanonicalPathLabel | undefined>,
    after: ReadonlyArray<CanonicalPathLabel | undefined>,
  ) => {
    let layouts: Array<PreparedPathLabelLayout> | undefined;
    let emits: Array<PreparedPathLabelEmit> | undefined;
    for (let index = 0; index < after.length; index += 1) {
      const label = after[index];
      if (label === undefined) continue;
      const prior = before[index];
      if (prior === undefined) continue;
      const oldLayout = layout.labels?.[kind]?.[index];
      const oldEmit = emit.labels?.[kind]?.[index];
      let nextLabelLayout: PreparedPathLabelLayout | undefined;
      let nextLabelEmit: PreparedPathLabelEmit | undefined;
      const textEqual = isTextBlockEqual(prior.text, label.text);
      if (textEqual && oldLayout?.measurement !== undefined) {
        nextLabelLayout = { measurement: oldLayout.measurement };
      }
      if (textEqual && opacityEqual && prior.opacity === label.opacity && oldEmit?.content !== undefined) {
        nextLabelEmit = { content: oldEmit.content };
      }
      if (geometryEqual && isJsonStructurallyEqual(prior, label)) {
        if (oldLayout?.placement !== undefined) {
          nextLabelLayout = { ...nextLabelLayout, placement: oldLayout.placement };
        }
        if (opacityEqual && oldEmit?.overall !== undefined) {
          nextLabelEmit = { ...nextLabelEmit, overall: oldEmit.overall };
        }
      }
      if (nextLabelEmit?.overall != null) primitives.push(nextLabelEmit.overall);
      else if (nextLabelEmit?.content !== undefined) primitives.push(...nextLabelEmit.content);
      if (nextLabelLayout !== undefined) {
        layouts ??= new Array<PreparedPathLabelLayout>(after.length).fill(EMPTY_LABEL_LAYOUT);
        layouts[index] = nextLabelLayout;
      }
      if (nextLabelEmit !== undefined) {
        emits ??= new Array<PreparedPathLabelEmit>(after.length).fill(EMPTY_LABEL_EMIT);
        emits[index] = nextLabelEmit;
      }
    }
    return { layouts: layouts ?? [], emits: emits ?? [] };
  };
  const hasStepLabels = (path: PathResolution) =>
    path.canonicalPath.children.some(step => 'label' in step && step.label !== undefined);
  const stepLabels = (path: PathResolution) =>
    path.canonicalPath.children.map(step => ('label' in step ? step.label : undefined));
  const hosts = labelSlots('host', old.canonicalPath.label ?? [], current.canonicalPath.label ?? []);
  const steps =
    hasStepLabels(old) && hasStepLabels(current)
      ? labelSlots('steps', stepLabels(old), stepLabels(current))
      : { layouts: [], emits: [] };
  nextLayout.labels = { host: hosts.layouts, steps: steps.layouts };
  nextEmit.labels = { host: hosts.emits, steps: steps.emits };
  const oldMarks = old.canonicalPath.marks ?? [];
  nextLayout.marks = [];
  nextEmit.marks = (current.canonicalPath.marks ?? []).map((mark, index) => {
    const prior = oldMarks.at(index);
    const priorBinding = prior === undefined ? undefined : old.markMap.get(prior);
    const binding = current.markMap.get(mark);
    const contentEqual =
      priorBinding !== undefined && binding !== undefined && isPathMarkContentEqual(priorBinding, binding);
    const content = contentEqual ? emit.marks?.[index]?.content : undefined;
    if (content !== undefined) primitives.push(...content);
    // 放置只依赖当前位置与几何，局部内容不保存位置历史
    nextLayout.marks!.push(
      geometryEqual &&
        prior !== undefined &&
        isJsonStructurallyEqual(prior, mark) &&
        old.canonicalPath.strokeWidth === current.canonicalPath.strokeWidth &&
        isObjectPropertiesEqual(priorBinding?.geometry, binding?.geometry, { depth: 2 })
        ? {
            placement: layout.marks?.[index]?.placement,
            visual: contentEqual ? layout.marks?.[index]?.visual : undefined,
          }
        : { visual: contentEqual ? layout.marks?.[index]?.visual : undefined },
    );
    return { content };
  });
  // 主体布局保留箭头绑定与打断标签等依赖，独立于标记的可见性。
  const bodyLayoutEqual =
    geometryEqual &&
    isCanonicalPathEqual(old.canonicalPath, current.canonicalPath, { includeMarks: false, includePaint: false }) &&
    isPathBindingsEqual(old, current, false);
  if (bodyLayoutEqual) nextLayout.body = layout.body;
  if (bodyLayoutEqual && isCanonicalPathEqual(old.canonicalPath, current.canonicalPath, { includeMarks: false })) {
    nextEmit.body = emit.body;
    nextEmit.arrows = emit.arrows;
    if (nextEmit.body !== undefined) primitives.push(nextEmit.body);
  }
  prepared.layout = nextLayout;
  prepared.emit = nextEmit;
  return { prepared, primitives };
};

/** 按输入、编译上下文与引用依赖复用路径产物，变化时保留有效的 prepared 槽位 */
export const executeWeavePath = (
  runtime: CompileRuntime,
  pending: PendingPathEmission,
  previous?: WeaveStages<WeavePathState>,
): WeaveExecutionResult<WeavePathState> => {
  // 排队只在过滤动画时改写 path；解析不依赖 Node 默认值或主题外壳
  const resolveContext = { pathDefaults: pending.scopeDefaults.path, theme: pending.theme };
  const compileInputs = { scopeChain: pending.scopeChain };
  const previousCompile = previous?.compile;
  const previousReads = previous?.referenceReads ?? [];
  const priorResolve = previous?.resolve;
  const before = priorResolve?.value;
  let observation: WeaveObservation | undefined;
  let canon = before;

  const sameTheme =
    priorResolve?.context.theme === resolveContext.theme ||
    isJsonStructurallyEqual(priorResolve?.context.theme, resolveContext.theme);

  const samePathDefaults =
    priorResolve !== undefined &&
    hasClassPathChannelColor(priorResolve.context.pathDefaults) ===
      hasClassPathChannelColor(resolveContext.pathDefaults) &&
    isJsonStructurallyEqual(priorResolve.context.pathDefaults, resolveContext.pathDefaults);

  // 1. 未命中解析阶段时才创建资源与诊断收集器
  if (
    priorResolve?.value == null ||
    previousCompile?.diagnostics.length !== 0 ||
    !sameTheme ||
    !samePathDefaults ||
    !isJsonStructurallyEqual(priorResolve.input, pending.path)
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
    (canPrepare || placed !== undefined) &&
    referencesValid &&
    !observation?.diagnostics.length &&
    isPathResolutionEqual(before, canon)
  ) {
    restoreWeaveResources(runtime, previousCompile.resources);
    return {
      resolve: { input: pending.path, context: resolveContext, value: canon },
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
    resolve: { input: pending.path, context: resolveContext, value: current?.resolution ?? canon },
    compile: {
      ...observation.facts(),
      context: compileInputs,
      value: deferred ? withDeferredTargets(canon, compiled, enqueue) : compiled,
    },
    referenceReads: observation.reads,
    reused: false,
  };
};
