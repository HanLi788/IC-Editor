const path = require('node:path').posix;
const { documentId } = require('./asset-protocol.cjs');

const ownsEffect = asset => asset?.type === 'Rig' && asset.data?.SchemaVersion === 2;

function effectPathOf(rigPath) {
  return path.join(path.dirname(rigPath), 'EffectAssets', path.basename(rigPath, '.rig') + '.effect');
}

function effectForRig(rig, snapshot) {
  const identity = documentId(rig.data.Processors?.Effects?.[0]);
  const effect = snapshot.assets.find(asset => asset.type === 'Effect' && asset.documentId === identity);
  if (!effect) throw Error('找不到装置的专属效果资产：' + rig.path);
  return effect;
}

function ownerOfEffect(effect, snapshot) {
  return snapshot.assets.find(rig => ownsEffect(rig) && documentId(rig.data.Processors?.Effects?.[0]) === effect.documentId);
}

function blankEffect(rigPath) {
  return { SchemaVersion: 2, Name: path.basename(rigPath, '.rig'), Description: '', Outputs: {} };
}

module.exports = { ownsEffect, effectPathOf, effectForRig, ownerOfEffect, blankEffect };
