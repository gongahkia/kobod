-- what's on the Kobo: today's issue, what's been read, and older issues waiting to be cleared
local DataStorage = require("datastorage")
local DocSettings = require("docsettings")
local LuaSettings = require("luasettings")
local lfs = require("libs/libkoreader-lfs")
local Store = {}

local root = DataStorage:getDataDir() .. "/kobod"
if lfs.attributes(root, "mode") ~= "directory" then assert(lfs.mkdir(root)) end
Store.dir = require("ffi/util").realpath(root)
Store.settings = LuaSettings:open(Store.dir .. "/state.lua")

function Store:issue() return self.settings:readSetting("issue") end
function Store:older() return self.settings:readSetting("older", {}) end
function Store:save() self.settings:flush() end
function Store:owns(file) return file ~= nil and file:sub(1, #self.dir + 1) == self.dir .. "/" end

-- the secret link lives in one plain file, so it can be copied over by USB
function Store:link()
    local f = io.open(self.dir .. "/link.txt", "r")
    if not f then return end
    local link = (f:read("*l") or ""):gsub("%s", ""):gsub("/+$", ""); f:close()
    return link ~= "" and link or nil
end
function Store:setLink(link)
    local f = assert(io.open(self.dir .. "/link.txt", "w"))
    f:write((link:gsub("%s", "")), "\n"); f:close()
end

-- kobod's own look for a new issue; after that, whatever text size and margins the reader last chose
local LOOK = { font_face = "EB Garamond", copt_font_size = 25, copt_h_page_margins = { 36, 36 }, copt_t_page_margin = 36, copt_b_page_margin = 48, copt_sync_t_b_page_margins = 0, partial_rerendering = false }
local function dress(file, last)
    local new = DocSettings:open(file)
    for k, v in pairs(LOOK) do new:saveSetting(k, v) end
    if last and lfs.attributes(last, "mode") == "file" then
        for k, v in pairs(DocSettings:open(last).data) do if k == "font_face" or k:match("^copt_") then new:saveSetting(k, v) end end
    end
    new:flush()
end

function Store:install(part, issue)
    -- a name per build: KOReader remembers the page by file name, so a new issue must never reuse one
    local file, old = ("%s/kobod-%s-%s.epub"):format(self.dir, issue.date, issue.sha256:sub(1, 8)), self:issue()
    assert(os.rename(part, file))
    dress(file, old and old.file)
    issue.file, issue.read, issue.pos = file, {}, {}
    if old and old.date == issue.date then issue.read = old.read end -- same day, built again
    if old and old.file ~= file then table.insert(self:older(), 1, { title = old.title, file = old.file }) end
    self.settings:saveSetting("issue", issue)
    self:save()
end

local function highlighted(file)
    local notes = DocSettings:open(file):readSetting("annotations")
    return type(notes) == "table" and next(notes) ~= nil
end

function Store:delete(file)
    if not self:owns(file) then return end
    if lfs.attributes(file, "mode") == "file" and not require("apps/filemanager/filemanager"):deleteFile(file, true) then return false end
    for i, o in ipairs(self:older()) do if o.file == file then table.remove(self:older(), i); break end end
    self:save()
    return true
end

-- clears issues this app downloaded, except one with highlights or one that's open
function Store:clear(open_file)
    for _, o in ipairs({ unpack(self:older()) }) do
        local exists = lfs.attributes(o.file, "mode") == "file"
        if o.file ~= open_file and not (exists and highlighted(o.file)) then self:delete(o.file) end
    end
end

return Store
