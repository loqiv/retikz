import { suite as asteriskMark } from './asterisk-mark/suite';
import { suite as breakMark } from './break-mark/suite';
import { suite as bulgeRibbonWidthProfile } from './bulge-ribbon-width-profile/suite';
import { suite as capsuleBoundary } from './capsule-boundary/suite';
import { suite as cardinalBoundary } from './cardinal-boundary/suite';
import { suite as centerBoundary } from './center-boundary/suite';
import { suite as chevronsMark } from './chevrons-mark/suite';
import { suite as circleClip } from './circle-clip/suite';
import { suite as compassBoundary } from './compass-boundary/suite';
import { suite as compoundClip } from './compound-clip/suite';
import { suite as contourShape } from './contour-shape/suite';
import { suite as crossShape } from './cross-shape/suite';
import { suite as ellipseClip } from './ellipse-clip/suite';
import { suite as ellipticCapShape } from './elliptic-cap-shape/suite';
import { suite as halfCircleMark } from './half-circle-mark/suite';
import { suite as hexagonShape } from './hexagon-shape/suite';
import { suite as horizontalPortsBoundary } from './horizontal-ports-boundary/suite';
import { suite as oplusMark } from './oplus-mark/suite';
import { suite as otimesMark } from './otimes-mark/suite';
import { suite as paddedRectBoundary } from './padded-rect-boundary/suite';
import { suite as parallelogramShape } from './parallelogram-shape/suite';
import { suite as pathClip } from './path-clip/suite';
import { suite as polygonClip } from './polygon-clip/suite';
import { suite as ribbonArcCap } from './ribbon-arc-cap/suite';
import { suite as ribbon } from './ribbon/suite';
import { suite as roundedRectBoundary } from './rounded-rect-boundary/suite';
import { suite as sectorShape } from './sector-shape/suite';
import { suite as sidePortsBoundary } from './side-ports-boundary/suite';
import { suite as starShape } from './star-shape/suite';
import { suite as ticksMark } from './ticks-mark/suite';
import { suite as trapezoidShape } from './trapezoid-shape/suite';
import { suite as verticalPortsBoundary } from './vertical-ports-boundary/suite';

export { ribbon };
export const markSuites = [oplusMark, otimesMark, asteriskMark, ticksMark, chevronsMark, halfCircleMark, breakMark];
export const suites = [
  ribbon,
  contourShape,
  crossShape,
  sectorShape,
  starShape,
  trapezoidShape,
  parallelogramShape,
  hexagonShape,
  ellipticCapShape,
  ribbonArcCap,
  bulgeRibbonWidthProfile,
  circleClip,
  ellipseClip,
  polygonClip,
  compoundClip,
  pathClip,
  cardinalBoundary,
  compassBoundary,
  horizontalPortsBoundary,
  verticalPortsBoundary,
  capsuleBoundary,
  roundedRectBoundary,
  sidePortsBoundary,
  paddedRectBoundary,
  centerBoundary,
  ...markSuites,
];
