-- Drawing an island's terrain: its map, landmarks and the captain.
local Atlas = require('atlas')
local Types = require('chart/types')
local Geometry = require('chart/geometry')
local Sea = require('chart/sea')
local Camera = require('chart/camera')
local Art = require('chart/art')
local DrawSea = require('chart/draw_sea')
type Island = Atlas.Island
type Landmark = Atlas.Landmark
type Terrain = Atlas.Terrain
type World = Types.World
local clamp = Geometry.clamp
local ellipse = Geometry.ellipse
local headingOf = Geometry.headingOf
local harbours = Sea.harbours
local shorePath = Sea.shorePath
local toScreen = Camera.toScreen
local art = Art.art
local authoredMap = Art.authoredMap
local captainScale = Art.captainScale
local ensureWalker = Art.ensureWalker
local walkerFacing = Art.walkerFacing
local drawHull = DrawSea.drawHull
local MAP_W = Atlas.MAP_W
local islands: { Island } = Atlas.islands
local landmarks: { Landmark } = Atlas.landmarks
local islandTerrain: { Terrain } = Atlas.islandTerrain
local function buildShore(self: World,index: number)
    if self.shoreIsland==index and self.shoreLand~=nil then return end
    self.shoreIsland=index
    self.shoreShoal=shorePath(index,1.07)
    self.shoreSand=shorePath(index,1.0)
    self.shoreLand=shorePath(index,0.93)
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
local function drawWalker(self: World,renderer: Renderer)
    ensureWalker(self)
    local at=toScreen(self,self.walkAt)
    local scale=captainScale(self)
    local k=scale/0.75
    renderer:drawPath(ellipse(at.x,at.y-3*k,34*k,13*k),self.shadowPaint)
    -- Ashore `shipHeading` follows the captain. The facings stand on artboard
    -- point (120,250) and pose themselves from their own Walk and Idle
    -- timelines (art.luau `poseWalker`); headings 5-7 are the authored 3-1
    -- mirrored.
    local heading=self.shipHeading
    local facing=self.walkerFacingArt[walkerFacing(heading)]
    if facing then
        local mirror=heading>4
        art(facing,renderer,if mirror then at.x+120*scale else at.x-120*scale,at.y-250*scale,scale,mirror)
    elseif self.walkerArt then
        -- The single-artboard fallback has no legs to move, so it bobs.
        local bob=if self.walking then math.abs(math.sin(self.elapsed*7))*2.5 else 0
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
return {
    buildShore=buildShore, drawShoreWorld=drawShoreWorld, drawShoreOverlay=drawShoreOverlay,
}
