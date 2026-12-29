-- Native macOS guide. The library and the native editor share the configured Builds directory.
local ok, guide = pcall(require, "poeguide")
if not ok then ConPrintf("Guide could not load: %s", tostring(guide)); return end
-- Give the AppKit run loop time to paint the library and handle input while
-- Lua builds the editor. Everything touching GL or Lua stays on this thread.
local started, boot, editorReady
local init, shutdown = launch.OnInit, launch.OnExit
local function advance(self)
	local ok, err = coroutine.resume(boot)
	if not ok then
		self.bootStep, boot = nil, nil
		error(err)
	end
	if coroutine.status(boot) == "dead" then self.bootStep, boot = nil, nil end
end
if guide.ready then
	function launch:OnInit(...)
		RenderInit("DPI_AWARE")
		self.rendererReady = true
		local home = assert(os.getenv("POB_MAC_USER_DIR")) .. "/"
		started = home .. "Builds/"
		local settings = require("xml").LoadXMLFile(home .. "Settings.xml")
		if settings and settings[1] and settings[1].elem == "PathOfBuilding2" then
			for _, node in ipairs(settings[1]) do
				if type(node) == "table" and node.elem == "Misc" and node.attrib.buildPath then
					started = node.attrib.buildPath
				end
			end
		end
		guide.start(started)
		SetEditorCovered(guide.visible())
		local args, tick = {...}, GetTime()
		self.bootStep = function()
			if GetTime() - tick >= 14 then
				coroutine.yield()
				tick = GetTime()
			end
		end
		boot = coroutine.create(function() init(self, unpack(args)) end)
	end
	function launch:OnExit(...)
		if not boot then return shutdown(self, ...) end
	end
end
local canExit = launch.CanExit
function launch:CanExit(...)
	if boot then return true end
	local yes = canExit(self, ...)
	if not yes and guide.visible() then guide.editor() end
	return yes
end
for _, key in ipairs({"OnKeyDown", "OnKeyUp", "OnChar"}) do
	local handler = launch[key]
	launch[key] = function(self, ...)
		if not boot and not guide.visible() then return handler(self, ...) end
	end
end
local character = guide.characterPoll and dofile("i18n/character.lua")
local original = launch.OnFrame
local nextView, previousView, requestedTitle, lastFile, refreshTitle
function launch:OnFrame(...)
	if boot then
		advance(self)
		if boot then return end
	end
	local covered = guide.visible()
	SetEditorCovered(covered)
	self.desktopCovered = covered and main and (not editorReady or not main.newMode)
	original(self, ...)
	if not editorReady then
		editorReady = true
		if guide.ready then guide.ready() end
		function launch:CheckForUpdate(background)
			if not background then guide.update() end
		end
	end
	if self.promptMsg then guide.editor() return end
	if not main or not main.mode or not main.popups then return end
	-- Keep open edits in memory. Saving the detached build must ask for a new file.
	local current = main.modes.BUILD
	if guide.deleted then
		for path in guide.deleted do
			if current.dbFileName and current.dbFileName:gsub("\\", "/") == path then
				BuildUI.detachFile(current)
				lastFile = nil
			end
		end
	end
	if started ~= main.buildPath and main.buildPath then
		guide.start(main.buildPath)
		started = main.buildPath
	end
	if main.mode == "LIST" and not main.newMode then
		main:SetMode("BUILD", false, "Unnamed build")
		guide.library()
		return
	end
	local characterTitle, characterPath, draft
	if character and main.mode == "BUILD" and not main.newMode then
		characterTitle, characterPath, draft = character()
		if characterTitle then guide.editor() end
	end
	if guide.visible() then refreshTitle = true return end
	if main.popups[1] or main.newMode then return end
	if refreshTitle or current.dbFileName ~= lastFile then
		lastFile, refreshTitle = current.dbFileName, false
		current.libraryTitle = guide.cardTitle(lastFile)
	end
	if nextView and main.mode == "BUILD" and current.importTab then
		current.viewMode = nextView
		current.importTab:RefreshAuthStatus()
		nextView = nil
	end
	local opened = requestedTitle and current.buildName == requestedTitle
	guide.mode(not character and main.mode == "BUILD" and current.viewMode == "IMPORT", opened, current.characterLevel)
	if opened then requestedTitle = nil end
	local action, title, path = guide.poll()
	if characterTitle then action, title, path = "build", characterTitle, characterPath end
	if action == "editor" then
		if main.mode ~= "BUILD" then
			main:SetMode("BUILD", false, "Unnamed build")
		elseif current.viewMode == "IMPORT" then
			current.viewMode = previousView or "TREE"
		end
	elseif action == "character" then
		if main.mode == "BUILD" then
			if current.viewMode ~= "IMPORT" then previousView = current.viewMode end
			current.viewMode = "IMPORT"
			current.importTab:RefreshAuthStatus()
		else
			main:SetMode("BUILD", false, "Unnamed build")
			nextView = "IMPORT"
		end
	elseif action == "build" or action == "new" then
		if path and main.mode == "BUILD" and current.dbFileName == path then return end
		local function open()
			main:OpenBuild(path or false, title or "Unnamed build", not path and draft or nil, nil, nil, function()
				requestedTitle = title
				nextView, previousView = "TREE", nil
			end)
		end
		if main.mode == "BUILD" and current.unsaved then
			main:OpenConfirmPopup("다른 빌드 열기", "저장하지 않은 변경 사항이 사라집니다.\n기존 빌드를 유지하려면 취소 후 먼저 저장하세요.", "계속", open)
		else
			open()
		end
	end
end
