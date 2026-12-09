-- The camera: framing, zoom limits, the glide between the atlas and the
-- waters, and moving between world and screen points.
local Atlas = require('atlas')
local Types = require('chart/types')
local Geometry = require('chart/geometry')
local Sea = require('chart/sea')
type Island = Atlas.Island
type Region = Atlas.Region
type World = Types.World
local clamp = Geometry.clamp
local WATERS_X = Sea.WATERS_X
local WATERS_Y = Sea.WATERS_Y
local WORLD_W = Atlas.WORLD_W
local WORLD_H = Atlas.WORLD_H
local MAP_W = Atlas.MAP_W
local MAP_H = Atlas.MAP_H
local islands: { Island } = Atlas.islands
local regions: { Region } = Atlas.regions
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

local function islandCamera(self: World,index: number)
    self.zoom=math.min(fitZoom(self)*2.2,maxZoom(self))
    local isl=islands[clamp(index,1,#islands)]
    focusAt(self,isl.ax,isl.ay)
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
return {
    CARD_CLEAR=CARD_CLEAR, WATERS_EXIT=WATERS_EXIT, fitZoom=fitZoom, maxZoom=maxZoom, watersEntryZoom=watersEntryZoom, focusAt=focusAt,
    toScreen=toScreen, toWorld=toWorld, syncCamera=syncCamera, zoomAt=zoomAt, initialCamera=initialCamera, islandCamera=islandCamera,
    glideFrom=glideFrom, endGlide=endGlide,
}
