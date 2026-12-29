-- Only appended to the disposable Windows test directory AFTER the ZIP is closed.
-- Keep the real PoB listener, subscript callbacks, HTTP transport and UI bridge.
local fixture = "http://127.0.0.1:FIXTURE_PORT"
local callbackClient
local function trace(label)
    local f = io.open(os.getenv("SG_BASE_PATH") .. "/lua-progress.txt", "a")
    if f then f:write(label .. "\n"); f:close() end
end
trace("fixture ready")
function OpenURL(url)
    trace("oauth callback")
    assert(url:match("^https://poe%.kakaogames%.com/oauth/authorize%?"))
    local port = assert(tonumber(url:match("localhost%%3A(%d+)$")))
    local state = assert(url:match("&state=([%w_-]+)&"))
    callbackClient = assert(require("socket").tcp4())
    callbackClient:settimeout(3)
    assert(callbackClient:connect("127.0.0.1", port))
    assert(callbackClient:send("GET /?code=fixture&state=" .. state .. " HTTP/1.1\r\nHost: localhost:" .. port .. "\r\n\r\n"))
end
local download = launch.DownloadPage
function launch:DownloadPage(url, callback, params)
    if not (params and params.private) then return download(self, url, callback, params) end
    if url == "https://poe.kakaogames.com/oauth/token" then
        assert(callbackClient:receive("*a"):find("200 OK",1,true))
        callbackClient:close()
        if os.getenv("GITHUB_ACTIONS") == "true" then
            trace("recycle test")
            local bridge = require("poeguide")
            local name = assert(bridge.saveCharacter("<PathOfBuilding2><Build level='20' className='Ranger'/></PathOfBuilding2>", "QA 편집기"))
            local path = main.buildPath .. name .. ".xml"
            local stamp = assert(bridge.editorTrash(path))
            assert(not bridge.editorTrash(path, stamp - 1))
            assert(bridge.editorTrash(path, stamp) and not bridge.editorTrash(path))
        end
        trace("TLS probe")
        -- Probe Schannel in the same private worker without any login data.
        local probe = "https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/e149e23ace8f0af29a50b385d0703c28b3b74701/src/GameVersions.lua"
        return download(self, probe, function(response, err)
            if err then return callback(nil, err) end
            assert(response.body:find("treeVersionList",1,true))
            download(self, fixture .. "/token", callback, params)
        end, {private = true})
    end
    if url:match("^https://api%.pathofexile%.com/character/poe2/[^/]+$") then
        return download(self, fixture .. "/character", callback, params)
    end
    assert(url == "https://api.pathofexile.com/character/poe2")
    return download(self, fixture .. "/characters", callback, params)
end

-- Verify the running editor, not just the WebView's selected tab.
local frame = launch.OnFrame
local bridge = require("poeguide")
local direct, saved, confirmed, prompt, startTime
local frames = 0
function launch:OnFrame(...)
    frame(self, ...)
    if self.promptMsg and not prompt then
        prompt = true
        trace("Lua prompt " .. tostring(self.promptMsg):sub(1,500))
    end
    if saved and startTime and not bridge.visible() then
        frames = frames + 1
        if frames == 12 then
            trace("12 visible editor frames in " .. (GetTime() - startTime) .. " ms")
            assert(io.open(os.getenv("POB_USER_DIR") .. "/saved.ok", "w")):close()
            startTime = nil
        end
    end
    if saved or not main or main.mode ~= "BUILD" or main.newMode or bridge.visible() then return end
    local b = main.modes.BUILD
    if not b or b.characterLevel ~= 50 or b.buildName ~= "시험" then return end
    if direct and not confirmed and main.popups[1] then
        assert(main.popups[1].controls.confirm)
        confirmed = true
        main.popups[1].controls.confirm:Click()
        return
    end
    if not direct and not b.dbFileName and b.unsaved then
        direct = true
    elseif confirmed and b.dbFileName and not b.unsaved then
        saved = true
    else
        return
    end
    assert(b.spec.curClassName == "Ranger")
    local xml = b:SaveDB("code")
    assert(xml:find("Rough Greaves", 1, true) and xml:find("Lightning Arrow", 1, true))
    assert(not xml:find("fixture_only", 1, true))
    trace(saved and "saved verified" or "direct verified")
    if saved then
        startTime = GetTime()
    else
        assert(io.open(os.getenv("POB_USER_DIR") .. "/direct.ok", "w")):close()
    end
end
