-- Types shared by the chart script (world.luau) and its modules.
export type Leg = { from: Vector, to: Vector, heading: number, length: number }
-- `ends` holds each leg's cumulative time along the passage, waters legs
-- weighted by WATERS_PACE, so server progress maps to time, not distance.
export type Route = { legs: { Leg }, length: number, ends: { number }, total: number }
-- One stage of an offline voyage. kind 0 is an island's waters, sailed live
-- in the waters view; 1 is a trade lane and 2 open sea, both on the atlas.
-- `lane` is signed as in `routes`.
export type Stage = { kind: number, island: number, lane: number, legs: { Leg }, length: number }
-- A preview ship in the waters view, out from the harbour to a gate or in
-- from a gate to the harbour, over and over.
export type Traffic = { legs: { Leg }, length: number, offset: number, color: Color, stranger: boolean }
-- A camera glide between the atlas and the waters, which share world units.
export type Glide = { x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, t: number }
export type World = {
    ui: Data.WorldUi?,
    ship: Input<Artboard<Data.WorldUi>>,
    walker: Input<Artboard<Data.WorldUi>>?,
    -- The five authored facings; W, SW and NW are E, SE and NE mirrored.
    shipN: Input<Artboard<Data.WorldUi>>?, shipNE: Input<Artboard<Data.WorldUi>>?,
    shipE: Input<Artboard<Data.WorldUi>>?, shipSE: Input<Artboard<Data.WorldUi>>?,
    shipS: Input<Artboard<Data.WorldUi>>?,
    facingArt: { [number]: Artboard<{}> },
    -- The captain's five authored facings, mirrored the same way.
    walkerN: Input<Artboard<Data.WorldUi>>?, walkerNE: Input<Artboard<Data.WorldUi>>?,
    walkerE: Input<Artboard<Data.WorldUi>>?, walkerSE: Input<Artboard<Data.WorldUi>>?,
    walkerS: Input<Artboard<Data.WorldUi>>?,
    walkerFacingArt: { [number]: Artboard<{}> },
    -- Each facing's Walk and Idle timelines (art.luau `poseWalker`).
    walkerWalk: { [number]: Animation }, walkerIdle: { [number]: Animation },
    -- One slot per island, in atlas order (app/atlas.luau): `chartN` is island
    -- N's 600 x 400 chart art, drawn at its width / 600; `mapN` its authored
    -- map, drawn x10 over the shore. An empty slot draws the silhouette or the
    -- procedural shore. Art comes in by filling a slot in scene.rml.
    chart1: Input<Artboard<Data.WorldUi>>?, chart2: Input<Artboard<Data.WorldUi>>?,
    chart3: Input<Artboard<Data.WorldUi>>?, chart4: Input<Artboard<Data.WorldUi>>?,
    chart5: Input<Artboard<Data.WorldUi>>?, chart6: Input<Artboard<Data.WorldUi>>?,
    chart7: Input<Artboard<Data.WorldUi>>?, chart8: Input<Artboard<Data.WorldUi>>?,
    chart9: Input<Artboard<Data.WorldUi>>?, chart10: Input<Artboard<Data.WorldUi>>?,
    chart11: Input<Artboard<Data.WorldUi>>?, chart12: Input<Artboard<Data.WorldUi>>?,
    chart13: Input<Artboard<Data.WorldUi>>?, chart14: Input<Artboard<Data.WorldUi>>?,
    map1: Input<Artboard<Data.WorldUi>>?, map2: Input<Artboard<Data.WorldUi>>?,
    map3: Input<Artboard<Data.WorldUi>>?, map4: Input<Artboard<Data.WorldUi>>?,
    map5: Input<Artboard<Data.WorldUi>>?, map6: Input<Artboard<Data.WorldUi>>?,
    map7: Input<Artboard<Data.WorldUi>>?, map8: Input<Artboard<Data.WorldUi>>?,
    map9: Input<Artboard<Data.WorldUi>>?, map10: Input<Artboard<Data.WorldUi>>?,
    map11: Input<Artboard<Data.WorldUi>>?, map12: Input<Artboard<Data.WorldUi>>?,
    map13: Input<Artboard<Data.WorldUi>>?, map14: Input<Artboard<Data.WorldUi>>?,
    chartArt: { [number]: Artboard<{}> },
    mapArt: { [number]: Artboard<{}> },
    shipArt: Artboard<{}>?, walkerArt: Artboard<{}>?,
    size: Vector, elapsed: number, playing: boolean, speed: number,
    ticks: number, watchTime: number, selected: number, mode: number,
    -- Camera. level 0 is the chart, 1 is one island's map, 2 one island's
    -- waters. `saved*` is the chart camera parked under the waters or a
    -- shore, `waters*` the waters camera parked under a shore, and
    -- `returnLevel` the level Return to sea goes back to.
    level: number, island: number, watersIsland: number, returnLevel: number,
    camX: number, camY: number, zoom: number,
    savedX: number, savedY: number, savedZoom: number,
    watersX: number, watersY: number, watersZoom: number,
    cameraReady: boolean, glide: Glide?,
    -- An offline voyage: its stages, the one being sailed, when the hold at
    -- a gate ends and the standing order applies, and a lane chosen at its
    -- gate in the waters view.
    voyage: { Stage }, stageAt: number, holdUntil: number, gateLane: number,
    traffic: { Traffic }, gateLabels: { [number]: Text },
    veilPaint: Paint, edgePaint: Paint, holdPaint: Paint,
    -- Ship and course.
    shipAt: Vector, chartShip: Vector, shipHeading: number,
    -- The bearing the ship lay on when she anchored. Ashore `shipHeading`
    -- follows the captain, so the anchored hull keeps this one instead.
    anchorHeading: number,
    courseLegs: { Leg }, courseLength: number, courseAt: number,
    courseActive: boolean, courseIsland: number, courseFrom: Vector, courseTo: Vector,
    pendingIsland: number, pendingUntil: number, lastShipTo: number,
    destination: number, sailing: boolean,
    -- Island map. `walkAt` is the captain ashore; `panel` is the info card:
    -- 0 hidden while navigating, 1 island preview (Travel to), 2 landfall.
    shoreIsland: number, shoreShoal: Path?, shoreSand: Path?, shoreLand: Path?,
    siteName: string, panel: number,
    walkAt: Vector, walkTarget: Vector?, walking: boolean,
    -- The captain's legs: `stride` is how far through the Walk timeline he
    -- is (0-1); `resting` once a stopped walk has finished its step and Idle
    -- plays, `idleStart` until Idle has been set back to its first frame.
    stride: number, resting: boolean, idleStart: boolean,
    -- Gestures.
    dragId: number, dragging: boolean, pressX: number, pressY: number,
    lastX: number, lastY: number, pinchId: number, pinchX: number, pinchY: number,
    pinchStartDistance: number, pinchStartZoom: number, lastMidX: number, lastMidY: number,
    lastTapTime: number, lastTapX: number, lastTapY: number,
    labels: { Text }, liveInitialized: boolean,
    -- Other captains, glided between server snapshots: the progress shown for
    -- each ship id, reset when it starts a new passage. `counts` are "+N" tags
    -- for ports with more ships at anchor than fit around the harbour.
    fleet: { [number]: { from: number, to: number, shown: number } },
    counts: { [number]: Text },
    flagPaint: Paint, flagEdge: Paint, flagPole: Paint, battlePaint: Paint,
    markPaint: Paint, markEdge: Paint,
    -- The sea itself: named waters lettered on it, lane names, deep basins,
    -- shoals, the dashed lanes, and the colours of uncharted shores.
    waterLabels: { [number]: Text }, laneLabels: { [number]: Text },
    deepPaint: Paint, shoalPaint: Paint, shoalEdge: Paint, trunkPaint: Paint, lanePaint: Paint,
    verdantPaint: Paint, granitePaint: Paint, watersPaint: Paint, buoyPaint: Paint,
    wavePaint: Paint, routePaint: Paint, foamPaint: Paint, shallows: Paint, ringPaint: Paint,
    shadowPaint: Paint,
    landPaint: Paint, sandPaint: Paint, rockPaint: Paint, forestPaint: Paint, seaPaint: Paint,
    marshPaint: Paint, snowPaint: Paint, emberPaint: Paint, townPaint: Paint,
}

export type Box = { x0: number, y0: number, x1: number, y1: number }
return {}
