import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { ensureSlotsReady, requestPersistentStorage } from './utils/saveSlots';

if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// Salvataggi multi-slot (IndexedDB + gzip):
// - chiede la persistenza dello storage, così il browser non cancella i salvataggi;
// - migra una sola volta l'eventuale vecchia carriera da localStorage nello Slot 1.
// Tutto in silenzio e in parallelo all'avvio: se qualcosa non è supportato,
// saveSlots ripiega su localStorage e il gioco parte comunque.
requestPersistentStorage().catch(() => {});
ensureSlotsReady().catch(() => {});

createRoot(document.getElementById('root')!).render(<App />);
