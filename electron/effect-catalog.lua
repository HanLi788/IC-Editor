table.insert(package.searchers,1,function(name)
    if package.preload[name] then return package.preload[name] end
    if bundle.modules[name] then return assert(load(bundle.modules[name],name)) end
    return '\n\tModule not supplied: '..name
end)
package.loaded['Foundation.Serialization.JsonReader']=Json
package.loaded['Foundation.Adaptation.UEMath']={}
package.loaded['Foundation.Adaptation.UETool']={}

local function quote(value)
    return '"'..tostring(value):gsub('[%z\1-\31\\"]',function(c)
        local escapes={['"']='\\"',['\\']='\\\\',['\n']='\\n',['\r']='\\r',['\t']='\\t'}
        return escapes[c] or string.format('\\u%04x',string.byte(c))
    end)..'"'
end
local function encode(value,key)
    if type(value)=='string' then return quote(value) end
    if type(value)~='table' then return tostring(value) end
    local array=value[1]~=nil or key=='issues' or key=='eventPaths' or key=='performanceTypes' or key=='filters' or key=='Bindings' or key=='postProcessing' or key=='channels' or key=='branches' or key=='interfaces' or key=='Enum'
    local parts={}
    if array then for _,v in ipairs(value) do parts[#parts+1]=encode(v) end
    else for k,v in pairs(value) do parts[#parts+1]=quote(k)..':'..encode(v,k) end end
    return (array and '[' or '{')..table.concat(parts,',')..(array and ']' or '}')
end
-- Read the workspace's constructors once per Lua revision. Persisted assets never
-- supply defaults for newly created documents.
local templates={}
for kind,directory in pairs({Range="Ranges",Smooth="Smoothing",Sensitivity="Sensitivity",Value="Values",
    Occlusion="Occlusion",Input="Inputs",InputBlend="InputBlending"}) do
    local ok,asset=pcall(function()
        local definition=require("CameraFramework.Editor.GameplayCameraSystem.AssetLoading."..directory..".AssetDefinition")
        if kind=="Input" then return definition.NewUserInput("New","IMC") end
        return definition.New("New")
    end)
    if ok then
        asset.Id,asset.Type=nil,nil
        if kind=="Input" then
            for _,node in pairs(asset.Channels) do
                node.bEnabled=false
                node.MappingName=node.Type=="Vector" and {"","",""} or ""
            end
        end
        templates[kind]=asset
    end
end
local branches,channels,outputs,postProcessing,filters={},{},{},{},{}
local ok,message=pcall(function()
    for _,definition in ipairs(require('CameraFramework.GameplayCameraSystem.Core.EffectOutputCatalog').GetOutputs()) do
        channels[#channels+1]=definition.Name
        outputs[#outputs+1]={name=definition.Name,type=definition.Type,channel=definition.Channel,component=definition.Component}
    end
    for _,channel in ipairs(require('CameraFramework.PostProcessingSystem.Adaptation.PostProcessFields').GetChannels()) do
        postProcessing[#postProcessing+1]={name=channel.Name,field=channel.Field.Field,native=channel.Field.Native,component=channel.Component,default=channel.Default,min=channel.Min,max=channel.Max,minimum=channel.Field.Minimum,maximum=channel.Field.Maximum,positive=channel.Field.Positive}
    end
    local source = require("CameraFramework.Shared.BranchSource")
    local options = source.GetOptions()
    filters = options.Filters
    for _, name in ipairs(options.Branches) do
        local interfaces = {}
        for method in pairs(source.GetOptions(name).Protocol) do interfaces[#interfaces+1] = method end
        table.sort(interfaces)
        branches[#branches+1] = {name=name, interfaces=interfaces}
    end

end)
local referenceOk,references=pcall(function() return require('CameraFramework.GameplayCameraSystem.Core.ReferenceCatalog').Export() end)
local performanceOk,performanceTypes=pcall(readPerformanceNames,bundle.modules['CameraFramework.GameplayCameraSystem.Adaptation.ActorPerformance'])
local performanceTypeIssue=performanceOk and '' or tostring(performanceTypes)
if not performanceOk then performanceTypes={} end
local issues={}
local sectionOk,definitions=pcall(function()
    if bundle.legacyRigSections then return assert(load(bundle.legacyRigSections))() end
    return require('CameraFramework.Editor.RigSections')
end)
if not sectionOk then
    issues[#issues+1]={path='Editor/RigSections.lua',severity='error',message=tostring(definitions)}
end
local schema=sectionOk and definitions or {}
local rigSections=encode({declared=not bundle.legacyRigSections, basicName=schema.BasicName,
    basicFields=schema.BasicFields, definitions=schema.Definitions or schema})
if not ok then issues[#issues+1]={path='ObjectHostingSystem/ObjectHostingConfig.lua',severity='error',message=message} end
local filterEvents=false
local definitionOk,postDefinition=pcall(require,'CameraFramework.Editor.PostProcessingSystem.AssetLoading.AssetDefinition')
local filterTransitions=definitionOk and postDefinition.FILTER_TRANSITIONS==true
local channelOk,channel=pcall(require,'CameraFramework.Editor.Validation.EffectChannel')
local bezierMappingDirection=channelOk and channel.BEZIER_MAPPING_DIRECTION==true
local postTypesOk,postTypes=pcall(require,'CameraFramework.PostProcessingSystem.AssetTypes')
local noneFilterId=postTypesOk and postTypes.NoneFilterAsset
local postEffectVersion=postTypesOk and postTypes.EffectVersion
local filterVersion=postTypesOk and postTypes.FilterVersion
local postChannelVersion=postTypesOk and postTypes.ChannelVersion or 1
if bundle.modules['CameraFramework.Shared.AssetEventFormat'] then
    local formatOk,fields=pcall(function() return require('CameraFramework.Shared.AssetEventFormat').Fields end)
    filterEvents=formatOk and type(fields)=='table' and fields.Filter~=nil
end
local eventPaths='null'
if bundle.modules['CameraFramework.Shared.AssetEvents'] then
    local eventsOk,paths=pcall(function()
        local catalog=require('EventBus.Events')
        local dispatcher=require('EventBus.GlobalEventDispatcher')
        local eventType=require('Foundation.Event.Dispatcher.DispatcherEvent')
        local names={}
        local function visit(group,prefix)
            for key,node in pairs(group) do
                local path=prefix..key
                if getmetatable(node)==eventType then
                    if dispatcher:HasEvent(node) then names[#names+1]=path end
                else
                    visit(node,path..'.')
                end
            end
        end
        visit(catalog,'')
        table.sort(names)
        return names
    end)
    if eventsOk then eventPaths=encode(paths,'eventPaths')
    else issues[#issues+1]={path='EventBus/Events.lua',severity='error',message=tostring(paths)} end
end
io.write('EFFECT_CATALOG:{"rigSections":'..rigSections..',"templates":'..encode(templates)..',"references":'..encode(referenceOk and references or {})..',"referenceIssue":'..quote(referenceOk and '' or references)..',"branches":'..encode(ok and branches or {},'branches')..',"channels":'..encode(channels,'channels')..',"outputs":'..encode(outputs,'channels')..',"postProcessing":'..encode(postProcessing,'postProcessing')..',"postEffectVersion":'..encode(postEffectVersion or 0)..',"postChannelVersion":'..encode(postChannelVersion)..',"filterVersion":'..encode(filterVersion or 0)..',"filters":'..encode(filters,'filters')..',"performanceTypes":'..encode(performanceTypes,'performanceTypes')..',"performanceTypeIssue":'..quote(performanceTypeIssue)..',"eventPaths":'..eventPaths..',"filterEvents":'..encode(filterEvents)..',"filterTransitions":'..encode(filterTransitions)..',"bezierMappingDirection":'..encode(bezierMappingDirection)..',"noneFilterId":'..(noneFilterId and quote(noneFilterId) or 'null')..',"issues":'..encode(issues,'issues')..'}\n')
