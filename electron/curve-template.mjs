export function curveTemplate(parentType){
 if(parentType==='Bezier')return {SchemaVersion:1,ParentType:parentType,P1:{X:0,Y:0},P2:{X:1/3,Y:1/3},P3:{X:2/3,Y:2/3},P4:{X:1,Y:1}};
 const Points=parentType==='LinearPolyline'?[{X:0,Y:0},{X:1,Y:1}]:[{X:0,Y:0,Tangent:0},{X:1,Y:1,Tangent:0}];
 return {SchemaVersion:1,ParentType:parentType,Points};
}
