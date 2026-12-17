import {createRoot} from 'react-dom/client';
import App from './App';
import {DialogShelfProvider} from './DialogShelf';
import {applyTheme} from './editorTheme';
import './theme.css';
import './style.css';
import './workbench.css';
import './details.css';
import './assetColors.css';
import './windowChrome.css';
import './assetDetailLayout.css';
import './editorThemes.css';
import './landscapeThemes.css';

const initialTheme=new URLSearchParams(location.search).get('theme');
if(initialTheme)applyTheme(initialTheme);
createRoot(document.getElementById('root')!).render(<DialogShelfProvider><App/></DialogShelfProvider>);
