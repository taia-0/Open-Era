/**
 * Octilinear courses: routes made only of the eight compass headings.
 *
 * A tap anywhere on the chart lays a course from the ship to that point using
 * only N, NE, E, SE, S, SW, W, NW, so the ship never needs free-angle steering
 * and a client can pick one of eight facing sprites for each leg. Every route
 * is at most two legs: one diagonal, then one straight, which is the shortest
 * octilinear path between two points.
 *
 * All functions are pure and pinned by `tests/course.test.ts`. `app/world.luau`
 * mirrors this arithmetic because Rive scripts cannot import TypeScript.
 */

import type { AtlasPoint } from "./atlas.ts";

/** Compass order, clockwise from north. The index doubles as the facing sprite. */
export const HEADINGS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;

export type Heading = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** Ship speed across the chart, world units per second at 1x. */
export const TRAVEL_UNITS_PER_SECOND = 1500;

/** The speed-up cycle the development control steps through. */
export const TRAVEL_SPEEDS = [1, 2, 5] as const;

export interface CourseLeg {
  from: AtlasPoint;
  to: AtlasPoint;
  heading: Heading;
  length: number;
}

export interface Course {
  legs: CourseLeg[];
  length: number;
  from: AtlasPoint;
  destination: AtlasPoint;
}

export interface CoursePoint extends AtlasPoint {
  heading: Heading;
  /** Index of the leg the point is on. */
  leg: number;
  done: boolean;
}

const EPSILON = 1e-6;

/** The nearest of the eight headings for a movement vector. `(0, 0)` holds S. */
export function headingOf(dx: number, dy: number): Heading {
  if (Math.abs(dx) < EPSILON && Math.abs(dy) < EPSILON) return 4;
  // Screen space has y growing downward, so north is -y. `atan2(dx, -dy)`
  // is 0 due north and grows clockwise through east.
  const angle = Math.atan2(dx, -dy);
  const index = Math.round(angle / (Math.PI / 4));
  return (((index % 8) + 8) % 8) as Heading;
}

/** A two-leg octilinear route from one point to another. */
export function octilinearCourse(from: AtlasPoint, to: AtlasPoint): Course {
  const legs: CourseLeg[] = [];
  const add = (start: AtlasPoint, end: AtlasPoint): void => {
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    if (length < EPSILON) return;
    legs.push({ from: start, to: end, heading: headingOf(end.x - start.x, end.y - start.y), length });
  };

  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const across = Math.abs(dx);
  const down = Math.abs(dy);
  if (across >= EPSILON || down >= EPSILON) {
    const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
    const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
    // Walk the shorter axis diagonally first, then run the longer one straight.
    const diagonal = Math.min(across, down);
    const corner = { x: from.x + stepX * diagonal, y: from.y + stepY * diagonal };
    add(from, corner);
    add(corner, to);
  }

  return {
    legs,
    length: legs.reduce((total, leg) => total + leg.length, 0),
    from,
    destination: to,
  };
}

/** Where the ship is after travelling a distance along its course. */
export function pointAlongCourse(course: Course, distance: number): CoursePoint {
  const first = course.legs[0];
  if (first === undefined) {
    return { x: course.destination.x, y: course.destination.y, heading: 4, leg: 0, done: true };
  }
  const travelled = Math.max(0, distance);
  let remaining = travelled;
  for (const [leg, current] of course.legs.entries()) {
    if (remaining <= current.length) {
      const t = current.length < EPSILON ? 1 : remaining / current.length;
      return {
        x: current.from.x + (current.to.x - current.from.x) * t,
        y: current.from.y + (current.to.y - current.from.y) * t,
        heading: current.heading,
        leg,
        done: false,
      };
    }
    remaining -= current.length;
  }
  const last = course.legs[course.legs.length - 1]!;
  return { x: last.to.x, y: last.to.y, heading: last.heading, leg: course.legs.length - 1, done: travelled >= course.length };
}

/** The compass name of a heading, for log lines and debug readouts. */
export function headingName(heading: Heading): string {
  return HEADINGS[heading];
}
