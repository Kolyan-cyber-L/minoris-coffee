/* Minoris Coffee · v2 — интерфейс сайта */
(function () {
  "use strict";

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const fmt = (n) => new Intl.NumberFormat("ru-RU").format(n).replace(/ /g, " ") + " ₸";
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
  };
  const FALLBACK_IMG = "data:image/svg+xml," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 360"><rect width="400" height="360" fill="#e7d9c6"/><text x="200" y="200" font-size="90" text-anchor="middle">☕</text></svg>'
  );
  /** Уменьшает картинку Unsplash под нужную ширину */
  const sized = (src, w) => (/images\.unsplash\.com/.test(src || "") ? src.replace(/([?&])w=\d+/, `$1w=${w}`) : src);
  const img = (src, w, alt = "", extra = "") =>
    `<img src="${esc(sized(src, w))}" alt="${esc(alt)}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'" ${extra}>`;

  const CART_KEY = "minoris_cart_v2";
  const state = {
    data: window.MINORIS_DEFAULT_DATA,
    category: "",
    query: "",
    sizes: {},
    cart: store.get(CART_KEY, []),
    pickup: "",
    time: "Как можно скорее",
    meta: null,
  };

  /* ---------- Время Актобе и статус ---------- */
  function aktobeHour() {
    const off = (window.MINORIS_CONFIG && window.MINORIS_CONFIG.TIMEZONE_OFFSET_HOURS) || 5;
    const now = new Date();
    const utc = now.getUTCHours() + now.getUTCMinutes() / 60;
    return (utc + off + 24) % 24;
  }
  function isOpen(b) {
    const h = aktobeHour();
    const o = Number(b.openHour), c = Number(b.closeHour);
    if (!Number.isFinite(o) || !Number.isFinite(c)) return null;
    if (o === c) return true;
    return o < c ? h >= o && h < c : h >= o || h < c;
  }
  const pad = (n) => String(n).padStart(2, "0") + ":00";
  function statusText(b) {
    const open = isOpen(b);
    if (open === null) return { open: null, text: b.hoursText };
    return open ? { open, text: `Открыто до ${pad(b.closeHour)}` } : { open, text: `Откроется в ${pad(b.openHour)}` };
  }

  /* ---------- WhatsApp ---------- */
  // Телефон → приложение WhatsApp; компьютер → сразу WhatsApp Web (без страницы «Открыть приложение»)
  const IS_MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const waLink = (text) => {
    const n = state.data.settings.whatsappNumber, t = encodeURIComponent(text);
    return IS_MOBILE ? `https://wa.me/${n}?text=${t}` : `https://web.whatsapp.com/send?phone=${n}&text=${t}`;
  };
  function bindWa() {
    $$("[data-wa]").forEach((a) => (a.href = waLink(state.data.settings.whatsappDefaultMessage)));
  }

  /* ---------- Рендер: шапка, тикер, контакты ---------- */
  function renderChrome() {
    const s = state.data.settings;
    const parts = String(s.promoBanner || "").split("·").map((x) => x.trim()).filter(Boolean);
    const row = parts.map((p) => `<span>${esc(p)}</span>`).join("");
    $("#tickerTrack").innerHTML = row + row + row + row;

    const main = state.data.branches[0];
    if (main) {
      const st = statusText(main);
      const pill = $("#headerStatus");
      pill.classList.toggle("is-open", st.open === true);
      pill.classList.toggle("is-closed", st.open === false);
      $("span", pill).textContent = st.text;
      pill.title = main.name;
    }
    $("#heroSlogan").textContent = s.slogan;
    $("#footerSlogan").textContent = s.slogan;
    $("#manifesto").textContent = `«${s.manifesto}»`;
    $("#ratingBig").textContent = s.ratingScore;
    $("#ratingCount").textContent = s.ratingCount;
    $("#heroRating b").textContent = s.ratingScore;
    $("#heroRating small").textContent = s.ratingCount;
    const tel = "tel:" + (s.phoneRaw || "+" + String(s.phoneDisplay).replace(/\D/g, ""));
    ["#ctaPhone", "#footerPhone"].forEach((id) => { $(id).href = tel; $(id).textContent = s.phoneDisplay; });
    ["#igLink", "#footerIg"].forEach((id) => ($(id).href = s.instagramUrl));
    if (s.threadsUrl) $("#footerThreads").href = s.threadsUrl;
    if (s.twoGisBranchesUrl) $("#allBranches2gis").href = s.twoGisBranchesUrl;
    $("#year").textContent = new Date().getFullYear();
    bindWa();
  }

  /* ---------- Хиты ---------- */
  function renderHits() {
    const hits = state.data.menu.filter((m) => /хит|топ|выбор|популяр/i.test(m.badge || "")).slice(0, 10);
    const list = hits.length ? hits : state.data.menu.slice(0, 8);
    $("#hitsTrack").innerHTML = list.map((m) => {
      const [size, price] = Object.entries(m.prices)[0];
      return `<article class="hit" data-open="${esc(m.id)}">
        ${img(m.image, 600, m.name)}
        <div class="hit__body">
          <div class="hit__cat">${esc(m.category)}${m.allowSyrup ? " · 🎁 сироп" : ""}</div>
          <h3 class="hit__name">${esc(m.name)}</h3>
          <div class="hit__row"><span class="hit__price">от ${fmt(Math.min(...Object.values(m.prices)))}</span>
          <button class="hit__add" data-quick="${esc(m.id)}" data-size="${esc(size)}" aria-label="Добавить ${esc(m.name)}">+</button></div>
        </div></article>`;
    }).join("");
  }

  /* ---------- Меню ---------- */
  function categories() {
    const map = new Map();
    state.data.menu.forEach((m) => map.set(m.category, (map.get(m.category) || 0) + 1));
    return [["Все", state.data.menu.length], ...map.entries()];
  }
  function renderChips() {
    if (!state.category || (state.category !== "Все" && !state.data.menu.some((m) => m.category === state.category)))
      state.category = (state.data.menu[0] && state.data.menu[0].category) || "Все";
    $("#menuChips").innerHTML = categories().map(([c, n]) =>
      `<button class="chip ${c === state.category ? "is-active" : ""}" data-cat="${esc(c)}" role="tab" aria-selected="${c === state.category}">${esc(c)}<small>${n}</small></button>`
    ).join("");
  }
  function currentSize(m) {
    const keys = Object.keys(m.prices);
    return keys.includes(state.sizes[m.id]) ? state.sizes[m.id] : keys[Math.min(1, keys.length - 1)] || keys[0];
  }
  function cardHTML(m) {
    const size = currentSize(m);
    const sizes = Object.keys(m.prices);
    const inCart = state.cart.filter((l) => l.id === m.id).reduce((a, l) => a + l.qty, 0);
    return `<article class="card" data-id="${esc(m.id)}">
      <div class="card__img">${img(m.image, 600, m.name)}
        ${m.badge ? `<span class="badge">${esc(m.badge)}</span>` : ""}
        ${m.allowSyrup ? `<span class="badge badge--gift" title="Сироп в подарок">🎁</span>` : ""}
      </div>
      <div class="card__body">
        <h3 class="card__name">${esc(m.name)}</h3>
        <p class="card__desc">${esc(m.description)}</p>
        <div class="sizes">${sizes.map((s) => `<button class="size ${s === size ? "is-active" : ""}" data-size="${esc(s)}">${esc(s)}</button>`).join("")}</div>
        <div class="card__foot">
          <span class="price">${fmt(m.prices[size])}</span>
          <button class="add ${inCart ? "added" : ""}" data-add>${inCart ? `✓ В заказе · ${inCart}` : "+ В заказ"}</button>
        </div>
      </div></article>`;
  }
  function renderMenu() {
    const q = state.query.trim().toLowerCase();
    const list = state.data.menu.filter((m) =>
      (state.category === "Все" || m.category === state.category) &&
      (!q || `${m.name} ${m.description} ${m.category}`.toLowerCase().includes(q))
    );
    $("#menuGrid").innerHTML = list.map(cardHTML).join("");
    $("#menuEmpty").hidden = list.length > 0;
  }
  function refreshCard(id) {
    const m = state.data.menu.find((x) => x.id === id);
    const el = $(`.card[data-id="${CSS.escape(id)}"]`);
    if (m && el) { el.outerHTML = cardHTML(m); const n = $(`.card[data-id="${CSS.escape(id)}"]`); if (n) n.style.animation = "none"; }
  }

  /* ---------- Акции, галерея, отзывы ---------- */
  function promoHref(h) {
    if (/^whatsapp:/i.test(h)) return { href: waLink(h.replace(/^whatsapp:/i, "")), ext: true };
    return { href: h, ext: /^https?:/i.test(h) };
  }
  function renderPromos() {
    $("#promosGrid").innerHTML = state.data.promos.filter((p) => p.active !== false).map((p) => {
      const l = promoHref(p.ctaHref || "#menu");
      const accent = ["gold", "navy", "espresso"].includes(p.accent) ? p.accent : "navy";
      const btn = accent === "gold" ? "btn--dark" : "btn--light";
      return `<article class="promo promo--${accent} reveal">
        <span class="promo__badge">${esc(p.badge)}</span>
        <h3>${esc(p.title)}</h3><p>${esc(p.description)}</p>
        <a class="btn ${btn}" href="${esc(l.href)}" ${l.ext ? 'target="_blank" rel="noopener"' : ""}>${esc(p.ctaText)} →</a>
      </article>`;
    }).join("");
  }
  function renderGallery() {
    $("#gallery").innerHTML = (state.data.gallery || []).slice(0, 6).map((g, i) =>
      `<figure class="ph reveal" style="margin:0">${img(g.src, i === 0 ? 700 : 500, g.caption)}<span>${esc(g.tag)}</span></figure>`
    ).join("");
  }
  function renderReviews() {
    $("#reviewsTrack").innerHTML = (state.data.reviews || []).map((r) => `
      <article class="review">
        <div class="review__head"><div class="avatar">${esc(r.author.trim()[0] || "★")}</div>
          <div><b>${esc(r.author)}</b><small>${esc(r.date)}</small></div></div>
        <span class="stars">${"★".repeat(r.rating || 5)}</span>
        <p>${esc(r.text)}</p>
        <span class="review__src">● Отзыв из ${esc(r.source || "2ГИС")}</span>
      </article>`).join("");
  }

  /* ---------- Филиалы и карта ---------- */
  function renderBranches() {
    const bs = state.data.branches;
    $("#branchesList").innerHTML = bs.map((b) => {
      const st = statusText(b);
      return `<article class="branch reveal">
        <div class="branch__img">${img(b.photo, 500, b.name)}</div>
        <div class="branch__body">
          <div class="branch__top"><h3>${esc(b.name)}</h3>
            <span class="open-tag ${st.open === true ? "is-open" : st.open === false ? "is-closed" : ""}">${esc(st.text)}</span></div>
          <p class="branch__addr">${esc(b.address)}</p>
          <p class="branch__meta">${esc(b.hoursText)} · ★ ${esc(b.rating)}${b.avgCheck ? " · средний чек " + esc(b.avgCheck) : ""}</p>
          <div class="feats">${(b.features || []).map((f) => `<span>${esc(f)}</span>`).join("")}</div>
          <div class="branch__btns">
            <a class="btn btn--dark" href="${esc(b.twoGisRouteUrl || b.twoGisUrl)}" target="_blank" rel="noopener">Маршрут 2ГИС</a>
            <a class="btn btn--outline" href="${esc(b.twoGisUrl)}" target="_blank" rel="noopener">Профиль</a>
            <a class="btn btn--outline" href="${esc(b.twoGisReviewsUrl)}" target="_blank" rel="noopener">Отзывы</a>
          </div>
        </div></article>`;
    }).join("");
    $("#footerBranches").innerHTML = "<h4>Адреса</h4>" + bs.map((b) =>
      `<div class="footer__br"><b>${esc(b.shortName || b.name)}</b>${esc(b.address)}<br>${esc(b.hoursText)}</div>`).join("");
  }

  let map, mapLayer;
  function renderMap() {
    if (!window.L) return;
    const bs = state.data.branches.filter((b) => b.lat && b.lng);
    if (!map) {
      map = L.map("map", { scrollWheelZoom: false, zoomControl: true, attributionControl: true });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
      mapLayer = L.layerGroup().addTo(map);
    }
    mapLayer.clearLayers();
    const icon = L.divIcon({ className: "", html: '<div class="pin"><b>M</b></div>', iconSize: [44, 44], iconAnchor: [22, 44], popupAnchor: [0, -40] });
    bs.forEach((b) => {
      L.marker([b.lat, b.lng], { icon }).addTo(mapLayer).bindPopup(
        `<div class="pop"><b>${esc(b.name)}</b>${esc(b.address)}<br>${esc(b.hoursText)}<br><a href="${esc(b.twoGisRouteUrl || b.twoGisUrl)}" target="_blank" rel="noopener">Маршрут в 2ГИС →</a></div>`
      );
    });
    if (bs.length) map.fitBounds(L.latLngBounds(bs.map((b) => [b.lat, b.lng])).pad(0.35));
  }
  function lazyMap() {
    const el = $("#map");
    const go = () => (window.L ? renderMap() : setTimeout(go, 200));
    if (!("IntersectionObserver" in window)) return go();
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: "400px" });
    io.observe(el);
  }

  /* ---------- Корзина ---------- */
  const saveCart = () => store.set(CART_KEY, state.cart);
  const cartQty = () => state.cart.reduce((a, l) => a + l.qty, 0);
  const cartTotal = () => state.cart.reduce((a, l) => a + l.price * l.qty, 0);
  const syrups = () => state.data.settings.freeSyrups || [];

  function addToCart(id, size) {
    const m = state.data.menu.find((x) => x.id === id);
    if (!m) return;
    size = size || currentSize(m);
    const ex = state.cart.find((l) => l.id === id && l.size === size);
    if (ex) ex.qty += 1;
    else state.cart.push({ key: id + "|" + size + "|" + Date.now(), id, name: m.name, size, price: m.prices[size], image: m.image, allowSyrup: !!m.allowSyrup, syrup: "", qty: 1 });
    saveCart();
    renderCart();
    refreshCard(id);
    const b = $("#cartOpenBtn"); b.classList.remove("bump"); void b.offsetWidth; b.classList.add("bump");
    toast(`${m.name} · ${size} — в заказе`);
  }
  function renderCart() {
    // синхронизируем цены с актуальным меню
    state.cart = state.cart.filter((l) => {
      const m = state.data.menu.find((x) => x.id === l.id || x.name === l.name);
      if (!m || !m.prices[l.size]) return false;
      l.id = m.id; l.price = m.prices[l.size]; l.image = m.image; l.allowSyrup = !!m.allowSyrup;
      return true;
    });
    const q = cartQty(), total = cartTotal();
    const cnt = $("#cartCount"); cnt.textContent = q; cnt.classList.toggle("has", q > 0);
    $("#cartBar").hidden = q === 0;
    document.body.classList.toggle("has-cart", q > 0);
    $("#cartBarCount").textContent = q;
    $("#cartBarTotal").textContent = fmt(total);
    $("#cartTotal").textContent = fmt(total);
    $("#cartEmpty").hidden = q > 0;
    $("#orderForm").hidden = q === 0;
    $("#drawerFoot").hidden = q === 0;
    $("#cartItems").innerHTML = state.cart.map((l) => `
      <div class="line" data-key="${esc(l.key)}">
        ${img(l.image, 160, l.name)}
        <div>
          <div class="line__top"><div><div class="line__name">${esc(l.name)}</div><div class="line__size">${esc(l.size)}</div></div>
            <button class="line__rm" data-rm aria-label="Удалить">✕</button></div>
          ${l.allowSyrup ? `<select data-syrup aria-label="Сироп в подарок">
              <option value="">🎁 Сироп в подарок: без сиропа</option>
              ${syrups().map((s) => `<option ${s === l.syrup ? "selected" : ""}>${esc(s)}</option>`).join("")}
            </select>` : ""}
          <div class="line__row">
            <div class="qty"><button data-dec aria-label="Меньше">−</button><span>${l.qty}</span><button data-inc aria-label="Больше">+</button></div>
            <span class="line__price">${fmt(l.price * l.qty)}</span>
          </div>
        </div>
      </div>`).join("");
  }
  function renderPickup() {
    const opts = state.data.branches.map((b) => ({ v: "pickup:" + b.id, t: b.shortName || b.name, s: "самовывоз" }));
    opts.push({ v: "delivery", t: "Доставка", s: "по Актобе" });
    if (!opts.some((o) => o.v === state.pickup)) state.pickup = opts[0].v;
    $("#pickupSeg").innerHTML = opts.map((o) =>
      `<button type="button" class="seg__btn ${o.v === state.pickup ? "is-active" : ""}" data-pickup="${esc(o.v)}">${esc(o.t)}<small>${esc(o.s)}</small></button>`).join("");
    $("#addressField").hidden = state.pickup !== "delivery";
  }
  function openCart() {
    renderPickup();
    $("#drawer").classList.add("is-open");
    $("#drawer").setAttribute("aria-hidden", "false");
    $("#overlay").hidden = false;
    document.body.style.overflow = "hidden";
  }
  function closeCart() {
    $("#drawer").classList.remove("is-open");
    $("#drawer").setAttribute("aria-hidden", "true");
    $("#overlay").hidden = true;
    document.body.style.overflow = "";
  }
  function buildOrder() {
    const lines = state.cart.map((l, i) =>
      `${i + 1}. ${l.name} ${l.size} × ${l.qty} — ${fmt(l.price * l.qty)}${l.syrup ? ` (сироп: ${l.syrup} 🎁)` : ""}`);
    let how;
    if (state.pickup === "delivery") {
      how = `Доставка: ${$("#address").value.trim() || "адрес уточню"} (стоимость доставки подскажите, пожалуйста)`;
    } else {
      const b = state.data.branches.find((x) => "pickup:" + x.id === state.pickup) || state.data.branches[0];
      how = `Самовывоз: ${b.name}, ${b.address}`;
    }
    const time = state.time === "custom" ? ($("#customTime").value ? "к " + $("#customTime").value : "время уточню") : state.time;
    const name = $("#custName").value.trim();
    const comment = $("#comment").value.trim();
    return [
      "Здравствуйте! Заказ с сайта Minoris Coffee ☕",
      "",
      ...lines,
      "",
      `Итого: ${fmt(cartTotal())}`,
      how,
      `Время: ${time}`,
      name ? `Имя: ${name}` : null,
      comment ? `Комментарий: ${comment}` : null,
    ].filter((x) => x !== null).join("\n");
  }
  function sendOrder() {
    if (!state.cart.length) return;
    if (state.pickup === "delivery" && !$("#address").value.trim()) {
      $("#address").focus(); toast("Укажите адрес доставки"); return;
    }
    store.set("minoris_customer_v1", { name: $("#custName").value.trim(), address: $("#address").value.trim() });
    window.open(waLink(buildOrder()), "_blank", "noopener");
  }

  /* ---------- Тост ---------- */
  let tt;
  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(tt); tt = setTimeout(() => t.classList.remove("show"), 1800);
  }

  /* ---------- Админ-панель ---------- */
  function openAdmin() {
    const id = window.MinorisCMS.getActiveSheetId();
    $("#adminSheetLink").href = id ? `https://docs.google.com/spreadsheets/d/${id}/edit` : "https://sheets.google.com";
    const m = state.meta;
    const st = $("#adminStatus");
    st.className = "admin-status " + (m && /sheets/.test(m.source) ? "ok" : m ? "err" : "");
    st.textContent = m ? m.statusMessage + (m.syncedAt ? ` · ${m.syncedAt.toLocaleTimeString("ru-RU")}` : "") : "Проверяю подключение…";
    $("#adminModal").hidden = false;
  }

  /* ---------- События ---------- */
  function bindEvents() {
    $("#menuChips").addEventListener("click", (e) => {
      const c = e.target.closest("[data-cat]"); if (!c) return;
      state.category = c.dataset.cat; renderChips(); renderMenu();
      c.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
    });
    let st;
    $("#menuSearch").addEventListener("input", (e) => {
      clearTimeout(st);
      st = setTimeout(() => {
        state.query = e.target.value;
        if (state.query) { state.category = "Все"; renderChips(); }
        renderMenu();
      }, 120);
    });
    $("#menuGrid").addEventListener("click", (e) => {
      const card = e.target.closest(".card"); if (!card) return;
      const id = card.dataset.id;
      const sz = e.target.closest("[data-size]");
      if (sz) { state.sizes[id] = sz.dataset.size; refreshCard(id); return; }
      if (e.target.closest("[data-add]")) addToCart(id);
    });
    $("#hitsTrack").addEventListener("click", (e) => {
      const q = e.target.closest("[data-quick]");
      if (q) { e.stopPropagation(); addToCart(q.dataset.quick, q.dataset.size); return; }
      const h = e.target.closest("[data-open]");
      if (h) {
        const m = state.data.menu.find((x) => x.id === h.dataset.open);
        if (!m) return;
        state.category = m.category; state.query = ""; $("#menuSearch").value = "";
        renderChips(); renderMenu();
        $("#menu").scrollIntoView({ behavior: "smooth" });
        setTimeout(() => {
          const c = $(`.card[data-id="${CSS.escape(m.id)}"]`);
          if (c) { c.scrollIntoView({ behavior: "smooth", block: "center" }); c.animate([{ boxShadow: "0 0 0 4px #e2b77d" }, { boxShadow: "0 0 0 0 transparent" }], 1600); }
        }, 500);
      }
    });
    $$("[data-scroll]").forEach((b) => b.addEventListener("click", () => {
      const t = document.getElementById(b.dataset.scroll);
      t.scrollBy({ left: Number(b.dataset.dir) * t.clientWidth * 0.8, behavior: "smooth" });
    }));

    $("#cartOpenBtn").addEventListener("click", openCart);
    $("#cartBar").addEventListener("click", openCart);
    $("#cartCloseBtn").addEventListener("click", closeCart);
    $("#overlay").addEventListener("click", closeCart);
    $("#cartToMenu").addEventListener("click", () => { closeCart(); $("#menu").scrollIntoView({ behavior: "smooth" }); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeCart(); $("#adminModal").hidden = true; } });

    $("#cartItems").addEventListener("click", (e) => {
      const line = e.target.closest(".line"); if (!line) return;
      const l = state.cart.find((x) => x.key === line.dataset.key); if (!l) return;
      if (e.target.closest("[data-inc]")) l.qty++;
      else if (e.target.closest("[data-dec]")) l.qty--;
      else if (e.target.closest("[data-rm]")) l.qty = 0;
      else return;
      state.cart = state.cart.filter((x) => x.qty > 0);
      saveCart(); renderCart(); refreshCard(l.id);
    });
    $("#cartItems").addEventListener("change", (e) => {
      if (!e.target.matches("[data-syrup]")) return;
      const l = state.cart.find((x) => x.key === e.target.closest(".line").dataset.key);
      if (l) { l.syrup = e.target.value; saveCart(); }
    });
    $("#pickupSeg").addEventListener("click", (e) => {
      const b = e.target.closest("[data-pickup]"); if (!b) return;
      state.pickup = b.dataset.pickup; renderPickup();
    });
    $("#timeSeg").addEventListener("click", (e) => {
      const b = e.target.closest("[data-time]"); if (!b) return;
      state.time = b.dataset.time;
      $$("#timeSeg .seg__btn").forEach((x) => x.classList.toggle("is-active", x === b));
      $("#timeField").hidden = state.time !== "custom";
    });
    $("#sendOrder").addEventListener("click", sendOrder);

    $("#adminOpen").addEventListener("click", openAdmin);
    $("#adminClose").addEventListener("click", () => ($("#adminModal").hidden = true));
    $("#adminModal").addEventListener("click", (e) => { if (e.target.id === "adminModal") e.currentTarget.hidden = true; });
    $("#adminRefresh").addEventListener("click", async () => {
      $("#adminStatus").textContent = "Загружаю таблицу…";
      await load(true); openAdmin(); toast("Данные обновлены");
    });
    $("#adminSheetSave").addEventListener("click", async () => {
      window.MinorisCMS.setCustomSheetId($("#adminSheetInput").value);
      await load(true); openAdmin();
    });

    // тень у липких категорий
    const chips = $("#chipsWrap");
    window.addEventListener("scroll", () => {
      const top = chips.getBoundingClientRect().top;
      chips.classList.toggle("is-stuck", top <= parseInt(getComputedStyle(document.documentElement).getPropertyValue("--header-h")) + 1);
    }, { passive: true });
  }

  /* ---------- Появление при скролле ---------- */
  let revealIO;
  function reveal() {
    const els = $$(".reveal:not(.in)");
    if (!("IntersectionObserver" in window)) { els.forEach((e) => e.classList.add("in")); return; }
    revealIO = revealIO || new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add("in"); revealIO.unobserve(e.target); }
    }), { threshold: 0.12 });
    els.forEach((e) => revealIO.observe(e));
  }

  /* ---------- Загрузка ---------- */
  function renderAll() {
    renderChrome(); renderHits(); renderChips(); renderMenu(); renderPromos();
    renderGallery(); renderReviews(); renderBranches(); renderCart();
    if (map) renderMap();
    reveal();
  }
  async function load(force) {
    try {
      const res = await window.MinorisCMS.loadSiteData({ forceRefresh: !!force });
      state.meta = res;
      state.data = res.data;
      if (res.source !== "local") renderAll();
    } catch (err) {
      state.meta = { source: "fallback", statusMessage: "Ошибка загрузки таблицы: " + err.message };
    }
  }

  function init() {
    const saved = store.get("minoris_customer_v1", {});
    if (saved.name) $("#custName").value = saved.name;
    if (saved.address) $("#address").value = saved.address;
    renderAll();
    bindEvents();
    lazyMap();
    load(false);
    setInterval(renderChrome, 60000);
    if (new URLSearchParams(location.search).get("admin") === "1") setTimeout(openAdmin, 600);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
