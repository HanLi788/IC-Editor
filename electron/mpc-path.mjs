// 与 ChannelCatalog.lua 共同约定 /Game/目录/集合名.集合名。
export function mpcName(value){
 const match=typeof value==='string'&&/^\/Game\/(?:[^/.:\\\s]+\/)*([^/.:\\\s]+)\.\1$/.exec(value);
 return match?match[1]:'';
}
