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
local Types = require('chart/types')
local Geometry = require('chart/geometry')
local Sea = require('chart/sea')
local Camera = require('chart/camera')
local Voyage = require('chart/voyage')
local Art = require('chart/art')
local DrawSea = require('chart/draw_sea')
local DrawWaters = require('chart/draw_waters')
local DrawShore = require('chart/draw_shore')
type Island = Atlas.Island
type Region = Atlas.Region
type Lane = Atlas.Lane
type Landmark = Atlas.Landmark
type Stage = Types.Stage
type World = Types.World
local clamp = Geometry.clamp
local courseLengthOf = Geometry.courseLengthOf
local headingOf = Geometry.headingOf
local itemColor = Geometry.itemColor
local itemNumber = Geometry.itemNumber
local octilinear = Geometry.octilinear
local rect = Geometry.rect
local LIVE_PREVIEW = Sea.LIVE_PREVIEW
local TRAVEL_BASE = Sea.TRAVEL_BASE
local dockWorld = Sea.dockWorld
local edgeToward = Sea.edgeToward
local firstLane = Sea.firstLane
local islandAt = Sea.islandAt
local landPoint = Sea.landPoint
local laneEnd = Sea.laneEnd
local laneMinutes = Sea.laneMinutes
local laneRoute = Sea.laneRoute
local legsThrough = Sea.legsThrough
local passageAt = Sea.passageAt
local watersCourse = Sea.watersCourse
local watersHint = Sea.watersHint
local watersOf = Sea.watersOf
local watersPath = Sea.watersPath
local WATERS_EXIT = Camera.WATERS_EXIT
local endGlide = Camera.endGlide
local fitZoom = Camera.fitZoom
local focusAt = Camera.focusAt
local glideFrom = Camera.glideFrom
local initialCamera = Camera.initialCamera
local islandCamera = Camera.islandCamera
local maxZoom = Camera.maxZoom
local syncCamera = Camera.syncCamera
local toScreen = Camera.toScreen
local toWorld = Camera.toWorld
local watersEntryZoom = Camera.watersEntryZoom
local zoomAt = Camera.zoomAt
local atDock = Voyage.atDock
local clearCourse = Voyage.clearCourse
local coursePoint = Voyage.coursePoint
local gateName = Voyage.gateName
local layCourse = Voyage.layCourse
local onPassage = Voyage.onPassage
local passageFact = Voyage.passageFact
local planVoyage = Voyage.planVoyage
local ensureArt = Art.ensureArt
local poseWalker = Art.poseWalker
local standWalker = Art.standWalker
local drawChartOverlay = DrawSea.drawChartOverlay
local drawChartWorld = DrawSea.drawChartWorld
local drawWaves = DrawSea.drawWaves
local drawWatersOverlay = DrawWaters.drawWatersOverlay
local buildShore = DrawShore.buildShore
local drawShoreOverlay = DrawShore.drawShoreOverlay
local drawShoreWorld = DrawShore.drawShoreWorld
local islands: { Island } = Atlas.islands
local landmarks: { Landmark } = Atlas.landmarks
local regions: { Region } = Atlas.regions
local lanes: { Lane } = Atlas.lanes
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
-- Seconds a ship holds at a gate before her standing order applies. The
-- design's hold is about 30 s at 1x; the preview's is shorter.
local HOLD_SECONDS=4
local GLIDE_SECONDS=0.5
local WALK_SPEED = 900.0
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
    standWalker(self)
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
    self.shipArt=self.ship:instance()
    if self.walker then self.walkerArt=self.walker:instance() end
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
    if self.level==1 then poseWalker(self,seconds) end
    return true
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
        ship = late(),
        walker = late(),
        shipN = late(), shipNE = late(), shipE = late(), shipSE = late(), shipS = late(),
        facingArt={},
        walkerN = late(), walkerNE = late(), walkerE = late(), walkerSE = late(), walkerS = late(),
        walkerFacingArt={},walkerWalk={},walkerIdle={},
        chart1 = late(), chart2 = late(), chart3 = late(), chart4 = late(), chart5 = late(), chart6 = late(), chart7 = late(),
        chart8 = late(), chart9 = late(), chart10 = late(), chart11 = late(), chart12 = late(), chart13 = late(), chart14 = late(),
        map1 = late(), map2 = late(), map3 = late(), map4 = late(), map5 = late(), map6 = late(), map7 = late(),
        map8 = late(), map9 = late(), map10 = late(), map11 = late(), map12 = late(), map13 = late(), map14 = late(),
        chartArt={}, mapArt={},
        shipArt=nil,walkerArt=nil,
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
        walkAt=dockWorld(1),walkTarget=nil,walking=false,stride=0.25,resting=true,idleStart=true,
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
