-- Validate source candidates with the same workspace rules used by the game.
local Data = require("DatabaseSystem.Core.Data")
local Index = require("DatabaseSystem.Storage.Index")
local Workspace = require("InputSystem.Editor.Workspace")
local request = Data.Decode(io.read("*a"), "Input editor")
local index = Index.Decode(request.index, {})
local documents = {}
for id, descriptor in pairs(index.Definitions) do
    assert(descriptor.SchemaVersion == 1 and descriptor.ReferenceMode == "Explicit", id .. ": invalid descriptor")
    documents[id] = Data.Document(Data.Decode(assert(request.files[descriptor.Path]), id))
end
local view = {}
function view:Query(address) return {Value=documents[address.DocumentId]} end
function view:List() return index.Order end
Workspace.Read(view, function(id)
    local descriptor = index.Definitions[id]
    return descriptor and descriptor.Path
end)
local units = require("InputSystem.MySignal.SignalUnits")
local signals = Data.Array()
local signalInfo = {}
for _, module in ipairs({"KeyboardSignals", "MouseSignals"}) do
    for name, signal in pairs(require("InputSystem.MySignal.Definition." .. module)) do
        signals[#signals+1] = name
        signalInfo[name] = {unit=signal.Unit, outputUnit=units.Output(signal.Unit), mouse=module == "MouseSignals", button=signal.SignalType == require("InputSystem.MySignal.SignalTypes").BUTTON}
    end
end
table.sort(signals)
io.write(Data.Encode({signals=signals,signalInfo=signalInfo}))

