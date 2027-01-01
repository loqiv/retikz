import type { PathCommand } from '../../../contract';
import type { PathResolution } from '../../../resolve';
import type { PathInterruptionLabel, PathMetrics } from '../geometry';
import { calculatePathEndpointContact } from './decorations';
import { shortenEndpointContacts } from './endpoint-contact';
import type { PathEndpointPlacements } from './endpoint-contact';
import { buildPathInterruptionIntervals, splitPathAtInterruptions } from './interruption';
import type { PathInterruptionProtectedRange } from './interruption';
import type { LoweredPathBody } from './types';

/** 计算箭头在首末子路径上的断口保护区间，仅在存在断线标签时调用 */
const buildArrowProtectedRanges = (
  resolution: PathResolution,
  metrics: PathMetrics,
  contact: { shrinkStart: number; shrinkEnd: number },
): Array<PathInterruptionProtectedRange> => {
  const { arrow, strokeWidth } = resolution.canonicalPath;
  if (arrow?.start === undefined && arrow?.end === undefined) return [];
  const protectedRanges: Array<PathInterruptionProtectedRange> = [];
  if (arrow.start !== undefined) {
    const first = metrics.occurrences.find(occurrence => occurrence.command.kind !== 'close');
    if (first !== undefined) {
      protectedRanges.push({
        subPathIndex: first.subPathIndex,
        start: first.logicalStart,
        end: Math.min(first.logicalEnd, first.logicalStart + contact.shrinkStart * strokeWidth + strokeWidth / 2),
      });
    }
  }
  if (arrow.end !== undefined) {
    const last = metrics.occurrences.findLast(occurrence => occurrence.command.kind !== 'close');
    if (last !== undefined) {
      protectedRanges.push({
        subPathIndex: last.subPathIndex,
        start: Math.max(last.logicalStart, last.logicalEnd - contact.shrinkEnd * strokeWidth - strokeWidth / 2),
        end: last.logicalEnd,
      });
    }
  }
  return protectedRanges;
};

/** 路径主线降级输入 */
export type InputPathBodyLowering = Readonly<{
  resolution: PathResolution;
  commands: ReadonlyArray<PathCommand>;
  endpointSource: { firstAutoBoundary: boolean; lastAutoBoundary: boolean };
  metrics: PathMetrics | undefined;
  interruptions: ReadonlyArray<PathInterruptionLabel>;
  round: (value: number) => number;
}>;

/** 应用标签断口和箭头接触截取，不读取图元或绘制外观 */
export const lowerPathBody = ({
  resolution,
  commands: sourceCommands,
  endpointSource,
  metrics,
  interruptions,
  round,
}: InputPathBodyLowering): LoweredPathBody => {
  const strokeWidth = resolution.canonicalPath.strokeWidth;
  const contact = calculatePathEndpointContact(resolution, endpointSource);
  const { shrinkStart, shrinkEnd } = contact;
  const intervals =
    metrics === undefined || interruptions.length === 0
      ? []
      : buildPathInterruptionIntervals(
          interruptions,
          strokeWidth,
          buildArrowProtectedRanges(resolution, metrics, contact),
        );

  if (metrics === undefined || intervals.length === 0) {
    const { commands, contacts } = shortenEndpointContacts(sourceCommands, {
      shrinkStart,
      shrinkEnd,
      strokeWidth,
      round,
      roundCommands: true,
    });
    return { kind: 'continuous', commands, contacts };
  }

  const fragments = splitPathAtInterruptions(metrics, intervals, round);
  const startFragment = fragments.find(fragment => fragment.hasPathStart);
  const endFragment = fragments.find(fragment => fragment.hasPathEnd);
  let contacts: PathEndpointPlacements = {};
  if (startFragment !== undefined && startFragment === endFragment) {
    const shortened = shortenEndpointContacts(startFragment.commands, {
      shrinkStart,
      shrinkEnd,
      strokeWidth,
      round,
    });
    startFragment.commands = shortened.commands;
    contacts = shortened.contacts;
  } else {
    if (startFragment !== undefined) {
      const shortened = shortenEndpointContacts(startFragment.commands, {
        shrinkStart,
        shrinkEnd: 0,
        strokeWidth,
        round,
      });
      startFragment.commands = shortened.commands;
      contacts.start = shortened.contacts.start;
    }
    if (endFragment !== undefined) {
      const shortened = shortenEndpointContacts(endFragment.commands, {
        shrinkStart: 0,
        shrinkEnd,
        strokeWidth,
        round,
      });
      endFragment.commands = shortened.commands;
      contacts.end = shortened.contacts.end;
    }
  }
  return { kind: 'interrupted', fragments, contacts };
};
