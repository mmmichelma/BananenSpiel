import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { detectLang, setLang } from './i18n';
import { ls } from './storage/local';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

setLang(detectLang(ls.get('bm-lang') ?? undefined), false);
