// Shared isometric projection helpers for Hairline figures: DESIGN_SYSTEM.md Section 7.1.
import { LINE_WIDTH } from '@/ui/tokens';

export type Point2D = { x: number; y: number };
export type Point3D = readonly [number, number, number];

/** `edge` is a solid face, `line` an open mouth, and `crease` a quieter inner line. */
export type FigureShapeKind = 'edge' | 'line' | 'crease';
export type FigureShape = { d: string; kind: FigureShapeKind };

/** Ground circles are drawn at half height, which sets how much of a height is seen. */
export const SQUASH = 0.5;
export const RISE = Math.sqrt(1 - SQUASH * SQUASH);

export function point({ x, y }: Point2D): string {
  return `${x.toFixed(2)} ${y.toFixed(2)}`;
}

/** Scales stroke width so lines stay `LINE_WIDTH` (1px) at the rendered size. */
export function strokeWidthFor(frameWidth: number, renderWidth: number): number {
  return renderWidth > 0 ? (LINE_WIDTH * frameWidth) / renderWidth : LINE_WIDTH;
}

export interface ProjectionOptions {
  origin: Point2D;
  scale: number;
}

export function createProjection({ origin, scale }: ProjectionOptions) {
  /** A point of the model on screen, seen from an azimuth of 45 degrees. */
  function project(x: number, y: number, z: number): Point2D {
    return {
      x: origin.x + scale * Math.SQRT1_2 * (x - y),
      y: origin.y + scale * (SQUASH * Math.SQRT1_2 * (x + y) - RISE * z),
    };
  }

  function polygon(...corners: Point3D[]): string {
    return `M${corners.map(([x, y, z]) => point(project(x, y, z))).join('L')}Z`;
  }

  function line(...points: Point3D[]): string {
    return `M${points.map(([x, y, z]) => point(project(x, y, z))).join('L')}`;
  }

  /** Half of a level circle, from its left end to its right one. */
  function halfRing(x: number, y: number, z: number, r: number, side: 'near' | 'far'): string {
    const c = project(x, y, z);
    const rx = scale * r;
    const ry = rx * SQUASH;
    const arc = `A${rx} ${ry} 0 0 ${side === 'far' ? 1 : 0}`;
    return `M${point({ x: c.x - rx, y: c.y })}${arc} ${point({ x: c.x + rx, y: c.y })}`;
  }

  /** Full level circle projected as an ellipse. */
  function ring(x: number, y: number, z: number, r: number): string {
    return halfRing(x, y, z, r, 'far') + halfRing(x, y, z, r, 'near');
  }

  /** The outline of an upright cylinder from height `z0` to `z1`. */
  function cylinder(x: number, y: number, r: number, z0: number, z1: number): string {
    return frustum(x, y, r, r, z0, z1);
  }

  /** The outline of an upright tapered cylinder from `(z0, r0)` to `(z1, r1)`. */
  function frustum(
    x: number,
    y: number,
    r0: number,
    r1: number,
    z0: number,
    z1: number,
  ): string {
    const low = project(x, y, z0);
    const high = project(x, y, z1);
    const rx0 = scale * r0;
    const rx1 = scale * r1;
    const topArc = `A${rx1} ${rx1 * SQUASH} 0 0 1`;
    const bottomArc = `A${rx0} ${rx0 * SQUASH} 0 0 1`;
    return (
      `M${point({ x: high.x - rx1, y: high.y })}${topArc} ${point({ x: high.x + rx1, y: high.y })}` +
      `L${point({ x: low.x + rx0, y: low.y })}${bottomArc} ${point({ x: low.x - rx0, y: low.y })}Z`
    );
  }

  /** The three viewer-facing faces of an axis-aligned box. */
  function box(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
  ): FigureShape[] {
    const minX = Math.min(x0, x1);
    const maxX = Math.max(x0, x1);
    const minY = Math.min(y0, y1);
    const maxY = Math.max(y0, y1);
    const minZ = Math.min(z0, z1);
    const maxZ = Math.max(z0, z1);

    return [
      {
        d: polygon(
          [maxX, minY, minZ],
          [maxX, maxY, minZ],
          [maxX, maxY, maxZ],
          [maxX, minY, maxZ],
        ),
        kind: 'edge',
      },
      {
        d: polygon(
          [minX, maxY, minZ],
          [maxX, maxY, minZ],
          [maxX, maxY, maxZ],
          [minX, maxY, maxZ],
        ),
        kind: 'edge',
      },
      {
        d: polygon(
          [minX, minY, maxZ],
          [maxX, minY, maxZ],
          [maxX, maxY, maxZ],
          [minX, maxY, maxZ],
        ),
        kind: 'edge',
      },
    ];
  }

  return {
    project,
    point,
    polygon,
    line,
    ring,
    halfRing,
    cylinder,
    frustum,
    box,
  };
}
