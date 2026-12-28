-- drives the kobod plugin inside KOReader: taps what a person would, checks the result, saves screenshots. Started by scripts/kobo.js
local out = os.getenv("KOBOD_TEST_OUT")
if not out then return end
local Device = require("device")
local Geom = require("ui/geometry")
local UIManager = require("ui/uimanager")
local lfs = require("libs/libkoreader-lfs")
local Screen, log = Device.screen, assert(io.open(out .. "/result.txt", "w"))
local function note(...) log:write(table.concat({ ... }, " "), "\n"); log:flush() end
G_reader_settings:saveSetting("quickstart_shown_version", 9999999999)

local co
local function wait(seconds) UIManager:scheduleIn(seconds, function() local ok, err = coroutine.resume(co); if not ok then note("FAIL", debug.traceback(co, err)); UIManager:quit(1) end end); coroutine.yield() end
local function find(what, check, seconds)
    for _ = 1, (seconds or 12) * 5 do local v = check(); if v then return v end; wait(0.2) end
    UIManager:forceRePaint(); Screen:shot(out .. "/failed.png"); error("timed out: " .. what)
end
local function check(what, ok) note(ok and "ok" or "FAIL", what); if not ok then error("failed: " .. what) end end
local function shot(name) wait(0.6); UIManager:forceRePaint(); Screen:shot(out .. "/" .. name .. ".png") end
local function gesture(ges, x, y, extra)
    local g = { ges = ges, pos = Geom:new{ x = x, y = y, w = 0, h = 0 }, time = require("ui/time").now() }
    for k, v in pairs(extra or {}) do g[k] = v end
    UIManager:sendEvent(require("ui/event"):new("Gesture", g)); wait(0.4)
end
local W, H = Screen:getWidth(), Screen:getHeight()
local function reader() return require("apps/reader/readerui").instance end
local function home() for i = #UIManager._window_stack, 1, -1 do local w = UIManager._window_stack[i].widget; if w.name == "kobod_home" then return w end end end
local function tapRow(title) -- finds a title on the visible page and taps the middle of it
    local h = find("home, with nothing over it", function() local h = home(); return h and UIManager:getTopmostVisibleWidget() == h and h end) -- KOReader's first run shows a message
    for n, p in ipairs(h.pages) do for _, item in ipairs(p) do if item.parts[1].widget.text == title then h.page = n; return gesture("tap", W / 3, item.y + item.h / 2) end end end
    error("no row called " .. title)
