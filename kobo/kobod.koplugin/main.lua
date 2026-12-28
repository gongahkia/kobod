-- kobod on the Kobo: its own screen on top of KOReader's reading engine. AGPL-3.0, see kobo/LICENSE
local Device = require("device")
local FileManager = require("apps/filemanager/filemanager")
local NetworkMgr = require("ui/network/manager")
local TextWidget = require("ui/widget/textwidget")
local Trapper = require("ui/trapper")
local UIManager = require("ui/uimanager")
local WidgetContainer = require("ui/widget/container/widgetcontainer")
local Blitbuffer = require("ffi/blitbuffer")
local Home = require("kobod/home")
local Net = require("kobod/net")
local Store = require("kobod/store")
local logger = require("logger")
local Screen = Device.screen

local Kobod = WidgetContainer:extend{ name = "kobod", poll = 10 }
-- KOReader makes a new plugin object for each screen; this outlives them
local shared = { home = true, widget = nil, busy = false, status = nil, target = nil }
local HEADING = nil

function Kobod:init()
    HEADING = self.path .. "/fonts/eb-garamond-latin-500-normal.ttf"
    if HEADING:sub(1, 1) ~= "/" then HEADING = require("ffi/util").realpath(HEADING) end
    self.ui.menu:registerToMainMenu(self)
    if self.ui.document then return self:initReader() end
    if shared.home then UIManager:nextTick(function() if FileManager.instance == self.ui then self:show() end end) end
end

function Kobod:addToMainMenu(items) items.kobod = { text = "kobod", sorting_hint = "main", callback = function() if self.ui.document then self:goHome() else self:show() end end } end

-- the screen ------------------------------------------------------------------------------------------------------------

