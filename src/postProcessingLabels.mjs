import {postText} from './postChannelCatalog.mjs';

const icons={
 DepthOfField:"post-focus",
 Exposure:"post-sun",
 Bloom:"post-bloom",
 Vignette:"post-vignette",
 ColorGrading:"post-palette",
 Film:"post-film",
 ChromaticAberration:"post-prism",
 GlobalIllumination:"post-globe",
 Lumen:"post-lumen",
 ScreenSpaceReflection:"post-reflection",
 AmbientCubemap:"post-cube",
 Camera:"camera",
 LocalExposure:"post-local",
 LensFlare:"post-flare",
 ImageEffects:"post-image",
 FilmGrain:"post-grain",
 AmbientOcclusion:"post-ao",
 RayTracingAO:"post-rayao",
 MotionBlur:"post-motion",
 RayTracingTranslucency:"post-glass",
 PathTracing:"post-path",
};

const words=name=>name.replace(/([A-Z]+)([A-Z][a-z])/g,'$1 $2').replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/([a-z])([0-9])/g,'$1 $2').replace(/Fstop/g,'F-stop').replace(/^FStop$/,'F-stop');
function displayName(label,language){
 return typeof label==='string'&&language==='en'?'':postText(label,language);
}
export function postGroupLabel(group,language,label){
 return displayName(label,language)||(group==='Basic'?'Basic Configuration':words(group));
}
export function postGroupIcon(group){return icons[group]||'sliders';}
export function postChannelLabel(channel,language){
 return displayName(channel.label,language)||words(channel.name);
}
export function matchesPostChannel(channel,query){
 const q=query.trim().toLowerCase();
 return !q||[channel.key,channel.name,channel.native,postChannelLabel(channel,'zh'),postChannelLabel(channel,'en'),
  postGroupLabel(channel.group,'zh',channel.groupLabel),postGroupLabel(channel.group,'en',channel.groupLabel)].join(' ').toLowerCase().includes(q);
}
