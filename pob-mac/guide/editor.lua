-- Shared palette and primitives for the Lua renderer. Coordinates are logical
-- pixels, like those used by PoB's existing controls and cursor hit tests.
local ui = {
	ink = "^x10141A", panel = "^x171D25", elevated = "^x202833",
	line = "^x323A45", text = "^xEDF1F6", muted = "^xAEB9C7",
	gold = "^xE3BF7C", active = "^x302A22", warm = "^x655338"
}
local floor, min, max = math.floor, math.min, math.max

function ui.round(x, y, w, h, r)
	if w <= 0 or h <= 0 then return end
	r = min(r or 5, floor(w/2), floor(h/2))
	if r < 2 then DrawImage(nil,x,y,w,h); return end
	local inset, start = r, 0
	for i = 0, r do
		local dx = floor(r - math.sqrt(r*r - (r-i-0.5)^2) + 0.5)
		if dx ~= inset then
			if i > start then
				DrawImage(nil,x+inset,y+start,w-2*inset,i-start)
				DrawImage(nil,x+inset,y+h-i,w-2*inset,i-start)
			end
			inset, start = dx, i
		end
	end
	DrawImage(nil,x,y+start,w,h-2*start)
end

function ui.panelBox(x,y,w,h,fill,border,r)
	SetDrawColor(border or ui.line)
	ui.round(x,y,w,h,r or 7)
	SetDrawColor(fill or ui.panel)
	ui.round(x+1,y+1,w-2,h-2,(r or 7)-1)
end

-- 16px outline icons for the editor's nine views.
local paths = {
	TREE={{8,13,8,8,3,5,3,2},{8,8,13,5,13,2},{6,12,10,12,10,15,6,15,6,12}},
	SKILLS={{1,6,5,2,11,2,15,6,8,15,1,6,15,6},{5,2,6,6,8,15,10,6,11,2}},
	ITEMS={{8,1,14,4,13,10,8,15,3,10,2,4,8,1,8,14}},
	CALCS={{2,14,2,9,4,9,4,14,2,14},{7,14,7,5,9,5,9,14,7,14},{12,14,12,2,14,2,14,14,12,14}},
	CONFIG={{1,4,5,4},{8,4,15,4},{5,2,8,2,8,6,5,6,5,2},{1,12,9,12},{12,12,15,12},{9,10,12,10,12,14,9,14,9,10}},
	PARTY={{1,14,1,11,3,9,8,9,10,11,10,14},{4,3,7,3,8,5,7,7,4,7,3,5,4,3},{11,3,13,4,13,6,11,7},{12,9,15,11,15,14}},
	COMPARE={{1,5,14,5,10,1},{15,11,2,11,6,15}},
	NOTES={{3,1,13,1,13,15,3,15,3,1},{5,5,11,5},{5,8,11,8},{5,11,9,11}},
	IMPORT={{8,1,8,10},{4,6,8,10,12,6},{2,10,2,14,14,14,14,10}},
}
function ui.icon(key,x,y)
	for _,p in ipairs(paths[key]) do
		for i=1,#p-2,2 do
			local a,b,c,d=x+p[i],y+p[i+1],x+p[i+2],y+p[i+3]
			local length=math.sqrt((c-a)^2+(d-b)^2)
			local u,v=(d-b)*0.76/length,(a-c)*0.76/length
			DrawImageQuad(nil,a+u,b+v,c+u,d+v,c-u,d-v,a-u,b-v)
		end
	end
end
function ui.tab(key,text,x,y,w,h,selected,hover)
	local size = w < 83 and 14 or 16
	local x0 = floor(x+(w-DrawStringWidth(size,"VAR",text)-22)/2)
	if selected or hover then
		ui.panelBox(x+2,y+4,w-4,h-8,selected and ui.active or ui.elevated,selected and ui.warm or ui.line,6)
	end
	SetDrawColor(selected and ui.gold or hover and ui.text or ui.muted)
	ui.icon(key,x0,y+floor((h-16)/2))
	DrawString(x0+22,y+floor((h-size)/2),"LEFT",size,"VAR",text)
end

function ui.vitals(output)
	for i,pair in ipairs({{"생명력","Life","^xEDAFA4"},{"마나","Mana","^xA7C3FF"},{"보호막","EnergyShield","^xA3E1DF"}}) do
		local x=12+(i-1)*98
		ui.panelBox(x,94,92,56,ui.panel,ui.line,8)
		SetDrawColor(pair[3])
		DrawString(x+10,101,"LEFT",13,"VAR",pair[1])
		SetDrawColor(ui.text)
		local text=tostring(floor(output[pair[2]] or 0)):reverse():gsub("(%d%d%d)","%1,"):reverse():gsub("^,","")
		DrawString(x+10,120,"LEFT",19,"VAR BOLD",text)
	end
end

function ui.points(control,x,y,w,h)
	local list = control.points
	if not list then return end
	local width = min(floor(w/#list),115)
	for i,entry in ipairs(list) do
		local left = x+(i-1)*width
		local title = width>=88 and entry[1] or width>=64 and entry[2] or ""
		local size = width>=88 and 15 or width>=57 and 13 or 11
		local str = title..entry[3]..entry[4].."/"..entry[5]
		if DrawStringWidth(size,"VAR",str)>width-4 then str=entry[3]..entry[4].."/"..entry[5] end
		SetDrawColor(ui.muted)
		DrawString(left+floor(width/2),y+floor((h-size)/2),"CENTER_X",size,"VAR",str)
		if i<#list then
			SetDrawColor(ui.line)
			DrawImage(nil,left+width-1,y+6,1,h-12)
		end
	end
end

-- Group by stable PoB stat keys, independent of translation and of which
-- values happen to be non-zero. Detail rows keep their breakdown metadata.
local groups = {
	Str="능력치", TotalEHP="생존력", Spirit="자원과 회복",
	Evasion="방어", FireResist="원소 · 카오스 저항", EffectiveMovementSpeedMod="이동과 효과",
	FullDPS="전체 피해",
}
function ui.group(stat,previous)
	return groups[stat] or previous
end
function ui.arrange(box)
	local rows, section = {}, nil
	local originals=box.allRows
	for _,row in ipairs(originals) do
		if row[1] then
			local name=row.section or section
			if name and name~=section then
				section=name
				rows[#rows+1]={height=32,heading=name}
			end
			if not (section and box.folded[section]) then
				if row[2] then row.height=24 end
				rows[#rows+1]=row
			end
		end
	end
	box.list=rows
	box.hoveredLine=nil
end

function ui.heading(box,row,y,w,hover)
	SetDrawColor(hover and ui.active or ui.elevated)
	ui.round(2,y+2,w-4,28,5)
	SetDrawColor(ui.gold)
	DrawString(11,y+8,"LEFT",15,"VAR BOLD",row.heading)
	DrawImage(nil,w-22,y+15,10,1.5)
	if box.folded[row.heading] then DrawImage(nil,w-18,y+11,1.5,10) end
end
return ui
