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

-- Translate only the tooltip. Keep PoB's original warning keys for deduplication
-- and use the current locale even if the user switched after the last calculation.
local warnings = {
	["Your unreserved Spirit is negative"]="정신력 점유량이 최대 정신력을 초과합니다.",
	["Your unreserved Mana is negative"]="마나 점유량이 최대 마나를 초과합니다.",
	["Your unreserved Life is below 1"]="점유 후 남은 생명력이 1 미만입니다.",
	["You have too many passive points allocated"]="배정한 패시브 포인트가 한도를 초과합니다.",
	["You have too many ascendancy points allocated"]="배정한 전직 포인트가 한도를 초과합니다.",
	["You have too many secondary ascendancy points allocated"]="배정한 보조 전직 포인트가 한도를 초과합니다.",
	["You do not have enough Accuracy for Precise Technique"]="정확한 기술을 적용하기에 정확도가 부족합니다.",
	["You cannot pay Life costs of skills while You have Energy Shield and have Eternal Life allocated"]=
		"영원한 생을 할당한 상태에서 에너지 보호막이 남아 있으면 생명력으로 스킬 비용을 지불할 수 없습니다.",
}
local attributes = { Strength="힘", Dexterity="민첩", Intelligence="지능" }
local resources = {
	Life="생명력", Mana="마나", ["Runic Ward"]="룬 수호", Rage="격노", ["Energy Shield"]="에너지 보호막",
	["Energy Shield and Mana"]="에너지 보호막 및 마나", ["Unreserved life%"]="비점유 생명력 비율", ["Unreserved Mana%"]="비점유 마나 비율",
}
local damage = {
	bleed="출혈", ignite="점화", ["burning ground"]="용암 지대", poison="중독", ["caustic ground"]="부식성 지대",
	dot="지속", ["full dot"]="전체 지속", ["minion bleed"]="소환수 출혈", ["minion ignite"]="소환수 점화",
	["minion poison"]="소환수 중독", ["minion dot"]="소환수 지속",
}
local function names(text)
	if not PobToolsTranslateDisplay then return text end
	return (text:gsub("[^,]+",function(part)
		local space, name = part:match("^(%s*)(.*)$")
		return space..(PobToolsTranslateDisplay(name) or name)
	end))
end
function ui.warning(text)
	if type(text) ~= "string" or (PobToolsGetTranslate and not PobToolsGetTranslate()) then return text end
	if warnings[text] then return warnings[text] end
	local attr, target = text:match("^You do not meet the (%a+) requirement of (.+)$")
	if attributes[attr] then
		if target == "your total "..attr.." support gems." then target = attributes[attr].." 보조 젬 전체" end
		return attributes[attr].." 요구치 미충족  ·  "..names(target)
	end
	local points, set = text:match("^You have (%d+) Weapon set (%d+) passives available$")
	if points then return "무기 세트 "..set.."에 패시브 포인트를 "..points.."점 더 배정할 수 있습니다." end
	points, set = text:match("^You have allocated (%d+) too many weapon set (%d+) passives$")
	if points then return "무기 세트 "..set.."에 패시브 포인트를 "..points.."점 초과 배정했습니다." end
	local kind = text:lower():match("^(.+) dps exceeds in game limit$")
	if damage[kind] then return damage[kind].." 초당 피해가 게임 내 한도를 초과합니다." end
	local pool, skills = text:match("^You do not have enough (.-) to use: (.+)$")
	if resources[pool] then return resources[pool].." 부족으로 사용 불가  ·  "..names(skills) end
	local count, limit = text:match("^Enabled charms exceed available charm slots %((%d+) enabled, (%d+) available%).$")
	if count then return "호신부 슬롯이 부족합니다. "..count.."개 활성화, 최대 "..limit.."개" end
	local jewel = text:match("^You are exceeding jewel limit with the jewel (.+)$")
	if jewel then return "주얼 장착 한도 초과  ·  "..names(jewel) end
	local augment = text:match("^You are exceeding augment limit with: (.+)$")
	if augment then return "증강물 장착 한도 초과  ·  "..names(augment) end
	local group = text:match("^You have too many gems in your (.+) socket group$")
	if group then return "홈 그룹의 젬 개수 초과  ·  "..names(group) end
	local gem, maxGems, extra = text:match("^You have too many (.+) lineage support gems allocated%. Max allowed is (%d+)%.(.*)$")
	if gem then
		local where = extra:match("^ Locations: (.+)$")
		return "혈통 보조 젬 한도 초과  ·  "..names(gem).." (최대 "..maxGems.."개)"..(where and "  ·  "..names(where) or "")
	end
	limit, count = text:match("^You have too many gem groups allocated%. Max allowed is (%d+)%. You have (%d+) non%-item/non%-granted gem groups allocated%.$")
	if limit then return "젬 그룹 한도 초과  ·  직접 배정한 그룹 "..count.."개, 최대 "..limit.."개" end
	return text
end

function ui.detachFile(build)
	build.dbFileName, build.libraryTitle, build.trashed = false, nil, true
end

function ui.confirmTrash(build)
	local bridge, path = require("poeguide"), build.dbFileName
	if not path then return end
	local stamp = bridge.editorTrash(path)
	local function failed()
		main:OpenMessagePopup("삭제 실패", "휴지통으로 옮기지 못했습니다. 파일 변경 여부와 폴더 권한을 확인하세요.")
	end
	if not stamp then return failed() end
	local function fit(text)
		text = text:gsub("%c", " "):gsub("%^", "＾")
		local utf8 = require("lua-utf8")
		local n = utf8.len(text)
		if DrawStringWidth(16,"VAR",text) <= 462 then return text end
		repeat
			n = floor(n * 0.8)
			local short = utf8.sub(text,1,floor(n/2)).."…"..utf8.sub(text,-math.ceil(n/2))
			if DrawStringWidth(16,"VAR",short) <= 462 then return short end
		until n <= 2
		return "…"
	end
	local function label(y,text)
		return new("LabelControl"):LabelControl(nil,{0,y,0,16},text)
	end
	local relative = path:sub(1,#main.buildPath) == main.buildPath and path:sub(#main.buildPath+1) or path
	local controls = {
		label(30,ui.gold..fit(build.libraryTitle or build.buildName)),
		label(53,ui.muted..fit(relative)),
		label(88,"XML 파일과 카드 정보를 함께 휴지통으로 옮깁니다."),
		label(111,ui.muted.."편집 중인 내용은 화면에 남으며 다시 저장할 수 있습니다."),
	}
	controls.cancel = new("ButtonControl"):ButtonControl(nil,{-80,149,88,28},"취소",function()
		main:ClosePopup()
	end)
	controls.confirm = new("ButtonControl"):ButtonControl(nil,{50,149,148,28},"^xFFB7AD휴지통으로 이동",function()
		main:ClosePopup()
		if build.dbFileName ~= path or not bridge.editorTrash(path,stamp) then return failed() end
		ui.detachFile(build)
	end)
	controls.confirm.overSizeText = -4
	main:OpenPopup(510,200,"이 빌드를 삭제할까요?",controls,"cancel",nil,"cancel")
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
