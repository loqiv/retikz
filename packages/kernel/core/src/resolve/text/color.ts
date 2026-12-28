import type { PropertyPath } from '@retikz/foundation';

import type { CanonicalTheme } from '../../contract';
import type { IRLine } from '../../schemas';
import { resolveContextualColor } from '../style';
import type { InlineSegmentColorSource, TextLineColorSource } from './types';

/** 解析正文行及其片段的颜色 Token 与数值颜色 */
export const resolveTextLineColors = (
  line: IRLine,
  masterColor: string | undefined,
  theme: CanonicalTheme,
  fieldPath: PropertyPath,
): TextLineColorSource => {
  if (typeof line === 'string') return line;
  if ('segments' in line) {
    return {
      ...line,
      fill:
        line.fill === undefined
          ? undefined
          : resolveContextualColor(line.fill, { masterColor, theme, fieldPath: [...fieldPath, 'fill'] }),
      segments: line.segments.map((segment, index): InlineSegmentColorSource => {
        const { fill, ...source } = segment;
        return {
          ...source,
          ...(fill === undefined
            ? {}
            : {
                fill: resolveContextualColor(fill, {
                  masterColor,
                  theme,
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
      : { fill: resolveContextualColor(fill, { masterColor, theme, fieldPath: [...fieldPath, 'fill'] }) }),
  };
};
