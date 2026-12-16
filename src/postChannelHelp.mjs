import englishDescriptions from './postChannelDescriptions.en.json' with {type:'json'};
import {postText} from './postChannelCatalog.mjs';

export function postChannelHelp(channel,language){
 const text=postText(channel.help,language);
 return language==='en'&&typeof channel.help==='string'&&Object.hasOwn(englishDescriptions,text)?englishDescriptions[text]:text;
}

export function postChannelSummary(channel,language){
 const english=language==='en';
 return postChannelHelp(channel,language).split(english?/(?<=[.!?])\s+/:/(?<=。)/,1)[0];
}
