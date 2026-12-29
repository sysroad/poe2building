local socket = require "socket"
local state = string.rep('s',43)
local requests = {}
function OpenURL(url)
	local port=assert(tonumber(url:match("localhost%%3A(%d+)$")))
	assert(port>=49082 and port<=49084)
	for _,data in ipairs({{"ignored","localhost"},{"dummy","invalid"},{"dummy%2Bcode%3D","localhost"}}) do
		local client=socket.tcp4()
		client:settimeout(2)
		assert(client:connect('127.0.0.1',port))
		local nonce=data[1]=='ignored' and 'wrong' or state
		assert(client:send('GET /?code='..data[1]..'&state='..nonce..' HTTP/1.1\r\nHost: '..data[2]..':'..port..'\r\n\r\n'))
		table.insert(requests,client)
	end
end
local code,err,nonce=assert(loadfile('LaunchServer.lua'))('https://poe.kakaogames.com/oauth/authorize?test=1',state)
assert(code=='dummy+code=' and not err and nonce==state)
for i,client in ipairs(requests) do
	local result=assert(client:receive('*a'))
	assert(result:find(i==3 and '200 OK' or '400 Bad Request'))
	assert(not result:find('dummy') and not result:find(state))
	client:close()
end
print('PASS native loopback, bad host, wrong state, callback and no echoed code')
