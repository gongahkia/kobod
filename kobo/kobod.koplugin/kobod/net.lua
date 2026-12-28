-- requests to the kobod server. These block, so they only ever run in a background process
local http = require("socket.http")
local ltn12 = require("ltn12")
local JSON = require("json")
local socketutil = require("socketutil")
local Net = {}

function Net.validLink(link)
    local scheme, host = (link or ""):match("^(https?)://([^/:]+)[^/]*/k/[^/?#]+$")
    if not scheme then return false end
    -- the link holds the secret key, so it never crosses the internet unencrypted
    return scheme == "https" or host == "localhost" or host:match("^127%.") ~= nil or host:match("^192%.168%.") ~= nil or host:match("^10%.") ~= nil
end

local function certificateCovers(cert, host)
    local names = cert and (cert:extensions()["2.5.29.17"] or {}).dNSName or {}
    for _, name in ipairs(names) do
        name = name:lower()
        if name == host or (name:sub(1, 2) == "*." and host:match("^[^.]+%.(.+)$") == name:sub(3)) then return true end
    end
    return false
end

-- KOReader's stable release doesn't check certificates by itself, so do it here
local function secure(host)
    local create = require("ssl.https").tcp({ verify = "peer", cafile = "data/ca-bundle.crt", protocol = "any", options = { "all", "no_sslv2", "no_sslv3", "no_tlsv1", "no_tlsv1_1" } })
    return function()
        local conn = create()
        local connect = conn.connect
        function conn:connect(...)
            local ok, err = connect(self, ...)
            if not ok then return ok, err end
            if not certificateCovers(self.sock:getpeercertificate(), host:lower()) then self:close(); return nil, "certificate is for another site" end
            return ok
        end
        return conn
    end
end

local function request(url, sink, body)
    socketutil:set_timeout(90, 180) -- a sleeping server takes about a minute to wake
    local host = url:match("^https://([^/:]+)")
    local called, ok, code = pcall(http.request, { url = url, method = body and "POST" or "GET", sink = sink, redirect = false,
        create = host and secure(host) or nil, source = body and ltn12.source.string(body) or nil,
        headers = { ["User-Agent"] = "kobod", ["Content-Type"] = body and "application/json" or nil, ["Content-Length"] = body and tostring(#body) or nil } })
    socketutil:reset_timeout()
    if not called or not ok then
        local why = tostring(called and code or ok)
        require("logger").warn("kobod:", why)
        if why:match("certificate") then return nil, "the secure connection failed. Check the Kobo's date and time" end
        return nil, why:match("host") and "there's no internet connection" or why:match("timeout") and "the server took too long" or "the connection dropped"
    end
    if code == 404 then return nil, "the link isn't right" end
    if code ~= 200 then return nil, "the server answered " .. tostring(code) end
    return true
end

function Net.issue(link)
    local parts = {}
    local ok, err = request(link .. "/issue.json", (ltn12.sink.table(parts))) -- it returns two values
    if not ok then return nil, err end
    local decoded, data = pcall(JSON.decode, table.concat(parts), JSON.decode.simple) -- "simple" turns null into nil
    if not decoded or type(data) ~= "table" or type(data.next) ~= "number" then return nil, "the server's answer made no sense" end
    return data
end

-- saves to a side file and only succeeds if every byte matches what the server described
function Net.download(link, path, bytes, sha256)
    local file = io.open(path, "wb")
    if not file then return nil, "there's no room to save it" end
    local ok, err = request(link .. "/kobod.epub?confirm=1", ltn12.sink.file(file)) -- closes the file
    if not ok then return nil, err end
    file = io.open(path, "rb")
    local data = file:read("*a"); file:close()
    if #data ~= bytes or require("ffi/sha2").sha256(data) ~= sha256 then return nil, "it didn't arrive whole" end
    return true
end

function Net.received(link, builtAt) return request(link .. "/received", ltn12.sink.null(), JSON.encode({ builtAt = builtAt })) end

return Net
