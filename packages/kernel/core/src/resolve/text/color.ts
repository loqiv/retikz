import type { PropertyPath } from '@retikz/foundation';

import type { IRLine } from '../../schemas';
import { resolveContextualColor } from '../style';
import type { InlineSegmentColorSource, TextLineColorSource } from './types';

/** 解析正文行及其片段的数值颜色 */
export const resolveTextLineColors = (
  line: IRLine,
  masterColor: string | undefined,
  mode: 'light' | 'dark',
  fieldPath: PropertyPath,
): TextLineColorSource => {
  if (typeof line === 'string') return line;
  if ('segments' in line) {
    return {
      ...line,
      fill:
        line.fill === undefined
          ? undefined
          : resolveContextualColor(line.fill, { masterColor, mode, fieldPath: [...fieldPath, 'fill'] }),
      segments: line.segments.map((segment, index): InlineSegmentColorSource => {
        const { fill, ...source } = segment;
        return {
          ...source,
          ...(fill === undefined
            ? {}
            : {
                fill: resolveContextualColor(fill, {
                  masterColor,
                  mode,
                  fieldPath: [...fieldPath, 'segments', index, 'fill'],
                }),
              }),
        };
      }),
    };
  }

  const { fill, ...source } = line;

  return {
    ...source,
    ...(fill === undefined
      ? {}
      : { fill: resolveContextualColor(fill, { masterColor, mode, fieldPath: [...fieldPath, 'fill'] }) }),
  };
};
