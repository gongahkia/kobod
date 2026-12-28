-- the kobod screen: the date, then the articles in groups. Sizes follow the screen width, as on the web page
local Blitbuffer = require("ffi/blitbuffer")
local Device = require("device")
local Font = require("ui/font")
local Geom = require("ui/geometry")
local GestureRange = require("ui/gesturerange")
local InputContainer = require("ui/widget/container/inputcontainer")
local TextBoxWidget = require("ui/widget/textboxwidget")
local TextWidget = require("ui/widget/textwidget")
local UIManager = require("ui/uimanager")
local Screen = Device.screen

local BLACK, QUIET, FADED = Blitbuffer.COLOR_BLACK, Blitbuffer.gray(0.73), Blitbuffer.gray(0.45) -- amount of black
local Home = InputContainer:extend{ name = "kobod_home", covers_fullscreen = true, page = 1, font = nil, model = nil, actions = nil }

function Home:init()
    self.dimen = Geom:new{ x = 0, y = 0, w = Screen:getWidth(), h = Screen:getHeight() }
    if Device:isTouchDevice() then
        self.ges_events = {}
        for _, ges in ipairs({ "tap", "hold", "swipe" }) do self.ges_events["Kobod_" .. ges] = { GestureRange:new{ ges = ges, range = self.dimen } } end
    end
    if Device:hasKeys() then self.key_events = { Close = { { Device.input.group.Back } } } end
    self:layout()
end

function Home:face(px) return Font:getFace(self.font, px * 1000 / Screen:scaleBySize(1000)) end

function Home:free() for _, p in ipairs(self.pages or {}) do for _, item in ipairs(p) do for _, part in ipairs(item.parts) do part.widget:free() end end end end
function Home:onCloseWidget() self:free() end

function Home:layout()
    self:free()
    local rem, w, h = 0.035 * self.dimen.w, self.dimen.w, self.dimen.h
    local pad, body, small = math.floor(1.7 * rem), self:face(1.15 * rem), self:face(rem)
    local inner, bottom = w - 2 * pad, h - pad - math.floor(2.4 * rem)
    self.pages = { {} }
    local y = pad
    local function text(str, face, width, color, bold) return TextBoxWidget:new{ text = str, face = face, width = width, fgcolor = color or BLACK, line_height = 0.12, bold = bold } end
    local function add(item, height, gap, lead)
        if y + height > bottom and #self.pages[#self.pages] > 0 and not item.fixed then
            self.pages[#self.pages + 1] = {}; y = pad
            if lead then lead() end
        end
        item.y, item.h = y, height; y = y + height + math.floor(gap)
        table.insert(self.pages[#self.pages], item)
    end
    local function line(str, face, color, gap, tap)
        local t = text(str, face, inner, color); add({ parts = { { widget = t, x = pad } }, tap = tap }, t:getSize().h, gap)
    end
    line(self.model.title, self:face(1.85 * rem), BLACK, 0.9 * rem, self.actions.refresh)
    if self.model.status then line(self.model.status, body, QUIET, 0.7 * rem, self.actions.refresh) end
    for _, group in ipairs(self.model.groups) do
        local function heading()
            local t = text(group.label, body, inner, QUIET); y = y + math.floor((y > pad and 0.8 or 0) * rem)
            add({ fixed = y > pad and y + 5 * rem < bottom, parts = { { widget = t, x = pad } } }, t:getSize().h, 0.65 * rem)
        end
        if y + 5 * rem > bottom then self.pages[#self.pages + 1] = {}; y = pad end -- never leave a heading alone at the foot
        heading()
        for _, row in ipairs(group.rows) do
            local color = row.faded and FADED or BLACK
            local side = TextWidget:new{ text = row.side or "", face = body, fgcolor = color, padding = 0 }
            local t = text(row.title, body, inner - side:getWidth() - math.floor(1.4 * rem), color)
            add({ parts = { { widget = t, x = pad }, { widget = side, x = w - pad - side:getWidth() } }, tap = row.tap, hold = row.hold }, t:getSize().h, 0.75 * rem, heading)
        end
    end
    for n, p in ipairs(self.pages) do
        local close = TextWidget:new{ text = "Close", face = small, fgcolor = QUIET, padding = 0 }
        local item = { y = h - pad - close:getSize().h, h = close:getSize().h, parts = { { widget = close, x = pad } }, tap = self.actions.close, right = pad + close:getWidth() + 2 * pad }
        p[#p + 1] = item
        if #self.pages > 1 then
            local count = TextWidget:new{ text = ("%d of %d"):format(n, #self.pages), face = small, fgcolor = QUIET, padding = 0 }
            p[#p + 1] = { y = item.y, h = item.h, parts = { { widget = count, x = w - pad - count:getWidth() } }, tap = function() self:turn(n < #self.pages and 1 or 1 - n) end, left = w / 2 }
        end
    end
    self.page = math.min(self.page, #self.pages)
end

function Home:update(model)
    self.model = model
    self:layout()
    UIManager:setDirty(self, "ui")
end

function Home:paintTo(bb, x, y)
    bb:paintRect(x, y, self.dimen.w, self.dimen.h, Blitbuffer.COLOR_WHITE)
    for _, item in ipairs(self.pages[self.page]) do for _, part in ipairs(item.parts) do part.widget:paintTo(bb, x + part.x, y + item.y) end end
end

function Home:turn(by)
    local to = self.page + by
    if to < 1 or to > #self.pages then return end
    self.page = to
    UIManager:setDirty(self, "partial")
end

function Home:hit(pos)
    local slack = math.floor(0.012 * self.dimen.w) + 4 -- rows touch each other, so a finger never falls between two
    for _, item in ipairs(self.pages[self.page]) do
        if (item.tap or item.hold) and pos.y >= item.y - slack and pos.y <= item.y + item.h + slack and pos.x <= (item.right or self.dimen.w) and pos.x >= (item.left or 0) then return item end
    end
end
function Home:onKobod_tap(_, ges)
    local item = self:hit(ges.pos)
    if item and item.tap then item.tap() end
    return true
end
function Home:onKobod_hold(_, ges)
    local item = self:hit(ges.pos)
    if item and item.hold then item.hold() end
    return true
end
function Home:onKobod_swipe(_, ges)
    if ges.direction == "west" then self:turn(1) elseif ges.direction == "east" then self:turn(-1) elseif ges.direction == "south" then self.actions.leave() end
    return true
end
function Home:onClose() self.actions.close(); return true end
function Home:onSetDimensions() self:init(); UIManager:setDirty(self, "ui") end
Home.onScreenResize = Home.onSetDimensions

return Home
