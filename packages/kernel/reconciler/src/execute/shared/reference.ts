import { referencePositionOf, evaluateAnchorReference } from '@retikz/core';
import type { CompiledReferenceGeometry, ReferenceReadKind } from '@retikz/core';
import { isObjectPropertiesEqual, isPropertyPathEqual, isJsonStructurallyEqual } from '@retikz/foundation';

import type { NamespaceEntry, NamespaceStack } from '../runtime';

/** 求值时实际消费的名称绑定与几何粒度 */
export type ReferenceRead = Readonly<{
  /** 请求的名称 */
  name: string;
  /** 当时查询到的绑定；未命中时省略 */
  entry?: NamespaceEntry;
  /** 实际读取的几何粒度 */
  kind: ReferenceReadKind;
}>;

/** 按实际引用能力比较结果；Definition 使用绑定身份，正文及绘制属性不参与连接比较 */
export const isReferenceGeometryEqual = (
  previous: CompiledReferenceGeometry,
  current: CompiledReferenceGeometry,
  kind: ReferenceReadKind,
): boolean => {
  if (previous === current) return true;
  if (kind === 'position') return isObjectPropertiesEqual(referencePositionOf(previous), referencePositionOf(current));
  if ('position' in previous || 'position' in current)
    return (
      'position' in previous && 'position' in current && isObjectPropertiesEqual(previous.position, current.position)
    );
  if (typeof kind === 'object') {
    // 查询失败或需要诊断时交还正常编译路径，比较本身不发布诊断
    let warningCount = 0;
    const warn = () => {
      warningCount += 1;
    };
    const hasWarned = () => warningCount > 0;
    try {
      const before = evaluateAnchorReference(previous, kind.anchor, kind.boundary, undefined, { warn });
      if (hasWarned()) return false;
      const after = evaluateAnchorReference(current, kind.anchor, kind.boundary, undefined, { warn });
      return !hasWarned() && isObjectPropertiesEqual(before, after);
    } catch {
      return false;
    }
  }
  const previousProjected = previous.geometry.projected;
  const currentProjected = current.geometry.projected;
  const previousInverse = previousProjected?.transform.inverse;
  const currentInverse = currentProjected?.transform.inverse;
  const projectedEqual =
    previousProjected === currentProjected ||
    (previousProjected !== undefined &&
      currentProjected !== undefined &&
      isJsonStructurallyEqual(previousProjected.rect, currentProjected.rect) &&
      isJsonStructurallyEqual(previousProjected.margin, currentProjected.margin) &&
      previousProjected.transform.canApplyForwardMatrix === currentProjected.transform.canApplyForwardMatrix &&
      (previousProjected.transform.canApplyForwardMatrix
        ? previousProjected.transform.forward[0] === currentProjected.transform.forward[0] &&
          previousProjected.transform.forward[1] === currentProjected.transform.forward[1] &&
          previousProjected.transform.forward[2] === currentProjected.transform.forward[2] &&
          previousProjected.transform.forward[3] === currentProjected.transform.forward[3] &&
          previousProjected.transform.forward[4] === currentProjected.transform.forward[4] &&
          previousProjected.transform.forward[5] === currentProjected.transform.forward[5] &&
          (previousInverse === currentInverse ||
            (previousInverse !== null &&
              previousInverse !== undefined &&
              currentInverse !== null &&
              currentInverse !== undefined &&
              previousInverse[0] === currentInverse[0] &&
              previousInverse[1] === currentInverse[1] &&
              previousInverse[2] === currentInverse[2] &&
              previousInverse[3] === currentInverse[3] &&
              previousInverse[4] === currentInverse[4] &&
              previousInverse[5] === currentInverse[5]))
        : isJsonStructurallyEqual(previousProjected.transform.chain, currentProjected.transform.chain)));

  return (
    previous.shape.definition === current.shape.definition &&
    previous.boundary.definition === current.boundary.definition &&
    previous.boundary.isShape === current.boundary.isShape &&
    isJsonStructurallyEqual(previous.geometry.rect, current.geometry.rect) &&
    isJsonStructurallyEqual(previous.geometry.margin, current.geometry.margin) &&
    projectedEqual &&
    isJsonStructurallyEqual(previous.shape.params, current.shape.params) &&
    isJsonStructurallyEqual(previous.boundary.params, current.boundary.params)
  );
};

/** 在当前查询环境核对已消费的绑定与结果，不把生产者外观变化当作几何失效 */
export const doReferencesMatch = (
  reads: ReadonlyArray<ReferenceRead>,
  namespace: Pick<NamespaceStack, 'lookupReference'>,
): boolean =>
  reads.every(read => {
    const current = namespace.lookupReference(read.name, read.kind);
    if (current === undefined || read.entry === undefined) return current === read.entry;
    return (
      current.state === read.entry.state &&
      current.producer === read.entry.producer &&
      isPropertyPathEqual(current.irPath, read.entry.irPath) &&
      isReferenceGeometryEqual(read.entry.geometry, current.geometry, read.kind)
    );
  });
