-- Runs on PoB's subscript thread. No build, character or account data is passed.
local dir, version, index, searchPath, cert, proxy = ...
package.path = searchPath
local sha256 = require("sha2").sha256
local revision = assert(index:match("^(%x+)\n"))
local base = "https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/" ..
	revision .. "/src/TreeData/" .. version .. "/"
local files, total = {}, 0
for row in index:gmatch("[^\n]+") do
	local v, name, size, hash = row:match("^(%d+_%d+) ([%w_.%-]+) (%d+) (%x+)$")
	if v == version then
		size = tonumber(size)
		files[#files + 1] = { name = name, size = size, hash = hash }
		total = total + size
	end
end
assert(total > 0)

local function valid(path, asset)
	local f = io.open(path, "rb")
	if not f then return false end
	local digest = sha256()
	local size = f:seek("end")
	if size == asset.size and f:seek("set", 0) then
		for chunk in function() return f:read(131072) end do digest(chunk) end
	end
	f:close()
	return size == asset.size and digest() == asset.hash
end

local easy, curl
local done = 0
local function fetch(path, asset)
	if not easy then
		curl = require("lcurl.safe")
		easy = assert(curl.easy())
		if not (jit and jit.os == "Windows") then assert(easy:setopt(curl.OPT_CAINFO, cert)) end
		assert(easy:setopt(curl.OPT_CONNECTTIMEOUT, 10))
		assert(easy:setopt(curl.OPT_TIMEOUT, 120))
		assert(easy:setopt(curl.OPT_USERAGENT, "PoE2Builds/TreeCache"))
		if proxy and proxy ~= "" then assert(easy:setopt(curl.OPT_PROXY, proxy)) end
	end
	local tmp = path .. ".part"
	local size, reported, digest = 0, 0, sha256()
	local f = io.open(tmp, "wb")
	if not f then return "disk" end
	easy:setopt_url(base .. asset.name)
	local cancelled, writeError
	easy:setopt_writefunction(function(data)
		size = size + #data
		if size > asset.size then return false end
		if not f:write(data) then writeError = true return false end
		digest(data)
		if size - reported >= 1048576 then
			reported = size
			cancelled = not TreeProgress(done + size, total, true)
			if cancelled then return false end
		end
		return true
	end)
	local ok = easy:perform()
	local closed = f:close()
	local err
	if cancelled then err = "cancel"
	elseif writeError or not closed then err = "disk"
	elseif not ok or easy:getinfo(curl.INFO_RESPONSE_CODE) ~= 200 then err = "network"
	elseif size ~= asset.size or digest() ~= asset.hash then err = "hash"
	else
		-- Windows rename cannot replace a damaged destination.
		if not os.rename(tmp, path) then
			os.remove(path)
			if not os.rename(tmp, path) then err = "disk" end
		end
	end
	if err then os.remove(tmp) end
	return err
end

local err
local lastProgress = -1048576
for _, asset in ipairs(files) do
	if easy or done - lastProgress >= 1048576 then
		if not TreeProgress(done, total, easy ~= nil) then err = "cancel" break end
		lastProgress = done
	end
	local path = dir .. asset.name
	if not valid(path, asset) then
		err = fetch(path, asset)
		if err then break end
	end
	done = done + asset.size
end
if easy then easy:close() end
return not err, err
