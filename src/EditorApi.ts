import {createContext,useContext} from 'react';
export const EditorApi=createContext(window.cameraEditor);
export const useEditorApi=()=>useContext(EditorApi);
