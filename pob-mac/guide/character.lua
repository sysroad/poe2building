-- The web view sees display fields and opaque row numbers only. OAuth, the
-- response payload and the draft XML stay in PoB until the user saves or opens.
local json = require("dkjson")
local guide = require("poeguide")
local state, draft, generation, changed, sequence = {}, nil, nil, false, 0
local function update(phase, message)
	state.phase, state.message = phase, message
	state.provider = main.api.provider
	changed = true
end
local function reset(message)
	sequence = sequence + 1
	state, draft, generation = { revision = sequence }, nil, main.api.generation
	update("account", message)
end
local function failed(body, err)
	if err == "Response code: 403" then return "계정의 캐릭터 조회 권한을 확인해 주세요." end
	if err == "Response code: 429" then
		return "요청이 많습니다. " .. math.max(1, (tonumber(body) or 0) - os.time()) .. "초 후 다시 시도하세요."
	end
	return "캐릭터 정보를 가져오지 못했습니다. 잠시 후 다시 시도하세요."
end
local function list()
	reset()
	local request = sequence
	update("loading")
	main.api:DownloadCharacterList("poe2", function(body, err)
		if request ~= sequence or generation ~= main.api.generation then return end
		if err then return update("list", failed(body, err)) end
		local data = type(body) == "string" and json.decode(body)
		if type(data) ~= "table" or type(data.characters) ~= "table" then
			return update("list", "캐릭터 목록을 읽지 못했습니다.")
		end
		local rows, map = {}, main.tree[latestTreeVersion].internalAscendNameMap
		for i, c in ipairs(data.characters) do
			if type(c) == "table" and type(c.name) == "string" and type(c.class) == "string" and type(c.league) == "string" then
				local class = map[c.class] and map[c.class].ascendClass.name or c.class
				rows[#rows+1] = { id = #rows+1, name = c.name, league = c.league, class = class, level = tonumber(c.level) or 0 }
			end
		end
		state.rows = rows
		update("list", #rows == 0 and "이 계정에서 PoE 2 캐릭터를 찾지 못했습니다." or nil)
	end)
end

local function buildDraft(c, chosen, options)
	assert(type(c) == "table" and c.name == chosen.name and type(c.class) == "string")
	assert(type(c.level) == "number" and c.level >= 1 and c.level <= 100)
	assert(type(c.passives) == "table" and type(c.equipment) == "table")
	c.league = c.league or chosen.league
	-- A new build has its own controls, tree, gear and skill sets. Import the
	-- class even when the user excluded allocated nodes.
	local build = LoadModule("Modules/Build")
	build:Init(false, chosen.name)
	local tab = build.importTab
	tab.lastRealm, tab.lastLeague, tab.lastCharacterHash = "PoE2", c.league, common.sha1(c.name)
	if not options.tree then c.passives, c.jewels = {}, {} end
	c.jewels = c.jewels or {}
	for _, key in ipairs({ "hashes", "specialisations", "skill_overrides", "quest_stats", "jewel_data" }) do
		c.passives[key] = c.passives[key] or {}
	end
	tab:ImportPassiveTreeAndJewels(c)
	if not options.gear then c.equipment = {} end
	c.skills = options.skills and c.skills or {}
	if options.gear or options.skills then
		tab.controls.charImportItemsIgnoreWeaponSwap.state = options.skipSwap == true
		tab:ImportItemsAndSkills(c)
	end
	wipeGlobalCache()
	build.outputRevision = build.outputRevision + 1
	build.calcsTab:BuildOutput()
	build:RefreshStatList()
	local xml = assert(build:SaveDB("code"))
	local warning = type(tab.charImportStatus) == "string" and tab.charImportStatus:match("(%d+) unrecognised gem")
	return xml, warning and ("인식하지 못한 젬 "..warning.."개를 제외했습니다.")
end

local function prepare(cmd)
	local chosen = state.rows and state.rows[cmd.id]
	if not chosen or cmd.revision ~= state.revision or not (cmd.tree or cmd.gear or cmd.skills) then return end
	state.selected = chosen
	local request = sequence
	update("importing")
	main.api:DownloadCharacter("poe2", chosen.name, function(body, err)
		if request ~= sequence or generation ~= main.api.generation then return end
		if err then return update("list", failed(body, err)) end
		local ok, xml, warning = pcall(function()
			local data = json.decode(body)
			return buildDraft(data.character, chosen, cmd)
		end)
		wipeGlobalCache()
		local current = main.modes.BUILD
		current.spec:SetWindowTitleWithBuildClass()
		if not ok then return update("list", "이 캐릭터를 PoB로 변환할 수 없습니다. 선택 항목을 확인하세요.") end
		draft = xml
		update("done", warning)
	end)
end

local function command(cmd)
	local action = cmd.action
	if action == "status" then
		changed = true
		if state.phase == "account" and main.api.provider then list() end
	elseif action == "logout" then
		main.api:ResetDetails()
		reset()
	elseif action == "login" and state.phase == "account" and not main.api.pending and
			(cmd.provider == "ggg" or cmd.provider == "kakao") then
		update("authorizing")
		main.api:FetchAuthToken(function(_, err)
			if main.api.provider then list() else reset(err or "로그인에 실패했습니다.") end
		end, cmd.provider)
		generation = main.api.generation
	elseif action == "refresh" and state.phase == "list" then list()
	elseif action == "prepare" and state.phase == "list" then prepare(cmd)
	elseif action == "back" and state.phase == "done" then
		draft, state.selected, state.saved = nil, nil, nil
		update("list")
	elseif action == "save" and draft and state.phase == "done" and not state.saved then
		state.saved = guide.saveCharacter(draft, state.selected.name)
		if state.saved then update("done") else update("done", "저장하지 못했습니다. 보관함 폴더의 쓰기 권한을 확인하세요.") end
	elseif action == "open" and draft and state.phase == "done" then
		local saved = state.saved
		return saved or state.selected.name, saved and main.buildPath..saved..".xml" or nil, draft
	end
end

return function()
	local message = guide.characterPoll()
	if not generation and not message then return end
	if main.api.tokenExpiry and os.time() >= main.api.tokenExpiry then main.api:ResetDetails() end
	if generation ~= main.api.generation then
		local expired = generation and not main.api.provider and not main.api.pending
		reset(expired and "연결이 종료되었습니다. 다시 로그인하세요." or nil)
		if main.api.provider then list() end
	end
	if message then
		local cmd = json.decode(message)
		if type(cmd) == "table" then
			local title, path, xml = command(cmd)
			if title then return title, path, xml end
		end
	end
	if state.phase == "authorizing" and main.api.exchanging then update("exchanging") end
	if changed then
		changed = false
		guide.renderCharacter(json.encode(state))
	end
end
