-- The authored art: instancing the input artboards, and which one each
-- island and token draws.
local Atlas = require('atlas')
local Types = require('chart/types')
local Geometry = require('chart/geometry')
type Island = Atlas.Island
type World = Types.World
local clamp = Geometry.clamp
local islands: { Island } = Atlas.islands
-- The island's chart art, or nil when its slot is empty.
local function islandArtFor(self: World,index: number): Artboard<{}>?
    return self.chartArt[index]
end

local function art(artboard: Artboard<{}>,renderer: Renderer,x: number,y: number,scale: number,mirror: boolean?)
    renderer:save()
    renderer:transform(Mat2D.withTranslation(x,y)*Mat2D.withScale(if mirror then -scale else scale,scale))
    artboard:draw(renderer)
    renderer:restore()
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
    if self.shipArt==nil then self.shipArt=instanceOf(self.ship) end
    if self.walkerArt==nil then self.walkerArt=instanceOf(self.walker) end
    local facings={self.shipN,self.shipNE,self.shipE,self.shipSE,self.shipS}
    local walkers={self.walkerN,self.walkerNE,self.walkerE,self.walkerSE,self.walkerS}
    local charts={self.chart1,self.chart2,self.chart3,self.chart4,self.chart5,self.chart6,self.chart7,
        self.chart8,self.chart9,self.chart10,self.chart11,self.chart12,self.chart13,self.chart14}
    local maps={self.map1,self.map2,self.map3,self.map4,self.map5,self.map6,self.map7,
        self.map8,self.map9,self.map10,self.map11,self.map12,self.map13,self.map14}
    for i=1,#islands do
        if self.chartArt[i]==nil then
            local made=instanceOf(charts[i])
            if made then self.chartArt[i]=made end
        end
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
            if made then
                self.walkerFacingArt[i]=made
                local walk=made:animation('Walk')
                if walk then self.walkerWalk[i]=walk end
                local idle=made:animation('Idle')
                if idle then self.walkerIdle[i]=idle end
            end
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
-- Strides a second; a stride is two steps. The captain crosses an island
-- faster than legs his size could carry him, so the cadence is set by eye
-- rather than by the ground covered, and the feet slide a little.
local STRIDES_PER_SECOND=2.2
-- The authored facing a heading draws (1-5): headings 5-7 are 3-1 mirrored.
local function walkerFacing(heading: number): number
    return (if heading<=4 then heading else 8-heading)+1
end
-- Poses the captain's facing for this frame. Walk runs while he walks; when
-- he stops it finishes the step he is in, to the next of its rest poses (a
-- quarter and three quarters through), and Idle takes over from that same
-- pose. Each facing's timelines key the same properties, so whichever one
-- was set last decides the whole pose.
local function poseWalker(self: World,seconds: number)
    if self.walking then
        self.stride=(self.stride+seconds*STRIDES_PER_SECOND)%1
        self.resting=false
    elseif not self.resting then
        local rest=if self.stride<0.25 then 0.25 elseif self.stride<0.75 then 0.75 else 1.25
        local at=self.stride+seconds*STRIDES_PER_SECOND
        if at>=rest then
            self.stride=rest%1
            self.resting=true
            self.idleStart=true
        else
            self.stride=at
        end
    end
    local index=walkerFacing(self.shipHeading)
    local facing=self.walkerFacingArt[index]
    if facing==nil then return end
    if self.resting then
        local idle=self.walkerIdle[index]
        if idle then
            if self.idleStart then
                idle:setTime(0)
                self.idleStart=false
            else
                idle:advance(seconds)
            end
        end
    else
        local walk=self.walkerWalk[index]
        if walk then walk:setTimePercentage(self.stride) end
    end
    facing:advance(0)
end
-- Stands the captain still with his feet together, as on landing.
local function standWalker(self: World)
    self.stride=0.25
    self.resting=true
    self.idleStart=true
end
return {
    islandArtFor=islandArtFor, art=art, ensureArt=ensureArt, ensureWalker=ensureWalker, authoredMap=authoredMap, captainScale=captainScale,
    walkerFacing=walkerFacing, poseWalker=poseWalker, standWalker=standWalker,
}
