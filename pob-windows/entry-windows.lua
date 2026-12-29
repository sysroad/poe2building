-- One process, two event loops. The only exchanged data are window IDs,
-- PoB paths, titles, commands and the current view. Auth stays inside PoB.
local ffi = require("ffi")
local json = require("dkjson")
local bridge = ffi.cast("int (*)(int, const char*, char*, int)", tonumber(arg[1]))
local home, base = arg[2], arg[3]
arg = { [0] = arg[0] }
local getenv = os.getenv
local environment = { POB_GAME = "poe2", POB_USER_DIR = home, SG_BASE_PATH = base }
os.getenv = function(k) return environment[k] or getenv(k) end
GetUserPath = function() return (home:match("^(.*)/[^/]+$")) end

ffi.cdef[[
    void *glfwGetCurrentContext(void);
    void *glfwGetWin32Window(void *);
]]
local glfw = ffi.load("glfw3")
local buf = ffi.new("char[65536]")
local function query(op, text)
    local n = bridge(op, text, buf, ffi.sizeof(buf))
    if n > 0 then return ffi.string(buf, n) end
end
local function send(op, text) return bridge(op, text, nil, 0) end
local lastMode, deferredOpen, attached
package.preload.poeguide = function()
    local function attach(path)
        local context = glfw.glfwGetCurrentContext()
        if context == nil then return end
        local window = glfw.glfwGetWin32Window(context)
        local id = tonumber(ffi.cast("uintptr_t", window))
        send(0, string.format("%.0f", id) .. "\n" .. path)
        attached = true
    end
    return {
        start = attach,
        visible = function() return send(1) == 1 end,
        editor = function()
            -- A startup error can precede guide.start. Keep its diagnostic in the host.
            if not attached then attach(home .. "/Builds/") end
            send(2)
        end,
        library = function() send(3) end,
        show = function() send(4) end,
        update = function() send(5) end,
        mode = function(import)
            if import ~= lastMode then send(6, import and "1" or "0"); lastMode = import end
        end,
        cardTitle = function(path)
            if type(path) == "string" then return query(7, path) end
        end,
        characterPoll = function()
            -- A modal already open in the editor must be dismissed before
            -- guide.lua consumes a one-frame character draft.
            if deferredOpen then
                if send(1) == 1 then
                    deferredOpen = nil
                elseif main.popups[1] then
                    return
                else
                    local pending = deferredOpen
                    deferredOpen = nil
                    return pending
                end
            end
            local message = query(9)
            if message and main.popups[1] and json.decode(message).action == "open" then
                deferredOpen = message
                send(2)
                return
            end
            return message
        end,
        deleted = function() return query(12) end,
        editorTrash = function(path, modified)
            local answer = query(13, json.encode({path=path, modified=modified}))
            if modified then return answer == "ok" end
            return tonumber(answer)
        end,
        renderCharacter = function(state) send(10, state) end,
        saveCharacter = function(xml, title)
            return query(11, json.encode({ xml = xml, title = title }))
        end,
        poll = function()
            local data = query(8)
            if data then
                local msg = json.decode(data)
                return msg.action, msg.title, msg.path
            end
        end
    }
end
dofile("entry.lua")
-- The shell checks our own release feed. Do not update the underlying engine separately.
launch.CheckForUpdate = function(_, background) if not background then send(5) end end
dofile("i18n/guide.lua")
