// Shared transparent frame; the original event logo stays independent.
export const CARD_ASSETS = Object.freeze({
  frame: 'assets/cards/hex-frame.svg',
  backLogo: Object.freeze({ male: 'assets/cards/logo-back-male.webp', female: 'assets/cards/logo-back-female.webp' }),
  emblem: Object.freeze({ male: 'assets/cards/logo-male.webp', female: 'assets/cards/logo-female.webp' })
});
const genders = ['male', 'female'];
export function mountCards(slots) {
  const corners = '<i class="corner tl"></i><i class="corner tr"></i><i class="corner bl"></i><i class="corner br"></i>';
  slots.forEach((slot, i) => {
    const gender = genders[i], label = i ? 'NỮ' : 'NAM';
    slot.innerHTML = `<div class="shadow"></div><div class="float"><div class="tilt"><button type="button" class="card" id="card${i}" aria-label="Mở thẻ ${label.toLowerCase()}"><div class="rotor"><div class="face back"><div class="grain"></div><div class="foil"></div><div class="scan"></div>${corners}<span class="kicker">TACTICAL DIVISION</span><div class="crest crest-slot" aria-hidden="true"><img class="brand-mark crest-logo" src="${CARD_ASSETS.backLogo[gender]}" alt=""><img class="crest-frame" src="${CARD_ASSETS.frame}" alt=""></div><span class="classify">CLASSIFIED</span></div><div class="face front" aria-hidden="true"><div class="grain"></div><div class="foil"></div>${corners}<span class="kicker">IDENTITY VERIFIED</span><div class="person avatar-slot" data-avatar-slot="${gender}"><div class="avatar-clip"><img class="avatar-image" alt="" hidden></div><img class="avatar-frame" src="${CARD_ASSETS.frame}" alt=""></div><div class="name" id="name${i}">—</div></div></div></button></div></div><div class="effect" aria-hidden="true"><div class="ring"></div><div class="flare"></div></div>`;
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
const avatarJobs = new WeakMap();

// Keep the image mounted on the hidden card face while it loads. The face is
// backface-hidden, so decoding can finish before the flip exposes the avatar.
export function setCardAvatar(slot,url=null,{emblem=false,alt='',scale=1,offsetX=0,offsetY=0,fallbackUrl=null}={}){
  const clip=slot.querySelector('.avatar-slot .avatar-clip');
  const source=url||(!emblem?fallbackUrl:null);
  if(!source){
    clip.querySelector('.avatar-image')?.remove();
    avatarJobs.delete(slot);
    return Promise.resolve(null);
  }

  const useEmblem=emblem||(!url&&Boolean(fallbackUrl));
  const signature=JSON.stringify([source,fallbackUrl,useEmblem,alt,scale,offsetX,offsetY]);
  const cached=avatarJobs.get(slot);
  if(cached?.signature===signature&&cached.image.isConnected)return cached.promise;

  const old=clip.querySelector('.avatar-image'),img=document.createElement('img');
  img.className='avatar-image'+(useEmblem?' is-emblem':'');
  img.alt=alt;img.hidden=true;img.decoding='async';img.loading='eager';
  if('fetchPriority' in img)img.fetchPriority='high';
  if(!useEmblem){
    img.style.setProperty('--avatar-scale',String(scale));
    img.style.setProperty('--avatar-x',Number(offsetX)+'%');
    img.style.setProperty('--avatar-y',Number(offsetY)+'%');
  }
  if(old)old.replaceWith(img);else clip.append(img);

  const load=async src=>{
    img.src=src;
    if(typeof img.decode==='function'){await img.decode();return;}
    await new Promise((resolve,reject)=>{
      if(img.complete)return img.naturalWidth?resolve():reject(new Error('Avatar image failed to load'));
      img.addEventListener('load',resolve,{once:true});
      img.addEventListener('error',()=>reject(new Error('Avatar image failed to load')),{once:true});
    });
  };

  const promise=(async()=>{
    try{await load(source);}
    catch{
      if(fallbackUrl&&fallbackUrl!==source){
        img.classList.add('is-emblem');
        img.style.removeProperty('--avatar-scale');
        img.style.removeProperty('--avatar-x');
        img.style.removeProperty('--avatar-y');
        try{await load(fallbackUrl);}
        catch{if(img.isConnected){img.hidden=true;img.removeAttribute('src');}return null;}
      }else{
        if(img.isConnected){img.hidden=true;img.removeAttribute('src');}
        return null;
      }
    }
    if(img.isConnected)img.hidden=false;
    return img.isConnected?img:null;
  })();

  avatarJobs.set(slot,{signature,image:img,promise});
  return promise;
}
