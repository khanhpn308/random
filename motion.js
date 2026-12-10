// One shared motion preference for environment and cards.
const preference = matchMedia('(prefers-reduced-motion: reduce)');
const query = new URLSearchParams(location.search);
let mode = ['on','off','auto'].includes(query.get('motion')) ? query.get('motion') : 'on';
export const motionEnabled = () => mode === 'on' || (mode === 'auto' && !preference.matches);
const listeners = new Set();
export function onMotionChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function sync() {
  const enabled = motionEnabled();
  document.documentElement.dataset.motion = enabled ? 'on' : 'off';
  listeners.forEach(fn => fn());
}
export function setMotion(next) {
  if (!['on','off','auto'].includes(next)) return;
  mode = next;
  const url = new URL(location.href);
  url.searchParams.set('motion',mode);
  try { history.replaceState(history.state,'',url); } catch {}
  sync();
}
preference.addEventListener('change',sync);
sync();
