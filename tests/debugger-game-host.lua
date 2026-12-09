local root = arg[1]
package.path = root .. "/?.lua;" .. root .. "/?/init.lua;" .. package.path
local socket = require("socket.core")
local Hosting = require("ObjectHostingSystem.ObjectHostingSystem")
local Debugger = require("ObjectHostingSystem.Debugger.Debugger")
local Dispatcher = require("EventBus.GlobalEventDispatcher")
local Events = require("EventBus.Events").Sequence.Camera

local frame = 0
local camera = {
    GetCameraLocation = function() return {X=30 + frame%20,Y=0,Z=180} end,
    GetCameraRotation = function() return {Pitch=1,Yaw=-3,Roll=0} end,
    GetCameraFOV = function() return 90 - frame%20 end,
    GetCameraDistance = function() return 600 end,
    GetCameraLocationComponent = function() return 180 end,
    GetCameraRotationComponent = function() return 0 end,
    IsRigTransitioning = function() return false end,
}
local debugger = Debugger.New({SourceRoot=root .. "/ObjectHostingSystem/Debugger/Assets"})
Hosting:Push(camera, "CameraFrameworkRuntime")
io.stdout:setvbuf("no")
print("READY")
while true do
    frame = frame + 1
    if frame % 20 == 0 then Dispatcher:Publish(Events.EnterStarted, {}) end
    debugger:Tick(1/60)
    socket.sleep(1/60)
end
