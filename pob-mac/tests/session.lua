-- Run with PoB's own HeadlessWrapper from PathOfBuilding-PoE2/src.
local testPath = assert(os.getenv("POB_TEST_DIR")) .. "/"
dofile("HeadlessWrapper.lua")
assert(build, "PoB startup failed")
main.userPath = testPath
newBuild()
local tab, api = build.importTab, main.api
local controls = tab.controls
local issuer, state, challenge, nextId, done
local aborted, pendingRequest
local base64, sha, json = require("base64"), require("sha2"), require("dkjson")
local access, refresh = "test-only-access-token", "test-only-refresh-token"
local char = {
	name = "가나다", league = "Standard", class = "Ranger", level = 12,
	passives = { hashes = {} }, jewels = {},
	equipment = { { inventoryId = "Boots", name = "", typeLine = "Rough Greaves",
		baseType = "Rough Greaves", frameType = 0, ilvl = 3, id = "fake-item" } },
	skills = { { typeLine = "Lightning Arrow", socketedItems = {},
		properties = { { name = "Level", values = { { "1", 0 } } } } } }
}
SetForeground = function() end
LaunchSubScript = function(script, funcs, subs, url, nonce)
	assert(script:find("127.0.0.1", 1, true) and subs == "OpenURL")
	assert(url:find(issuer .. "/oauth/authorize?", 1, true) == 1)
	if issuer:find("kakao") then
		assert(url:find("scope=account%3Acharacters&", 1, true))
	end
	assert(url:find("code_challenge_method=S256", 1, true))
	challenge = assert(url:match("code_challenge=([^&]+)"))
	assert(#challenge == 43 and #nonce == 43 and nonce ~= state and url:match("state=([^&]+)") == nonce)
	state, nextId = nonce, (nextId or 500) + 1
	return nextId
end
IsSubScriptRunning = function(id) return id == nextId end
AbortSubScript = function(id) aborted = id end
local failure, delay
function launch:DownloadPage(url, cb, params)
	assert(params.private)
	if url == issuer .. "/oauth/token" then
		assert(params.body:find("code=dummy%2Bcode%3D&", 1, true))
		assert(params.body:find("redirect_uri=http%3A%2F%2Flocalhost%3A49082&", 1, true))
		local verifier = assert(params.body:match("code_verifier=([%w_%-]+)$"))
		local expected = base64.encode(sha.hex_to_bin(sha.sha256(verifier))):gsub("%+","-"):gsub("/","_"):gsub("=+$","")
		assert(#verifier == 43 and expected == challenge)
		local response = { body = json.encode({ access_token = access, refresh_token = refresh,
			expires_in = 300, token_type = "bearer", scope = "account:characters" }) }
		if delay then pendingRequest = function() cb(response) end
		elseif failure == "scope" then cb({body = '{"token_type":"bearer","expires_in":300,"access_token":"X","scope":"account:profile"}'})
		else cb(response) end
		return
	end
	assert(params.header == "Authorization: Bearer " .. access .. "\nAccept-Language: en")
	local root = "https://api.pathofexile.com/character/poe2"
	local status = failure or 200
	local header = "HTTP/2 " .. status .. "\r\n\r\n"
	if failure then return cb({ header = header, body = "{}" }, "Response code: " .. status) end
	if url == root then
		cb({ header = header, body = json.encode({ characters = { char } }) })
	else
		assert(url == root .. "/%EA%B0%80%EB%82%98%EB%8B%A4")
		cb({ header = header, body = json.encode({ character = char }) })
	end
end
local function begin(ggg)
	tab:RefreshAuthStatus()
	assert(tab.charImportMode == "AUTHENTICATION")
	issuer = ggg and "https://www.pathofexile.com" or "https://poe.kakaogames.com"
	local button = ggg and controls.authenticateButton or controls.kakaoLogin
	button:Click()
	assert(api.pending and controls.cancelLogin:IsShown() and not button:IsEnabled())
	done = launch.subScripts[nextId].callback
end
local function finish()
	done("dummy+code=", nil, state, 49082)
end
local function cleared()
	assert(not api.authToken and not api.provider and not api.tokenExpiry and not api.refreshToken and not api.pending)
end
local function checkFile()
	local f = assert(io.open(testPath .. "Settings.xml", "r"))
	local text = f:read("*a")
	f:close()
	assert(text:find("PathOfBuilding2",1,true))
	for _, value in ipairs({access,refresh,"sessionID","authToken","refreshToken","tokenExpiry"}) do
		assert(not text:find(value,1,true), "unexpected credential in Settings.xml")
	end
end
begin()
controls.cancelLogin:Click()
assert(aborted == nextId)
finish()
cleared()
begin()
done("dummy",nil,"wrong-state",49082)
cleared()
begin()
done(nil,"timeout")
cleared()
begin()
failure = "scope"
finish()
cleared()
failure,delay = nil,true
begin()
finish()
controls.cancelLogin:Click()
pendingRequest()
cleared()
delay = false
print("PASS cancel, stale callbacks, PKCE, state, timeout, scope")
begin()
finish()
assert(tab.charImportMode == "SELECTCHAR" and api.provider == "kakao" and not api:TradeToken())
assert(controls.charSelect.list[1].char.name == char.name)
controls.charImportTree:Click()
assert(build.characterLevel == 12 and build.spec.curClassName == "Ranger",tostring(build.spec.curClassName))
controls.charImportItems:Click()
local xml = build:SaveDB("code")
assert(xml:find("Rough Greaves",1,true) and xml:find("Lightning Arrow",1,true))
assert(xml:find('lastLeague="Standard"',1,true))
assert(not xml:find(access,1,true) and not xml:find(refresh,1,true))
assert(not api.refreshToken)
main:SaveSettings()
checkFile()
print("PASS Korean name, class/level, boots, skill, build XML and Settings.xml")
controls.logoutApiButton:Click()
cleared()
assert(not tab.lastCharList and #controls.charSelect.list == 0)
begin(true)
finish()
assert(api:TradeToken() == access)
api.tokenExpiry = os.time()-1
tab:RefreshAuthStatus()
cleared()
begin()
failure = 401
finish()
cleared()
failure = 403
begin()
finish()
assert(tab.charImportMode == "GETACCOUNTNAME")
controls.logoutApiButton:Click()
cleared()
failure = nil
begin()
finish()
assert(api.authToken == access)
main:Shutdown()
cleared()
checkFile()
print("PASS logout, global provider, expiry, HTTP 401/403, shutdown")
