-- Prepare all referenced trees before PoB shuts down the current build.
local cache = { ready = {} }
local pending

function cache:path(version)
	if version == latestTreeVersion then return "TreeData/" .. version .. "/" end
	assert(treeVersions[version] and self.ready[version], "Tree has not been verified")
	return main.userPath .. "TreeCache/" .. version .. "/"
end

function cache:readTree(version)
	local dir = self:path(version)
	local f = assert(io.open(dir .. "tree.lua", "rb"))
	local text = f:read("*a")
	f:close()
	-- Check the exact bytes passed to loadstring, even after worker verification.
	if version ~= latestTreeVersion then
		assert(require("sha2").sha256(text) == self.ready[version], "Passive tree checksum mismatch")
	end
	return dir, text
end

-- Synchronous progress callback from the worker. Return false to stop between
-- files or during a large transfer. The worker owns its partial file until exit.
function TreeProgress(bytes, total, downloading)
	if not pending or pending.cancelled then return false end
	pending.label.label = string.format("패시브 트리 %s %s   %.1f / %.1f MB",
		pending.version:gsub("_", "."), downloading and "다운로드 중" or "확인 중",
		bytes / 1000000, total / 1000000)
	return true
end

local messages = {
	network = "GitHub에 연결할 수 없습니다. 인터넷 연결을 확인하고 다시 시도하세요.",
	disk = "트리 파일을 저장할 수 없습니다. 디스크 공간과 폴더 권한을 확인하세요.",
	hash = "내려받은 파일이 원본과 일치하지 않아 사용하지 않았습니다.",
}

local function prepare(version, resume)
	local root = main.userPath .. "TreeCache/"
	local dir = root .. version .. "/"
	MakeDir(root)
	MakeDir(dir)
	local index = assert(io.open("i18n/tree-index.txt", "rb"))
	-- The engine changes its working directory between frames. The worker
	-- receives the trusted index and only accesses absolute cache paths.
	local records = index:read("*a")
	local hash = records:match("\n" .. version .. " tree%.lua %d+ (%x+)\n")
	index:close()
	assert(hash and #hash == 64)
	local worker = assert(io.open("i18n/treeworker.lua", "rb"))
	local script = worker:read("*a")
	worker:close()
	local job = { version = version }
	pending = job
	job.label = new("LabelControl"):LabelControl(nil, {0, 20, 0, 16}, "패시브 트리 준비 중")
	local cancel = new("ButtonControl"):ButtonControl(nil, {0, 55, 100, 24}, "취소", function()
		job.cancelled = true
		job.label.label = "취소 중"
	end)
	local popup = main:OpenPopup(470, 100, "패시브 트리", {job.label, cancel = cancel}, nil, nil, "cancel")
	local function finished(ok, err)
		pending = nil
		for i, item in ipairs(main.popups) do
			if item == popup then table.remove(main.popups, i) break end
		end
		if job.cancelled then return end
		if not ok then
			ConPrintf("Tree %s preparation failed: %s", version, tostring(err))
			main:OpenMessagePopup("패시브 트리 " .. version:gsub("_", "."),
				messages[err] or "트리를 준비하지 못했습니다. 다시 시도하세요.")
			return
		end
		cache.ready[version] = hash
		resume()
	end
	local id = LaunchSubScript(script, "TreeProgress", "", dir, version, records, package.path,
		os.getenv("SSL_CERT_FILE") or "/etc/ssl/cert.pem", launch.proxyURL)
	if id then
		launch.subScripts[id] = { type = "DOWNLOAD", callback = finished }
	else
		finished(false)
	end
end

function cache:ensure(versions, callback)
	if pending then return end
	for _, version in ipairs(versions) do
		if not treeVersions[version] then
			main:OpenMessagePopup("패시브 트리", "지원하지 않는 트리 버전입니다. 앱 업데이트를 확인하세요.")
			return
		end
	end
	local function nextTree()
		for _, version in ipairs(versions) do
			if version ~= latestTreeVersion and not cache.ready[version] then
				return prepare(version, nextTree)
			end
		end
		return callback()
	end
	return nextTree()
end

function cache:withBuild(text, callback)
	local xml = common.xml.ParseXML(text)
	local root = xml and xml[1]
	if not root or root.elem ~= "PathOfBuilding2" then
		main:OpenMessagePopup("빌드 열기", "PoE 2 빌드 파일을 읽을 수 없습니다.")
		return false
	end
	local versions = {}
	for _, node in ipairs(root) do
		if type(node) == "table" and node.elem == "Spec" then
			versions[#versions + 1] = defaultTreeVersion
		elseif type(node) == "table" and node.elem == "Tree" then
			for _, spec in ipairs(node) do
				if type(spec) == "table" and spec.elem == "Spec" then
					versions[#versions + 1] = spec.attrib.treeVersion or defaultTreeVersion
				end
			end
		end
	end
	return self:ensure(versions, callback)
end

return cache
