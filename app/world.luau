-- The script owns the chart: camera, courses, motion, and the geometry of the
-- sea and the shore. Interface layout, text and hit targets are RML.
--
-- Three map states (docs/design/three-map-states.md), published as viewLevel:
--   0 the atlas   : the whole sea, its lanes and ships on passage
--   1 the terrain : one island's map, walked ashore
--   2 the waters  : one island and the sea round it out to its waters edge,
--                   sailed live. Offline only until the server runs waters.
--
-- Two coordinate spaces:
--   world  : 64000 x 40000, shared with src/world/atlas.ts; the atlas and
--            the waters both draw in it
--   local  : 16000 x 11000 per island map
-- The camera is the world point at the centre of the viewport plus a zoom in
-- pixels per unit. tests/camera.test.ts pins the arithmetic this mirrors.
--
-- Tapping the chart anywhere lays an octilinear course (only the eight compass
-- headings) from the ship to that point. tests/course.test.ts pins the route
-- maths; `shipHeading` publishes the facing so the art can switch sprites.
--
-- Between two ports a ship keeps to the trade lanes: `routes` names the lanes
-- of each passage, and every lane is the Catmull-Rom curve `laneCurve` in
-- src/world/atlas.ts samples from the same control points, gate to gate.
-- Inside an island's waters she sails the ring (`watersPath`), out of the
-- harbour and round to the gate. Other captains, the player's passage on the
-- server and "Travel to" all ride those paths (docs/design/three-map-states.md).
-- The atlas data is generated into its own module (scripts/emit-chart-tables.ts),
-- so it is type-checked on its own budget rather than the chart's.
local Atlas = require('atlas')
type Island = Atlas.Island
type Region = Atlas.Region
type Water = Atlas.Water
type Lane = Atlas.Lane
type Landmark = Atlas.Landmark
type Terrain = Atlas.Terrain
type Leg = { from: Vector, to: Vector, heading: number, length: number }
-- `ends` holds each leg's cumulative time along the passage, waters legs
-- weighted by WATERS_PACE, so server progress maps to time, not distance.
type Route = { legs: { Leg }, length: number, ends: { number }, total: number }
-- One stage of an offline voyage. kind 0 is an island's waters, sailed live
-- in the waters view; 1 is a trade lane and 2 open sea, both on the atlas.
-- `lane` is signed as in `routes`.
type Stage = { kind: number, island: number, lane: number, legs: { Leg }, length: number }
-- A preview ship in the waters view, out from the harbour to a gate or in
-- from a gate to the harbour, over and over.
type Traffic = { legs: { Leg }, length: number, offset: number, color: Color, stranger: boolean }
-- A camera glide between the atlas and the waters, which share world units.
type Glide = { x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, t: number }
type World = {
    ui: Data.WorldUi?,
    volcano: Input<Artboard<Data.WorldUi>>,
    ship: Input<Artboard<Data.WorldUi>>,
    green: Input<Artboard<Data.WorldUi>>?,
    crown: Input<Artboard<Data.WorldUi>>?,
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
    -- One authored map per shore, in island order, drawn x10 over the shore.
    map1: Input<Artboard<Data.WorldUi>>?, map2: Input<Artboard<Data.WorldUi>>?,
    map3: Input<Artboard<Data.WorldUi>>?, map4: Input<Artboard<Data.WorldUi>>?,
    map5: Input<Artboard<Data.WorldUi>>?, map6: Input<Artboard<Data.WorldUi>>?,
    mapArt: { [number]: Artboard<{}> },
    islandArt: Artboard<{}>?, greenArt: Artboard<{}>?, crownArt: Artboard<{}>?, shipArt: Artboard<{}>?, walkerArt: Artboard<{}>?,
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

local WORLD_W, WORLD_H = Atlas.WORLD_W, Atlas.WORLD_H
local MAP_W, MAP_H = Atlas.MAP_W, Atlas.MAP_H
local islands: { Island } = Atlas.islands
local coasts: { { number } } = Atlas.coasts
local landmarks: { Landmark } = Atlas.landmarks
local islandTerrain: { Terrain } = Atlas.islandTerrain
local regions: { Region } = Atlas.regions
local shoals: { Water } = Atlas.shoals
local deeps: { Water } = Atlas.deeps
local lanes: { Lane } = Atlas.lanes
local routes: { [number]: { number } } = Atlas.routes

local descriptions = {
    'White walls above a busy harbor. The World Government holds this shore.',
    'A green shore, a sheltered harbor. A good place to begin again.',
    'Black cliffs and ember-red rooftops. Free Tide sails gather in the cove.',
    'A trading port beyond the northern shoals. News travels here with the tide.',
    'Bare granite and a broken spar. Nobody has claimed this shore.',
    'Sunken rocks and a broken watchtower. Charted, not claimed.',
    'A lighthouse town that keeps the Glass Strait. Every eastbound hull passes it.',
    'Salt pans and stilt houses on the southern flats.',
    'A granite harbour on the windward edge, loud with terns.',
    'Black-sand beaches and a smoky foundry town.',
    'Moorland farms under a cold peak, west of the Crown.',
    'A ring of reef and broken stone. Ships give it a wide berth.',
    'A smoking cinder cone. Nothing grows, and no one lands.',
    'Fern forest and fresh springs. Charted, never settled.',
}
local headingNames = { 'N','NE','E','SE','S','SW','W','NW' }
-- The preview compresses both sea clocks so a voyage can be watched: the
-- lanes and open sea at TRAVEL_BASE world units a second, island waters at
-- LIVE_PREVIEW. The server will run the design's LANE_RATE (10) and
-- LIVE_RATE (200); LANE_RATE prices a lane on the gate card.
local TRAVEL_BASE = 1500.0
local LIVE_PREVIEW = 1500.0
local LANE_RATE=10
-- Seconds a ship holds at a gate before her standing order applies. The
-- design's hold is about 30 s at 1x; the preview's is shorter.
local HOLD_SECONDS=4
local GLIDE_SECONDS=0.5
local WALK_SPEED = 900.0
-- Island waters and the sailing ring inside them, as fractions of an island's
-- width: `islandWaters` (0.55 x 0.4 x WATERS_SCALE 1.6) and `SAILING_RING` in
-- src/world/atlas.ts. RING_STEP is one step of arc along the ring.
local WATERS_X,WATERS_Y=0.88,0.64
local RING_X,RING_Y=0.72,0.52
-- The waters view frames an island's waters with WATERS_MARGIN of sea round
-- them, fitted between bands WATERS_INSET deep at the foot of the screen (the
-- log and the bars) and the head (so the island stays centred), and zooms in
-- to WATERS_ZOOM_RANGE times that fit. Zoomed out below WATERS_EXIT of it, it
-- hands back to the atlas. `watersCamera` in src/world/navigation.ts.
local WATERS_MARGIN=1.1
local WATERS_INSET=140
-- How much of the right of the screen the cards cover, kept clear of gate names.
local CARD_CLEAR=320
local WATERS_ZOOM_RANGE=4
local WATERS_EXIT=0.85

local function ellipse(cx: number,cy: number,rx: number,ry: number): Path
    local p,k = Path.new(),0.5522848
    p:moveTo(Vector.xy(cx+rx,cy))
    p:cubicTo(Vector.xy(cx+rx,cy+ry*k),Vector.xy(cx+rx*k,cy+ry),Vector.xy(cx,cy+ry))
    p:cubicTo(Vector.xy(cx-rx*k,cy+ry),Vector.xy(cx-rx,cy+ry*k),Vector.xy(cx-rx,cy))
    p:cubicTo(Vector.xy(cx-rx,cy-ry*k),Vector.xy(cx-rx*k,cy-ry),Vector.xy(cx,cy-ry))
    p:cubicTo(Vector.xy(cx+rx*k,cy-ry),Vector.xy(cx+rx,cy-ry*k),Vector.xy(cx+rx,cy))
    p:close()
    return p
end
local function rect(w: number,h: number): Path
    local p=Path.new()
    p:moveTo(Vector.xy(0,0))
    p:lineTo(Vector.xy(w,0))
    p:lineTo(Vector.xy(w,h))
    p:lineTo(Vector.xy(0,h))
    p:close()
    return p
end
local function clamp(value: number,low: number,high: number): number
    if low>high then return (low+high)*0.5 end
    return math.min(high,math.max(low,value))
end
-- Ports and other captains come from the host as two view-model lists,
-- `ports` and `ships`. Offline, the scene's preview items stand in for them.
local function itemNumber(item: ViewModel,name: string): number
    local property=item:getNumber(name)
    return if property then property.value else 0
end
local function itemColor(item: ViewModel,name: string): Color
    local property=item:getColor(name)
    return if property then property.value else Color.rgba(0,0,0,0)
end
-- What the camera may show: the whole sea, one island map, or the frame
-- round one island's waters (`watersFrame` in src/world/navigation.ts).
local function boundsOf(self: World): (number,number,number,number)
    if self.level==1 then return 0,0,MAP_W,MAP_H end
    if self.level==2 then
        local isl=islands[clamp(self.watersIsland,1,#islands)]
        local rx,ry=isl.w*WATERS_X*WATERS_MARGIN,isl.w*WATERS_Y*WATERS_MARGIN
        return isl.x-rx,isl.y-ry,rx*2,ry*2
    end
    return 0,0,WORLD_W,WORLD_H
end
-- The zoom that fits an island's waters in the screen less the HUD bands.
-- `watersFit` in src/world/navigation.ts.
local function watersFit(self: World,index: number): number
    local isl=islands[clamp(index,1,#islands)]
    local clear=math.max(self.size.y*0.5,self.size.y-WATERS_INSET*2)
    return math.min(self.size.x/(isl.w*WATERS_X*WATERS_MARGIN*2),clear/(isl.w*WATERS_Y*WATERS_MARGIN*2))
end
local function fitZoom(self: World): number
    if self.level==2 then return watersFit(self,self.watersIsland) end
    local _,_,w,h=boundsOf(self)
    return math.min(self.size.x/w,self.size.y/h)
end
local function maxZoom(self: World): number
    return fitZoom(self)*(if self.level==2 then WATERS_ZOOM_RANGE else 8)
end
-- The zoom at which the atlas hands over to an island's waters: their own
-- fit, or the atlas's limit when a small island would need more.
-- `watersEntryZoom` in src/world/navigation.ts.
local function watersEntryZoom(self: World,index: number): number
    return math.min(watersFit(self,index),math.min(self.size.x/WORLD_W,self.size.y/WORLD_H)*8)
end
local function focusAt(self: World,x: number,y: number)
    local bx,by,bw,bh=boundsOf(self)
    local halfX,halfY=self.size.x*0.5/self.zoom,self.size.y*0.5/self.zoom
    self.camX=if halfX*2>=bw then bx+bw*0.5 else clamp(x,bx+halfX,bx+bw-halfX)
    self.camY=if halfY*2>=bh then by+bh*0.5 else clamp(y,by+halfY,by+bh-halfY)
end
local function toScreen(self: World,p: Vector): Vector
    return Vector.xy((p.x-self.camX)*self.zoom+self.size.x*0.5,(p.y-self.camY)*self.zoom+self.size.y*0.5)
end
local function toWorld(self: World,p: Vector): Vector
    return Vector.xy(self.camX+(p.x-self.size.x*0.5)/self.zoom,self.camY+(p.y-self.size.y*0.5)/self.zoom)
end
-- The first region is the whole sea, the answer when no named water covers
-- the centre of the view. Mirrors `regionAt` in src/world/atlas.ts.
local function regionName(self: World): string
    for i=2,#regions do
        local r=regions[i]
        if self.camX>=r.x and self.camY>=r.y and self.camX<=r.x+r.w and self.camY<=r.y+r.h then return r.name end
    end
    return regions[1].name
end
local function syncCamera(self: World)
    local ui=self.ui
    if ui==nil or not self.cameraReady then return end
    ui.viewLevel.value=self.level
    ui.cameraX.value=self.camX
    ui.cameraY.value=self.camY
    ui.cameraZoom.value=self.zoom
    -- shipX/shipY/shipHeading are the *player token*: the ship on the chart,
    -- the captain ashore. `viewLevel` tells the art which one to draw.
    local token=if self.level==1 then self.walkAt else self.shipAt
    ui.shipX.value=token.x
    ui.shipY.value=token.y
    ui.shipHeading.value=self.shipHeading
    ui.regionText.value=if self.level==0 then regionName(self)
        elseif self.level==2 then islands[clamp(self.watersIsland,1,#islands)].name:upper()..' WATERS'
        else islands[clamp(self.island,1,#islands)].name:upper()
end
local function zoomAt(self: World,factor: number,focus: Vector)
    -- The waters may be zoomed a little past their fit, so a slow zoom out
    -- still reaches the hand-over to the atlas.
    local low=if self.level==2 then fitZoom(self)*WATERS_EXIT*0.98 else fitZoom(self)
    local zoom=clamp(self.zoom*factor,low,maxZoom(self))
    local ox,oy=focus.x-self.size.x*0.5,focus.y-self.size.y*0.5
    self.camX+=ox*(1/self.zoom-1/zoom)
    self.camY+=oy*(1/self.zoom-1/zoom)
    self.zoom=zoom
    focusAt(self,self.camX,self.camY)
    syncCamera(self)
end
-- The chart opens on the player's own waters, not the whole sea: the longer
-- side of the screen spans OPENING_SPAN units around home, leaning 30% of
-- the way toward the middle of the sea so the lanes lead somewhere.
-- `initialWorldCamera` in src/world/navigation.ts is the same rule.
local OPENING_SPAN=46000
local OPENING_LEAN=0.3
local function initialCamera(self: World,focusIndex: number)
    self.zoom=clamp(math.max(self.size.x,self.size.y)/OPENING_SPAN,fitZoom(self),maxZoom(self))
    local isl=islands[clamp(focusIndex,1,#islands)]
    focusAt(self,isl.x*(1-OPENING_LEAN)+WORLD_W*0.5*OPENING_LEAN,isl.y*(1-OPENING_LEAN)+WORLD_H*0.5*OPENING_LEAN)
    self.cameraReady=true
    syncCamera(self)
end

-- The nearest of the eight headings for a movement vector.
local function headingOf(dx: number,dy: number): number
    local ax,ay=math.abs(dx),math.abs(dy)
    local sx = if dx>0 then 1 else -1
    local sy = if dy>0 then 1 else -1
    if ay<ax*0.4142 then return if sx>0 then 2 else 6 end
    if ax<ay*0.4142 then return if sy>0 then 4 else 0 end
    if sx>0 then return if sy>0 then 3 else 1 end
    return if sy>0 then 5 else 7
end
local function octilinear(from: Vector,to: Vector): { Leg }
    local legs: { Leg } = {}
    local function add(a: Vector,b: Vector)
        local dx,dy=b.x-a.x,b.y-a.y
        local length=math.sqrt(dx*dx+dy*dy)
        if length>0.0001 then legs[#legs+1]={ from=a, to=b, heading=headingOf(dx,dy), length=length } end
    end
    local dx,dy=to.x-from.x,to.y-from.y
    local ax,ay=math.abs(dx),math.abs(dy)
    if ax>0.0001 or ay>0.0001 then
        local sx=if dx>0 then 1 elseif dx<0 then -1 else 0
        local sy=if dy>0 then 1 elseif dy<0 then -1 else 0
        local diagonal=math.min(ax,ay)
        local corner=Vector.xy(from.x+sx*diagonal,from.y+sy*diagonal)
        add(from,corner)
        add(corner,to)
    end
    return legs
end
local function courseLengthOf(legs: { Leg }): number
    local total=0
    for _,leg in legs do total+=leg.length end
    return total
end
local function alongLegs(legs: { Leg },distance: number): (Vector,number)
    local remaining=distance
    for _,leg in legs do
        if remaining<=leg.length then
            local t=if leg.length>0 then remaining/leg.length else 1
            return leg.from+(leg.to-leg.from)*t,leg.heading
        end
        remaining-=leg.length
    end
    local last=legs[#legs]
    return last.to,last.heading
end
local function coursePoint(self: World,distance: number): (Vector,number)
    if #self.courseLegs==0 then return self.courseTo,self.shipHeading end
    return alongLegs(self.courseLegs,distance)
end
-- `legs` is a lane passage from `laneRoute`; without one the course is
-- octilinear across open water.
local function layCourse(self: World,to: Vector,islandIndex: number,legs: { Leg }?)
    self.courseFrom=self.shipAt
    self.courseTo=to
    self.courseLegs=legs or octilinear(self.shipAt,to)
    self.courseLength=courseLengthOf(self.courseLegs)
    self.courseAt=0
    self.courseActive=self.courseLength>0.5
    self.courseIsland=islandIndex
    self.destination=if islandIndex>0 then islandIndex else 0
    self.sailing=self.courseActive
    if #self.courseLegs>0 then self.shipHeading=self.courseLegs[1].heading end
end
local function clearCourse(self: World)
    self.courseLegs={}
    self.courseLength=0
    self.courseAt=0
    self.courseActive=false
    self.courseIsland=0
    self.sailing=false
    self.voyage={}
    self.stageAt=0
    self.holdUntil=0
end

local function islandCamera(self: World,index: number)
    self.zoom=math.min(fitZoom(self)*2.2,maxZoom(self))
    local isl=islands[clamp(index,1,#islands)]
    focusAt(self,isl.ax,isl.ay)
end
local function dockWorld(index: number): Vector
    local isl=islands[clamp(index,1,#islands)]
    return Vector.xy(isl.x+isl.w*0.16,isl.y+isl.w*0.22)
end
local function atDock(self: World,index: number): boolean
    local dock=dockWorld(index)
    local dx,dy=dock.x-self.shipAt.x,dock.y-self.shipAt.y
    return math.sqrt(dx*dx+dy*dy)<900
end
local function islandAt(point: Vector): number
    for i=1,#islands do
        local isl=islands[i]
        local nx,ny=(point.x-isl.x)/(isl.w*0.55),(point.y-isl.y)/(isl.w*0.4)
        if nx*nx+ny*ny<=1 then return i end
    end
    return 0
end
-- A shore no lane reaches: a gentle bow south of the straight line.
local function seaRoute(start: Vector,finish: Vector,t: number): Vector
    local dx,dy=finish.x-start.x,finish.y-start.y
    local bend=Vector.xy((start.x+finish.x)*0.5,math.max(start.y,finish.y)+math.max(70,math.sqrt(dx*dx+dy*dy)*0.12))
    return start*((1-t)*(1-t))+bend*(2*(1-t)*t)+finish*(t*t)
end

-- One lane in world units: uniform Catmull-Rom through its control points,
-- LANE_STEPS samples a span, as `laneCurve` in src/world/atlas.ts.
local LANE_STEPS=12
local laneCache: { [number]: { Vector } } = {}
local function laneCurve(index: number): { Vector }
    local cached=laneCache[index]
    if cached then return cached end
    local pts=lanes[index].pts
    local n=math.floor(#pts/2)
    local function at(i: number): Vector
        local k=math.clamp(i,1,n)
        return Vector.xy(pts[k*2-1],pts[k*2])
    end
    local out: { Vector }={ at(1) }
    for i=1,n-1 do
        local p0,p1,p2,p3=at(i-1),at(i),at(i+1),at(i+2)
        for k=1,LANE_STEPS do
            local t=k/LANE_STEPS
            local t2,t3=t*t,t*t*t
            out[#out+1]=(p1*2+(p2-p0)*t+(p0*2-p1*5+p2*4-p3)*t2+(p1*3-p0-p2*3+p3)*t3)*0.5
        end
    end
    laneCache[index]=out
    return out
end
local function legsThrough(points: { Vector }): { Leg }
    local legs: { Leg }={}
    for i=2,#points do
        local a,b=points[i-1],points[i]
        local dx,dy=b.x-a.x,b.y-a.y
        local length=math.sqrt(dx*dx+dy*dy)
        if length>0.0001 then legs[#legs+1]={ from=a, to=b, heading=headingOf(dx,dy), length=length } end
    end
    return legs
end
local RING_STEP=math.pi/18
-- The live clock runs LIVE_RATE / LANE_RATE = 20 times the lane clock, so a
-- unit of waters takes a twentieth of the time of a unit of lane.
local WATERS_PACE=10/200
local function watersBearing(index: number,point: Vector): number
    local isl=islands[index]
    return math.atan2((point.y-isl.y)/(isl.w*WATERS_Y),(point.x-isl.x)/(isl.w*WATERS_X))
end
-- The live path inside an island's waters between the dock and a gate, or two
-- gates: out to the harbour mouth, round the ring the shorter way, out to the
-- gate. `watersPath` in src/world/atlas.ts is the same path.
local function watersPath(index: number,from: Vector,to: Vector): { Vector }
    local isl=islands[index]
    local dock=dockWorld(index)
    local mouth=watersBearing(index,Vector.xy(isl.x+isl.w*0.16,isl.y+isl.w*0.5))
    local start=if from.x==dock.x and from.y==dock.y then mouth else watersBearing(index,from)
    local finish=if to.x==dock.x and to.y==dock.y then mouth else watersBearing(index,to)
    local turn=finish-start
    while turn>math.pi do turn-=math.pi*2 end
    while turn<=-math.pi do turn+=math.pi*2 end
    local steps=math.max(1,math.ceil(math.abs(turn)/RING_STEP))
    local path: { Vector }={ from }
    for k=0,steps do
        local bearing=start+turn*k/steps
        path[#path+1]=Vector.xy(isl.x+math.cos(bearing)*isl.w*RING_X,isl.y+math.sin(bearing)*isl.w*RING_Y)
    end
    path[#path+1]=to
    return path
end
-- The island whose waters hold a point, or 0 on the open sea. No two waters
-- touch, so there is at most one. `watersAt` in src/world/atlas.ts.
local function watersOf(point: Vector): number
    for i=1,#islands do
        local isl=islands[i]
        local nx,ny=(point.x-isl.x)/(isl.w*WATERS_X),(point.y-isl.y)/(isl.w*WATERS_Y)
        if nx*nx+ny*ny<=1 then return i end
    end
    return 0
end
-- A point just inside an island's waters edge, on the bearing of `toward`.
local function edgeToward(index: number,toward: Vector): Vector
    local isl=islands[index]
    local bearing=watersBearing(index,toward)
    return Vector.xy(isl.x+math.cos(bearing)*isl.w*WATERS_X*0.97,isl.y+math.sin(bearing)*isl.w*WATERS_Y*0.97)
end
-- A lane's gate at its `from` end, or at its `to` end.
local function laneEnd(index: number,atTo: boolean): Vector
    local pts=lanes[index].pts
    return if atTo then Vector.xy(pts[#pts-1],pts[#pts]) else Vector.xy(pts[1],pts[2])
end
-- The first lane of the passage from port `from` to port `to`, signed as in
-- `routes`, or 0 when no lane joins them.
local function firstLane(from: number,to: number): number
    local plan=routes[math.min(from,to)*100+math.max(from,to)]
    if plan==nil or #plan==0 then return 0 end
    return if from<to then plan[1] else -plan[#plan]
end
-- A lane's curve in the direction sailed: from its `to` end when negative.
local function laneSailed(signed: number): { Vector }
    local forward=laneCurve(math.abs(signed))
    if signed>0 then return forward end
    local back: { Vector }={}
    for i=#forward,1,-1 do back[#back+1]=forward[i] end
    return back
end
-- Lane minutes between the gates at the design's lane clock, for the card.
local function laneMinutes(index: number): number
    return math.max(1,math.floor(courseLengthOf(legsThrough(laneCurve(index)))/LANE_RATE/60+0.5))
end
-- What the player can do in an island's waters.
local function watersHint(index: number): string
    for _,lane in lanes do
        if lane.from==index or lane.to==index then return 'Tap the water to take the helm, or a gate to set out.' end
    end
    return 'Tap the water to take the helm. No lane calls here.'
end
-- The passage between two ports over the lanes, dock to dock, or nil when no
-- lane joins them: each port's waters, then each lane, as `seaRoute` in
-- src/world/atlas.ts. `routes` holds each pair once, from the lower index; the
-- passage the other way runs its lanes backwards.
local routeCache: { [number]: Route } = {}
local function laneRoute(from: number,to: number): Route?
    if from==to then return nil end
    local key=from*100+to
    local cached=routeCache[key]
    if cached then return cached end
    local plan=routes[math.min(from,to)*100+math.max(from,to)]
    if plan==nil then return nil end
    local legs: { Leg }={}
    local ends: { number }={}
    local total=0
    local function stage(points: { Vector },pace: number)
        for _,leg in legsThrough(points) do
            legs[#legs+1]=leg
            total+=leg.length*pace
            ends[#ends+1]=total
        end
    end
    local here=from
    local at=dockWorld(from)
    local count=#plan
    for step=1,count do
        local signed=if from<to then plan[step] else -plan[count+1-step]
        local lane=lanes[math.abs(signed)]
        local curve=laneSailed(signed)
        stage(watersPath(here,at,curve[1]),WATERS_PACE)
        stage(curve,1)
        here=if signed>0 then lane.to else lane.from
        at=curve[#curve]
    end
    stage(watersPath(to,at,dockWorld(to)),WATERS_PACE)
    local route: Route={ legs=legs, length=courseLengthOf(legs), ends=ends, total=total }
    routeCache[key]=route
    return route
end
-- Where a ship is `t` of the passage's time along it, and her heading.
local function routeAt(route: Route,t: number): (Vector,number)
    local target=clamp(t,0,1)*route.total
    local before=0
    for i,leg in route.legs do
        local after=route.ends[i]
        if target<=after or i==#route.legs then
            local share=if after>before then clamp((target-before)/(after-before),0,1) else 1
            return leg.from+(leg.to-leg.from)*share,leg.heading
        end
        before=after
    end
    return dockWorld(1),4
end
local function passageAt(from: number,to: number,t: number): (Vector,number)
    local route=laneRoute(from,to)
    if route then return routeAt(route,t) end
    local start,finish=dockWorld(from),dockWorld(to)
    local here=seaRoute(start,finish,t)
    local ahead=seaRoute(start,finish,math.min(1,t+0.02))
    return here,headingOf(ahead.x-here.x,ahead.y-here.y)
end
-- The port whose harbour the ship lies in, or 0 at sea.
local function portAt(self: World): number
    for i=1,#islands do
        if islands[i].settled and atDock(self,i) then return i end
    end
    return 0
end

-- A course inside one island's waters: the eight headings when that keeps
-- clear of the shore, otherwise round the sailing ring as `watersPath` does.
-- Out of a harbour always goes by its mouth, because the dock lies inside
-- the island's shape.
local function crossesIsland(index: number,legs: { Leg }): boolean
    local isl=islands[index]
    for _,leg in legs do
        local n=math.max(2,math.ceil(leg.length/150))
        for k=0,n do
            local p=leg.from+(leg.to-leg.from)*(k/n)
            local nx,ny=(p.x-isl.x)/(isl.w*0.55*1.12),(p.y-isl.y)/(isl.w*0.4*1.12)
            if nx*nx+ny*ny<1 then return true end
        end
    end
    return false
end
local function watersCourse(index: number,from: Vector,to: Vector): { Leg }
    local straight=octilinear(from,to)
    if not crossesIsland(index,straight) then return straight end
    return legsThrough(watersPath(index,from,to))
end
local function stageOf(kind: number,island: number,lane: number,legs: { Leg }): Stage
    return { kind=kind, island=island, lane=lane, legs=legs, length=courseLengthOf(legs) }
end
-- The stages of a voyage from where the ship lies to `to`'s harbour, or the
-- landing of a shore with none. Out through the waters she is in; by the
-- trade lanes when ports join them, crossing the waters of each port on the
-- way gate to gate; otherwise straight over open sea; and in through `to`'s
-- waters. `lane` is a first lane chosen at its gate in the waters view.
local function planVoyage(self: World,to: number,lane: number?): { Stage }
    local stages: { Stage }={}
    local here=watersOf(self.shipAt)
    local at=if here>0 and atDock(self,here) then dockWorld(here) else self.shipAt
    local finish=dockWorld(to)
    if here==to then
        stages[1]=stageOf(0,to,0,watersCourse(to,at,finish))
        return stages
    end
    local plan: { number }?=nil
    if lane and lane~=0 then
        plan={ lane }
    elseif here>0 and islands[here].settled and islands[to].settled then
        local stored=routes[math.min(here,to)*100+math.max(here,to)]
        if stored then
            plan={}
            for step=1,#stored do
                plan[step]=if here<to then stored[step] else -stored[#stored+1-step]
            end
        end
    end
    if plan then
        local port=here
        for _,signed in plan do
            local curve=laneSailed(signed)
            stages[#stages+1]=stageOf(0,port,0,legsThrough(watersPath(port,at,curve[1])))
            stages[#stages+1]=stageOf(1,0,signed,legsThrough(curve))
            local l=lanes[math.abs(signed)]
            port=if signed>0 then l.to else l.from
            at=curve[#curve]
        end
        stages[#stages+1]=stageOf(0,to,0,legsThrough(watersPath(to,at,finish)))
        return stages
    end
    local start=at
    if here>0 then
        local exit=edgeToward(here,finish)
        stages[#stages+1]=stageOf(0,here,0,watersCourse(here,at,exit))
        start=exit
    end
    local entry=edgeToward(to,start)
    stages[#stages+1]=stageOf(2,0,0,octilinear(start,entry))
    stages[#stages+1]=stageOf(0,to,0,legsThrough(watersPath(to,entry,finish)))
    return stages
end
-- On a lane or open sea mid-voyage: nothing but arriving ends that.
local function onPassage(self: World): boolean
    local stage=self.voyage[self.stageAt]
    return stage~=nil and stage.kind~=0
end
local function islandArtFor(self: World,index: number): Artboard<{}>?
    local kind=islands[index].art
    if kind==1 then return self.crownArt elseif kind==2 then return self.greenArt elseif kind==3 then return self.islandArt elseif kind==4 then return self.greenArt else return nil end
end

-- Local-map coastline, mirroring `coastRadiusAt` in src/world/atlas.ts.
local function coastRadius(index: number,angle: number): number
    local samples=coasts[clamp(index,1,#coasts)]
    local n=#samples
    if n==0 then return 0 end
    local turns=((angle/(math.pi*2))%1+1)%1
    local exact=turns*n
    local lower=math.floor(exact)%n
    local upper=(lower+1)%n
    local t=exact-math.floor(exact)
    local multiplier=samples[lower+1]*(1-t)+samples[upper+1]*t
    local rx,ry=MAP_W*0.42,MAP_H*0.42
    local cos,sin=math.cos(angle),math.sin(angle)
    local elliptical=(rx*ry)/math.sqrt((ry*cos)^2+(rx*sin)^2)
    return elliptical*multiplier
end
local function shorePath(index: number,scale: number): Path
    local p=Path.new()
    local cx,cy=MAP_W*0.5,MAP_H*0.5
    local steps=96
    for i=0,steps do
        local angle=i/steps*math.pi*2
        local radius=coastRadius(index,angle)*scale
        local x,y=cx+math.cos(angle)*radius,cy+math.sin(angle)*radius
        if i==0 then p:moveTo(Vector.xy(x,y)) else p:lineTo(Vector.xy(x,y)) end
    end
    p:close()
    return p
end
local function buildShore(self: World,index: number)
    if self.shoreIsland==index and self.shoreLand~=nil then return end
    self.shoreIsland=index
    self.shoreShoal=shorePath(index,1.07)
    self.shoreSand=shorePath(index,1.0)
    self.shoreLand=shorePath(index,0.93)
end

-- The harbour each map draws at its anchorage: a round basin of radius `r`
-- and a channel to the sea at (mx, my) that is `w` wide at the basin and
-- HARBOUR_FLARE times wider at the mouth. Map units. Printed by
-- tools/islandmap/map.mjs, which drew the art from the same numbers.
local HARBOUR_FLARE=2.4
local harbours: { { x: number, y: number, r: number, mx: number, my: number, w: number } } = {
    { x=9200, y=8100, r=660, mx=10118, my=10089, w=363 },
    { x=8900, y=7800, r=660, mx=10011, my=10640, w=363 },
    { x=8800, y=8400, r=454, mx=9484, my=10880, w=250 },
    { x=9800, y=7400, r=370, mx=12164, my=9896, w=180 },
    { x=8600, y=8500, r=503, mx=9112, my=11061, w=277 },
    { x=8400, y=7600, r=581, mx=9059, my=11057, w=320 },
}

-- Push a point out of the harbour water onto its shore.
local function offHarbour(index: number,point: Vector): Vector
    local h=harbours[index]
    if h==nil then return point end
    local margin=160
    local dx,dy=point.x-h.x,point.y-h.y
    local d=math.sqrt(dx*dx+dy*dy)
    if d<h.r+margin then
        if d<1 then
            local isl=islands[index]
            return Vector.xy(isl.lx,isl.ly)
        end
        return Vector.xy(h.x+dx/d*(h.r+margin),h.y+dy/d*(h.r+margin))
    end
    local cx,cy=h.mx-h.x,h.my-h.y
    local len2=cx*cx+cy*cy
    local t=clamp((dx*cx+dy*cy)/len2,0,1)
    local px,py=h.x+cx*t,h.y+cy*t
    local ox,oy=point.x-px,point.y-py
    local off=math.sqrt(ox*ox+oy*oy)
    local half=h.w*(1+(HARBOUR_FLARE-1)*t)+margin
    if off>=half then return point end
    if off<1 then ox,oy,off=-cy,cx,math.sqrt(len2) end
    return Vector.xy(px+ox/off*half,py+oy/off*half)
end

-- A walk target is always on dry land: a tap in the surf is pulled back to the
-- beach, and a tap in the harbour to its shore, so the captain never strolls
-- out to sea.
local function landPoint(index: number,point: Vector): Vector
    local cx,cy=MAP_W*0.5,MAP_H*0.5
    local function onShore(p: Vector): Vector
        local dx,dy=p.x-cx,p.y-cy
        local distance=math.sqrt(dx*dx+dy*dy)
        if distance<0.001 then return Vector.xy(cx,cy) end
        local radius=coastRadius(index,math.atan2(dy,dx))*0.9
        if distance<=radius then return p end
        return Vector.xy(cx+dx/distance*radius,cy+dy/distance*radius)
    end
    return onShore(offHarbour(index,onShore(point)))
end

local function openIsland(self: World,index: number)
    if not self.cameraReady then initialCamera(self,index) end
    local isl=islands[clamp(index,1,#islands)]
    -- Park the camera of the level the shore opens from: Return to sea goes
    -- back to it, the waters or the atlas.
    if self.level==2 then
        self.watersX,self.watersY,self.watersZoom=self.camX,self.camY,self.zoom
    else
        self.savedX,self.savedY,self.savedZoom=self.camX,self.camY,self.zoom
    end
    self.returnLevel=if self.level==2 then 2 else 0
    self.glide=nil
    self.gateLane=0
    self.level=1
    self.island=index
    self.selected=index
    self.mode=0
    self.lastTapTime=-1
    self.siteName=''
    self.chartShip=dockWorld(index)
    self.shipAt=Vector.xy(isl.ax,isl.ay)
    self.anchorHeading=self.shipHeading
    self.shipHeading=4
    self.walkAt=Vector.xy(isl.lx,isl.ly)
    self.walkTarget=nil
    self.walking=false
    self.panel=2
    clearCourse(self)
    buildShore(self,index)
    islandCamera(self,index)
    focusAt(self,isl.lx,isl.ly)
    syncCamera(self)
    if self.ui then
        self.ui.logText.value=if isl.settled
            then 'Landfall at '..isl.name..'. Ashore, tap the ground to walk. Return to sea when you are done.'
            else 'An uncharted shore. Ashore, tap the ground to walk. Return to sea when you are done.'
    end
end
local function closeIsland(self: World)
    if self.level~=1 then return end
    local index=self.island
    self.level=self.returnLevel
    self.island=0
    self.lastTapTime=-1
    self.siteName=''
    self.panel=0
    self.walkTarget=nil
    self.walking=false
    if self.level==2 then
        self.zoom=self.watersZoom
        self.camX,self.camY=self.watersX,self.watersY
    else
        self.zoom=self.savedZoom
        self.camX,self.camY=self.savedX,self.savedY
    end
    self.shipAt=self.chartShip
    self.shipHeading=self.anchorHeading
    clearCourse(self)
    focusAt(self,self.camX,self.camY)
    syncCamera(self)
    if self.ui then
        self.ui.logText.value=if self.level==2
            then 'Back aboard off '..islands[clamp(index,1,#islands)].name..'. '..watersHint(clamp(index,1,#islands))
            else 'Back on the open sea. Tap anywhere to lay a course, or a shore to make for it.'
    end
end

-- The atlas and the waters share world units, so moving between them is a
-- glide of one camera: `glideFrom` starts it from where the camera was, to
-- where it is now, and `advance` eases it in.
local function glideFrom(self: World,x: number,y: number,zoom: number)
    self.glide={ x0=x, y0=y, z0=zoom, x1=self.camX, y1=self.camY, z1=self.zoom, t=0 }
    self.camX,self.camY,self.zoom=x,y,zoom
end
local function endGlide(self: World)
    local glide=self.glide
    if glide==nil then return end
    self.camX,self.camY,self.zoom=glide.x1,glide.y1,glide.z1
    self.glide=nil
end
-- Preview traffic in an island's waters, from the scene's preview ships: one
-- bound out of the harbour for the gate of her passage, or in from it.
local function buildTraffic(self: World,index: number)
    self.traffic={}
    local ui=self.ui
    if ui==nil or ui.serverState.value>0 then return end
    local ships=ui.ships
    for i=1,ships.length do
        local item=ships[i]
        local from,to=math.floor(itemNumber(item,'from')),math.floor(itemNumber(item,'to'))
        if to>=1 and to<=#islands and to~=from and (from==index or to==index) then
            local signed=firstLane(index,if from==index then to else from)
            if signed~=0 then
                local gate=laneEnd(math.abs(signed),signed<0)
                local path=if from==index then watersPath(index,dockWorld(index),gate) else watersPath(index,gate,dockWorld(index))
                local legs=legsThrough(path)
                local length=courseLengthOf(legs)
                self.traffic[#self.traffic+1]={
                    legs=legs, length=length, offset=(itemNumber(item,'id')*0.618)%1*length,
                    color=itemColor(item,'color'), stranger=itemNumber(item,'kind')>=2,
                }
            end
        end
    end
end
-- Into one island's waters from the atlas. `keep` holds the camera where a
-- zoom gesture left it; otherwise the waters open whole, gliding in when
-- `glide` is set.
local function enterWaters(self: World,index: number,keep: boolean,glide: boolean)
    if self.level==1 then return end
    local x,y,zoom=self.camX,self.camY,self.zoom
    if self.level==0 then self.savedX,self.savedY,self.savedZoom=x,y,zoom end
    self.level=2
    self.watersIsland=index
    self.lastTapTime=-1
    self.gateLane=0
    self.glide=nil
    if keep then
        self.zoom=clamp(zoom,fitZoom(self),maxZoom(self))
        focusAt(self,x,y)
    else
        self.zoom=fitZoom(self)
        focusAt(self,islands[index].x,islands[index].y)
        if glide then glideFrom(self,x,y,zoom) end
    end
    buildTraffic(self,index)
    syncCamera(self)
end
-- Back to the atlas: at the camera parked when the waters opened, gliding
-- out when `glide` is set, or where a zoom gesture left it with `keep`.
local function leaveWaters(self: World,keep: boolean,glide: boolean)
    if self.level~=2 then return end
    local x,y,zoom=self.camX,self.camY,self.zoom
    self.level=0
    self.lastTapTime=-1
    self.gateLane=0
    self.traffic={}
    self.glide=nil
    if keep then
        self.zoom=clamp(zoom,fitZoom(self),maxZoom(self))
        focusAt(self,x,y)
    else
        self.zoom=clamp(self.savedZoom,fitZoom(self),maxZoom(self))
        focusAt(self,self.savedX,self.savedY)
        if glide then glideFrom(self,x,y,zoom) end
    end
    syncCamera(self)
end
-- A lane or open-sea stage is sailed on the atlas: the player's own framing
-- when the whole stage is in it, otherwise the stage's middle.
local function chartForStage(self: World,stage: Stage)
    if self.level~=2 then return end
    local x,y,zoom=self.camX,self.camY,self.zoom
    leaveWaters(self,false,false)
    local x0: number,y0: number,x1: number,y1: number=math.huge,math.huge,-math.huge,-math.huge
    for _,leg in stage.legs do
        x0=math.min(x0,leg.from.x,leg.to.x)
        y0=math.min(y0,leg.from.y,leg.to.y)
        x1=math.max(x1,leg.from.x,leg.to.x)
        y1=math.max(y1,leg.from.y,leg.to.y)
    end
    local halfX,halfY=self.size.x*0.5/self.zoom,self.size.y*0.5/self.zoom
    if x0<self.camX-halfX or x1>self.camX+halfX or y0<self.camY-halfY or y1>self.camY+halfY then
        focusAt(self,(x0+x1)*0.5,(y0+y1)*0.5)
    end
    glideFrom(self,x,y,zoom)
    syncCamera(self)
end
local function gateName(self: World): string
    local stage=self.voyage[self.stageAt-1]
    return if stage and stage.lane~=0 then lanes[math.abs(stage.lane)].name else 'the lane'
end
-- Starts stage `k` of the voyage. Waters are sailed in the waters view and
-- the rest on the atlas. A stage that begins at a gate off a lane holds
-- there first; then the standing order applies: make port at the last
-- island, pass through anywhere else (decision 13).
local function beginStage(self: World,k: number)
    local stage=self.voyage[k]
    if stage==nil then return end
    self.stageAt=k
    if stage.kind==0 then
        if self.level==2 and self.watersIsland~=stage.island then leaveWaters(self,true,false) end
        if self.level~=2 then enterWaters(self,stage.island,false,true) end
    else
        chartForStage(self,stage)
    end
    self.courseLegs=stage.legs
    self.courseLength=stage.length
    self.courseAt=0
    if #stage.legs>0 then
        self.courseFrom=stage.legs[1].from
        self.courseTo=stage.legs[#stage.legs].to
        self.shipHeading=stage.legs[1].heading
    end
    self.sailing=true
    local previous=self.voyage[k-1]
    if stage.kind==0 and previous and previous.kind==1 then
        self.courseActive=false
        self.shipAt=self.courseFrom
        self.holdUntil=self.elapsed+HOLD_SECONDS/math.max(1,self.speed)
        local isl=islands[stage.island]
        if self.ui then
            self.ui.logText.value=if k==#self.voyage
                then 'Holding at the '..gateName(self)..' gate off '..isl.name..'. Making port shortly: tap the water to take the helm.'
                else 'Holding at the '..gateName(self)..' gate off '..isl.name..'. Passing through shortly: tap the water to take the helm.'
        end
    else
        self.holdUntil=0
        self.courseActive=self.courseLength>0.5
    end
end
-- The last stage is done: the ship lies in harbour, or off a shore's landing.
local function finishVoyage(self: World)
    local arrived=self.courseIsland
    clearCourse(self)
    if arrived>0 then
        local isl=islands[arrived]
        self.selected=arrived
        self.mode=0
        self.panel=1
        if self.ui then
            self.ui.logText.value=if isl.settled
                then 'Made port at '..isl.name..'. Go ashore when you are ready.'
                else 'At the landing off '..isl.name..'. Go ashore when you are ready.'
        end
    end
end

-- Watches by the lanes from the port the ship lies in, at the chart's pace.
local function passageFact(self: World,index: number): string
    local here=portAt(self)
    if here==index then return 'Passage     In harbour' end
    local route=if here>0 then laneRoute(here,index) else nil
    if route==nil then return 'Passage     Open water' end
    local watches=math.max(1,math.ceil(route.length/(TRAVEL_BASE*8)))
    return 'Passage     '..tostring(watches)..(if watches==1 then ' watch' else ' watches')
end
local function refresh(self: World)
    local ui=self.ui
    if ui==nil then return end
    ui.selectedIsland.value=self.selected
    ui.viewMode.value=self.mode
    ui.playText.value=if self.playing then 'Pause' else 'Resume'
    ui.speedText.value=tostring(self.speed)..'×'
    ui.chartColor.value=if self.mode==0 then Color.rgb(217,228,207) else Color.rgba(242,237,218,0)
    ui.crewColor.value=if self.mode==1 then Color.rgb(217,228,207) else Color.rgba(242,237,218,0)
    ui.journalColor.value=if self.mode==2 then Color.rgb(217,228,207) else Color.rgba(242,237,218,0)
    -- The card is a menu. It is up while browsing, and gone the moment the
    -- player is underway on the sea or walking the shore.
    -- Connected, the journal is the host's native check-in, so the card stays down.
    local hostJournal=self.mode==2 and ui.serverState.value>0
    ui.panelDisplay.value=if (self.mode~=0 or self.panel>0) and not hostJournal then 0 else 1
    syncCamera(self)
    if ui.serverState.value>0 then return end
    local watches={'MORNING','MIDDAY','AFTERNOON','EVENING','NIGHT','DAWN'}
    ui.clockText.value=string.format('DAY %02d · %s',math.floor(self.ticks/6)+1,watches[self.ticks%6+1])
    if self.mode==1 then
        ui.category.value='YOUR COMPANY'
        ui.selectedName.value='The Wayfarer'
        ui.factionText.value='Captain Mara Vane'
        ui.description.value='A small ship. A loyal company. A whole sea of possibilities.'
        ui.factOne.value='Company    58 aboard'
        ui.factTwo.value='Condition   Ready for sea'
        ui.factThree.value='Watch      '..(if self.speed>1 then tostring(self.speed)..'× speed' else 'Making good time')
        ui.actionText.value='Return to chart'
        ui.sourceText.value='Visual preview · example company'
        ui.secondaryDisplay.value=1
    elseif self.mode==2 then
        ui.category.value='THE CAPTAIN’S JOURNAL'
        ui.selectedName.value='A new horizon'
        ui.factionText.value='Sunward Isles · day '..tostring(math.floor(self.ticks/6)+1)
        ui.description.value='The world keeps its own counsel. Make port, meet its captains, and find your place.'
        ui.factOne.value='Last report   Quiet seas'
        ui.factTwo.value='Orders        No standing orders'
        ui.factThree.value='Watches      '..tostring(self.ticks%6+1)..' of 6'
        ui.actionText.value='Return to chart'
        ui.sourceText.value='Visual preview · logbook'
        ui.secondaryDisplay.value=1
    else
        local n=clamp(self.selected,1,#islands)
        local isl=islands[n]
        local anchorage='none charted'
        local mapped=0
        for _,mark in landmarks do
            if mark.island==n then
                mapped+=1
                if mark.kind=='anchorage' then anchorage=mark.name end
            end
        end
        ui.selectedName.value=isl.name
        ui.factionText.value=if n==1 then 'World Government' elseif n==3 then 'Free Tide Compact' elseif n==4 then 'World Government' elseif isl.settled then 'Independent port' else 'No flag'
        ui.description.value=descriptions[n]
        local here=clamp(self.watersIsland,1,#islands)
        if self.level==2 and self.gateLane~=0 then
            -- A gate: the lane out of these waters, to the port at its far end.
            local index=math.abs(self.gateLane)
            ui.category.value=string.upper(lanes[index].name)
            ui.factionText.value='A trade lane · safe passage'
            ui.description.value='Between the gates nobody can be caught. The waters at either end are another matter.'
            ui.factOne.value='Lane        '..tostring(laneMinutes(index))..' min at 1×'
            ui.factTwo.value='Arrives     the gate off '..isl.name
            ui.factThree.value='Then        Make port'
            ui.actionText.value=if self.sailing then 'Under sail…' else 'Set out'
            ui.secondaryText.value='Open the chart'
            ui.secondaryDisplay.value=0
            ui.sourceText.value='Island waters · the live clock'
        elseif self.level==2 and n==here then
            -- The island these waters belong to.
            local docked=atDock(self,n) and not self.sailing
            local gates=0
            for _,lane in lanes do
                if lane.from==n then gates+=1 end
                if lane.to==n then gates+=1 end
            end
            local moored=0
            for i=1,ui.ships.length do
                local item=ui.ships[i]
                local to=math.floor(itemNumber(item,'to'))
                if math.floor(itemNumber(item,'from'))==n and (to<1 or to>#islands or to==n) then moored+=1 end
            end
            ui.category.value=if docked then (if isl.settled then 'YOUR PORT' else 'AT THE LANDING') else 'IN THESE WATERS'
            ui.factOne.value=if self.courseActive then 'Underway    '..headingNames[self.shipHeading+1]
                elseif gates==0 then 'Gates       No lane calls here'
                else 'Gates       '..tostring(gates)..(if gates==1 then ' lane' else ' lanes')
            ui.factTwo.value='Ships       '..tostring(#self.traffic)..' under sail · '..tostring(moored)..' moored'
            ui.factThree.value='Landmarks   '..tostring(mapped)..' charted'
            ui.actionText.value=if docked then 'Go ashore'
                elseif self.courseActive then 'Under sail…'
                elseif isl.settled then 'Make port'
                else 'Make the landing'
            ui.secondaryText.value='Open the chart'
            ui.secondaryDisplay.value=0
            ui.sourceText.value='Island waters · the live clock'
        elseif self.level==1 then
            -- Landfall: what the captain can see from the beach, not what the
            -- chart guessed on the way over.
            ui.category.value='ASHORE · LANDFALL'
            ui.factOne.value='Anchorage   '..anchorage
            ui.factTwo.value='Landmarks   '..tostring(mapped)..' mapped'
            ui.factThree.value=if self.siteName~='' then 'Nearest     '..string.sub(self.siteName,1,20) elseif isl.settled then 'Shore       Surveyed landing' else 'Landing     No harbour'
            ui.actionText.value='Return to sea'
            ui.secondaryText.value='Survey the shore'
            ui.secondaryDisplay.value=if isl.settled then 0 else 1
            ui.sourceText.value='Ashore · seen from the landing'
        else
            local atHome=atDock(self,n) and not self.courseActive
            local category='THE CHART'
            if self.panel==1 then
                if atHome then category='YOUR PORT'
                elseif isl.settled then category='A CHARTED PORT'
                else category='AN UNCLAIMED SHORE' end
            end
            ui.category.value=category
            local firstFact='Anchorage   '..anchorage
            if not isl.settled then firstFact='Landing     No harbour'
            elseif self.courseActive then firstFact='Underway    '..headingNames[self.shipHeading+1] end
            ui.factOne.value=firstFact
            ui.factTwo.value=if self.courseActive then 'Remaining   '..tostring(math.ceil(self.courseLength-self.courseAt))..' leagues' elseif not isl.settled then 'Passage     Not charted' else passageFact(self,n)
            ui.factThree.value='Landmarks   '..tostring(mapped)..' charted'
            ui.actionText.value=if atHome then 'Go ashore' elseif self.courseActive then 'Under sail…' else 'Travel to'
            -- Offline, the shore whose waters hold the ship opens them.
            local enter=self.level==0 and watersOf(self.shipAt)==n and not self.sailing
            ui.secondaryText.value=if enter then 'Enter the waters' else 'Return to chart'
            ui.secondaryDisplay.value=if enter then 0 else 1
            ui.sourceText.value='Chart · estimates until you land'
        end
    end
end

function init(self: World,context: Context): boolean
    self.ui=context:viewModel() :: Data.WorldUi?
    if self.ui==nil then return true end
    self.islandArt=self.volcano:instance()
    self.shipArt=self.ship:instance()
    if self.green then self.greenArt=self.green:instance() end
    if self.crown then self.crownArt=self.crown:instance() end
    if self.walker then self.walkerArt=self.walker:instance() end
    if self.islandArt then self.islandArt:advance(0) end
    if self.greenArt then self.greenArt:advance(0) end
    if self.crownArt then self.crownArt:advance(0) end
    if self.walkerArt then self.walkerArt:advance(0) end
    local font=context:font('Nunito')
    if font then
        for _,isl in islands do
            local t=Text.new()
            t:append(isl.name,{font=font,size=17,paint=Paint.with({color=Color.rgb(242,245,218)})})
            self.labels[#self.labels+1]=t
        end
        for n=1,40 do
            local t=Text.new()
            t:append('+'..tostring(n),{font=font,size=13,paint=Paint.with({color=Color.rgb(242,245,218)})})
            self.counts[n]=t
        end
        local lanePaint=Paint.with({color=Color.rgba(247,229,178,200)})
        local gatePaint=Paint.with({color=Color.rgb(247,229,178)})
        for index,lane in lanes do
            local t=Text.new()
            t:append(lane.name,{font=font,size=12,letterSpacing=0.6,paint=lanePaint})
            self.laneLabels[index]=t
            -- At each gate: the lane, and the port it goes to.
            for atTo=0,1 do
                local far=if atTo==1 then lane.from else lane.to
                local g=Text.new()
                g:append(lane.name..'  ·  to '..islands[far].name,{font=font,size=14,letterSpacing=0.3,paint=gatePaint})
                self.gateLabels[index*2-1+atTo]=g
            end
        end
    end
    local serif=context:font('BreeSerif') or font
    if serif then
        local waterPaint=Paint.with({color=Color.rgba(214,242,233,150)})
        for index,region in regions do
            local t=Text.new()
            t:append(region.name,{font=serif,size=15,letterSpacing=4,paint=waterPaint})
            self.waterLabels[index]=t
        end
    end
    self.shipAt=dockWorld(1)
    self.chartShip=dockWorld(1)
    refresh(self)
    return true
end
function resize(self: World,size: Vector)
    self.size=size
    if not self.cameraReady then
        initialCamera(self,self.selected)
        self.shipAt=dockWorld(1)
        self.chartShip=dockWorld(1)
        return
    end
    self.zoom=clamp(self.zoom,fitZoom(self),maxZoom(self))
    focusAt(self,self.camX,self.camY)
end
local function watch(self: World)
    local ui=self.ui
    if ui and ui.serverState.value>0 then
        if ui.serverState.value==1 and ui.networkRequest.value==0 then ui.networkRequest.value=1 end
        return
    end
    self.ticks+=1
    refresh(self)
end
-- Previewing a shore is a reading act, not a voyage: the tap opens the island
-- card and stops there. "Travel to" starts the passage; the sea speaks for
-- itself. In the connected client the server owns every passage, so the card
-- only previews there too.
--
-- Offline, a passage is a voyage of stages (`planVoyage`): out through the
-- waters the ship lies in, live; along the lanes on the atlas; a hold at the
-- far gate; and in to the harbour, live. `lane` sets out by a gate's lane.
local function sailTo(self: World,index: number,lane: number?)
    local ui=self.ui
    local isl=islands[clamp(index,1,#islands)]
    if atDock(self,index) and not self.sailing then
        clearCourse(self)
        openIsland(self,index)
        return
    end
    self.panel=0
    self.gateLane=0
    clearCourse(self)
    self.voyage=planVoyage(self,index,lane)
    self.courseIsland=index
    self.destination=index
    local byLanes=false
    for _,stage in self.voyage do
        if stage.kind==1 then byLanes=true end
    end
    local finish=dockWorld(index)
    local bearing=headingNames[headingOf(finish.x-self.shipAt.x,finish.y-self.shipAt.y)+1]
    local inside=watersOf(self.shipAt)==index
    beginStage(self,1)
    if ui then
        ui.logText.value=if byLanes
            then 'Course laid for '..isl.name..' by the trade lanes.'
            elseif inside then 'Standing in for '..isl.name..'.'
            else 'Course laid '..bearing..' for '..isl.name..'.'
    end
    refresh(self)
end

local function tapChart(self: World,point: Vector)
    local ui=self.ui
    local tapped=islandAt(point)
    if tapped~=0 then
        self.selected=tapped
        self.mode=0
        self.panel=1
        local isl=islands[tapped]
        if ui then
            if self.courseActive then
                local bound=if self.courseIsland>0 then islands[self.courseIsland].name else 'your heading'
                ui.logText.value=isl.name..' charted. Still under way for '..bound..'.'
            elseif atDock(self,tapped) then
                ui.logText.value=isl.name..' is under your lee. Go ashore when you are ready.'
            elseif ui.serverState.value>0 and not isl.settled then
                ui.logText.value=isl.name..' has no harbour. Read the card, then choose another shore.'
            else
                ui.logText.value='Charting '..isl.name..'. Read the card, then Travel to when you are ready.'
            end
        end
        refresh(self)
        return
    end
    -- On a lane nothing interrupts the passage but arriving (the three map
    -- states' first rule).
    if onPassage(self) then
        if ui then ui.logText.value='On passage. Nothing interrupts a lane but arriving: take the helm in the waters ahead.' end
        return
    end
    -- Open water steers at once, and the menu gets out of the way.
    self.panel=0
    clearCourse(self)
    layCourse(self,point,0)
    if ui then
        if self.courseActive then
            ui.logText.value='Course laid '..headingNames[self.shipHeading+1]..' across open water.'
        else
            ui.logText.value='Already there. Tap elsewhere to steer.'
        end
    end
    -- A local course must not republish the selection: in the connected
    -- client the card belongs to the party's real port until a shore tap.
    if ui==nil or ui.serverState.value==0 then refresh(self) end
end
-- An island-map tap walks the captain there, and the menu gets out of the way.
local function tapShore(self: World,point: Vector)
    local index=clamp(self.island,1,#islands)
    self.panel=0
    local best: Landmark?=nil
    local bestDistance=math.huge
    for _,mark in landmarks do
        if mark.island==index then
            local distance=math.sqrt((mark.x-point.x)^2+(mark.y-point.y)^2)
            if distance<=math.max(mark.r*1.4,420) and distance<bestDistance then best=mark; bestDistance=distance end
        end
    end
    local target=landPoint(index,point)
    if best then
        self.siteName=best.name
        target=landPoint(index,Vector.xy(best.x,best.y))
        if self.ui then self.ui.logText.value=best.name..' · '..best.kind..'. Walking over.' end
    else
        self.siteName=''
        if self.ui then self.ui.logText.value='Walking the shore. Tap a landmark to read it, or Return to sea when you are done.' end
    end
    self.walkTarget=target
    self.walking=true
    refresh(self)
end
-- A gate under the finger in the waters view: the signed lane that leaves
-- these waters by it, or 0.
local function gateAt(self: World,screen: Vector): number
    local index=self.watersIsland
    local best,bestDistance=0,30
    for li,lane in lanes do
        for atTo=0,1 do
            if (if atTo==1 then lane.to else lane.from)==index then
                local at=toScreen(self,laneEnd(li,atTo==1))
                local distance=math.sqrt((at.x-screen.x)^2+(at.y-screen.y)^2)
                if distance<bestDistance then
                    best=if atTo==1 then -li else li
                    bestDistance=distance
                end
            end
        end
    end
    return best
end
-- In the waters: a gate shows its lane, a shore its card, and open water
-- takes the helm, live. The waters edge is as far as a tap steers: the way
-- on is a gate.
local function tapWaters(self: World,screen: Vector)
    local ui=self.ui
    local index=clamp(self.watersIsland,1,#islands)
    local point=toWorld(self,screen)
    local gate=gateAt(self,screen)
    if gate~=0 then
        local lane=lanes[math.abs(gate)]
        local far=if gate>0 then lane.to else lane.from
        self.gateLane=gate
        self.selected=far
        self.mode=0
        self.panel=1
        if ui then ui.logText.value=lane.name..' leaves by this gate for '..islands[far].name..'. Set out when you are ready.' end
        refresh(self)
        return
    end
    local tapped=islandAt(point)
    if tapped~=0 then
        self.gateLane=0
        self.selected=tapped
        self.mode=0
        self.panel=1
        if ui then
            ui.logText.value=if tapped~=index then 'Charting '..islands[tapped].name..'. Read the card, then Travel to when you are ready.'
                elseif atDock(self,index) and not self.sailing then islands[index].name..' is under your lee. Go ashore when you are ready.'
                else islands[index].name..'. Make port when you are ready.'
        end
        refresh(self)
        return
    end
    local target=if watersOf(point)==index then point else edgeToward(index,point)
    local helm=#self.voyage>0
    self.panel=0
    self.gateLane=0
    clearCourse(self)
    local bearing=headingNames[headingOf(target.x-self.shipAt.x,target.y-self.shipAt.y)+1]
    layCourse(self,target,0,watersCourse(index,self.shipAt,target))
    if ui then
        ui.logText.value=if not self.courseActive then 'Already there. Tap elsewhere to steer.'
            elseif helm then 'You have the helm. Standing '..bearing..' in '..islands[index].name..' waters.'
            else 'Standing '..bearing..' in '..islands[index].name..' waters.'
    end
    refresh(self)
end
local function act(self: World,action: number)
    local ui=self.ui
    if action==1 then
        if self.mode~=0 then
            self.mode=0
        elseif self.level==1 then
            -- Ashore, the primary action always returns to the sea, whether or
            -- not a server is connected. This is the way back the player could
            -- not find before.
            closeIsland(self)
        elseif ui and ui.serverState.value>0 then
            -- Connected: the server validates the order. Go ashore at your own
            -- port; travel anywhere else.
            local n=clamp(self.selected,1,#islands)
            local isl=islands[n]
            if atDock(self,n) and not self.sailing then
                openIsland(self,n)
            elseif not isl.settled then
                ui.logText.value='No harbour at '..isl.name..'. Chart a port to make landfall.'
            elseif not self.sailing and ui.networkRequest.value==0 then
                self.panel=0
                ui.networkRequest.value=100+n
            end
        elseif self.level==2 and self.gateLane~=0 then
            sailTo(self,self.selected,self.gateLane)
        else
            sailTo(self,self.selected)
        end
    elseif action==2 then self.playing=not self.playing
    elseif action==3 then watch(self)
    elseif action==4 then self.speed=if self.speed==1 then 2 elseif self.speed==2 then 5 else 1
    elseif action==5 then
        if self.level==1 then
            -- Ashore, the second option reads the shore. Connected, that is a
            -- server survey order.
            local isl=islands[clamp(self.island,1,#islands)]
            if isl.settled and ui and ui.serverState.value==1 and ui.networkRequest.value==0 then
                ui.networkRequest.value=100+self.island
            elseif ui then
                ui.logText.value='Surveyed '..isl.name..'. '..tostring(#landmarks)..' landmarks on the chart; the shore is open to walk.'
            end
        elseif ui and ui.serverState.value==0 then
            -- Offline the second option moves between the atlas and the
            -- waters the ship is in.
            if self.level==2 then
                leaveWaters(self,false,true)
                self.panel=0
                ui.logText.value='The chart of the whole sea. Zoom in on your ship\'s waters to take the helm again.'
            else
                local index=watersOf(self.shipAt)
                if index>0 and not self.sailing then
                    enterWaters(self,index,false,true)
                    self.selected=index
                    ui.logText.value='In '..islands[index].name..' waters. '..watersHint(index)
                end
            end
        elseif ui and ui.serverState.value==1 and ui.networkRequest.value==0 then
            ui.networkRequest.value=200+self.selected
        end
    elseif action==10 then
        if self.level==1 then closeIsland(self) else self.mode=0 end
    elseif action>=11 and action<=12 then self.mode=action-10
    elseif action==13 then
        -- The host's check-in names a port: bring it into view with its card,
        -- left of the card so the card does not cover it.
        if self.level==1 then closeIsland(self) end
        if self.level==2 then leaveWaters(self,false,false) end
        local isl=islands[clamp(self.selected,1,#islands)]
        self.mode=0
        self.panel=1
        focusAt(self,isl.x+150/self.zoom,isl.y)
        syncCamera(self)
    elseif action==14 then
        -- The host closed its check-in: back to the chart, wherever the captain stands.
        self.mode=0
    end
    refresh(self)
end
-- The server moves a ship one watch at a time. The chart eases toward each new
-- reading so a passage reads as sailing, not as jumps.
local function glideFleet(self: World,seconds: number)
    local ui=self.ui
    if ui==nil then return end
    local ships=ui.ships
    for i=1,ships.length do
        local item=ships[i]
        local id=itemNumber(item,'id')
        local from,to=math.floor(itemNumber(item,'from')),math.floor(itemNumber(item,'to'))
        local progress=clamp(itemNumber(item,'progress'),0,1)
        local state=self.fleet[id]
        if state==nil or state.from~=from or state.to~=to then
            self.fleet[id]={from=from,to=to,shown=progress}
        else
            state.shown+=(progress-state.shown)*math.min(seconds*1.5,1)
        end
    end
end
function advance(self: World,seconds: number): boolean
    self.elapsed+=seconds
    if not self.cameraReady then initialCamera(self,self.selected) end
    local ui=self.ui
    if ui and ui.serverState.value>0 then
        self.ticks=ui.serverTick.value
        -- The host owns the selection while connected, so the card and the
        -- script agree after a landfall or a tap on another shore.
        self.selected=clamp(math.floor(ui.selectedIsland.value),1,#islands)
        if ui.serverState.value==2 or ui.pauseRequest.value>0 then
            self.playing=false
            ui.pauseRequest.value=0
            refresh(self)
        end
        local from=math.clamp(math.floor(ui.shipFrom.value),1,#islands)
        local to=math.floor(ui.shipTo.value)
        local travelling=to>=1 and to<=#islands
        if travelling then self.pendingIsland=0 end
        local requested=self.pendingIsland>0 and self.elapsed<self.pendingUntil
        if not travelling and not requested then self.pendingIsland=0 end
        self.sailing=travelling or requested
        if travelling then
            -- Under way, the menus are away.
            self.panel=0
            self.destination=to
            -- The server says how far; the lanes say where. The course drawn
            -- ahead of her is the same passage, and no local course competes.
            self.courseActive=false
            local route=laneRoute(from,to)
            if route then
                self.courseLegs=route.legs
                self.courseLength=route.length
            elseif #self.courseLegs==0 then
                self.courseLegs=octilinear(dockWorld(from),dockWorld(to))
                self.courseLength=courseLengthOf(self.courseLegs)
            end
            self.courseFrom=dockWorld(from)
            self.courseTo=dockWorld(to)
            local target,heading=passageAt(from,to,ui.shipProgress.value)
            self.shipAt=if self.liveInitialized then self.shipAt+(target-self.shipAt)*math.min(seconds*3,1) else target
            self.liveInitialized=true
            self.shipHeading=heading
        elseif requested then
            self.destination=self.pendingIsland
        else
            if self.lastShipTo>0 then
                local landed=self.lastShipTo
                self.lastShipTo=0
                clearCourse(self)
                openIsland(self,landed)
                self.liveInitialized=true
                syncCamera(self)
                refresh(self)
                return true
            end
            if not self.liveInitialized then
                self.shipAt=dockWorld(from)
                self.liveInitialized=true
            end
            self.sailing=false
        end
        self.lastShipTo=if travelling then to else 0
        syncCamera(self)
    end
    if ui and ui.action.value~=0 then
        local action=ui.action.value
        ui.action.value=0
        act(self,action)
    end
    -- A glide between the atlas and the waters eases the one camera over,
    -- the zoom in proportion so the sea does not lurch.
    local glide=self.glide
    if glide then
        glide.t=math.min(1,glide.t+seconds/GLIDE_SECONDS)
        local e=glide.t*glide.t*(3-2*glide.t)
        self.zoom=math.exp(math.log(glide.z0)+(math.log(glide.z1)-math.log(glide.z0))*e)
        self.camX=glide.x0+(glide.x1-glide.x0)*e
        self.camY=glide.y0+(glide.y1-glide.y0)*e
        if glide.t>=1 then endGlide(self) end
        syncCamera(self)
    end
    -- A ship holding at a gate: when the hold is up her standing order applies.
    if self.holdUntil>0 and self.elapsed>=self.holdUntil then
        self.holdUntil=0
        self.courseActive=self.courseLength>0.5
        if ui and self.stageAt>0 then
            local isl=islands[clamp(self.voyage[self.stageAt].island,1,#islands)]
            ui.logText.value=if self.stageAt==#self.voyage
                then 'Making port at '..isl.name..'.'
                else 'Passing through '..isl.name..' waters to the next gate.'
        end
    end
    -- The plotted course moves under its own speed, independent of the world
    -- clock, so tapping a destination always starts a passage.
    if self.courseActive then
        local stage=self.voyage[self.stageAt]
        local live=if stage then stage.kind==0 else self.level==2
        self.courseAt+=(if live then LIVE_PREVIEW else TRAVEL_BASE)*self.speed*seconds
        local point,heading=coursePoint(self,self.courseAt)
        self.shipAt=point
        self.shipHeading=heading
        if self.courseAt>=self.courseLength and #self.voyage>0 then
            -- One stage done: the next begins, or the voyage ends in harbour.
            self.courseAt=self.courseLength
            self.shipAt=self.courseTo
            self.courseActive=false
            if self.stageAt<#self.voyage then beginStage(self,self.stageAt+1) else finishVoyage(self) end
            refresh(self)
        elseif self.courseAt>=self.courseLength then
            self.courseAt=self.courseLength
            self.shipAt=self.courseTo
            self.courseActive=false
            self.sailing=false
            local arrived=self.courseIsland
            self.courseIsland=0
            if arrived>0 and (ui==nil or ui.serverState.value==0) then
                clearCourse(self)
                openIsland(self,arrived)
            else
                if ui and ui.serverState.value==0 then
                    ui.logText.value=if self.level==2
                        then 'Hove to in '..islands[clamp(self.watersIsland,1,#islands)].name..' waters. Tap the water to steer, or a gate to set out.'
                        else 'Hove to. Tap anywhere to lay another course.'
                end
                clearCourse(self)
            end
            refresh(self)
        end
        syncCamera(self)
    end
    if self.playing then
        self.watchTime+=seconds*self.speed
        if self.watchTime>=8 then self.watchTime-=8; watch(self) end
    end
    -- Ashore the player is the captain on foot, so movement is a walk toward
    -- the tapped ground rather than a course on the chart.
    if self.level==1 then
        if self.walkTarget~=nil then
            local target=self.walkTarget
            local dx,dy=target.x-self.walkAt.x,target.y-self.walkAt.y
            local distance=math.sqrt(dx*dx+dy*dy)
            local step=WALK_SPEED*seconds
            if distance<=step or distance<1 then
                self.walkAt=Vector.xy(target.x,target.y)
                self.walkTarget=nil
                self.walking=false
            else
                self.walkAt=Vector.xy(self.walkAt.x+dx/distance*step,self.walkAt.y+dy/distance*step)
                self.shipHeading=headingOf(dx,dy)
                self.walking=true
            end
        end
        if self.walking then
            -- A deadzone: the captain may wander a third of the screen before
            -- the camera eases after them, so a deliberate pan is left alone.
            local at=toScreen(self,self.walkAt)
            local w,h=self.size.x,self.size.y
            local mx,my=w*0.30,h*0.28
            local tx,ty=self.camX,self.camY
            if at.x<mx then tx-=(mx-at.x)/self.zoom elseif at.x>w-mx then tx+=(at.x-(w-mx))/self.zoom end
            if at.y<my then ty-=(my-at.y)/self.zoom elseif at.y>h-my then ty+=(at.y-(h-my))/self.zoom end
            if tx~=self.camX or ty~=self.camY then
                local t=math.min(1,seconds*4)
                focusAt(self,self.camX+(tx-self.camX)*t,self.camY+(ty-self.camY)*t)
            end
        end
        syncCamera(self)
    end
    glideFleet(self,seconds)
    if self.shipArt then self.shipArt:advance(seconds) end
    if self.walkerArt then self.walkerArt:advance(seconds) end
    return true
end
local function art(artboard: Artboard<{}>,renderer: Renderer,x: number,y: number,scale: number,mirror: boolean?)
    renderer:save()
    renderer:transform(Mat2D.withTranslation(x,y)*Mat2D.withScale(if mirror then -scale else scale,scale))
    artboard:draw(renderer)
    renderer:restore()
end
local function drawWaves(self: World,renderer: Renderer)
    for i=0,59 do
        local x=((i*173+71)%1280)/1280*self.size.x+math.sin(self.elapsed*0.25+i)*4
        local y=((i*97+43)%640)/640*self.size.y
        local p=Path.new()
        p:moveTo(Vector.xy(x-6,y))
        p:cubicTo(Vector.xy(x-2,y-2),Vector.xy(x+2,y+2),Vector.xy(x+9,y))
        renderer:drawPath(p,self.wavePaint)
    end
end
-- Draws the sloop on `heading` with its waterline amidships (artboard point
-- 120,178 of the 240x280 frame) on the screen point `at`. Headings 5-7 are
-- the authored 3-1 mirrored, so NE and NW are one hull seen both ways.
local function drawHull(self: World,renderer: Renderer,at: Vector,scale: number,heading: number)
    local source=if heading<=4 then heading else 8-heading
    local facing=self.facingArt[source+1]
    if facing then
        local mirror=heading>4
        art(facing,renderer,if mirror then at.x+120*scale else at.x-120*scale,at.y-178*scale,scale,mirror)
    elseif self.shipArt then
        art(self.shipArt,renderer,at.x-120*scale,at.y-178*scale,scale)
    end
end
local function drawShip(self: World,renderer: Renderer,scale: number,at3: Vector)
    if not self.shipArt and not self.facingArt[1] then return end
    local at=toScreen(self,at3)
    -- The wake is drawn for a ship heading north (arcs trailing south) and
    -- turned with the bearing, so it always streams astern of the facing.
    renderer:save()
    renderer:transform(Mat2D.withTranslation(at.x,at.y)*Mat2D.withRotation(self.shipHeading*math.pi/4))
    for j=1,3 do
        local p=Path.new()
        local drift=(self.elapsed*12+j*15)%48
        p:moveTo(Vector.xy(-16-drift*0.2,18+drift))
        p:cubicTo(Vector.xy(-6,30+drift),Vector.xy(6,30+drift),Vector.xy(16+drift*0.2,18+drift))
        renderer:drawPath(p,self.foamPaint)
    end
    renderer:restore()
    drawHull(self,renderer,Vector.xy(at.x,at.y+math.sin(self.elapsed*2)*2.5),scale,self.shipHeading)
end
-- Deep basins and shoals lie under everything else, in world units. A shoal
-- carries a scatter of rocks so it reads as a hazard, not a paler sea.
local function drawWaters(self: World,renderer: Renderer)
    for _,deep in deeps do
        renderer:drawPath(ellipse(deep.x,deep.y,deep.rx,deep.ry),self.deepPaint)
    end
    for n,shoal in shoals do
        renderer:drawPath(ellipse(shoal.x,shoal.y,shoal.rx,shoal.ry),self.shoalPaint)
        for k=0,8 do
            local angle=k*2.39996+n
            local reach=math.sqrt((k+0.5)/9)*0.8
            local size=math.min(shoal.rx,shoal.ry)*0.07
            renderer:drawPath(ellipse(shoal.x+math.cos(angle)*shoal.rx*reach,shoal.y+math.sin(angle)*shoal.ry*reach,size*1.4,size),self.shoalEdge)
        end
    end
end

-- A shore with no chart art yet is drawn from its own coastline at chart
-- scale: a shallows ring, the beach, land in the island's colour, its terrain,
-- and for a port a harbour and the roofs of its town.
type Silhouette = { shoal: Path, sand: Path, land: Path, patches: { { path: Path, kind: string } }, town: { Path } }
local silhouetteCache: { [number]: Silhouette } = {}
local function silhouette(index: number): Silhouette
    local cached=silhouetteCache[index]
    if cached then return cached end
    local isl=islands[index]
    local scale=isl.w*0.46/(MAP_W*0.42)
    local function ring(k: number): Path
        local p=Path.new()
        local steps=72
        for i=0,steps do
            local angle=i/steps*math.pi*2
            -- A little ragged at chart scale; the shore map keeps the true line.
            local ragged=1+0.035*math.sin(angle*7+index)+0.02*math.sin(angle*13+index*2)
            local r=coastRadius(index,angle)*scale*k*ragged
            local x,y=isl.x+math.cos(angle)*r,isl.y+math.sin(angle)*r
            if i==0 then p:moveTo(Vector.xy(x,y)) else p:lineTo(Vector.xy(x,y)) end
        end
        p:close()
        return p
    end
    local patches: { { path: Path, kind: string } }={}
    for _,patch in islandTerrain do
        if patch.island==index and patch.kind~='beach' and patch.kind~='shoal' and patch.kind~='river' then
            local x,y=isl.x+(patch.x-MAP_W*0.5)*scale,isl.y+(patch.y-MAP_H*0.5)*scale
            patches[#patches+1]={ path=ellipse(x,y,patch.r*scale,patch.r*scale*0.72), kind=patch.kind }
        end
    end
    local town: { Path }={}
    for _,mark in landmarks do
        if mark.island==index and mark.kind=='settlement' then
            local x,y=isl.x+(mark.x-MAP_W*0.5)*scale,isl.y+(mark.y-MAP_H*0.5)*scale
            local size=mark.r*scale*0.32
            for house=0,4 do
                local ox=((house%3)-1)*size*2.2+(if house>=3 then size*1.1 else 0)
                local oy=(if house>=3 then size*1.6 else 0)
                town[#town+1]=ellipse(x+ox,y+oy,size,size*0.8)
            end
        end
    end
    local made: Silhouette={ shoal=ring(1.16), sand=ring(1.0), land=ring(0.88), patches=patches, town=town }
    silhouetteCache[index]=made
    return made
end
local function biomePaint(self: World,biome: string): Paint
    if biome=='alpine' then return self.snowPaint end
    if biome=='volcanic' then return self.emberPaint end
    if biome=='marsh' then return self.marshPaint end
    if biome=='granite' then return self.granitePaint end
    if biome=='verdant' then return self.verdantPaint end
    return self.landPaint
end
local function drawSilhouette(self: World,renderer: Renderer,index: number)
    local isl=islands[index]
    local shape=silhouette(index)
    renderer:drawPath(shape.shoal,self.shallows)
    renderer:drawPath(shape.sand,self.foamPaint)
    renderer:drawPath(shape.sand,self.sandPaint)
    renderer:drawPath(shape.land,biomePaint(self,isl.biome))
    for _,patch in shape.patches do
        renderer:drawPath(patch.path,if patch.kind=='forest' then self.forestPaint elseif patch.kind=='marsh' then self.marshPaint else self.rockPaint)
    end
    if isl.settled then
        -- The harbour opens south to the dock where ships lie.
        local dock=dockWorld(index)
        renderer:drawPath(ellipse(dock.x,dock.y+isl.w*0.05,isl.w*0.06,isl.w*0.08),self.shallows)
        renderer:drawPath(ellipse(dock.x,dock.y+isl.w*0.06,isl.w*0.042,isl.w*0.062),self.seaPaint)
        for _,roof in shape.town do renderer:drawPath(roof,self.townPaint) end
    end
end
local function drawChartWorld(self: World,renderer: Renderer)
    local view=Vector.xy(self.size.x/self.zoom,self.size.y/self.zoom)
    local left,top=self.camX-view.x*0.5,self.camY-view.y*0.5
    drawWaters(self,renderer)
    for i=1,#islands do
        local isl=islands[i]
        local reach=isl.w*0.7
        if isl.x+reach>left and isl.x-reach<left+view.x and isl.y+reach>top and isl.y-reach<top+view.y then
            local artboard=islandArtFor(self,i)
            local halfX,halfY=isl.w*0.55,isl.w*0.36
            if artboard then
                renderer:drawPath(ellipse(isl.x,isl.y+isl.w*0.03,halfX*1.08,halfY*1.08),self.shallows)
                renderer:drawPath(ellipse(isl.x,isl.y+isl.w*0.03,halfX,halfY),self.foamPaint)
                local scale=isl.w/600
                art(artboard,renderer,isl.x-300*scale,isl.y-200*scale,scale)
            else
                drawSilhouette(self,renderer,i)
            end
            if i==self.selected and self.mode==0 then
                renderer:drawPath(ellipse(isl.x,isl.y+isl.w*0.1,halfX+math.sin(self.elapsed*2)*2,halfY),self.ringPaint)
            end
        end
    end
end
local function drawCourse(self: World,renderer: Renderer)
    for _,leg in self.courseLegs do
        local a=toScreen(self,leg.from)
        local b=toScreen(self,leg.to)
        local dx,dy=b.x-a.x,b.y-a.y
        local length=math.sqrt(dx*dx+dy*dy)
        local count=math.floor(length/22)
        for i=1,count do
            local t=i/(count+1)
            renderer:drawPath(ellipse(a.x+dx*t,a.y+dy*t,1.8,1.8),self.routePaint)
        end
    end
    if #self.courseLegs>0 then
        local endAt=toScreen(self,self.courseTo)
        renderer:drawPath(ellipse(endAt.x,endAt.y,11,11),self.ringPaint)
        renderer:drawPath(ellipse(endAt.x,endAt.y,4,4),self.routePaint)
    end
end
-- Other captains: a smaller hull on a ring in the faction's colour. The
-- player's own ship has no ring, so it stays the one to look for. A stranger
-- is a sighting, so its ring is an outline only. Ships in port ride in a row on
-- the water under the port's name, the same on every island whatever its
-- harbour looks like; past four, the rest are counted.
local MOORED_ROW=4
local function drawMark(self: World,renderer: Renderer,at: Vector,color: Color,stranger: boolean,heading: number,bob: number,scale: number?)
    if at.x<-80 or at.x>self.size.x+80 or at.y<-80 or at.y>self.size.y+80 then return end
    local size=scale or 0.22
    local k=size/0.22
    self.markPaint.color=Color.opacity(color,if stranger then 0 else 0.6) :: Color
    self.markEdge.color=color
    self.markEdge.thickness=if stranger then 1.4 else 2.2
    local ring=ellipse(at.x,at.y+2*k,23*k,8*k)
    renderer:drawPath(ring,self.markPaint)
    renderer:drawPath(ring,self.markEdge)
    drawHull(self,renderer,Vector.xy(at.x,at.y+math.sin(self.elapsed*2+bob)*1.5),size,heading)
end
local function drawFleet(self: World,renderer: Renderer)
    local ui=self.ui
    if ui==nil then return end
    local ships=ui.ships
    local moored: { [number]: { ViewModel } }={}
    for i=1,ships.length do
        local item=ships[i]
        local from=clamp(math.floor(itemNumber(item,'from')),1,#islands)
        local to=math.floor(itemNumber(item,'to'))
        if to>=1 and to<=#islands and to~=from then
            if self.level==2 then continue end
            local state=self.fleet[itemNumber(item,'id')]
            local t=if state then state.shown else clamp(itemNumber(item,'progress'),0,1)
            local here,heading=passageAt(from,to,t)
            drawMark(self,renderer,toScreen(self,here),itemColor(item,'color'),itemNumber(item,'kind')>=2,heading,i)
        else
            local row=moored[from]
            if row==nil then row={}; moored[from]=row end
            row[#row+1]=item
        end
    end
    for index,row in moored do
        local isl=islands[index]
        local label=self.labels[index]
        local base=toScreen(self,Vector.xy(isl.x,isl.y+isl.w*0.3))
        if label then
            local _,hi=label:bounds()
            base=Vector.xy(base.x,base.y+hi.y)
        end
        local shown=math.min(#row,MOORED_ROW)
        for k=1,shown do
            local item=row[k]
            local at=Vector.xy(base.x+(k-(shown+1)*0.5)*46,base.y+42)
            drawMark(self,renderer,at,itemColor(item,'color'),itemNumber(item,'kind')>=2,4,index*7+k)
        end
        local tag=self.counts[math.min(#row-MOORED_ROW,40)]
        if #row>MOORED_ROW and tag then
            renderer:save()
            renderer:transform(Mat2D.withTranslation(base.x+(shown+1)*0.5*46-8,base.y+46))
            tag:draw(renderer)
            renderer:restore()
        end
    end
end
-- Who holds each port: a pennant in the holder's colour beside the name. A
-- report not observed this watch is paler; a port under attack has a ring.
-- An unknown holder arrives transparent and draws no pennant at all.
local function drawPorts(self: World,renderer: Renderer)
    local ui=self.ui
    if ui==nil then return end
    local ports=ui.ports
    for i=1,ports.length do
        local item=ports[i]
        local index=math.floor(itemNumber(item,'island'))
        local color=itemColor(item,'color')
        local label=self.labels[index]
        if index>=1 and index<=#islands and label and (Color.alpha(color) :: number)>0 then
            local isl=islands[index]
            local at=toScreen(self,Vector.xy(isl.x,isl.y+isl.w*0.3))
            local lo,hi=label:bounds()
            local x=at.x-(hi.x-lo.x)*0.5-22
            local top,base=at.y+lo.y-5,at.y+hi.y
            if itemNumber(item,'battle')>0 then
                local pulse=math.sin(self.elapsed*4)*2
                renderer:drawPath(ellipse(x,base,11+pulse,5+pulse*0.4),self.battlePaint)
            end
            local pole=Path.new()
            pole:moveTo(Vector.xy(x,base))
            pole:lineTo(Vector.xy(x,top))
            renderer:drawPath(pole,self.flagPole)
            local wave=math.sin(self.elapsed*3+index)*1.4
            local flag=Path.new()
            flag:moveTo(Vector.xy(x,top))
            flag:cubicTo(Vector.xy(x+6,top-2+wave),Vector.xy(x+11,top+2-wave),Vector.xy(x+17,top+wave))
            flag:lineTo(Vector.xy(x+17,top+11+wave))
            flag:cubicTo(Vector.xy(x+11,top+13-wave),Vector.xy(x+6,top+9+wave),Vector.xy(x,top+11))
            flag:close()
            self.flagPaint.color=if itemNumber(item,'known')>0 then color else Color.opacity(color,0.7) :: Color
            renderer:drawPath(flag,self.flagPaint)
            renderer:drawPath(flag,self.flagEdge)
        end
    end
end
-- A dashed stroke along screen points, the dashes anchored at the first point
-- so they hold still while the chart pans.
local function dashed(points: { Vector },on: number,off: number): Path
    local p=Path.new()
    local drawing,remaining=true,on
    for i=2,#points do
        local a,b=points[i-1],points[i]
        local dx,dy=b.x-a.x,b.y-a.y
        local length=math.sqrt(dx*dx+dy*dy)
        local at=0
        while at<length do
            local step=math.min(remaining,length-at)
            if drawing then
                local s0,s1=at/length,(at+step)/length
                p:moveTo(Vector.xy(a.x+dx*s0,a.y+dy*s0))
                p:lineTo(Vector.xy(a.x+dx*s1,a.y+dy*s1))
            end
            at+=step
            remaining-=step
            if remaining<=0.0001 then
                drawing=not drawing
                remaining=if drawing then on else off
            end
        end
    end
    return p
end
type Box = { x0: number, y0: number, x1: number, y1: number }
local laneBounds: { [number]: Box } = {}
local function laneVisible(self: World,index: number): boolean
    local box=laneBounds[index]
    if box==nil then
        local made: Box={ x0=math.huge, y0=math.huge, x1=-math.huge, y1=-math.huge }
        for _,p in laneCurve(index) do
            made.x0=math.min(made.x0,p.x)
            made.y0=math.min(made.y0,p.y)
            made.x1=math.max(made.x1,p.x)
            made.y1=math.max(made.y1,p.y)
        end
        laneBounds[index]=made
        box=made
    end
    local halfX,halfY=self.size.x*0.5/self.zoom,self.size.y*0.5/self.zoom
    return box.x1>self.camX-halfX and box.x0<self.camX+halfX and box.y1>self.camY-halfY and box.y0<self.camY+halfY
end
-- Trade lanes: the trunks a firm dash, the lesser routes a fainter one.
local function drawLanes(self: World,renderer: Renderer)
    for index,lane in lanes do
        if laneVisible(self,index) then
            local screen: { Vector }={}
            for i,p in laneCurve(index) do screen[i]=toScreen(self,p) end
            if lane.trunk then
                renderer:drawPath(dashed(screen,14,8),self.trunkPaint)
            else
                renderer:drawPath(dashed(screen,7,9),self.lanePaint)
            end
        end
    end
end
-- Island waters: a faint dashed edge round every island, where the live clock
-- begins, and a buoy at each gate where a lane meets it.
local watersCache: { [number]: { Vector } } = {}
local function watersEdge(index: number): { Vector }
    local cached=watersCache[index]
    if cached then return cached end
    local isl=islands[index]
    local edge: { Vector }={}
    for k=0,72 do
        local angle=k/72*math.pi*2
        edge[#edge+1]=Vector.xy(isl.x+math.cos(angle)*isl.w*WATERS_X,isl.y+math.sin(angle)*isl.w*WATERS_Y)
    end
    watersCache[index]=edge
    return edge
end
local function drawIslandWaters(self: World,renderer: Renderer)
    local halfX,halfY=self.size.x*0.5/self.zoom,self.size.y*0.5/self.zoom
    for index,isl in islands do
        local rx,ry=isl.w*WATERS_X,isl.w*WATERS_Y
        if isl.x+rx>self.camX-halfX and isl.x-rx<self.camX+halfX and isl.y+ry>self.camY-halfY and isl.y-ry<self.camY+halfY then
            local screen: { Vector }={}
            for i,p in watersEdge(index) do screen[i]=toScreen(self,p) end
            renderer:drawPath(dashed(screen,3,7),self.watersPaint)
        end
    end
    for index,lane in lanes do
        if laneVisible(self,index) then
            local pts=lane.pts
            for _,gate in { Vector.xy(pts[1],pts[2]),Vector.xy(pts[#pts-1],pts[#pts]) } do
                local at=toScreen(self,gate)
                renderer:drawPath(ellipse(at.x,at.y,4.5,4.5),self.buoyPaint)
                renderer:drawPath(ellipse(at.x,at.y,4.5,4.5),self.flagEdge)
            end
        end
    end
end
-- Named waters are lettered on the sea itself, the way a chart does it. Lane
-- names join them once the chart is close enough to read a lane by.
local function drawSeaNames(self: World,renderer: Renderer)
    for index,region in regions do
        local label=self.waterLabels[index]
        if label and region.lx>=0 then
            local at=toScreen(self,Vector.xy(region.lx,region.ly))
            local lo,hi=label:bounds()
            if at.x+hi.x>0 and at.x-hi.x<self.size.x and at.y>-40 and at.y<self.size.y+40 then
                renderer:save()
                renderer:transform(Mat2D.withTranslation(at.x-(hi.x-lo.x)*0.5,at.y))
                label:draw(renderer)
                renderer:restore()
            end
        end
    end
    if self.zoom<fitZoom(self)*2.2 then return end
    for index,lane in lanes do
        local label=self.laneLabels[index]
        if label and laneVisible(self,index) then
            local curve=laneCurve(index)
            local mid=curve[math.floor(#curve*0.5)+1]
            local at=toScreen(self,mid)
            local lo,hi=label:bounds()
            renderer:save()
            renderer:transform(Mat2D.withTranslation(at.x-(hi.x-lo.x)*0.5,at.y-10))
            label:draw(renderer)
            renderer:restore()
        end
    end
end
local function drawChartOverlay(self: World,renderer: Renderer)
    drawIslandWaters(self,renderer)
    drawLanes(self,renderer)
    drawSeaNames(self,renderer)
    drawCourse(self,renderer)
    drawFleet(self,renderer)
    drawShip(self,renderer,0.36,self.shipAt)
    for i=1,#islands do
        local isl=islands[i]
        local label=self.labels[i]
        if label then
            local at=toScreen(self,Vector.xy(isl.x,isl.y+isl.w*0.3))
            local lo,hi=label:bounds()
            renderer:save()
            renderer:transform(Mat2D.withTranslation(at.x-(hi.x-lo.x)*0.5,at.y))
            label:draw(renderer)
            renderer:restore()
        end
    end
    drawPorts(self,renderer)
end
-- Preview traffic in the waters view, each ship on her own loop.
local function drawTraffic(self: World,renderer: Renderer)
    for n,ship in self.traffic do
        if ship.length>0 then
            local cycle=ship.length+LIVE_PREVIEW*2
            local along=(self.elapsed*LIVE_PREVIEW*0.45+ship.offset)%cycle
            local at,heading=alongLegs(ship.legs,math.min(along,ship.length))
            drawMark(self,renderer,toScreen(self,at),ship.color,ship.stranger,heading,n,0.32)
        end
    end
end
-- The waters view: beyond the waters edge is the atlas's sea, veiled; the
-- edge itself; every gate with its lane and where it goes; then the ships.
local function drawWatersOverlay(self: World,renderer: Renderer)
    local index=clamp(self.watersIsland,1,#islands)
    local isl=islands[index]
    local w,h=self.size.x,self.size.y
    local edge: { Vector }={}
    for i,p in watersEdge(index) do edge[i]=toScreen(self,p) end
    -- The screen, with the waters cut out by running their edge the other way.
    local veil=Path.new()
    veil:moveTo(Vector.xy(-w,-h))
    veil:lineTo(Vector.xy(w*2,-h))
    veil:lineTo(Vector.xy(w*2,h*2))
    veil:lineTo(Vector.xy(-w,h*2))
    veil:close()
    for k=#edge,1,-1 do
        if k==#edge then veil:moveTo(edge[k]) else veil:lineTo(edge[k]) end
    end
    veil:close()
    renderer:drawPath(veil,self.veilPaint)
    renderer:drawPath(dashed(edge,10,8),self.edgePaint)
    drawLanes(self,renderer)
    local centre=toScreen(self,Vector.xy(isl.x,isl.y))
    -- Labels already lettered, as screen boxes, so two gates side by side
    -- stack their names instead of printing one over the other.
    local placed: { Box }={}
    local cardOpen=self.ui~=nil and self.ui.panelDisplay.value==0
    for li,lane in lanes do
        for atTo=0,1 do
            if (if atTo==1 then lane.to else lane.from)==index then
                local at=toScreen(self,laneEnd(li,atTo==1))
                local chosen=self.gateLane==(if atTo==1 then -li else li)
                local r=if chosen then 9+math.sin(self.elapsed*4) else 7
                renderer:drawPath(ellipse(at.x,at.y,r,r),self.buoyPaint)
                renderer:drawPath(ellipse(at.x,at.y,r,r),self.flagEdge)
                local label=self.gateLabels[li*2-1+atTo]
                if label then
                    -- Lettered beside the buoy on the side away from the
                    -- island, so names at the top and bottom of the waters
                    -- stay clear of the bars there; a clash stacks toward
                    -- the island's middle.
                    local dx,dy=at.x-centre.x,at.y-centre.y
                    local lo,hi=label:bounds()
                    local width,height=hi.x-lo.x,hi.y-lo.y
                    local x=if dx<0 then at.x-14-width else at.x+14
                    local y=at.y-height*0.5
                    local step=if dy>0 then -(height+4) else height+4
                    -- A name that would run under the card, or off the
                    -- screen, goes under (or over) its buoy instead.
                    local right=if cardOpen then w-CARD_CLEAR else w-16
                    if x+width>right or x<16 then
                        x=clamp(at.x-width*0.5,16,right-width)
                        y=if dy<0 then at.y-14-height else at.y+14
                        step=if dy<0 then -(height+4) else height+4
                    end
                    for _=1,4 do
                        local clash=false
                        for _,box in placed do
                            if x<box.x1 and x+width>box.x0 and y<box.y1 and y+height>box.y0 then clash=true end
                        end
                        if not clash then break end
                        y+=step
                    end
                    placed[#placed+1]={ x0=x, y0=y, x1=x+width, y1=y+height }
                    renderer:save()
                    renderer:transform(Mat2D.withTranslation(x,y-lo.y))
                    label:draw(renderer)
                    renderer:restore()
                end
            end
        end
    end
    drawCourse(self,renderer)
    drawTraffic(self,renderer)
    drawFleet(self,renderer)
    if self.holdUntil>0 then
        local at=toScreen(self,self.shipAt)
        local pulse=(self.elapsed*1.5)%1
        self.holdPaint.color=Color.rgba(247,229,178,math.floor(220*(1-pulse)))
        renderer:drawPath(ellipse(at.x,at.y+4,26+pulse*26,10+pulse*10),self.holdPaint)
    end
    drawShip(self,renderer,0.5,self.shipAt)
    for i=1,#islands do
        local label=self.labels[i]
        if label then
            local other=islands[i]
            local at=toScreen(self,Vector.xy(other.x,other.y+other.w*0.3))
            local lo,hi=label:bounds()
            renderer:save()
            renderer:transform(Mat2D.withTranslation(at.x-(hi.x-lo.x)*0.5,at.y))
            label:draw(renderer)
            renderer:restore()
        end
    end
    drawPorts(self,renderer)
end
local function landPaintFor(self: World,index: number): Paint
    local art=islands[clamp(index,1,#islands)].art
    if art==1 then return self.snowPaint elseif art==3 then return self.emberPaint else return self.landPaint end
end
local function terrainPaintFor(self: World,kind: string): Paint
    if kind=='mountain' or kind=='hill' or kind=='caldera' then return self.rockPaint end
    if kind=='forest' then return self.forestPaint end
    if kind=='marsh' then return self.marshPaint end
    if kind=='beach' then return self.sandPaint end
    return self.shallows
end
local function drawShoreWorld(self: World,renderer: Renderer)
    local index=clamp(self.island,1,#islands)
    -- The authored map is 1600 x 1100 and covers the 16000 x 11000 shore at
    -- x10 from map (0, 0): coastline, terrain, town, sites and harbour.
    local mapArt=self.mapArt[index]
    if mapArt then
        art(mapArt,renderer,0,0,MAP_W/1600)
        return
    end
    buildShore(self,index)
    if self.shoreShoal then renderer:drawPath(self.shoreShoal,self.shallows) end
    if self.shoreSand then renderer:drawPath(self.shoreSand,self.sandPaint) end
    if self.shoreLand then renderer:drawPath(self.shoreLand,landPaintFor(self,index)) end
    for _,patch in islandTerrain do
        if patch.island==index then
            renderer:drawPath(ellipse(patch.x,patch.y,patch.r,patch.r*0.72),terrainPaintFor(self,patch.kind))
        end
    end
    for _,mark in landmarks do
        if mark.island==index and mark.kind=='settlement' then
            local size=mark.r*0.34
            for house=0,6 do
                local ox=((house%3)-1)*mark.r*0.5
                local oy=(math.floor(house/3)-0.5)*mark.r*0.45
                renderer:drawPath(ellipse(mark.x+ox,mark.y+oy,size,size*0.78),self.townPaint)
            end
            renderer:drawPath(ellipse(mark.x,mark.y,mark.r*1.1,mark.r*0.82),self.ringPaint)
        end
    end
end
local function landmarkPaint(self: World,kind: string): Paint
    if kind=='settlement' then return self.townPaint end
    if kind=='ruin' or kind=='wreck' then return self.rockPaint end
    if kind=='spring' then return self.foamPaint else return self.ringPaint end
end
local function instanceOf(input: Input<Artboard<Data.WorldUi>>?): Artboard<{}>?
    if input==nil then return nil end
    local made=input:instance()
    if made then
        made:advance(0)
        return made :: Artboard<{}>
    end
    return nil
end
local function ensureArt(self: World)
    -- The input artboards are assigned after `init` runs: the runtime fills a
    -- `late()` input once the layout is live, so at init every one of them is
    -- still nil and an instance made there is never replaced. Make the
    -- instances on first use instead. Android and the headless runner fill the
    -- inputs at different points in the frame, so this cannot run at a fixed
    -- moment.
    if self.islandArt==nil then self.islandArt=instanceOf(self.volcano) end
    if self.greenArt==nil then self.greenArt=instanceOf(self.green) end
    if self.crownArt==nil then self.crownArt=instanceOf(self.crown) end
    if self.shipArt==nil then self.shipArt=instanceOf(self.ship) end
    if self.walkerArt==nil then self.walkerArt=instanceOf(self.walker) end
    local facings={self.shipN,self.shipNE,self.shipE,self.shipSE,self.shipS}
    local walkers={self.walkerN,self.walkerNE,self.walkerE,self.walkerSE,self.walkerS}
    local maps={self.map1,self.map2,self.map3,self.map4,self.map5,self.map6}
    for i=1,6 do
        if self.mapArt[i]==nil then
            local made=instanceOf(maps[i])
            if made then self.mapArt[i]=made end
        end
    end
    for i=1,5 do
        if self.facingArt[i]==nil then
            local made=instanceOf(facings[i])
            if made then self.facingArt[i]=made end
        end
        if self.walkerFacingArt[i]==nil then
            local made=instanceOf(walkers[i])
            if made then self.walkerFacingArt[i]=made end
        end
    end
end
local function ensureWalker(self: World)
    if self.walkerArt==nil then self.walkerArt=instanceOf(self.walker) end
end
-- On an authored map the tokens keep their size in map units, so the captain
-- stands about two houses tall (300 units on his 250-point frame) and the
-- ship about fills her basin at every zoom; a floor keeps both legible at the
-- opening view. The procedural shore keeps the old fixed screen sizes: one
-- design-pixel there is ~8 world units, so the captain is drawn larger than
-- life to read as a person at all.
local function authoredMap(self: World): boolean
    return self.mapArt[clamp(self.island,1,#islands)]~=nil
end
local function captainScale(self: World): number
    if not authoredMap(self) then return 0.75 end
    return math.max(0.26,self.zoom*300/250)
end
local function drawWalker(self: World,renderer: Renderer)
    ensureWalker(self)
    local at=toScreen(self,self.walkAt)
    local scale=captainScale(self)
    local k=scale/0.75
    renderer:drawPath(ellipse(at.x,at.y-3*k,34*k,13*k),self.shadowPaint)
    local bob=if self.walking then math.abs(math.sin(self.elapsed*7))*2.5 else 0
    -- Ashore `shipHeading` follows the captain. The facings stand on artboard
    -- point (120,250); headings 5-7 are the authored 3-1 mirrored.
    local heading=self.shipHeading
    local facing=self.walkerFacingArt[(if heading<=4 then heading else 8-heading)+1]
    if facing then
        local mirror=heading>4
        art(facing,renderer,if mirror then at.x+120*scale else at.x-120*scale,at.y-250*scale-bob,scale,mirror)
    elseif self.walkerArt then
        art(self.walkerArt,renderer,at.x-120*scale,at.y-268*scale-bob,scale)
    end
end
local function drawShoreOverlay(self: World,renderer: Renderer)
    local index=clamp(self.island,1,#islands)
    -- With authored map art the sites are drawn in the map; only the
    -- selection ring is the script's. The procedural shore marks every site.
    local authored=authoredMap(self)
    for _,mark in landmarks do
        if mark.island==index then
            local at=toScreen(self,Vector.xy(mark.x,mark.y))
            local selected=self.siteName==mark.name
            local radius=if selected then 8 else 4.5
            if not authored then renderer:drawPath(ellipse(at.x,at.y,radius,radius),landmarkPaint(self,mark.kind)) end
            if selected then
                renderer:drawPath(ellipse(at.x,at.y,radius+4,radius+4),self.ringPaint)
            end
        end
    end
    -- The ship lies at her anchor while the captain walks the shore. In an
    -- authored harbour she rides bow-out down the channel, her ~200-point
    -- hull about 1.1 basin radii long at any zoom; on a procedural shore she
    -- keeps the bearing she arrived on, at the old fixed 1.8x.
    local isl=islands[index]
    local anchor=toScreen(self,Vector.xy(isl.ax,isl.ay))
    local harbour=harbours[index]
    local heading=self.anchorHeading
    local scale=1.8
    if authored and harbour then
        heading=headingOf(harbour.mx-harbour.x,harbour.my-harbour.y)
        scale=math.max(0.4,harbour.r*self.zoom*1.1/200)
    end
    local k=scale/1.8
    renderer:drawPath(ellipse(anchor.x,anchor.y+22*k,52*k,22*k),self.ringPaint)
    -- The sprite's waterline sits at 120,178 of its 240x280 frame, the same
    -- anchor the chart uses, so the hull rides the ring at any scale.
    drawHull(self,renderer,anchor,scale,heading)
    drawWalker(self,renderer)
end
function draw(self: World,renderer: Renderer)
    ensureArt(self)
    local w,h=self.size.x,self.size.y
    renderer:drawPath(rect(w,h),self.seaPaint)

    renderer:save()
    renderer:clipPath(rect(w,h))
    drawWaves(self,renderer)
    renderer:save()
    renderer:transform(Mat2D.withTranslation(w*0.5,h*0.5)*Mat2D.withScale(self.zoom,self.zoom)*Mat2D.withTranslation(-self.camX,-self.camY))
    if self.level==1 then drawShoreWorld(self,renderer) else drawChartWorld(self,renderer) end
    renderer:restore()
    if self.level==0 then drawChartOverlay(self,renderer)
    elseif self.level==2 then drawWatersOverlay(self,renderer)
    else drawShoreOverlay(self,renderer) end
    renderer:restore()
end
-- Zooming moves between the atlas and the waters (offline): zoomed in on the
-- atlas to the waters the ship is in, the waters take over; zoomed out of
-- the waters below WATERS_EXIT of their fit, the atlas does. The two share
-- world units, so a pinch carries straight on across the change.
local function zoomView(self: World,factor: number,focus: Vector)
    self.glide=nil
    local offline=self.ui==nil or self.ui.serverState.value==0
    if offline and self.level==2 and self.zoom*factor<fitZoom(self)*WATERS_EXIT then
        leaveWaters(self,true,false)
        if self.ui then self.ui.logText.value='The chart of the whole sea. Zoom in on your ship\'s waters to take the helm again.' end
    end
    zoomAt(self,factor,focus)
    if offline and self.level==0 and factor>1 and not onPassage(self) then
        -- Over the ship's waters: under the fingers, or mid-screen. An
        -- island near the edge of the sea is never mid-screen on the chart.
        local index=watersOf(self.shipAt)
        local over=watersOf(toWorld(self,focus))==index or watersOf(Vector.xy(self.camX,self.camY))==index
        if index>0 and self.zoom>=watersEntryZoom(self,index)*0.999 and over then
            enterWaters(self,index,true,false)
            if self.ui then self.ui.logText.value='In '..islands[index].name..' waters. '..watersHint(index) end
        end
    end
end
local function inTapHud(self: World,point: Vector): boolean
    -- Panels are drawn in front of the chart, so a press under one must not
    -- also count as a tap on the water behind it. A hidden card takes up no
    -- room: with the menus away the whole chart is steerable.
    local size=self.size
    if point.y<80 then return true end
    if point.y>size.y-104 then return true end
    local cardUp=self.mode~=0 or self.panel>0
    if cardUp and point.x>size.x-312 and point.y<size.y-150 then return true end
    return false
end
function pointerDown(self: World,event: PointerEvent)
    if inTapHud(self,event.position) then return end
    endGlide(self)
    if self.dragId>=0 and event.id~=self.dragId then
        self.pinchId=event.id
        self.pinchX,self.pinchY=event.position.x,event.position.y
        self.pinchStartDistance=math.max(1,math.sqrt((event.position.x-self.lastX)^2+(event.position.y-self.lastY)^2))
        self.pinchStartZoom=self.zoom
        self.lastMidX,self.lastMidY=(event.position.x+self.lastX)*0.5,(event.position.y+self.lastY)*0.5
        self.dragging=true
        event:hit()
        return
    end
    self.dragId=event.id
    self.dragging=false
    self.pressX,self.pressY=event.position.x,event.position.y
    self.lastX,self.lastY=event.position.x,event.position.y
    event:hit()
end
function pointerMove(self: World,event: PointerEvent)
    if self.dragId<0 then return end
    if self.pinchId>=0 then
        if event.id==self.pinchId then
            self.pinchX,self.pinchY=event.position.x,event.position.y
        elseif event.id==self.dragId then
            self.lastX,self.lastY=event.position.x,event.position.y
        else
            return
        end
        local distance=math.max(1,math.sqrt((self.pinchX-self.lastX)^2+(self.pinchY-self.lastY)^2))
        local midX,midY=(self.pinchX+self.lastX)*0.5,(self.pinchY+self.lastY)*0.5
        local low=if self.level==2 then fitZoom(self)*WATERS_EXIT*0.98 else fitZoom(self)
        local target=clamp(self.pinchStartZoom*distance/self.pinchStartDistance,low,maxZoom(self))
        zoomView(self,target/self.zoom,Vector.xy(midX,midY))
        self.camX-=(midX-self.lastMidX)/self.zoom
        self.camY-=(midY-self.lastMidY)/self.zoom
        focusAt(self,self.camX,self.camY)
        self.lastMidX,self.lastMidY=midX,midY
        syncCamera(self)
        event:hit()
        return
    end
    local dx,dy=event.position.x-self.lastX,event.position.y-self.lastY
    if not self.dragging and math.abs(event.position.x-self.pressX)+math.abs(event.position.y-self.pressY)>10 then
        self.dragging=true
    end
    if self.dragging then
        self.camX-=dx/self.zoom
        self.camY-=dy/self.zoom
        focusAt(self,self.camX,self.camY)
        syncCamera(self)
    end
    self.lastX,self.lastY=event.position.x,event.position.y
    event:hit()
end
function pointerUp(self: World,event: PointerEvent)
    if event.id~=self.dragId and event.id~=self.pinchId then return end
    local wasPinching=self.pinchId>=0
    if wasPinching then
        self.pinchId=-1
        self.dragId=-1
        self.dragging=false
        self.lastTapTime=-1
        event:hit()
        return
    end
    if event.id~=self.dragId then return end
    if not self.dragging then
        local now=self.elapsed
        local doubleTap=now-self.lastTapTime<0.32 and math.abs(event.position.x-self.lastTapX)+math.abs(event.position.y-self.lastTapY)<40
        if doubleTap then
            zoomView(self,1.9,event.position)
            self.lastTapTime=-1
            refresh(self)
        else
            self.lastTapTime=now
            self.lastTapX,self.lastTapY=event.position.x,event.position.y
            if self.level==0 then
                tapChart(self,toWorld(self,event.position))
            elseif self.level==2 then
                tapWaters(self,event.position)
            else
                tapShore(self,toWorld(self,event.position))
            end
        end
    end
    self.dragId=-1
    self.dragging=false
    event:hit()
end
function pointerExit(self: World,event: PointerEvent)
    if event.id==self.dragId or event.id==self.pinchId then
        self.dragId=-1
        self.pinchId=-1
        self.dragging=false
    end
end
function pointerScroll(self: World,event: ScrollEvent)
    if inTapHud(self,event.position) then return end
    zoomView(self,math.exp(-event.delta.y*0.002),event.position)
    refresh(self)
    event:hit()
end
return function(context: Context): Layout<World>
    return {
        ui = nil,
        volcano = late(),
        ship = late(),
        green = nil,
        crown = nil,
        walker = late(),
        shipN = late(), shipNE = late(), shipE = late(), shipSE = late(), shipS = late(),
        facingArt={},
        walkerN = late(), walkerNE = late(), walkerE = late(), walkerSE = late(), walkerS = late(),
        walkerFacingArt={},
        map1 = late(), map2 = late(), map3 = late(), map4 = late(), map5 = late(), map6 = late(),
        mapArt={},
        islandArt=nil,greenArt=nil,crownArt=nil,shipArt=nil,walkerArt=nil,
        size=Vector.xy(1280,640),elapsed=0,playing=false,speed=1,ticks=0,watchTime=0,
        selected=1,mode=0,
        level=0,island=0,watersIsland=0,returnLevel=0,camX=32000,camY=20000,zoom=0.0416,
        savedX=32000,savedY=20000,savedZoom=0.0416,
        watersX=32000,watersY=20000,watersZoom=0.0416,cameraReady=false,glide=nil,
        voyage={},stageAt=0,holdUntil=0,gateLane=0,traffic={},gateLabels={},
        shipAt=dockWorld(1),chartShip=dockWorld(1),shipHeading=4,anchorHeading=4,
        courseLegs={},courseLength=0,courseAt=0,courseActive=false,courseIsland=0,
        courseFrom=Vector.xy(0,0),courseTo=Vector.xy(0,0),
        pendingIsland=0,pendingUntil=0,lastShipTo=0,
        shoreIsland=0,shoreShoal=nil,shoreSand=nil,shoreLand=nil,siteName='',panel=1,
        walkAt=dockWorld(1),walkTarget=nil,walking=false,
        dragId=-1,dragging=false,pressX=0,pressY=0,lastX=0,lastY=0,
        pinchId=-1,pinchX=0,pinchY=0,pinchStartDistance=0,pinchStartZoom=0,lastMidX=0,lastMidY=0,
        lastTapTime=-1,lastTapX=0,lastTapY=0,
        destination=1,sailing=false,labels={},liveInitialized=false,
        fleet={},counts={},waterLabels={},laneLabels={},
        deepPaint=Paint.with({color=Color.rgba(16,92,112,130),feather=2400}),
        shoalPaint=Paint.with({color=Color.rgba(126,214,196,92)}),
        shoalEdge=Paint.with({color=Color.rgba(214,246,232,110)}),
        trunkPaint=Paint.with({color=Color.rgba(247,229,178,210),style='stroke',thickness=2.6,cap='round'}),
        lanePaint=Paint.with({color=Color.rgba(247,229,178,140),style='stroke',thickness=1.8,cap='round'}),
        verdantPaint=Paint.with({color=Color.rgb(112,168,98)}),
        granitePaint=Paint.with({color=Color.rgb(150,154,140)}),
        watersPaint=Paint.with({color=Color.rgba(214,242,233,70),style='stroke',thickness=1.4,cap='round'}),
        buoyPaint=Paint.with({color=Color.rgb(247,229,178)}),
        veilPaint=Paint.with({color=Color.rgba(14,58,72,120)}),
        edgePaint=Paint.with({color=Color.rgba(247,229,178,170),style='stroke',thickness=2,cap='round'}),
        holdPaint=Paint.with({color=Color.rgba(247,229,178,200),style='stroke',thickness=2}),
        flagPaint=Paint.with({color=Color.rgb(246,240,221)}),
        flagEdge=Paint.with({color=Color.rgba(24,63,67,200),style='stroke',thickness=1.2,join='round'}),
        flagPole=Paint.with({color=Color.rgb(242,245,218),style='stroke',thickness=1.6,cap='round'}),
        battlePaint=Paint.with({color=Color.rgba(232,98,64,220),style='stroke',thickness=2}),
        markPaint=Paint.with({color=Color.rgba(246,240,221,120)}),
        markEdge=Paint.with({color=Color.rgb(246,240,221),style='stroke',thickness=1.4}),
        wavePaint=Paint.with({color=Color.rgba(173,230,216,54),style='stroke',thickness=1.3,cap='round'}),
        routePaint=Paint.with({color=Color.rgba(247,229,178,200)}),
        foamPaint=Paint.with({color=Color.rgba(203,243,218,130),style='stroke',thickness=2,cap='round'}),
        shallows=Paint.with({color=Color.rgba(85,191,174,110)}),
        ringPaint=Paint.with({color=Color.rgba(246,211,139,190),style='stroke',thickness=1.4}),
        landPaint=Paint.with({color=Color.rgb(143,181,122)}),
        sandPaint=Paint.with({color=Color.rgb(214,199,160)}),
        rockPaint=Paint.with({color=Color.rgb(110,127,114)}),
        forestPaint=Paint.with({color=Color.rgb(116,160,116)}),
        marshPaint=Paint.with({color=Color.rgb(132,158,132)}),
        snowPaint=Paint.with({color=Color.rgb(176,192,178)}),
        emberPaint=Paint.with({color=Color.rgb(146,122,112)}),
        townPaint=Paint.with({color=Color.rgb(186,96,72)}),
        seaPaint=Paint.with({color=Color.rgb(37,143,152)}),
        -- A soft pool under the captain so a dark sprite still reads as a
        -- person standing on the shore rather than a smudge on the terrain.
        shadowPaint=Paint.with({color=Color.rgba(16,33,44,64)}),
        init = init,
        resize = resize,
        advance = advance,
        draw = draw,
        pointerDown = pointerDown,
        pointerMove = pointerMove,
        pointerUp = pointerUp,
        pointerExit = pointerExit,
        pointerScroll = pointerScroll,
    }
end
