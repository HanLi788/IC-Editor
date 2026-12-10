export function imcMappingDirectory(imcPath) {
  return 'Assets/Mapping/'+imcPath.split('/').at(-1).replace(/\.imc$/,'');
}

export function canMountMapping(imcPath, mappingPath) {
  return mappingPath.startsWith(imcMappingDirectory(imcPath)+'/') && mappingPath.endsWith('.mapping');
}
