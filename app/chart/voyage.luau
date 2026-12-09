-- Courses and voyages: the stages of a passage and the ship's place on them.
local Atlas = require('atlas')
local Types = require('chart/types')
local Geometry = require('chart/geometry')
local Sea = require('chart/sea')
type Island = Atlas.Island
type Lane = Atlas.Lane
type Leg = Types.Leg
type Stage = Types.Stage
type World = Types.World
local alongLegs = Geometry.alongLegs
local courseLengthOf = Geometry.courseLengthOf
local octilinear = Geometry.octilinear
local TRAVEL_BASE = Sea.TRAVEL_BASE
local dockWorld = Sea.dockWorld
local edgeToward = Sea.edgeToward
local laneRoute = Sea.laneRoute
local laneSailed = Sea.laneSailed
local legsThrough = Sea.legsThrough
local watersCourse = Sea.watersCourse
local watersOf = Sea.watersOf
local watersPath = Sea.watersPath
local islands: { Island } = Atlas.islands
local lanes: { Lane } = Atlas.lanes
local routes: { [number]: { number } } = Atlas.routes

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

local function atDock(self: World,index: number): boolean
    local dock=dockWorld(index)
    local dx,dy=dock.x-self.shipAt.x,dock.y-self.shipAt.y
    return math.sqrt(dx*dx+dy*dy)<900
end
-- The port whose harbour the ship lies in, or 0 at sea.
local function portAt(self: World): number
    for i=1,#islands do
        if islands[i].settled and atDock(self,i) then return i end
    end
    return 0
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
local function gateName(self: World): string
    local stage=self.voyage[self.stageAt-1]
    return if stage and stage.lane~=0 then lanes[math.abs(stage.lane)].name else 'the lane'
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
return {
    coursePoint=coursePoint, layCourse=layCourse, clearCourse=clearCourse, atDock=atDock, planVoyage=planVoyage, onPassage=onPassage,
    gateName=gateName, passageFact=passageFact,
}
