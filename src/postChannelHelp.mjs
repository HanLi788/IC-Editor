import {postText} from './postChannelCatalog.mjs';

export function postChannelHelp(channel,language){
 return postText(channel.help,language);
}

export function postChannelSummary(channel,language){
 const english=language==='en';
 return postText(channel.summary,language)||postChannelHelp(channel,language).split(english?/(?<=[.!?])\s+/:/(?<=。)/,1)[0];
}
