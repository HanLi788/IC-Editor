import {createContext,useContext} from 'react';

export type WheelTuning = {min?:number;max?:number;step?:number};
export type WheelSettings = Record<string,WheelTuning>;
export const WheelSettingsContext = createContext<{
 scope:string[];settings:WheelSettings;active:boolean;
}|null>(null);

type Field = string | (string|number)[];
export type WheelBinding = {key:string;value?:WheelTuning;active:boolean;legacyKeys:string[]};

export function useWheelTuning(field:Field,legacyFields:Field[]=[]):WheelBinding|null{
 const context=useContext(WheelSettingsContext);
 if(!context)return null;
 const keyFor=(field:Field)=>JSON.stringify([...context.scope,field]);
 const key=keyFor(field);
 const legacyKeys=legacyFields.map(keyFor).filter(old=>Object.hasOwn(context.settings,old));
 return {key,value:context.settings[key]??context.settings[legacyKeys[0]],active:context.active,legacyKeys};
}
