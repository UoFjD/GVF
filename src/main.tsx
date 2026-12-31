import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/literata';
import '@fontsource-variable/inter';
import './styles/theme.css';
import { App } from './App';

// Ensure tactile press feedback visibly registers even on fast mobile WebView taps
function initTactilePress(): void {
  const MIN_PRESS_MS = 105;
  const activeTimers = new WeakMap<HTMLElement, number>();
  const pressedAt = new WeakMap<HTMLElement, number>();

  document.addEventListener(
    'pointerdown',
    (e) => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest?.('.tactile-press') as HTMLElement | null;
      if (!btn || btn.hasAttribute('disabled')) return;
      const prevTimer = activeTimers.get(btn);
      if (prevTimer) window.clearTimeout(prevTimer);
      pressedAt.set(btn, performance.now());
      btn.classList.add('is-pressed');

      const release = () => {
        const elapsed = performance.now() - (pressedAt.get(btn) ?? 0);
        const remaining = Math.max(0, MIN_PRESS_MS - elapsed);
        const t = window.setTimeout(() => {
          btn.classList.remove('is-pressed');
          activeTimers.delete(btn);
        }, remaining);
        activeTimers.set(btn, t);
      };

      window.addEventListener('pointerup', release, { once: true, passive: true });
      window.addEventListener('pointercancel', release, { once: true, passive: true });
    },
    { passive: true }
  );
}

initTactilePress();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
