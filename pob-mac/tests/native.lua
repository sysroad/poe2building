-- Appended only to the disposable test bundle.
do
	local last, stage, savedBuild, frame
	local oldFrame = launch.OnFrame
	local stubbed
	local function mockCharacter(api)
		local json = require("dkjson")
		local c = { name="가나다", league="Standard", class="Ranger", level=12,
			passives={ hashes={} }, jewels={},
			equipment={ { inventoryId="Boots", name="", typeLine="Rough Greaves", baseType="Rough Greaves", frameType=0, ilvl=3, id="qa-item" } },
			skills={ { typeLine="Lightning Arrow", socketedItems={}, properties={ { name="Level", values={ { "1", 0 } } } } } }
		}
		function api:FetchAuthToken(cb, provider)
			self:ResetDetails()
			self.provider, self.authToken, self.tokenExpiry=provider, "test-only-token", os.time()+60
			cb()
		end
		function api:DownloadCharacterList(realm, cb)
			cb(json.encode({characters={c,{name="두번째",class="Stormweaver",league="Hardcore",level=82}}}))
		end
		function api:DownloadCharacter(realm,name,cb)
			assert(name==c.name)
			cb(json.encode({character=c}))
		end
	end
	local native = require("poeguide")
	function launch:OnFrame(...)
		oldFrame(self,...)
		if not main or not main.modes then return end
		if main.api and not stubbed then mockCharacter(main.api);stubbed=true end
		local b=main.modes.BUILD
		local state=table.concat({tostring(native.visible()),tostring(main.mode),tostring(b and b.viewMode),tostring(main.popups and main.popups[1] and main.popups[1].title),tostring(b and b.unsaved),tostring(b and b.characterLevel),tostring(self.promptMsg~=nil)},' / ')
		if b and b.characterLevel==80 and b.dbFileName and not main.popups[1] then
			if not stage then
				assert(b.dbFileName:find("QA",1,true), "not a test file")
				b.characterLevel=81
				b:SaveDBFile()
				b.modFlag=true
				stage=1
			end
		end
		if b and b.characterLevel==81 and stage then
			if stage==1 and b.unsaved then
				savedBuild=b:SaveDB("code")
				native.library()
				stage=2
			elseif stage==2 and not native.visible() then
				local after=b:SaveDB("code")
				if after~=savedBuild then
					for name,xml in pairs({before=savedBuild,after=after}) do
						local f=assert(io.open(main.userPath..name..".xml","w"));f:write(xml);f:close()
					end
				end
				assert(after==savedBuild and b.unsaved and not b.dbFileName and not b.libraryTitle)
				ConPrintf("WK TEST PASS round trip preserves unsaved PoB")
				assert(not b.controls.trash:IsEnabled())
				local name=assert(native.saveCharacter(after,"QA 편집기"))
				local path=main.buildPath..name..".xml"
				b.dbFileName=path
				assert(b.controls.trash:IsEnabled())
				b.controls.trash:Click()
				assert(main.popups[1].enterControl=="cancel")
				main.popups[1].controls.cancel:Click()
				assert(b.dbFileName==path and native.editorTrash(path))
				b.controls.trash:Click()
				main.popups[1].controls.confirm:Click()
				assert(not b.dbFileName and not native.editorTrash(path) and b.unsaved)
				assert(not b.controls.trash:IsEnabled() and b:SaveDB("code")==savedBuild)
				assert(BuildUI.warning("You have 9 Weapon set 2 passives available"):find("무기 세트 2"))
				assert(BuildUI.warning("You do not meet the Dexterity requirement of Lightning Arrow"):find("번개 화살"))
				ConPrintf("WK TEST PASS editor deletion, cancel, unsaved draft and Korean warnings")
				stage=3
				frame=0
			end
		end
		if frame then
			frame=frame+1
			if frame==3 then
				local box=b.controls.statBox
				local count=#box.list
				local section
				for _,r in ipairs(box.list) do if r.heading then section=r;break end end
				assert(section)
				box.onClick({line=section})
				assert(#box.list<count)
				box.onClick({line=section})
				assert(#box.list==count)
				b.controls.toggleStats:Click()
				for _,r in ipairs(box.list) do assert(not r[2]) end
				b.controls.toggleStats:Click()
				assert(#box.list==count and b:SaveDB("code")==savedBuild)
				ConPrintf("WK TEST PASS expand and collapse stats")
			end
			if frame==14 then ConExecute("screenshot png") end
			if frame==26 then b.viewMode="IMPORT" end
			if frame==38 then ConExecute("screenshot png") end
			if frame==50 then b.viewMode="ITEMS" end
			if frame==61 then ConExecute("screenshot png") end
			if frame==68 then b.viewMode="SKILLS" end
			if frame==78 then ConExecute("screenshot png") end
			if frame==88 then b.viewMode="CALCS" end
			if frame==99 then ConExecute("screenshot png") end
			if frame==106 then b.viewMode="CONFIG" end
			if frame==116 then ConExecute("screenshot png") end
			if frame==123 then b.viewMode="TREE" end
			if frame==126 then
				ConPrintf("WK TEST PASS editor tabs")
				main:OpenAboutPopup()
				local info = main.popups[1]
				assert(info and info.controls.forkSource and info.controls.i18nSource)
			end
			if frame==136 then ConPrintf("WK TEST PASS source attribution") end
		end
		if last~=state then
			ConPrintf('WK TEST visible, mode, tab, popup, dirty, level, error = %s',state)
			last=state
		end
	end
end
