// Independent ambient layer; no dependency on the card renderer.
const files = {fog:'fog-bluegray',smoke:'smoke-red',grass:'grass-golden',drops:'supply-drops',searchlight:'searchlight-amber',dust:'dust-khaki'};
// [left %, top %, width %, base opacity] relative to the fitted photo, not viewport.
const scenes = {
  airdrop: {
    desktop:{fog:[-10,49,120,.16],smoke:[85,-15,19,.46],grass:[-2,78,54,.40],drops:[62,5,15,.65]},
    mobile:{fog:[-12,42,124,.13],smoke:[80,33,28,.36],grass:[-6,80,85,.30],drops:[48,8,22,.52]}
  },
  outpost:{
    desktop:{fog:[-10,47,120,.23],searchlight:[17,23,42,.38]},
    mobile:{fog:[-14,43,128,.17],searchlight:[19,24,65,.31]}
  },
  'final-zone':{
    desktop:{fog:[-10,45,120,.16],grass:[-3,81,46,.27],dust:[-12,50,116,.17]},
    mobile:{fog:[-12,40,124,.13],grass:[-5,82,72,.22],dust:[-12,51,124,.12]}
  }
};
const root = document.getElementById('environment');
if (root) {
  const query = new URLSearchParams(location.search);
  const requested = query.get('scene');
  const name = Object.hasOwn(scenes,requested) ? requested : 'airdrop';
  const mobile = matchMedia('(max-width: 1023px)');
  root.dataset.scene = name;
  const frame = document.createElement('div');
  frame.className = 'environment__frame';
  const photo = root.querySelector('.environment__background');
  frame.append(photo);
  const layers = [...root.querySelectorAll('[data-env-layer]')];
  layers.forEach(el=>frame.append(el));
  root.prepend(frame);
  root.querySelector('picture')?.remove();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const syncMotion = () => root.classList.toggle('motion-paused',document.hidden || reduced.matches || query.get('motion')==='off');
  function fit() {
    const aspect = mobile.matches ? 9/16 : 16/9;
    const w = Math.max(root.clientWidth,root.clientHeight*aspect);
    frame.style.width = w+'px';
    frame.style.height = w/aspect+'px';
  }
  function loadScene() {
    const mode = mobile.matches ? 'mobile' : 'desktop';
    root.dataset.mode = mode;
    root.classList.remove('is-loaded');
    photo.src = './assets/backgrounds/'+name+'-'+mode+'.webp';
    if(photo.complete && photo.naturalWidth) root.classList.add('is-loaded');
    for(const el of layers) {
      const key = el.dataset.envLayer;
      const p = scenes[name][mode][key];
      el.hidden = !p;
      if(!p) continue;
      const [x,y,w,opacity] = p;
      el.style.left=x+'%'; el.style.top=y+'%'; el.style.width=w+'%';
      el.style.setProperty('--base-opacity',opacity);
      if(!el.hasAttribute('src')) el.src='./assets/overlays/'+files[key]+'.webp';
    }
    fit();
  }
  photo.addEventListener('load',()=>root.classList.add('is-loaded'));
  photo.addEventListener('error',()=>root.classList.remove('is-loaded'));
  layers.forEach(el=>el.addEventListener('error',()=>el.hidden=true));
  mobile.addEventListener('change',loadScene);
  reduced.addEventListener('change',syncMotion);
  document.addEventListener('visibilitychange',syncMotion);
  new ResizeObserver(fit).observe(root);
  loadScene(); syncMotion();
}
