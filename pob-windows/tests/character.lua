-- Only appended to the disposable Windows test directory AFTER the ZIP is closed.
-- Keep the real PoB listener, subscript callbacks, HTTP transport and UI bridge.
local fixture = "http://127.0.0.1:FIXTURE_PORT"
local callbackClient
function OpenURL(url)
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
        -- Probe Schannel in the same private worker without any login data.
        local probe = "https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/e149e23ace8f0af29a50b385d0703c28b3b74701/src/GameVersions.lua"
        return download(self, probe, function(response, err)
            if err then return callback(nil, err) end
            assert(response.body:find("treeVersionList",1,true))
            download(self, fixture .. "/token", callback, params)
        end, {private = true})
    end
    assert(url == "https://api.pathofexile.com/character/poe2")
    return download(self, fixture .. "/characters", callback, params)
end
