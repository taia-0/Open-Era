import assert from "node:assert/strict";
import test from "node:test";
import {
  HEADINGS,
  headingName,
  headingOf,
  octilinearCourse,
  pointAlongCourse,
  TRAVEL_SPEEDS,
  TRAVEL_UNITS_PER_SECOND,
} from "../src/world/course.ts";

test("the eight compass headings cover the full circle", () => {
  const cases: Array<[number, number, string]> = [
    [0, -10, "N"],
    [10, -10, "NE"],
    [10, 0, "E"],
    [10, 10, "SE"],
    [0, 10, "S"],
    [-10, 10, "SW"],
    [-10, 0, "W"],
    [-10, -10, "NW"],
  ];
  for (const [dx, dy, expected] of cases) {
    assert.equal(headingName(headingOf(dx, dy)), expected, `${dx},${dy} points ${expected}`);
  }
  assert.equal(HEADINGS.length, 8);
  assert.equal(headingName(headingOf(0, 0)), "S", "a ship with no way on holds south");
});

test("a course is at most two legs, and only cardinal or intercardinal", () => {
  const from = { x: 5_000, y: 5_000 };
  for (const to of [
    { x: 9_000, y: 5_000 },
    { x: 5_000, y: 9_000 },
    { x: 9_000, y: 9_000 },
    { x: 9_000, y: 6_000 },
    { x: 6_000, y: 9_000 },
    { x: 1_000, y: 12_000 },
  ]) {
    const course = octilinearCourse(from, to);
    assert.ok(course.legs.length >= 1 && course.legs.length <= 2, "an octilinear route is one diagonal plus one straight");
    for (const leg of course.legs) {
      const dx = leg.to.x - leg.from.x;
      const dy = leg.to.y - leg.from.y;
      const diagonal = Math.abs(Math.abs(dx) - Math.abs(dy)) < 1e-6;
      const straight = Math.abs(dx) < 1e-6 || Math.abs(dy) < 1e-6;
      assert.ok(diagonal || straight, "every leg runs on one of the eight bearings");
      assert.ok(Math.abs(leg.length - Math.hypot(dx, dy)) < 1e-6, "leg length is its true length");
    }
    assert.ok(Math.abs(course.length - course.legs.reduce((sum, leg) => sum + leg.length, 0)) < 1e-6);
    assert.ok(course.length >= Math.hypot(to.x - from.x, to.y - from.y) - 1e-6, "an octilinear route is never shorter than the straight line");
  }
});

test("an aligned destination is a single leg", () => {
  const east = octilinearCourse({ x: 0, y: 0 }, { x: 500, y: 0 });
  assert.equal(east.legs.length, 1);
  assert.equal(east.legs[0]!.heading, 2);
  const north = octilinearCourse({ x: 0, y: 0 }, { x: 0, y: -500 });
  assert.equal(north.legs.length, 1);
  assert.equal(north.legs[0]!.heading, 0);
  const diagonal = octilinearCourse({ x: 0, y: 0 }, { x: 500, y: -500 });
  assert.equal(diagonal.legs.length, 1, "a true diagonal needs no corner");
  assert.equal(diagonal.legs[0]!.heading, 1);
});

test("the ship traverses the course and arrives exactly on the destination", () => {
  const course = octilinearCourse({ x: 1_000, y: 1_000 }, { x: 4_000, y: 2_500 });
  const start = pointAlongCourse(course, 0);
  assert.deepEqual({ x: start.x, y: start.y }, { x: 1_000, y: 1_000 });
  assert.equal(start.done, false);

  const diagonal = course.legs[0]!;
  const middle = pointAlongCourse(course, diagonal.length * 0.5);
  assert.equal(middle.heading, diagonal.heading);
  assert.equal(middle.leg, 0);

  const afterCorner = pointAlongCourse(course, diagonal.length + 0.001);
  assert.equal(afterCorner.leg, 1);
  assert.equal(afterCorner.heading, course.legs[1]!.heading);

  const end = pointAlongCourse(course, course.length + 999);
  assert.deepEqual({ x: end.x, y: end.y }, { x: 4_000, y: 2_500 });
  assert.equal(end.done, true);
});

test("a course to the same point is empty", () => {
  const course = octilinearCourse({ x: 20, y: 30 }, { x: 20, y: 30 });
  assert.equal(course.legs.length, 0);
  assert.equal(course.length, 0);
  assert.equal(pointAlongCourse(course, 0).done, true);
});

test("the development speed cycle reaches the 5x traverse speed", () => {
  assert.deepEqual([...TRAVEL_SPEEDS], [1, 2, 5]);
  assert.ok(TRAVEL_UNITS_PER_SECOND > 0);
});
