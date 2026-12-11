import {createRoot} from 'react-dom/client';
import App from './App';
import {DialogShelfProvider} from './DialogShelf';
import './theme.css';
import './style.css';
createRoot(document.getElementById('root')!).render(<DialogShelfProvider><App/></DialogShelfProvider>);
import './workbench.css';

import './details.css';
import './assetColors.css';
import './windowChrome.css';
import './assetDetailLayout.css';
import './editorThemes.css';
