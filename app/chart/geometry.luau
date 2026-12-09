-- Small shape and maths helpers with no state: paths, clamp, list items,
-- the eight headings, courses as legs, and dashes.
local Types = require('chart/types')
type Leg = Types.Leg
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
return {
    ellipse=ellipse, rect=rect, clamp=clamp, itemNumber=itemNumber, itemColor=itemColor, headingOf=headingOf,
    octilinear=octilinear, courseLengthOf=courseLengthOf, alongLegs=alongLegs, dashed=dashed,
}
