-- Read the selected project's published documents and current host session.
local root = arg[1]
package.path = root .. "/?.lua;" .. root .. "/?/init.lua;" .. package.path
local Data = require("DatabaseSystem.Core.Data")
local WAL = require("DatabaseSystem.Journal.WAL")
local Editor = require("DatabaseSystem.Journal.EditorWAL")
local Index = require("DatabaseSystem.Storage.Index")
local dir = root .. "/ObjectHostingSystem/Debugger/Assets/"

local function read(file, lineOnly)
    local stream = assert(io.open(dir .. file, "rb"))
    local bytes = assert(stream:read(lineOnly and "*l" or "*a"))
    stream:close()
    return bytes
end

local indexText = read("Documents.index.json")
local index = Index.Decode(indexText, {})
local formal = WAL.Decode(read("Documents.wal"), "Documents.index.json")
assert(not formal.bTornTail and not formal.Pending, "正式 WAL 正在写入，请重试")
local session = Editor.Decode(read("Editor.wal", true) .. "\n", "Documents.index.json").Header.SessionId
local values = {}
for _, id in ipairs({"Catalog", "Activation"}) do
    values[id] = Data.Decode(read(index.Definitions[id].Path))
end
for _, entry in ipairs(formal.Changes) do
    assert(entry.IndexChecksum == WAL.Checksum(indexText), "索引版本不匹配")
    if values[entry.DocumentId] then values[entry.DocumentId] = Data.Decode(entry.After) end
end
local configuration = require("ObjectHostingSystem.Debugger.Configuration")
io.write(Data.Encode({session=session, catalog=configuration.Catalog or values.Catalog, activation=values.Activation}))
