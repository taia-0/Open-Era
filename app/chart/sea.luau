-- Where things are at sea: docks, lanes, island waters, passages, and an
-- island's coastline and harbour. Functions of the atlas, never of a frame.
local Atlas = require('atlas')
local Types = require('chart/types')
local Geometry = require('chart/geometry')
type Island = Atlas.Island
type Lane = Atlas.Lane
type Leg = Types.Leg
type Route = Types.Route
local clamp = Geometry.clamp
local courseLengthOf = Geometry.courseLengthOf
local headingOf = Geometry.headingOf
local octilinear = Geometry.octilinear
local MAP_W = Atlas.MAP_W
local MAP_H = Atlas.MAP_H
local islands: { Island } = Atlas.islands
local coasts: { { number } } = Atlas.coasts
local lanes: { Lane } = Atlas.lanes
local routes: { [number]: { number } } = Atlas.routes

-- The preview compresses both sea clocks so a voyage can be watched: the
-- lanes and open sea at TRAVEL_BASE world units a second, island waters at
-- LIVE_PREVIEW. The server will run the design's LANE_RATE (10) and
-- LIVE_RATE (200); LANE_RATE prices a lane on the gate card.
local TRAVEL_BASE = 1500.0
local LIVE_PREVIEW = 1500.0
local LANE_RATE=10
-- Island waters and the sailing ring inside them, as fractions of an island's
-- width: `islandWaters` (0.55 x 0.4 x WATERS_SCALE 1.6) and `SAILING_RING` in
-- src/world/atlas.ts. RING_STEP is one step of arc along the ring.
local WATERS_X,WATERS_Y=0.88,0.64
local RING_X,RING_Y=0.72,0.52
local function dockWorld(index: number): Vector
    local isl=islands[clamp(index,1,#islands)]
    return Vector.xy(isl.x+isl.w*0.16,isl.y+isl.w*0.22)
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
return {
    TRAVEL_BASE=TRAVEL_BASE, LIVE_PREVIEW=LIVE_PREVIEW, WATERS_X=WATERS_X, WATERS_Y=WATERS_Y, dockWorld=dockWorld, islandAt=islandAt,
    laneCurve=laneCurve, legsThrough=legsThrough, watersPath=watersPath, watersOf=watersOf, edgeToward=edgeToward, laneEnd=laneEnd,
    firstLane=firstLane, laneSailed=laneSailed, laneMinutes=laneMinutes, watersHint=watersHint, laneRoute=laneRoute, passageAt=passageAt,
    watersCourse=watersCourse, coastRadius=coastRadius, shorePath=shorePath, harbours=harbours, landPoint=landPoint, watersEdge=watersEdge,
}