function Kobod:model()
    local issue, groups, read = Store:issue(), {}, {}
    for _, g in ipairs(issue and issue.groups or {}) do
        local rows = {}
        for _, a in ipairs(g.articles) do
            local done = issue.read[a.url]
            table.insert(done and read or rows, { title = a.title, side = a.minutes .. " min", faded = done, tap = function() self:open(issue.file, a) end })
        end
        if #rows > 0 then groups[#groups + 1] = { label = g.label, rows = rows } end
    end
    if #read > 0 then groups[#groups + 1] = { label = "Read", rows = read } end
    local kept = {}
    for _, o in ipairs(Store:older()) do kept[#kept + 1] = { title = o.title, tap = function() self:open(o.file) end, hold = function() self:askDelete(o) end } end
    if #kept > 0 then groups[#groups + 1] = { label = "Kept for your highlights", rows = kept } end
    local status = shared.status
    if not status and issue and #issue.groups == 0 then status = "Nothing new to read today." end
    if not status and not Store:link() then status = "Tap here to add your kobod link." end
    if not status and not issue then status = "No issue yet. Tap here to look for one." end
    return { title = issue and issue.title or os.date("%A, ") .. tonumber(os.date("%d")) .. os.date(" %B %Y"), status = status, groups = groups }
end

function Kobod:show()
    shared.home = true
    if shared.widget then return self:redraw() end
    Store:clear()
    shared.widget = Home:new{ font = HEADING, model = self:model(), actions = {
        refresh = function() if Store:link() then self:fetch() else self:askLink() end end,
        close = function() self:hide(); UIManager:broadcastEvent(require("ui/event"):new("Exit")) end, -- back to the Kobo's own software
        leave = function() shared.home = false; self:hide(); UIManager:setDirty(self.ui, "full") end, -- to KOReader's own screen, for its settings
    } }
    UIManager:show(shared.widget, "full")
    self:fetchIfDue()
end
function Kobod:hide() if shared.widget then UIManager:close(shared.widget); shared.widget = nil end end
function Kobod:redraw() if shared.widget then shared.widget:update(self:model()) end end
function Kobod:say(status) shared.status = status; self:redraw() end

function Kobod:askLink()
    local InputDialog = require("ui/widget/inputdialog")
    local dialog
    dialog = InputDialog:new{ title = "Your kobod link", input = Store:link() or "https://", buttons = { {
        { text = "Cancel", id = "close", callback = function() UIManager:close(dialog) end },
        { text = "Save", is_enter_default = true, callback = function()
            local link = dialog:getInputText():gsub("%s", ""):gsub("/+$", "")
            UIManager:close(dialog)
            if not Net.validLink(link) then return self:say("That isn't a kobod link. It looks like https://…/k/… Tap here to try again.") end
            Store:setLink(link); self:fetch()
        end },
    } } }
    UIManager:show(dialog); dialog:onShowKeyboard()
end

function Kobod:askDelete(older)
    UIManager:show(require("ui/widget/confirmbox"):new{ text = "Delete this issue and its highlights?\n\n" .. older.title, ok_text = "Delete", ok_callback = function() Store:delete(older.file); self:redraw() end })
end

-- fetching --------------------------------------------------------------------------------------------------------------

function Kobod:fetchIfDue()
    local issue = Store:issue()
    if Store:link() and (not issue or os.time() >= issue.next) then self:fetch() end -- otherwise today's is here: no need for Wi-Fi
end

function Kobod:fetch()
    if shared.busy then return end
    local link = Store:link()
    if not Net.validLink(link) then return self:say("The link in link.txt isn't a kobod link. It looks like https://…/k/…") end
    local function run(turned_on)
        if shared.busy then return end
        shared.busy = true
        Trapper:wrap(function()
            local ok, done, err = pcall(self.work, self, link)
            if not ok then logger.err("kobod:", done); err = "something went wrong" end
            shared.busy = false
            if turned_on then NetworkMgr:disableWifi() end
            self:say(err and ("Couldn't get today's issue: %s. Tap here to try again."):format(err) or ok and done or nil)
        end)
    end
    if not Device:hasWifiToggle() or (NetworkMgr:isWifiOn() and NetworkMgr:isConnected()) then return run(false) end
    self:say("Tap here to look for today's issue.") -- stays if Wi-Fi never connects
    NetworkMgr:turnOnWifiAndWaitForConnection(function() run(true) end)
end

local function background(task) -- the screen stays usable; {} stands in for the pop-up KOReader would otherwise show
    local completed, a, b = Trapper:dismissableRunInSubprocess(task, {})
    if not completed then return nil, "it was interrupted" end
    if a == nil and b == nil then return nil, "the connection failed" end
    return a, b
end
local function pause(seconds)
    local co = coroutine.running()
    UIManager:scheduleIn(seconds, function() coroutine.resume(co) end)
    coroutine.yield()
end

-- returns a message to leave on screen, or nil and an error
function Kobod:work(link)
    self:say("Looking for today's issue…")
    local data, err
    for _ = 1, 40 do
        data, err = background(function() return Net.issue(link) end)
        if not data then return nil, err end
        if not data.building then break end
        self:say("Making today's issue. This takes a minute or two.")
        pause(self.poll)
    end
    if data.building then return nil, "it's taking too long to make" end
    local new, have = type(data.issue) == "table" and data.issue or nil, Store:issue()
    local failed = type(data.error) == "string" and "Today's issue couldn't be made" .. (new and ". This is the last good one." or ": " .. data.error .. ".") or nil
    if not new then return failed or "No issue yet. Tap here to look for one." end
    if have and have.sha256 == new.sha256 then
        if not failed then have.next = data.next; Store:save() end
        return failed
    end
    self:say("Getting today's issue…")
    local part = Store.dir .. "/download.part"
    local ok; ok, err = background(function() return Net.download(link, part, new.bytes, new.sha256) end)
    if not ok then os.remove(part); return nil, err end
    new.next = failed and 0 or data.next
    Store:install(part, new)
    background(function() return Net.received(link, new.builtAt) end) -- if this is lost, saves just come back tomorrow
    local ReaderUI = require("apps/reader/readerui")
    Store:clear(ReaderUI.instance and ReaderUI.instance.document and ReaderUI.instance.document.file)
    return failed
end

function Kobod:onResume() if shared.widget and not self.ui.document then self:fetchIfDue() end end

-- reading ---------------------------------------------------------------------------------------------------------------

function Kobod:open(file, article)
    shared.target = article
    self:hide()
    require("apps/reader/readerui"):showReader(file, nil, true)
end

function Kobod:initReader()
    self.ours = Store:owns(self.ui.document.file)
    if not self.ours then return end
    if shared.fonts then return end
    shared.fonts = true
    local cre = require("document/credocument"):engineInit()
    for _, style in ipairs({ "500-normal", "500-italic", "700-normal" }) do
        local ok, err = pcall(cre.registerFont, self.path .. "/fonts/eb-garamond-latin-" .. style .. ".ttf")
        if not ok then logger.warn("kobod: font", style, err) end
    end
end

-- before the pages are laid out: swap KOReader's status bar for our own page count
function Kobod:onDocSettingsLoad()
    if not self.ours then return end
    self.ui.view.footer.mode = self.ui.view.footer.mode_list.off
    self.ui.view.footer_visible = false
    self.ui.view:registerViewModule("kobod", { paintTo = function(_, bb, x, y) self:paintCount(bb, x, y) end })
end

function Kobod:onReaderReady()
    if not self.ours then return end
    shared.home = true
    self.ui:registerTouchZones({ { id = "kobod_home", ges = "tap", screen_zone = { ratio_x = 0, ratio_y = 0, ratio_w = 1, ratio_h = 1 / 8 },
        overrides = { "readermenu_tap", "readermenu_ext_tap", "tap_forward", "tap_backward", "tap_top_left_corner", "tap_top_right_corner" }, handler = function() self:goHome(); return true end } })
    self.ui.status.onEndOfBook = function() self:goHome(); return true end -- no "you finished the book" pop-up
    local issue = Store:issue()
    if not issue or issue.file ~= self.ui.document.file then return end
    self.issue = issue
    self:measure()
    local target = shared.target
    shared.target = nil
    for _, a in ipairs(self.articles) do
        if target and a.url == target.url then
            self.entered, self.last = a, nil
            self.ui:handleEvent(require("ui/event"):new("GotoXPointer", issue.pos[a.url] or a.start))
        end
    end
    self.tracking = true
    self:onPageUpdate(self.ui.document:getCurrentPage())
end

-- which pages each article covers; this changes with the text size
function Kobod:measure()
    self.ui.toc:fillToc()
    self.layout = self.ui.document:getDocumentRenderingHash(true)
    local toc = self.ui.toc.toc
    self.articles = {}
    for _, g in ipairs(self.issue.groups) do
        for _, a in ipairs(g.articles) do
            local from, to = toc[a.toc], toc[a.toc + 1]
            if from then table.insert(self.articles, { url = a.url, start = from.xpointer, first = from.page, last = math.max(from.page, to and to.page - 1 or self.ui.document:getPageCount()) }) end
        end
    end
end
function Kobod:onDocumentRerendered() if self.tracking then self.ui.toc:resetToc(); self:measure(); self.last = nil; self:onPageUpdate(self.ui.document:getCurrentPage()) end end

function Kobod:articleAt(page) for _, a in ipairs(self.articles or {}) do if page >= a.first and page <= a.last then return a end end end

-- read means its last page was reached by reading on, not by paging back into it
function Kobod:onPageUpdate(page)
    if not self.tracking or not page or self.layout ~= self.ui.document:getDocumentRenderingHash(true) then return end -- KOReader reports the page before the new layout
    local a, last = self:articleAt(page), self.last
    if last and last.a and last.a ~= a and last.page == last.a.last and page == last.page + 1 then self:markRead(last.a) end
    if a then
        if self.entered == a or self.issue.pos[a.url] or last and last.page < page then self.issue.pos[a.url] = self.ui.document:getXPointer() end -- paging back past its end isn't a place to resume
        if page == a.last and (self.entered == a or last and last.a == a and last.page < page) then self:markRead(a) end
        if self.entered ~= a then self.entered = nil end
    end
    self.last = { a = a, page = page }
end
function Kobod:markRead(a) self.issue.read[a.url] = true; self.issue.pos[a.url] = nil end -- opening it again starts from the top

function Kobod:paintCount(bb, x, y)
    local a = self.tracking and self:articleAt(self.ui.document:getCurrentPage())
    if not a then return end
    local rem = 0.035 * Screen:getWidth()
    local count = TextWidget:new{ text = ("%d of %d"):format(self.ui.document:getCurrentPage() - a.first + 1, a.last - a.first + 1), face = Home.face({ font = HEADING }, 0.85 * rem), fgcolor = Blitbuffer.gray(0.73), padding = 0 }
    count:paintTo(bb, x + math.floor((Screen:getWidth() - count:getWidth()) / 2), y + Screen:getHeight() - math.floor(1.9 * rem))
    count:free()
end

function Kobod:onSaveSettings() if self.issue then Store:save() end end

function Kobod:goHome()
    shared.home = true
    UIManager:nextTick(function()
        if not self.ours and not self.ui.document then return self:show() end
        self.ui:onClose()
        FileManager:showFiles(G_reader_settings:readSetting("home_dir") or Device.home_dir or ".")
    end)
end

return Kobod
