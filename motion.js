// One shared motion preference for environment and cards.
const preference = matchMedia('(prefers-reduced-motion: reduce)');
const query = new URLSearchParams(location.search);
let mode = ['on','off'].includes(query.get('motion')) ? query.get('motion') : 'auto';
export const motionEnabled = () => mode === 'on' || (mode === 'auto' && !preference.matches);
const listeners = new Set();
export function onMotionChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function sync() {
  const enabled = motionEnabled();
  document.documentElement.dataset.motion = enabled ? 'on' : 'off';
  const button = document.getElementById('motion-toggle');
  const status = document.getElementById('motion-status');
  if (button) {
    button.textContent = enabled ? 'Tắt chuyển động' : 'Bật chuyển động';
    button.setAttribute('aria-pressed', String(enabled));
  }
  if (status) status.textContent = enabled ? 'Animation đang bật' : mode === 'auto' ? 'Hệ thống đang giảm chuyển động — bấm Bật chuyển động để xem hiệu ứng.' : 'Animation đang tắt.';
  listeners.forEach(fn => fn());
}
export function setMotion(next) {
  if (!['on','off','auto'].includes(next)) return;
  mode = next;
  const url = new URL(location.href);
  if (mode === 'auto') url.searchParams.delete('motion');
  else url.searchParams.set('motion',mode);
  try { history.replaceState(history.state,'',url); } catch {}
  sync();
}
document.getElementById('motion-toggle')?.addEventListener('click',()=>setMotion(motionEnabled()?'off':'on'));
preference.addEventListener('change',sync);
sync();
