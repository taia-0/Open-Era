-- Drawing the atlas: the sea, chart islands, lanes, ports, ships and names.
local Atlas = require('atlas')
local Types = require('chart/types')
local Geometry = require('chart/geometry')
local Sea = require('chart/sea')
local Camera = require('chart/camera')
local Art = require('chart/art')
type Island = Atlas.Island
type Region = Atlas.Region
type Water = Atlas.Water
type Lane = Atlas.Lane
type Landmark = Atlas.Landmark
type Terrain = Atlas.Terrain
type Box = Types.Box
type World = Types.World
local clamp = Geometry.clamp
local dashed = Geometry.dashed
local ellipse = Geometry.ellipse
local itemColor = Geometry.itemColor
local itemNumber = Geometry.itemNumber
local WATERS_X = Sea.WATERS_X
local WATERS_Y = Sea.WATERS_Y
local coastRadius = Sea.coastRadius
local dockWorld = Sea.dockWorld
local laneCurve = Sea.laneCurve
local passageAt = Sea.passageAt
local watersEdge = Sea.watersEdge
local fitZoom = Camera.fitZoom
local toScreen = Camera.toScreen
local art = Art.art
local islandArtFor = Art.islandArtFor
local MAP_W = Atlas.MAP_W
local MAP_H = Atlas.MAP_H
local islands: { Island } = Atlas.islands
local landmarks: { Landmark } = Atlas.landmarks
local islandTerrain: { Terrain } = Atlas.islandTerrain
local regions: { Region } = Atlas.regions
local shoals: { Water } = Atlas.shoals
local deeps: { Water } = Atlas.deeps
local lanes: { Lane } = Atlas.lanes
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
return {
    drawWaves=drawWaves, drawHull=drawHull, drawShip=drawShip, drawChartWorld=drawChartWorld, drawCourse=drawCourse, drawMark=drawMark,
    drawFleet=drawFleet, drawPorts=drawPorts, drawLanes=drawLanes, drawChartOverlay=drawChartOverlay,
}
