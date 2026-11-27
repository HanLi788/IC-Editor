local workspace = arg[1]:gsub("\\", "/")
package.path = workspace .. "/?.lua;" .. workspace .. "/?/init.lua;" .. package.path
local time = 0
package.loaded["Foundation.Adaptation.UETool"] = {GetTime=function()
    time = time + 0.01
    return time
end}

local Store = require("InputSystem.DocumentStore")
local Data = require("DatabaseSystem.Core.Data")
local openStore = Store.New
Store.New = function(options)
    return openStore(options or {SourceRoot=workspace .. "/InputSystem/Assets"})
end
local environment = setmetatable({
    Class=function(_, _, definition) return definition end,
    require=function(name)
        if name:match("^CameraFramework%.") then return {} end
        return require(name)
    end,
}, {__index=_G})
local controller = assert(loadfile(workspace .. "/MyPlayerController.lua", "t", environment))()
local input = controller:SetupInputSystem()
local store = Store.Acquire()
local inventory, jumps = 0, 0
input:SubscribeMappingEvent("System", "OpenInventory", "SourceStarted", nil, function()
    inventory = inventory + 1
    return true
end)
input:ClearActiveIMCs()
input:ActivateIMC("Character")
input:SubscribeMappingEvent("Character", "Jump", "SourceStarted", nil, function()
    jumps = jumps + 1
    return true
end)

local function respond(id, result)
    io.write("HOST_RESULT:", Data.Encode({id=id, result=result}), "\n")
    io.flush()
end

local function state()
    return {key=store.Definitions.Character.Mappings.Jump.KeyName,
        description=store.Definitions.Character.Mappings.Jump.Description,
        inventory=inventory, jumps=jumps, pending=controller.bInputAssetReloadRequested==true}
end

respond(0, state())
for line in io.lines() do
    local request = Data.Decode(line)
    local ok, result = pcall(function()
        if request.action == "press" then
            controller:Lua_OnPressed({KeyName=request.key})
        elseif request.action == "release" then
            controller:Lua_OnReleased({KeyName=request.key})
        elseif request.action == "tick" then
            controller:UpdateInputSystem(0.016)
        end
        return state()
    end)
    respond(request.id, ok and result or {Error=tostring(result)})
end
store:Release()
controller.InputRuntime:Destroy()
