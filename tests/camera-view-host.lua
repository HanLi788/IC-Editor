-- Real runtime and loopback socket, with only UE actors and file APIs substituted.
local root = arg[1]:gsub("\\", "/")
package.path = root .. "/?.lua;" .. package.path
local support = require("CameraFramework.Test.Support")
local socket = require("socket.core")
local Data = require("DatabaseSystem.Core.Data")
local Loader = require("CameraFramework.AssetLoader")
local Hosting = require("ObjectHostingSystem.ObjectHostingSystem")
function support.UETool.ReadBytes(path)
    local f = io.open(path, "rb")
    if not f then return false end
    local text = f:read("*a"); f:close()
    return true, text
end
function support.UETool.SaveBytes(path, text, append)
    local f = assert(io.open(path, append and "ab" or "wb"))
    assert(f:write(text)); return f:close()
end
G_IsEditorPIE = true
Loader.Initialize({SourceRoot=root .. "/CameraFramework/Assets"})
local runtime = require("CameraFramework.Runtime").New()
runtime:Setup(support.Controller(), support.Actor())
assert(Hosting:GetAt("CameraFrameworkDatabase", 1))
local identity = "Camera/IdleCamera/Default/Default.rig"
local rig = Loader.GetDocument(identity)
local blend = rig.Processors.Input.Blend
local function reply(id, result)
    io.write("HOST_RESULT:" .. Data.Encode({id=id,result=result}) .. "\n")
    io.flush()
end
reply(0, {FOV=rig.Defaults.FOV,Distance=rig.Defaults.Distance,Weight=blend.Rows[1].Weights.FOV})
for line in io.lines() do
    local request = Data.Decode(line)
    if request.action == "tickUntil" then
        local deadline = socket.gettime() + 12
        repeat
            runtime:Update(1/60)
            if rig.Defaults.FOV == request.value and math.abs(runtime:GetCameraFOV()-request.value)<0.01 then break end
            socket.sleep(0.01)
        until socket.gettime() > deadline
        reply(request.id, {FOV=rig.Defaults.FOV, Rendered=runtime:GetCameraFOV(), Defaults=rig.Defaults.Distance,
            Weight=blend.Rows[1].Weights.FOV, CurveY=Loader.GetDocument(request.documents[1]).P3.Y,
            PostDescription=Loader.GetDocument(request.documents[2]).Description, OffsetZ=rig.Defaults.AnchorLocOffset[3],
            LinkedCurveY=Loader.GetDocument(request.documents[3]).Channels.Distance.ResponseCurve.P3.Y})
    elseif request.action == "waitDocuments" then
        local deadline=socket.gettime()+12
        local values,official,matched
        repeat
            runtime:Update(1/60)
            local view=Loader.GetDatabase():Read()
            values,official,matched=Data.Array(),Data.Array(),true
            for i,check in ipairs(request.checks) do
                local value=view:GetDocument(check.id)
                for _,key in ipairs(check.keys) do value=value and value[key] end
                if check.length then value=#value end
                values[i]=value
                local source=view:Query({DocumentId=check.id,Pointer=check.pointer}).Value
                official[i]=check.sourceLength and #source or source
                matched=matched and value==check.value and official[i]==check.official
            end
            view:Release()
            if not matched then socket.sleep(0.01) end
        until matched or socket.gettime()>deadline
        reply(request.id,{Values=values,Official=official,Matched=matched})
    elseif request.action == "waitPreview" then
        local deadline = socket.gettime()+6
        repeat
            runtime:Update(1/60)
            if rig.Defaults.FOV==request.fov and rig.Defaults.Distance==request.distance
                and blend.Rows[1].Weights.FOV==request.weight and math.abs(runtime:GetCameraFOV()-request.fov)<0.05
                and math.abs(runtime:GetCameraDistance()-request.distance)<0.1 then break end
            socket.sleep(0.008)
        until socket.gettime()>deadline
        local view = Loader.GetDatabase():Read()
        local official = view:Query({DocumentId=identity,Pointer="/Defaults/FOV"}).Value
        view:Release()
        reply(request.id,{FOV=rig.Defaults.FOV,Distance=rig.Defaults.Distance,Weight=blend.Rows[1].Weights.FOV,
            Rendered=runtime:GetCameraFOV(),RenderedDistance=runtime:GetCameraDistance(),Official=official})
    elseif request.action == "gameFOV" or request.action == "gameEdit" then
        local db=Loader.GetDatabase()
        local view=db:Read()
        local id=request.document or identity
        local rev=view:Query({DocumentId=id}).DocumentRevision
        view:Release()
        local write=db:Submit({DocumentId=id,ExpectedRevision=rev,Patch={{op="replace",path=request.pointer or "/Defaults/FOV",value=request.value}}})
        reply(request.id,{Status=write.Status})
    elseif request.action == "waitSaved" then
        local deadline = socket.gettime()+8
        local db=Loader.GetDatabase()
        repeat
            runtime:Update(1/60)
            local view=db:Read()
            local value=view:Query({DocumentId=request.blend or identity,Pointer=request.blend and "/Rows/0/Weights/FOV" or "/Defaults/FOV"}).Value
            view:Release()
            if value==request.value then break end
            socket.sleep(0.008)
        until socket.gettime()>deadline
        reply(request.id,{Weight=blend.Rows[1].Weights.FOV})
    elseif request.action == "pollOnce" then
        local host = Hosting:GetAt("CameraFrameworkDatabase", 1)
        local readable = socket.select({host.Socket}, nil, 12)
        assert(#readable == 1, "editor notification timed out")
        runtime:Update(1/60)
        reply(request.id, {Weight=blend.Rows[1].Weights.FOV})
    elseif request.action == "checkpoint" then
        local db = Loader.GetDatabase()
        local view = db:Read()
        local revision = view:Query({DocumentId=identity}).DocumentRevision
        view:Release()
        local write = db:Submit({DocumentId=identity, ExpectedRevision=revision,
            Patch={{op="replace",path="/Description",value="checkpoint regression"}}})
        assert(write.Status=="Committed", write.Error)
        runtime:Destroy()
        Loader.Shutdown()
        reply(request.id, {FOV=rig.Defaults.FOV})
        break
    end
end
