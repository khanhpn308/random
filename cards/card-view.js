// Shared transparent frame; the original event logo stays independent.
export const CARD_ASSETS = Object.freeze({
  frame: 'assets/cards/hex-frame.svg',
  crestLogo: 'assets/cards/logo-xn.svg',
  emblem: Object.freeze({ male: 'assets/cards/logo-male.webp', female: 'assets/cards/logo-female.webp' })
});
const genders = ['male', 'female'];
export function mountCards(slots) {
  const corners = '<i class="corner tl"></i><i class="corner tr"></i><i class="corner bl"></i><i class="corner br"></i>';
  slots.forEach((slot, i) => {
    const gender = genders[i], label = i ? 'NỮ' : 'NAM';
    slot.innerHTML = `<div class="label">0${i+1} // ${label}</div><div class="shadow"></div><div class="float"><div class="tilt"><button type="button" class="card" id="card${i}" aria-label="Mở thẻ ${label.toLowerCase()}"><div class="rotor"><div class="face back"><div class="grain"></div><div class="foil"></div><div class="scan"></div>${corners}<span class="kicker">TACTICAL DIVISION</span><div class="crest crest-slot" aria-hidden="true"><img class="brand-mark crest-logo" src="${CARD_ASSETS.crestLogo}" alt=""><img class="crest-frame" src="${CARD_ASSETS.frame}" alt=""></div><span class="classify">CLASSIFIED</span><span class="serial">${i?'F':'M'}-001 // XN</span></div><div class="face front" aria-hidden="true"><div class="grain"></div><div class="foil"></div>${corners}<span class="kicker">IDENTITY VERIFIED</span><div class="person avatar-slot" data-avatar-slot="${gender}"><img class="avatar-image" alt="" hidden><img class="avatar-frame" src="${CARD_ASSETS.frame}" alt=""></div><div class="name" id="name${i}">—</div><span class="gender">${label}</span><span class="serial">DUO // 0${i+1}</span></div></div></button></div></div><div class="effect" aria-hidden="true"><div class="ring"></div><div class="flare"></div></div>`;
    const effect = slot.querySelector('.effect');
    for (let j=0;j<24;j++) {
      const el=document.createElement('i'), a=j/24*Math.PI*2, d=55+(j%5)*18;
      el.className='spark';
      el.style.setProperty('--dx',Math.cos(a)*d+'px');
      el.style.setProperty('--dy',Math.sin(a)*d+'px');
      effect.append(el);
    }
  });
}
export function setCardAvatar(slot, url = null, {emblem = false, alt = ''} = {}) {
  const container = slot.querySelector('.avatar-slot');
  const old = container.querySelector('.avatar-image');
  const img = document.createElement('img');
  img.className = 'avatar-image' + (emblem ? ' is-emblem' : '');
  img.alt = alt;
  img.hidden = true;
  old.replaceWith(img);
  if (!url) return;
  img.addEventListener('load', () => { if (img.isConnected) img.hidden=false; }, {once:true});
  img.addEventListener('error', () => { if (img.isConnected) { img.hidden=true; img.removeAttribute('src'); } }, {once:true});
  img.src = url;
}
