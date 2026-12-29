-- Exercise the packaged worker, without network access or changes to a real profile.
local realRequire = require
dofile("HeadlessWrapper.lua")
main.userPath = assert(os.getenv("POB_TEST_DIR")) .. "/"
local source = assert(os.getenv("POB_TEST_TREES"))
local function read(path)
	local f = assert(io.open(path, "rb"))
	local content = f:read("*a")
	f:close()
	return content
end
local xml = read(arg[0]:gsub("treecache.lua$", "roundtrip.xml"))
local legacy = xml:gsub('treeVersion="1_0"', 'treeVersion="0_1"')
local nextJob, requests, response = nil, {}, "offline"
local curl = { INFO_RESPONSE_CODE = 1 }
function curl.easy()
	local easy = {}
	function easy:setopt() return true end
	function easy:setopt_url(url) self.url = url end
	function easy:setopt_writefunction(fn) self.write = fn end
	function easy:perform()
		local name = assert(self.url:match("^https://raw%.githubusercontent%.com/PathOfBuildingCommunity/PathOfBuilding%-PoE2/e149e23ace8f0af29a50b385d0703c28b3b74701/src/TreeData/0_1/([%w_.%-]+)$"))
		requests[#requests+1] = name
		if response == "offline" then return nil end
		local chunk = read(source .. "/0_1/" .. name)
		if response == "corrupt" then chunk = "!" .. chunk:sub(2) end
		return self.write(chunk)
	end
	function easy:getinfo() return 200 end
	function easy:close() end
	return easy
end
function LaunchSubScript(script, functions, _, ...)
	assert(functions == "TreeProgress" and not nextJob)
	local args, id = {...}, {}
	local worker = assert(loadstring(script))
	setfenv(worker, setmetatable({require=function(name)
		if name == "lcurl.safe" then return curl end
		return realRequire(name)
	end}, {__index = _G}))
	nextJob = function()
		nextJob = nil
		launch:OnSubFinished(id, worker(unpack(args)))
	end
	return id
end
loadBuildFromXML(xml, "Current")
assert(not nextJob and build.spec.treeVersion == "1_0")
build.characterLevel = 90
local function unchanged()
	assert(not main.newMode and build.buildName == "Current" and build.characterLevel == 90)
	assert(not launch.promptMsg, tostring(launch.promptMsg))
end
loadBuildFromXML(xml:gsub('treeVersion="1_0"', 'treeVersion="../0_1"'), "Invalid")
assert(not nextJob and #main.popups == 1)
main:ClosePopup()
unchanged()
for _, failure in ipairs({"offline","corrupt","cancel"}) do
	response = failure
	main:SetMode("BUILD", false, "Legacy", legacy)
	assert(nextJob and #main.popups == 1)
	unchanged()
	if failure == "cancel" then main.popups[1].controls.cancel:Click() end
	nextJob()
	unchanged()
	if failure ~= "cancel" then
		assert(#main.popups == 1)
		main:ClosePopup()
	end
	assert(#main.popups == 0 and not io.open(main.userPath .. "TreeCache/0_1/tree.lua.part", "rb"))
end
assert(#requests == 2)
print("PASS no request for 1.0, invalid versions, offline, checksum failure and cancellation preserve the open build")

response = "ok"
main:SetMode("BUILD", false, "Legacy", legacy)
nextJob()
runCallback("OnFrame")
assert(build.spec.treeVersion == "0_1" and #requests == 3 and requests[3] == "tree.lua")
assert(build:SaveDB("code"):find('treeVersion="0_1"', 1, true))
local path = main.userPath .. "TreeCache/0_1/tree.lua"
local original = read(path)
local function replace(text)
	local f = assert(io.open(path, "wb"))
	assert(f:write(text))
	f:close()
end
replace("error('invalid tree')")
local ok, errorText = pcall(main.treeCache.readTree, main.treeCache, "0_1")
assert(not ok and errorText:find("checksum mismatch", 1, true))
replace(original)
response = "offline"
main.treeCache = dofile("i18n/treecache.lua")
local complete
local mixed = legacy:gsub('</Tree>', '<Spec treeVersion="1_0"/><Spec treeVersion="0_1"/><Spec treeVersion="0_5"/></Tree>')
main.treeCache:withBuild(mixed, function() complete = true end)
nextJob()
assert(not complete and nextJob)
nextJob()
assert(complete and not nextJob and #requests == 3 and not launch.promptMsg)
main.treeCache:withBuild(legacy:gsub('treeVersion="0_1"', ''), function() complete = 2 end)
assert(complete == 2 and not nextJob)
print("PASS missing file repair, 0.1 load/save, pre-execution checksum and offline multi-tree reuse")
