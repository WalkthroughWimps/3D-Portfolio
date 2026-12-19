(function () {
  "use strict";
  const catalog = [
    {id:"almond-toffee",brand:"TINY POKE",name:"Almond Toffee",category:"Toffee",size:"3.8 oz",price:7.99,pack:6,casePrice:42,wholesale:36,stock:96,img:"almond-toffee.webp",asin:"B0GM92GY39",description:"Crunchy caramel bites with almonds and butter. Each piece is individually wrapped."},
    {id:"mango-jelly",brand:"TOP FRUIT",name:"Mango Jelly Candy",category:"Fruit jelly",size:"11.3 oz",price:9.95,pack:6,casePrice:54,wholesale:45,stock:72,img:"mango-jelly.webp",asin:"B0GR4PQ6BB",description:"Soft, chewy mango candy made with fruit juice. Each piece is individually wrapped."},
    {id:"milk-caramel",brand:"TINY POKE",name:"Soft Milk Caramel Toffee",category:"Toffee",size:"4.23 oz",price:5.99,pack:6,casePrice:32,wholesale:27,stock:84,img:"milk-caramel.webp",asin:"B0H6352788",description:"Soft, creamy milk caramel toffee with individually wrapped pieces."},
    {id:"toffee-duo",brand:"TINY POKE",name:"Almond & Milk Caramel Toffee Duo",category:"Bundles",size:"Two bags",price:14.43,pack:6,casePrice:78,wholesale:66,stock:60,img:"toffee-duo.webp",asin:"B0H8RB56W1",description:"A variety pack with one 3.8 oz bag of almond toffee and one 7.05 oz bag of soft milk caramel toffee."},
  ];
  const main = document.querySelector("main");
  const storeKey = "shpiffy-candy-demo-v2";
  function read() {
    try { return JSON.parse(localStorage.getItem(storeKey)) || {}; }
    catch { return {}; }
  }
  const data = {cart:{}, wholesale:false, orders:[], applications:0, quotes:0, ...read()};
  function save() {
    try { localStorage.setItem(storeKey, JSON.stringify(data)); }
    catch { /* The storefront still works for this tab. */ }
  }
  const usd = new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"});
  const money = value => usd.format(value);
  const find = id => catalog.find(product => product.id === id);
  const image = (name,alt,extra="") => `<img src="assets/${name}" alt="${alt}" ${extra}>`;
  const heroProducts = ["almond-toffee", "toffee-duo", "milk-caramel"].map(find);
  const hero = (extra="") => `<div class="candy-hero">${heroProducts.map(p => `<figure>${image(p.img,`${p.brand} ${p.name}`,extra)}</figure>`).join("")}</div>`;
  const button = (href,label,style="") => `<a class="button ${style}" href="#${href}">${label}</a>`;
  const banner = (title,copy) => `<h1 class="page-title">${title}</h1><p class="lead">${copy}</p>`;
  const page = content => `<section class="wrap section">${content}</section>`;
  const keyFor = (id,mode,variant="") => `${id}:${mode}:${variant}`;
  const stockUnits = p => p.stock - data.orders.reduce((total,order) => total + order.lines.filter(line => line.id === p.id).reduce((sum,line) => sum + line.quantity * (line.mode === "retail" ? 1 : p.pack),0),0);
  function available(p,mode,except="") {
    const units = Object.entries(data.cart).filter(([key,line]) => key !== except && line.id === p.id).reduce((sum,[,line]) => sum + line.quantity * (line.mode === "retail" ? 1 : p.pack),0);
    return Math.max(0,Math.floor((stockUnits(p)-units)/(mode === "retail" ? 1 : p.pack)));
  }
  const isWholesaleCart = () => Object.values(data.cart).some(line => line.mode === "wholesale");
  const unitPrice = line => {
    const p = find(line.id);
    if (line.mode === "wholesale") return p.wholesale - (line.quantity >= 5 ? 3 : 0);
    return line.mode === "case" ? p.casePrice : p.price;
  };
  const subtotal = () => Object.values(data.cart).reduce((sum,line) => sum + line.quantity * unitPrice(line),0);
  function announce(message) {
    const status = document.getElementById("status");
    clearTimeout(announce.timer);
    status.textContent = message;
    announce.timer = setTimeout(() => { status.textContent = ""; },5000);
  }
  function addLines(lines) {
    const original = data.cart;
    data.cart = {...original};
    for (const line of lines) {
      const key = keyFor(line.id,line.mode,line.variant);
      const quantity = (data.cart[key]?.quantity || 0) + line.quantity;
      const minimum = line.mode === "wholesale" ? 2 : 1;
      const mixed = Object.values(data.cart).some(item => (item.mode === "wholesale") !== (line.mode === "wholesale"));
      if (mixed || !Number.isInteger(quantity) || quantity < minimum || quantity > available(find(line.id),line.mode,key)) {
        data.cart = original;
        announce(mixed ? "Finish or empty your current cart before switching between retail and wholesale." : `Check the minimum and available quantity for ${find(line.id).name}.`);
        return false;
      }
      data.cart[key] = {...line,quantity};
    }
    save();
    return true;
  }
  function productCards(products,mode="retail") {
    if (!products.length) return `<p>No products match. Try another search or category.</p>`;
    return `<div class="product-grid">${products.map(p=>`<article class="product-card">
      <a href="#product/${p.id}${mode === "case" ? "/case" : ""}">${image(p.img,p.name,'loading="lazy"')}<p class="product-brand">${p.brand}</p><div class="card-line"><h3>${p.name}</h3><strong>${money(mode === "case" ? p.casePrice : p.price)}</strong></div></a>
      <p class="meta">${mode === "case" ? `Case of ${p.pack} / ${p.size} each` : `${p.size} / ${p.category}`}</p>
    </article>`).join("")}</div>`;
  }
  function home() {
    return `<section class="hero">
      <div class="hero-copy"><p class="eyebrow">The candy shop</p><h1>Something<br>sweet in store.</h1><p>Crunchy toffee, soft caramel, and chewy mango jelly. Shop by the bag or stock up by the case.</p>
      <div class="actions">${button("shop","Shop candy","light")}${button("bulk","Explore bulk orders","outline")}</div></div>
      ${hero('fetchpriority="high"')}
    </section>
    <section class="section wrap"><div class="section-head"><h2>Shop the collection</h2><a href="#shop">View all products</a></div>${productCards(catalog)}</section>
    <section class="band"><div class="wrap"><div><p class="eyebrow">Ordering for a team or business?</p><h2>Buy by the case.</h2><p>Shop case packs, request a custom quote, or explore wholesale access.</p></div>${button("bulk","See bulk options","light")}</div></section>`;
  }
  function shop(cases=false) {
    return page(banner(cases ? "Shop case packs" : "Shop candy",cases ? "Demo cases contain six retail packs." : "Browse toffee, caramel, and fruit jelly by the bag or bundle.")
      + `<form class="filters" data-form="filters"><label>Search products<input type="search" id="search" name="search" placeholder="Try toffee or mango"></label><label>Category<select name="category"><option value="">All products</option>${[...new Set(catalog.map(p=>p.category))].map(category=>`<option>${category}</option>`).join("")}</select></label></form><div id="results">${productCards(catalog,cases ? "case" : "retail")}</div>`);
  }
  function product(p,mode) {
    if (!p) return page(banner("Product unavailable","Choose another product from the shop.")+button("shop","Back to shop"));
    const remaining = available(p,mode);
    const cases = mode === "case";
    return page(`<p class="breadcrumbs"><a href="#${cases ? "cases" : "shop"}">${cases ? "Case packs" : "Shop"}</a> / ${p.name}</p>
      <div class="split">${image(p.img,p.name,'class="product-photo"')}<div><p class="eyebrow">${p.brand}</p><h1 class="page-title">${p.name}</h1>
      <p class="price">${money(cases ? p.casePrice : p.price)} <span class="meta">/ ${cases ? "case" : "unit"}</span></p>
      <p>${p.description}</p><p><a class="text-link" href="https://www.amazon.com/dp/${p.asin}">See Amazon listing</a></p><p class="meta">${cases ? `Case of ${p.pack} / ` : ""}${p.size} · ${remaining ? `${remaining} ${cases ? "cases" : "units"} available` : "Sold out for this order size"}</p>
      <form class="order-form" data-form="product" data-product="${p.id}" data-mode="${mode}">
      <label class="quantity">${cases ? "Cases" : "Quantity"}<input type="number" name="quantity" value="1" min="1" max="${Math.max(1,remaining)}" required ${remaining ? "" : "disabled"}></label>
      <button class="button" ${remaining ? "" : "disabled"}>Add to cart</button></form>
      <p><a class="text-link" href="#${cases ? "bulk" : "product/"+p.id+"/case"}">${cases ? "Explore bulk and wholesale ordering" : "Need more? Shop by the case"}</a></p>
      <details><summary>Shipping and returns</summary><p>See <a href="#help">shipping and returns</a> for the sample order policy.</p></details></div></div>`);
  }
  function bulk() {
    return page(banner("Bulk orders","From a single case to recurring wholesale orders, choose the option that fits.")
      + `<div class="bulk-options">
      <article class="panel"><h2>Buy a case</h2><p>Try ordering a case of six retail packs through the regular checkout.</p><div class="actions">${button("cases","Shop case packs")}</div></article>
      <article class="panel"><h2>Wholesale</h2><p>Approved businesses can see wholesale prices, add multiple items and reorder.</p><div class="actions">${button(data.wholesale ? "wholesale" : "account",data.wholesale ? "Shop wholesale" : "Sign in")}${button("apply","Request access","outline")}</div></article>
      <article class="panel"><h2>Get a quote</h2><p>Tell us what you need for a custom quantity, event or freight order.</p><div class="actions">${button("quote","Request a quote")}</div></article>
      </div><h2>Ordering questions</h2>
      <details><summary>How many units are in a case?</summary><p>Each demo case contains six retail packs. Wholesale orders have a two-case minimum per product.</p></details>
      <details><summary>What about freight?</summary><p>Orders over ten cases can be routed to a quote so shipping can be confirmed.</p></details>`);
  }
  function requestForm(type) {
    const quote = type === "quote";
    return page(banner(quote ? "Request a quote" : "Request wholesale access",quote ? "Tell us what you’d like to order and where it needs to go." : "Tell us a little about your business.")
      + `<p class="meta">Demo form. Use sample details. Form contents stay on this page and are cleared on submission.</p>
      <form class="order-form panel" data-form="${type}">
      <label>Contact name<input name="contact" required autocomplete="off"></label>
      <label>Work email<input name="email" type="email" required autocomplete="off"></label>
      <label>Company<input name="company" required autocomplete="off"></label>
      ${quote ? `<label>Products and quantities<textarea name="items" required></textarea></label><label>Shipping destination<input name="destination" required autocomplete="off"></label>` : `<label>Estimated cases per month<select name="volume"><option>1–5</option><option>6–20</option><option>21+</option></select></label>`}
      <button class="button">Submit demo ${quote ? "request" : "application"}</button></form>`);
  }
  function history() {
    if (!data.orders.length) return `<p class="meta">No demo orders yet.</p>`;
    return data.orders.map(order=>`<article class="panel"><h3>Order ${order.id}</h3><p>${order.lines.reduce((sum,line)=>sum+line.quantity,0)} ${order.mode === "wholesale" ? "cases" : "items or cases"} · ${money(order.total)}${order.mode === "wholesale" ? " · Wholesale" : ""}</p>${order.mode === "wholesale" && data.wholesale ? `<button class="button outline" data-reorder="${order.id}">Reorder</button>` : ""}</article>`).join("");
  }
  function account() {
    return page(banner("Account",data.wholesale ? "You’re exploring as an approved wholesale buyer." : "View sample orders or try the wholesale buyer experience.")
      + `<div class="split"><div><h2>Order history</h2>${history()}</div><div class="panel"><h2>Wholesale access</h2>${data.wholesale ? `<p>Demo company: Demo Candy Shop.</p><div class="actions">${button("wholesale","Wholesale catalog")}<button class="button outline" data-sign-out>Exit wholesale demo</button></div>` : `<p>Use the demo account to see the approved buyer view.</p><div class="actions"><button class="button" data-sign-in>Enter wholesale demo</button>${button("apply","Request access","outline")}</div>`}</div></div>`);
  }
  function wholesale() {
    if (!data.wholesale) return page(banner("Wholesale catalog","Enter the approved buyer demo to browse this catalog.")+button("account","Go to account"));
    return page(banner("Wholesale catalog","Demo Candy Shop · Downtown location")
      + `<p>Two-case minimum per product. Save another ${money(3)} per case at five cases.</p>
      <form class="order-form" data-form="wholesale" style="max-width:none">
      <div class="table-shell"><table><thead><tr><th scope="col">Product</th><th scope="col">Pack</th><th scope="col">Per case</th><th scope="col">Available</th><th scope="col">Cases</th></tr></thead><tbody>
      ${catalog.map(p=>{const remaining=available(p,"wholesale");return `<tr><th scope="row">${p.name}</th><td>${p.pack} units</td><td>${money(p.wholesale)}</td><td>${remaining}</td><td><input aria-label="Cases of ${p.name}" type="number" name="${p.id}" value="0" min="0" max="${remaining}" ${remaining ? "" : "disabled"}></td></tr>`;}).join("")}
      </tbody></table></div><button class="button">Add selected cases</button></form><a class="text-link" href="#account">View orders and reorder</a>`);
  }
  function cart() {
    const entries = Object.entries(data.cart);
    return page(banner("Your cart",isWholesaleCart() ? "Wholesale order for Demo Candy Shop." : "Review items and quantities before checkout.")
      + (entries.length ? `<div class="cart-grid"><div><div class="cart-items">
      ${entries.map(([key,line])=>{const p=find(line.id);return `<div class="cart-row"><form data-form="update" data-key="${key}"><div><strong>${p.name}</strong><div class="meta">${line.mode === "retail" ? "Single unit" : `Case of ${p.pack}`}${line.variant ? ` / ${line.variant}` : ""}</div></div><label>Qty<input type="number" aria-label="Quantity for ${p.name}" name="quantity" value="${line.quantity}" min="${line.mode === "wholesale" ? 2 : 1}" max="${available(p,line.mode,key)}" required></label><span>${money(unitPrice(line)*line.quantity)}</span><button class="link-button">Update</button></form><button class="link-button" data-remove="${key}">Remove <span class="sr-only">${p.name}</span></button></div>`;}).join("")}
      </div></div><aside class="panel"><h2>Subtotal</h2><p class="price">${money(subtotal())}</p><p class="meta">Shipping shown at demo checkout.</p>${button("checkout","Continue to checkout")}</aside></div>` : `<p>Your cart is empty.</p>${button("shop","Continue shopping")}`));
  }
  function checkout() {
    const lines = Object.values(data.cart);
    if (!lines.length) return page(banner("Demo checkout","Add something to your cart first.")+button("shop","Browse products"));
    const freight = lines.reduce((sum,line)=>sum+(line.mode === "retail" ? 0 : line.quantity),0)>10;
    let form = `<p>For orders over ten cases, request a shipping quote.</p>${button("quote","Request a quote")}`;
    if (!freight) form = `<form class="order-form" data-form="checkout"><label>Delivery method<select name="shipping"><option value="8">Standard shipping · $8.00</option><option value="0">Local pickup · $0.00</option></select></label>
      ${isWholesaleCart() ? `<label>PO number (optional)<input name="po" autocomplete="off"></label><label>Order handling<select name="handling"><option value="order">Place order</option><option value="review">Submit for staff review</option></select></label>` : ""}
      <p class="price">Demo total <span id="checkout-total">${money(subtotal()+8)}</span></p><button class="button">Place demo order</button></form>`;
    return page(banner("Demo checkout","Review the sample order. No payment information is collected.") + form);
  }
  function confirmation(params) {
    if (params[0] === "quote") return page(banner("Quote request complete","The demo recorded a quote request on this device.")+button("bulk","Back to bulk orders"));
    if (params[0] === "apply") return page(banner("Application received","In a live store, staff would review the request before granting access. Try the approved buyer demo to see the next step.")+button("account","Explore buyer account"));
    const order = data.orders.find(item=>item.id===params[0]);
    if (!order) return page(banner("Order confirmation","Place a demo order to see its confirmation.")+button("shop","Go to shop"));
    return page(banner(order.review ? "Order submitted for review" : "Thanks for your order",`Demo order ${order.id} · ${money(order.total)}`)+button("account","View order history"));
  }
  function preview() {
    return `<section class="preview"><div class="section wrap">${banner("Shopify merchant preview","An illustrative workspace for reviewing how Shpiffy’s storefront and blended ordering would be set up.")}
      <div class="preview-layout"><nav class="preview-tabs" aria-label="Preview sections">
      <button data-panel="storefront" aria-pressed="true">Online store</button><button data-panel="catalog" aria-pressed="false">Catalogs &amp; pricing</button><button data-panel="customers" aria-pressed="false">Customers &amp; orders</button></nav>
      <div class="panel" id="preview-content">${previewPanel("storefront")}</div></div></div></section>`;
  }
  function previewPanel(panel) {
    if (panel === "catalog") return `<h2>Catalogs &amp; pricing</h2><p>Retail units, public case packs and wholesale case prices share inventory. The prototype uses a two-case wholesale minimum.</p><div class="table-shell"><table><thead><tr><th>Product</th><th>Retail</th><th>Public case</th><th>Wholesale case</th><th>Units left</th></tr></thead><tbody>${catalog.map(p=>`<tr><th scope="row">${p.name}</th><td>${money(p.price)}</td><td>${money(p.casePrice)}</td><td>${money(p.wholesale)}</td><td>${stockUnits(p)}</td></tr>`).join("")}</tbody></table></div>`;
    if (panel === "customers") return `<h2>Customers &amp; orders</h2><p>${data.applications} demo access requests · ${data.quotes} demo quote requests · ${data.orders.length} demo orders</p><p>In Shopify, staff would review access requests, assign an approved buyer to a company location, and manage orders from both buying paths.</p>${button("account","Open demo account")}`;
    return `<div class="section-head"><h2>Online store</h2><div class="actions"><button class="button" data-viewport="desktop" aria-pressed="true">Desktop</button><button class="button outline" data-viewport="mobile" aria-pressed="false">Mobile</button></div></div>
      <div class="preview-frame"><div class="mini-nav"><strong>shpiffy.</strong><span>Shop &nbsp; Bulk orders &nbsp; Cart</span></div><div class="mini-hero"><div><h3>Something sweet in store.</h3><p>Candy by the bag, bundle or case.</p></div>${hero()}</div></div>
      <p style="margin:1rem 0 0">${button("home","Open storefront","outline")}</p>`;
  }
  const views = {
    home, shop:()=>shop(), cases:()=>shop(true), bulk,
    product:params=>product(find(params[0]),params[1]==="case" ? "case" : "retail"),
    account, wholesale, apply:()=>requestForm("apply"), quote:()=>requestForm("quote"),
    cart, checkout, complete:confirmation, preview,
    help:()=>page(banner("Shipping and returns","Sample policies for the storefront walkthrough.")+`<div class="panel"><h3>Shipping</h3><p>The demo offers standard shipping and local pickup. For freight or more than ten cases, <a href="#quote">request a quote</a>.</p><h3>Returns</h3><p>In the live store, contact details and the approved return policy would appear here.</p></div>`),
  };
  let current = "home";
  function render(focus = false) {
    const hash = location.hash.slice(1);
    if (hash === "main-content") return;
    const [route,...params] = hash.split("/");
    const view = Object.hasOwn(views,route) ? views[route] : home;
    current = Object.hasOwn(views,route) ? route : "home";
    main.innerHTML = view(params);
    document.getElementById("count").textContent = Object.values(data.cart).reduce((sum,line)=>sum+line.quantity,0);
    document.querySelectorAll("[data-nav]").forEach(link=>{
      if (link.dataset.nav === current) link.setAttribute("aria-current","page");
      else link.removeAttribute("aria-current");
    });
    const title = main.querySelector("h1");
    document.title = current === "home" ? "Shpiffy | The Candy Shop" : `${title.textContent} | Shpiffy`;
    if (focus) {
      window.scrollTo(0,0);
      main.focus({preventScroll:true});
    }
  }
  window.addEventListener("hashchange",()=>render(true));
  const item = (id,mode,quantity,variant="") => ({id,mode,quantity,variant});
  document.addEventListener("submit",event=>{
    const form = event.target;
    const kind = form.dataset.form;
    if (!kind) return;
    event.preventDefault();
    const values = new FormData(form);
    if (kind === "product" && addLines([item(form.dataset.product,form.dataset.mode,Number(values.get("quantity")),values.get("variant")||"")])) {
      render();
      main.querySelector("[data-form=product] button")?.focus();
      announce("Added to your cart.");
    }
    if (kind === "wholesale") {
      const lines = catalog.map(p=>item(p.id,"wholesale",Number(values.get(p.id)))).filter(line=>line.quantity>0);
      if (!lines.length) return announce("Enter at least two cases of a product.");
      if (addLines(lines)) { render(); announce("Wholesale cases added to your cart."); }
    }
    if (kind === "update") {
      const key = form.dataset.key;
      const line = data.cart[key];
      const quantity = Number(values.get("quantity"));
      if (quantity > available(find(line.id),line.mode,key) || quantity < (line.mode === "wholesale" ? 2 : 1) || !Number.isInteger(quantity)) return announce("Check the quantity and try again.");
      line.quantity = quantity;
      save();
      render();
      announce("Cart updated.");
    }
    if (kind === "apply" || kind === "quote") {
      if (kind === "apply") data.applications++;
      else data.quotes++;
      form.reset();
      save();
      location.hash = `complete/${kind}`;
    }
    if (kind === "checkout") {
      const shipping = Number(values.get("shipping"));
      const order = {id:`SHP-${1001+data.orders.length}`,mode:isWholesaleCart() ? "wholesale" : "retail",lines:Object.values(data.cart),total:subtotal()+shipping,review:values.get("handling")==="review"};
      data.orders.unshift(order);
      data.cart = {};
      save();
      location.hash = `complete/${order.id}`;
    }
  });
  function updateControl(event) {
    const control = event.target;
    if (control.closest("[data-form=filters]")) {
      const values = new FormData(control.form);
      const query = values.get("search").trim().toLowerCase();
      const category = values.get("category");
      const results = catalog.filter(p=>(!category || p.category===category) && `${p.name} ${p.brand} ${p.category}`.toLowerCase().includes(query));
      document.querySelector("#results").innerHTML = productCards(results,current === "cases" ? "case" : "retail");
    }
    if (control.name === "shipping" && control.closest("[data-form=checkout]")) document.querySelector("#checkout-total").textContent = money(subtotal()+Number(control.value));
  }
  document.addEventListener("input",event=>{ if (event.target.matches("input[type=search]")) updateControl(event); });
  document.addEventListener("change",event=>{ if (event.target.matches("select")) updateControl(event); });
  document.addEventListener("click",event=>{
    const control = event.target.closest("button, a[data-search-link], a.skip");
    if (!control) return;
    if (control.matches("a.skip")) { event.preventDefault(); main.focus(); return; }
    if (control.matches("[data-search-link]")) {
      if (current === "shop") { event.preventDefault(); document.getElementById("search").focus(); }
      else window.addEventListener("hashchange",()=>document.getElementById("search")?.focus(),{once:true});
    }
    if (control.hasAttribute("data-sign-in")) { data.wholesale = true; save(); location.hash="wholesale"; }
    if (control.hasAttribute("data-sign-out")) {
      if (isWholesaleCart()) { announce("Finish or empty your wholesale cart before exiting the demo."); return; }
      data.wholesale=false; save(); render(); announce("You’ve exited the wholesale demo.");
    }
    if (control.dataset.remove) {
      delete data.cart[control.dataset.remove];
      save(); render(); announce("Item removed.");
    }
    if (control.dataset.reorder && data.wholesale) {
      const order=data.orders.find(order=>order.id===control.dataset.reorder && order.mode==="wholesale");
      if (order && addLines(order.lines)) { location.hash="cart"; announce("Past items added at current prices."); }
    }
    if (control.dataset.panel) {
      document.querySelectorAll("[data-panel]").forEach(tab=>tab.setAttribute("aria-pressed",String(tab===control)));
      document.querySelector("#preview-content").innerHTML=previewPanel(control.dataset.panel);
    }
    if (control.dataset.viewport) {
      document.querySelector(".preview-frame").classList.toggle("mobile",control.dataset.viewport==="mobile");
      document.querySelectorAll("[data-viewport]").forEach(tab=>{
        tab.setAttribute("aria-pressed",String(tab===control));
        tab.classList.toggle("outline",tab!==control);
      });
    }
  });
  render();
})();
