-- Drawing the waters view: preview traffic, gates and the veil past the
-- waters edge.
local Atlas = require('atlas')
local Types = require('chart/types')
local Geometry = require('chart/geometry')
local Sea = require('chart/sea')
local Camera = require('chart/camera')
local DrawSea = require('chart/draw_sea')
type Island = Atlas.Island
type Lane = Atlas.Lane
type Box = Types.Box
type World = Types.World
local alongLegs = Geometry.alongLegs
local clamp = Geometry.clamp
local dashed = Geometry.dashed
local ellipse = Geometry.ellipse
local LIVE_PREVIEW = Sea.LIVE_PREVIEW
local laneEnd = Sea.laneEnd
local watersEdge = Sea.watersEdge
local CARD_CLEAR = Camera.CARD_CLEAR
local toScreen = Camera.toScreen
local drawCourse = DrawSea.drawCourse
local drawFleet = DrawSea.drawFleet
local drawLanes = DrawSea.drawLanes
local drawMark = DrawSea.drawMark
local drawPorts = DrawSea.drawPorts
local drawShip = DrawSea.drawShip
local islands: { Island } = Atlas.islands
local lanes: { Lane } = Atlas.lanes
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
return {
    drawWatersOverlay=drawWatersOverlay,
}
