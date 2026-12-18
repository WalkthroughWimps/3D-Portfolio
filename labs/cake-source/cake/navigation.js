(() => {
  // Display preferences become classes on <html> as soon as this script runs, to avoid a flash.
  const PREFS=[['size','cake-text-size-v1','cake-text-large','large'],['bg','cake-plain-backgrounds-v1','cake-plain-bg','1'],['font','cake-simple-fonts-v1','cake-plain-fonts','1'],['contrast','cake-high-contrast-v1','cake-high-contrast','1']];
  const stored=key=>{try{return localStorage.getItem(key);}catch{return null;}};
  for(const [,key,cls,on]of PREFS)document.documentElement.classList.toggle(cls,stored(key)===on);
  if(document.body.dataset.mode==='preview'||document.querySelector('[data-cake-navigation]'))return;
  const effects=document.createElement('style');effects.textContent="html.cake-text-large{font-size:120%}\nhtml.cake-text-large .huddle-label{font-size:17px}\nhtml.cake-text-large body[data-page=order] :is(.builder-settings label,.builder-settings legend,.allergen-row .check,#mix-fillings-field){font-size:17px!important}\nhtml.cake-text-large body[data-page=order] :is(input,select,textarea){font-size:18px!important}\nhtml.cake-text-large .composition-tier-label,html.cake-text-large .composition-mix-note{font-size:13px!important}\nhtml.cake-text-large .compact-order-inner{font-size:16px}\nhtml.cake-plain-bg body{background-image:none!important}\nhtml.cake-plain-bg body:not([data-page=flavors]):not([data-page=order]){background-color:var(--cake-tint,#731614)!important}\nhtml.cake-plain-bg :is(.cake-scene-icing,.cake-scene-cake){background-image:none!important}\nhtml.cake-plain-bg body[data-page=order] .composition-tier{background-image:none!important;background-color:#e3ba75}\nhtml.cake-plain-bg body[data-page=order] .composition-tier[data-flavor=redVelvet]{background-color:#731614}\nhtml.cake-plain-bg body[data-page=order] .composition-tier[data-flavor=vanilla]{background-color:#e3ba75}\nhtml.cake-plain-bg body[data-page=order] .composition-tier[data-flavor=lemon]{background-color:#e7b74e}\nhtml.cake-plain-bg body[data-page=order] .composition-tier[data-flavor=white]{background-color:#e2ded1}\nhtml.cake-plain-bg body[data-page=order] .composition-tier[data-flavor=chocolate]{background-color:#532a1c}\nhtml.cake-plain-bg body[data-page=order] .composition-tier[data-flavor=carrot]{background-color:#af6024}\nhtml.cake-plain-bg body[data-page=order] .composition-tier[data-flavor=pistachio]{background-color:#b5a658}\nhtml.cake-plain-bg body[data-page=order] .composition-neutral::before{display:none}\nhtml.cake-plain-bg body[data-page=order] .composition-neutral-icing .composition-icing{background-image:none!important}\nhtml.cake-plain-fonts{--display-font:\"DM Sans\",system-ui,sans-serif}\nhtml.cake-plain-fonts :is(h1,h2,h3,h4,.huddle-label,.flavor-header a,#flavor-category-title,.page-logo,.brand,.editor-panel h2){font-family:\"DM Sans\",system-ui,sans-serif!important;font-style:normal!important}\nhtml.cake-high-contrast{--ink:#1d0d12;--accent:#5a1428;--muted:#3d2a2e;--line:#6b4a50}\nhtml.cake-high-contrast :is(.huddle-label,.composition-tier-label,.composition-mix-note){background:#fffdf7!important;color:#1d0d12!important;border:1px solid #3d1a24;border-radius:.35rem;padding:.1rem .4rem;text-shadow:none!important}\nhtml.cake-high-contrast .universal-nav{--cake-nav-ink:#fff4df!important;background:#1c0a10!important;border:2px solid #fff4df!important}\nhtml.cake-high-contrast .page-icon{color:#fff4df!important;border-color:#fff4df!important}\nhtml.cake-high-contrast .page-label{color:#fff!important}\nhtml.cake-high-contrast :is(.page-button.is-current,.page-button[aria-current]){background:#812c43!important;outline:2px solid #fff4df;outline-offset:-2px}\nhtml.cake-high-contrast :is(.info-card p,.menu-card p,.intro,.hint,small,.inline-note,.preview-summary,.kicker,.eyebrow,.flavor-header,.flavor-footer,#flavor-step,#flavor-category-title,.flavor-tabs button,label){color:#1d0d12!important}\nhtml.cake-high-contrast :is(.page-content h1,.info-card h2,.menu-card h2,.step){color:#4a0e1c!important}\nhtml.cake-high-contrast :is(input,select,textarea){border:2px solid #3d1a24!important;background:#fff!important;color:#1d0d12!important}\nhtml.cake-high-contrast :is(.card,.info-card,.menu-card,.flavor-tabs){border-color:#6b4a50!important}\nhtml.cake-high-contrast .flavor-tabs button[aria-selected=true]{color:#fff8ee!important}\nhtml.cake-high-contrast .site-footer{background:#1c0a10!important;color:#fff!important;text-shadow:none!important}";document.body.append(effects);
  const current=document.body.dataset.page||'home',ordering=current==='order';
  const navigation=document.createElement('nav');
  navigation.className='universal-nav'+(ordering?' build-site-nav':'');
  navigation.dataset.cakeNavigation='true';navigation.setAttribute('aria-label',ordering?'Cake request sections':'Site pages');
  navigation.style.gridTemplateColumns='repeat(5,minmax(0,1fr))';
  const iconLabel=(control,icon,label)=>{
    const symbol=document.createElement('span');symbol.className='page-icon';symbol.setAttribute('aria-hidden','true');symbol.textContent=icon;
    const text=document.createElement('span');text.className='page-label';text.textContent=label;
    control.className='page-button';control.append(symbol,text);
  };
  if(ordering){
    for(const [section,icon,label]of [['allergens','⚑','Allergens'],['cake','▰','Cake'],['time','◷','Deets'],['review','≡','Review']]){
      const button=document.createElement('button');button.type='button';button.dataset.orderSection=section;
      iconLabel(button,icon,label);button.addEventListener('click',()=>document.dispatchEvent(new CustomEvent('cake-order-section',{detail:{section}})));
      navigation.append(button);
    }
    const site=document.createElement('a');site.href='index.html';site.setAttribute('aria-label','Return to the cake site');iconLabel(site,'⌂','Site');navigation.append(site);
    const update=section=>{for(const button of navigation.querySelectorAll('[data-order-section]')){
      const active=button.dataset.orderSection===section;button.classList.toggle('is-current',active);
      if(active)button.setAttribute('aria-current','step');else button.removeAttribute('aria-current');
    }};
    document.addEventListener('cake-order-section-change',event=>update(event.detail?.section||document.body.dataset.orderSection||'allergens'));
    update(document.body.dataset.orderSection||'allergens');
    navigation.addEventListener('keydown',event=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
      const controls=[...navigation.querySelectorAll('button,a')],at=controls.indexOf(document.activeElement);if(at<0)return;
      event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?controls.length-1:(at+(event.key==='ArrowRight'?1:-1)+controls.length)%controls.length;controls[next].focus();
    });
  }else{
    for(const [id,href,icon,label]of [['home','index.html','✦','Home'],['flavors','flavors.html','⌁','Flavors'],['gallery','gallery.html','▧','Gallery'],['about','about.html','i','About'],['inquire','order.html','↗','Build a cake']]){
      const link=document.createElement('a');link.href=href;iconLabel(link,icon,label);
      if(id===current){link.classList.add('is-current');link.setAttribute('aria-current','page');}navigation.append(link);
    }
  }
  document.body.append(navigation);
  // A discreet cake button in the top-right corner opens the accessibility settings.
  const MOTION_KEY="cake-motion-preference-v1";
  const motionMode=()=>{if(window.CakeMotion)return window.CakeMotion.get();try{const saved=localStorage.getItem(MOTION_KEY);if(["system","on","off"].includes(saved))return saved;}catch{}return "system";};
  const moving=()=>{if(window.CakeMotion)return window.CakeMotion.effective();const mode=motionMode();return mode==="on"||(mode==="system"&&!matchMedia("(prefers-reduced-motion: reduce)").matches);};
  document.documentElement.classList.toggle("cake-motion-enabled",moving());
  if(!window.CakeMotion)matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change",()=>document.documentElement.classList.toggle("cake-motion-enabled",moving()));
  const setMotion=value=>{if(window.CakeMotion){window.CakeMotion.set(value);return;}try{localStorage.setItem(MOTION_KEY,value);}catch{}document.documentElement.dataset.cakeMotion=value;document.documentElement.classList.toggle("cake-motion-enabled",moving());};
  const settingsButton=document.createElement("button");settingsButton.type="button";settingsButton.className="cake-settings-button";settingsButton.setAttribute("aria-label","Accessibility settings");settingsButton.setAttribute("aria-haspopup","dialog");
  settingsButton.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h16v8H4z"/><path d="M4 15.5c1.3 1 2.7 1 4 0s2.7-1 4 0 2.7 1 4 0 2.7-1 4 0"/><path d="M12 12V8.5"/><path d="M12 4.2c.9 1 1 2 0 2.8-1-.8-.9-1.8 0-2.8z"/></svg>';
  const panel=document.createElement("dialog");panel.className="cake-settings-panel";panel.setAttribute("aria-labelledby","cake-settings-title");
  panel.innerHTML='<form method="dialog"><h2 id="cake-settings-title">Accessibility</h2><label for="cake-settings-motion">Motion</label><select id="cake-settings-motion"><option value="system">Match my device</option><option value="on">On</option><option value="off">Off</option></select><p class="cake-settings-help">Turns the sliding and fading animations on or off. “Match my device” follows your system’s reduce-motion setting.</p>'+
    '<label for="cake-settings-size">Text size</label><select id="cake-settings-size" data-pref="size"><option value="normal">Normal</option><option value="large">Large</option></select><p class="cake-settings-help">Makes text, labels and buttons larger across the site.</p>'+
    '<label class="cake-settings-check"><input type="checkbox" data-pref="bg">Plain backgrounds</label><p class="cake-settings-help">Swaps photo textures behind the pages and cake for flat colours.</p>'+
    '<label class="cake-settings-check"><input type="checkbox" data-pref="font">Simpler fonts</label><p class="cake-settings-help">Replaces script and decorative headings with the plain site font.</p>'+
    '<label class="cake-settings-check"><input type="checkbox" data-pref="contrast">Higher contrast</label><p class="cake-settings-help">Darker text, solid label backgrounds and clearer borders.</p>'+
    '<div class="cake-settings-demo"><h3>Demo</h3><button type="button" class="cake-settings-reset">Reset demo</button><p class="cake-settings-help">Clears this browser’s sample requests and cake draft.</p></div>'+
    '<button class="cake-settings-close" value="close">Done</button></form>';
  const motionSelect=panel.querySelector("select");motionSelect.addEventListener("change",()=>setMotion(motionSelect.value));
  const prefControls=PREFS.map(([id,key,cls,on])=>{const control=panel.querySelector(`[data-pref=${id}]`);control.addEventListener("change",()=>{const value=control.type==="checkbox"?(control.checked?on:"0"):control.value;try{localStorage.setItem(key,value);}catch{}document.documentElement.classList.toggle(cls,value===on);});return [control,key,on];});
  const demo=panel.querySelector(".cake-settings-demo");demo.querySelector("button").addEventListener("click",()=>window.CakeLabs?.resetDemo?.());
  settingsButton.addEventListener("click",()=>{motionSelect.value=motionMode();for(const [control,key,on]of prefControls){const on_=stored(key)===on;if(control.type==="checkbox")control.checked=on_;else control.value=on_?on:"normal";}demo.hidden=typeof window.CakeLabs?.resetDemo!=="function";if(panel.showModal)panel.showModal();else panel.setAttribute("open","");});
  panel.addEventListener("click",event=>{if(event.target===panel)panel.close();});
  const settingsStyle=document.createElement("style");settingsStyle.textContent=".cake-settings-button{position:fixed;top:max(.5rem,env(safe-area-inset-top));right:max(.5rem,env(safe-area-inset-right));z-index:60;display:grid;place-items:center;width:36px;height:36px;min-height:0;padding:0;border:1px solid #74283e33;border-radius:50%;background:#fff8eecc;color:#74283e;box-shadow:0 2px 8px #3a1d2522;cursor:pointer;opacity:.78;transition:opacity .2s}\n.cake-settings-button:hover,.cake-settings-button:focus-visible{opacity:1}\n.cake-settings-panel{width:min(92vw,22rem);max-height:calc(100dvh - 1.5rem);overflow-y:auto;overscroll-behavior:contain;padding:1.1rem 1.2rem;border:0;border-radius:14px;background:#fff8ee;color:#3a1d25;box-shadow:0 18px 50px #2a0f1766;font:15px/1.4 system-ui,sans-serif}\n.cake-settings-panel::backdrop{background:#2a0f1755}\n.cake-settings-panel form{display:grid;gap:.5rem}\n.cake-settings-panel h2{margin:0 0 .2rem;font:600 1.15rem/1.2 Georgia,serif;color:#4a0e1c}\n.cake-settings-panel label{font-weight:600}\n.cake-settings-panel select{min-height:44px;padding:.3rem .5rem;border:1px solid #8c696a;border-radius:8px;background:#fff;font:inherit}\n.cake-settings-panel .cake-settings-check{display:flex;align-items:center;gap:.6rem;min-height:36px}.cake-settings-check input{width:1.25rem;height:1.25rem;margin:0;accent-color:#74283e}.cake-settings-panel h3{margin:.3rem 0 0;padding-top:.6rem;border-top:1px solid #74283e33;font:600 1.05rem/1.2 Georgia,serif;color:#4a0e1c}\n.cake-settings-demo{display:grid;gap:.5rem}.cake-settings-demo[hidden]{display:none}\n.cake-settings-reset{justify-self:start;min-height:44px;padding:.4rem 1.2rem;border:1px solid #74283e;border-radius:999px;background:transparent;color:#74283e;font:600 .95rem system-ui,sans-serif;cursor:pointer}\n.cake-settings-help{margin:0;color:#5b4047;font-size:.85rem}\n.cake-settings-close{justify-self:end;min-height:44px;padding:.4rem 1.2rem;border:0;border-radius:999px;background:#74283e;color:#fff8ee;font:600 .95rem system-ui,sans-serif;cursor:pointer}";document.head.append(settingsStyle);
  document.body.append(settingsButton,panel);
  // Switching between the site and the cake builder folds the buttons behind the rightmost one,
  // then fans the new set out from it, so it is clear the buttons have changed.
  const fold=(open)=>{
    const controls=[...navigation.children],anchor=controls.at(-1),end=anchor.getBoundingClientRect();
    const runs=controls.slice(0,-1).map((control,index,list)=>{
      const box=control.getBoundingClientRect(),away={transform:`translateX(${end.left-box.left}px) scale(.82)`,opacity:0},home={transform:"none",opacity:1};
      const delay=(open?index:list.length-1-index)*45;
      return control.animate(open?[away,home]:[home,away],{duration:260,delay,easing:"cubic-bezier(.22,.7,.23,1)",fill:"both"}).finished;
    });
    runs.push(anchor.animate([{transform:"scale(1)"},{transform:"scale(.9)"},{transform:"scale(1)"}],{duration:open?320:260}).finished);
    return Promise.allSettled(runs);
  };
  const swap=navigation.lastElementChild;
  swap.addEventListener("click",event=>{
    if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!moving())return;
    event.preventDefault();try{sessionStorage.setItem("cake-nav-swap","1");}catch{}
    fold(false).then(()=>{location.href=swap.href;});
  });
  let arriving=false;try{arriving=sessionStorage.getItem("cake-nav-swap")==="1";sessionStorage.removeItem("cake-nav-swap");}catch{}
  if(arriving&&moving())requestAnimationFrame(()=>fold(true).then(()=>{for(const control of navigation.children)control.getAnimations().forEach(animation=>animation.cancel());}));
})();
