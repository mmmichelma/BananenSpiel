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

console.log('%c🍌 Banana Mountain', 'font:900 22px sans-serif;color:#ffd21f;background:#1b1f27;padding:6px 12px;border-radius:8px');
console.log('Psst: Es gibt versteckte Überraschungen. Tipp: ↑ ↑ ↓ ↓ ← → ← → B A');
setLang(detectLang(ls.get('bm-lang') ?? undefined), false);