end
local function labels() local t = {}; for _, g in ipairs(home().model.groups) do for _, r in ipairs(g.rows) do t[#t + 1] = g.label .. ": " .. r.title end end; return table.concat(t, " | ") end
local function epubs() local n = 0; for f in lfs.dir(require("kobod/store").dir) do if f:match("%.epub$") then n = n + 1 end end; return n end
local function setDay(n) local f = io.open(out .. "/day", "w"); f:write(n); f:close(); require("kobod/store"):issue().next = 0 end

local function run()
    local plugin = function() return (require("apps/filemanager/filemanager").instance or reader()).kobod end
    find("home screen", home); require("apps/filemanager/filemanager").instance.kobod.poll = 1; shot("1-fetching")
    find("first issue", function() local s = require("kobod/store"); return s:issue() and not home().model.status end, tonumber(os.getenv("KOBOD_TEST_PATIENCE")))
    local Store = require("kobod/store")
    note("groups:", labels()); shot("2-home")
    check("the issue is on the Kobo", epubs() == 1); check("nothing is read yet", not labels():find("Read:"))
    local first, second = Store:issue().groups[1].articles[1], Store:issue().groups[2].articles[1]
    -- open the second article: it starts on its own first page
    tapRow(second.title); find("reader", function() return reader() and reader().kobod.tracking end); shot("3-article")
    local k = reader().kobod; local a = k:articleAt(reader().document:getCurrentPage())
    check("a title opens its own article", a and a.url == second.url and reader().document:getCurrentPage() == a.first)
    note("font:", reader().font.font_face, "pages:", tostring(a.last - a.first + 1))
    check("it has several pages", a.last > a.first)
    gesture("tap", W * 0.8, H / 2); local page = reader().document:getCurrentPage()
    check("a tap turns the page", page == a.first + 1); shot("4-next-page")
    gesture("tap", W / 2, H * 0.04); find("home again", home)
    check("half read is not read", a.last == page or not labels():find("Read: " .. second.title, 1, true))
    tapRow(second.title); find("reader", function() return reader() and reader().kobod.tracking end)
    check("it reopens where you stopped", a.last == page or reader().document:getCurrentPage() == page)
    -- paging back into an article's last page must not mark it
    k = reader().kobod; a = k:articleAt(reader().document:getCurrentPage())
    while reader().document:getCurrentPage() < a.last do gesture("tap", W * 0.8, H / 2) end
    check("reaching the end marks it read", Store:issue().read[second.url] == true)
    if a.first > 1 then
        local before; for _, x in ipairs(k.articles) do if x.last == a.first - 1 then before = x end end
        reader():handleEvent(require("ui/event"):new("GotoPage", a.first)); wait(0.3); gesture("tap", W * 0.1, H / 2)
        check("paging back into another article doesn't", not before or not Store:issue().read[before.url])
    end
    gesture("tap", W / 2, H * 0.04); find("home", home); shot("5-read")
    check("it moved to Read", labels():find("Read: " .. second.title, 1, true) ~= nil)
    -- bigger text keeps the articles in step, and carries over to the next issue
    tapRow(first.title); find("reader", function() return reader() and reader().kobod.tracking end)
    reader():handleEvent(require("ui/event"):new("SetFontSize", 30)); reader().document.configurable.font_size = 30; wait(2)
    a = reader().kobod:articleAt(reader().document:getCurrentPage()); note("at page", tostring(reader().document:getCurrentPage()), "of", tostring(reader().document:getPageCount()), "article", a and a.url or "none"); check("bigger text stays in the same article", a and a.url == first.url); shot("6-bigger-text")
    gesture("tap", W / 2, H * 0.04); find("home", home)
    -- a dropped download leaves today's issue alone
    local old = Store:issue().file
    setDay("1 broken"); plugin():fetch(); find("error message", function() return home().model.status and home().model.status:find("Couldn't get") end, tonumber(os.getenv("KOBOD_TEST_PATIENCE"))); shot("7-failed")
    check("a broken download keeps the old issue", Store:issue().file == old and lfs.attributes(old, "mode") == "file" and not lfs.attributes(Store.dir .. "/download.part"))
    -- tomorrow
    setDay("1"); plugin():fetch(); find("tomorrow's issue", function() return Store:issue().file ~= old and not home().model.status end, tonumber(os.getenv("KOBOD_TEST_PATIENCE"))); note("groups:", labels()); shot("8-tomorrow")
    check("yesterday's issue is gone", not lfs.attributes(old, "mode") and epubs() == 1)
    local sidecar = old:gsub("%.epub$", ".sdr"); check("and so are its settings", not lfs.attributes(sidecar, "mode"))
    first = Store:issue().groups[1].articles[1]; tapRow(first.title); find("reader", function() return reader() and reader().kobod.tracking end)
    check("the new issue opens at the tapped article", reader().document:getCurrentPage() == reader().kobod:articleAt(reader().document:getCurrentPage()).first)
    check("the text size carried over", reader().document.configurable.font_size == 30)
    -- a highlight keeps an issue
    local start = reader().document:getXPointer()
    reader().annotation:addItem({ page = start, pos0 = start, pos1 = start, text = "kept", drawer = "lighten", datetime = "2026-12-28 08:00:00", chapter = "" }); wait(0.2)
    gesture("tap", W / 2, H * 0.04); find("home", home); old = Store:issue().file
    local net, wifi = require("ui/network/manager"), {} -- pretend Wi-Fi is off, as it usually is on a Kobo
    Device.hasWifiToggle = function() return true end; net.isWifiOn = function() return false end
    net.turnOnWifiAndWaitForConnection = function(_, cb) wifi[#wifi + 1] = "on"; cb() end; net.disableWifi = function() wifi[#wifi + 1] = "off" end
    setDay("2"); plugin():fetch(); find("third issue", function() return Store:issue().file ~= old and not home().model.status end, tonumber(os.getenv("KOBOD_TEST_PATIENCE"))); note("groups:", labels()); shot("9-kept")
    check("an issue with a highlight is kept", lfs.attributes(old, "mode") == "file" and labels():find("Kept for your highlights", 1, true) ~= nil)
    check("Wi-Fi went on, then off again", table.concat(wifi, " ") == "on off")
    plugin():fetchIfDue(); check("with today's issue here it stays off", #wifi == 2)
    note("DONE"); log:close()
    gesture("tap", W * 0.08, H - 0.0595 * W - 15) -- Close must end KOReader by itself: the runner fails if it has to
end
UIManager:scheduleIn(0.5, function() co = coroutine.create(run); local ok, err = coroutine.resume(co); if not ok then note("FAIL", debug.traceback(co, err)); UIManager:quit(1) end end)
