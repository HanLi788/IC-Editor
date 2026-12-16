const { encode } = require('../electron/project.cjs');
const { documentReference } = require('../electron/asset-protocol.cjs');

async function speedEffect(project) {
  const path = 'Assets/GameplayCameraSystem/EditorTests/VelocityMapping.effect';
  const snapshot = await project.getSnapshot();
  await project.mutate({kind:'create-asset',type:'Effect',path,snapshotRevision:snapshot.snapshotRevision});
  await project.save({...(await project.read(path)),text:encode({
    SchemaVersion:1,Name:'VelocityMapping',Description:'',Domain:'[400,1500]',
    Source:{Branch:'CameraViewpoint',Filter:'CurrentViewpoint',Interface:'GetSpeedValue',Params:{Mode:{Value:'Horizontal',Order:1}}},
    Outputs:{FOV:{Type:'Scalar',Range:'[0,80]',Curve:documentReference('Shared/CurveAssets/Bezier/Linear.curve')}},
  })});
  return (await project.getSnapshot()).assets.find(asset=>asset.path===path);
}

module.exports={speedEffect};
