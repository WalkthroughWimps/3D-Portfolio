(function () {
  const root=document.documentElement;
  const key="shpiffy-palette";
  const names={bright:"Blue, red and yellow",warm:"Plum and peach"};
  const preferred=root.dataset.themeDefault || "bright";
  let value;
  try { value=localStorage.getItem(key); } catch {}
  function apply(theme) {
    root.dataset.theme=Object.hasOwn(names,theme) ? theme : preferred;
    for (const control of document.querySelectorAll("[data-theme-switch]")) {
      const next=root.dataset.theme==="bright" ? "warm" : "bright";
      control.setAttribute("aria-label","Switch to "+names[next]);
      control.title="Switch to "+names[next];
    }
    window.dispatchEvent(new Event("shpiffy-theme-change"));
  }
  window.ShpiffyTheme={refresh:()=>apply(root.dataset.theme)};
  apply(value);
  document.addEventListener("DOMContentLoaded",window.ShpiffyTheme.refresh);
  document.addEventListener("click",event=>{
    if (!event.target.closest("[data-theme-switch]")) return;
    const next=root.dataset.theme==="bright" ? "warm" : "bright";
    try { localStorage.setItem(key,next); } catch {}
    apply(next);
  });
  addEventListener("storage",event=>{ if (event.key===key || event.key===null) apply(event.newValue); });
})();
