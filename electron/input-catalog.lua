-- Read actual workspace modules through their engine filesystem boundary.
table.insert(package.searchers, 1, function(name)
    if bundle.modules[name] then return assert(load(bundle.modules[name], name)) end
    return '\n\tModule not supplied: ' .. name
end)
package.loaded['Foundation.Serialization.JsonReader'] = Json
local directory = "InputSystem/Assets"
local fs = {}
function fs:Canonical(path) return path end
function fs:Read(path)
    local text = bundle.files[path:sub(#directory+2)]
    return {bExists=text ~= nil, Text=text}
end
local function quote(value)
    return '"' .. tostring(value):gsub('[%z\1-\31\\"]', function(c)
        local escapes = {['"']='\\"', ['\\']='\\\\', ['\n']='\\n', ['\r']='\\r', ['\t']='\\t'}
        return escapes[c] or string.format('\\u%04x', string.byte(c))
    end) .. '"'
end
local contexts = {}
local issues = {}
local function issue(path, message)
    issues[#issues + 1] = '{"path":' .. quote(path) .. ',"severity":"error","message":' .. quote(message) .. '}'
end
local ok, message = pcall(function()
    local store = require("InputSystem.DocumentStore").New({SourceRoot=directory, FileSystem=fs, bReadOnly=true})
    local contextNames = {}
    for name in pairs(store.Definitions) do contextNames[#contextNames+1] = name end
    table.sort(contextNames)
    for _, name in ipairs(contextNames) do
        local mappings = {}
        for key in pairs(store.Definitions[name].Mappings) do mappings[#mappings+1] = quote(key) end
        table.sort(mappings)
        contexts[#contexts+1] = '{"name":' .. quote(name) .. ',"mappings":[' .. table.concat(mappings, ',') .. ']}'
    end
    store.Database:Destroy()
end)
if not ok then issue(directory, message) end
io.write('INPUT_CATALOG:{"contexts":[' .. table.concat(contexts, ',') .. '],"issues":[' .. table.concat(issues, ',') .. ']}\n')
