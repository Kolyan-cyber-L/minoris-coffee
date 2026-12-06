(function () {
  const CART_STORAGE_KEY = "minoris_cart_v1";

  const state = {
    data: structuredClone(window.MINORIS_DEFAULT_DATA),
    cmsMeta: {
      source: "local",
      sheetId: "",
      statusMessage: "Работают встроенные данные Minoris Coffee",
    },
    activeCategory: "Все",
    searchQuery: "",
    selectedSizes: {},
    selectedBranchIndex: 0,
    flavourIndex: 0,
    glaceIndex: 0,
    cart: loadCart(),
    dgMap: null,
    dgMarkers: [],
  };

  function loadCart() {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  }

  function saveCart() {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(state.cart));
    } catch (_) {
      // игнорируем ошибки хранилища
    }
  }

  function formatKzt(num) {
    return `${Number(num).toLocaleString("ru-RU")} ₸`;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function buildWhatsAppUrl(customMessage) {
    const num = (state.data.settings.whatsappNumber || "77783337711").replace(/[^\d]/g, "");
    const msg = customMessage || state.data.settings.whatsappDefaultMessage;
    return `https://wa.me/${num}?text=${encodeURIComponent(msg)}`;
  }

  function showToast(text) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = text;
    el.classList.add("is-visible");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("is-visible"), 2600);
  }

  /**
   * Вычисляет, открыт ли филиал прямо сейчас по времени Актобе (UTC+5).
   * Корректно учитывает ночную работу (например, 07:00 – 03:00).
   */
  function getBranchOpenStatus(branch) {
    const offsetHours = (window.MINORIS_CONFIG && window.MINORIS_CONFIG.TIMEZONE_OFFSET_HOURS) || 5;
    const now = new Date();
    const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
    const aktobe = new Date(utcMs + offsetHours * 3600000);
    const hour = aktobe.getHours() + aktobe.getMinutes() / 60;

    const open = Number(branch.openHour ?? 7);
    const close = Number(branch.closeHour ?? 3);

    let isOpen = false;
    if (close > open) {
      isOpen = hour >= open && hour < close;
    } else {
      // Переход через полночь (07:00 -> 03:00)
      isOpen = hour >= open || hour < close;
    }

    const pad = (h) => `${String(h).padStart(2, "0")}:00`;
    return {
      isOpen,
      label: isOpen ? `Открыто до ${pad(close)}` : `Откроется в ${pad(open)}`,
    };
  }

  function renderSettings() {
    const s = state.data.settings;
    const setText = (id, val) => {
      const el = document.getElementById(id);
      if (el && val) el.textContent = val;
    };

    setText("promo-banner-text", s.promoBanner);
    setText("brand-name", s.brandName);
    setText("brand-slogan", `${s.slogan} · ${s.city}`);
    setText("hero-rating-val", s.ratingScore);
    setText("hero-rating-count", s.ratingCount);
    setText("brand-manifesto", `«${s.manifesto}»`);
    setText("year-now", String(new Date().getFullYear()));

    const waHref = buildWhatsAppUrl();
    ["hero-wa-btn", "menu-wa-direct", "cta-wa-btn", "footer-wa", "floating-wa-btn"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.href = waHref;
    });

    const igBtn = document.getElementById("ig-profile-btn");
    if (igBtn && s.instagramUrl) igBtn.href = s.instagramUrl;

    const phoneHref = `tel:${s.phoneRaw || "+77783337711"}`;
    const ctaPhone = document.getElementById("cta-phone-btn");
    if (ctaPhone) {
      ctaPhone.href = phoneHref;
      ctaPhone.textContent = `📞 ${s.phoneDisplay}`;
    }
    const footerPhone = document.getElementById("footer-phone");
    if (footerPhone) {
      footerPhone.href = phoneHref;
      footerPhone.textContent = s.phoneDisplay;
    }

    // Статус главного филиала в шапке
    const mainBranch = state.data.branches[0];
    if (mainBranch) {
      const status = getBranchOpenStatus(mainBranch);
      const pill = document.getElementById("live-status-pill");
      const text = document.getElementById("live-status-text");
      if (pill && text) {
        pill.classList.toggle("status-pill--closed", !status.isOpen);
        text.textContent = status.label;
      }
    }
  }

  function renderCategories() {
    const tabsEl = document.getElementById("category-tabs");
    if (!tabsEl) return;
    const cats = ["Все", ...new Set(state.data.menu.map((item) => item.category))];
    if (!cats.includes(state.activeCategory)) state.activeCategory = "Все";

    tabsEl.innerHTML = cats
      .map(
        (cat) => `
      <button
        type="button"
        class="cat-tab ${cat === state.activeCategory ? "is-active" : ""}"
        data-category="${escapeHtml(cat)}"
        role="tab"
        aria-selected="${cat === state.activeCategory}"
      >
        ${escapeHtml(cat)}
      </button>`
      )
      .join("");

    tabsEl.querySelectorAll(".cat-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeCategory = btn.dataset.category;
        renderCategories();
        renderMenu();
      });
    });
  }

  function renderMenu() {
    const grid = document.getElementById("menu-grid");
    if (!grid) return;

    const q = state.searchQuery.trim().toLowerCase();
    const filtered = state.data.menu.filter((item) => {
      const matchCat = state.activeCategory === "Все" || item.category === state.activeCategory;
      const matchSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        (item.description || "").toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });

    if (filtered.length === 0) {
      grid.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 48px 16px; color: var(--text-muted);">
          По запросу «${escapeHtml(state.searchQuery)}» ничего не найдено. Попробуйте выбрать другую категорию.
        </div>`;
      return;
    }

    grid.innerHTML = filtered
      .map((item) => {
        const sizes = Object.keys(item.prices);
        const currentSize =
          state.selectedSizes[item.id] && item.prices[state.selectedSizes[item.id]]
            ? state.selectedSizes[item.id]
            : sizes[0];
        state.selectedSizes[item.id] = currentSize;
        const currentPrice = item.prices[currentSize];

        return `
        <article class="menu-card" data-item-id="${escapeHtml(item.id)}">
          <div class="menu-card__media">
            <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" loading="lazy" />
            ${item.badge ? `<span class="menu-card__badge">${escapeHtml(item.badge)}</span>` : ""}
            ${item.allowSyrup ? `<span class="menu-card__syrup">+ сироп в подарок</span>` : ""}
          </div>
          <div class="menu-card__body">
            <div class="menu-card__cat">${escapeHtml(item.category)}</div>
            <h3 class="menu-card__title">${escapeHtml(item.name)}</h3>
            <p class="menu-card__desc">${escapeHtml(item.description)}</p>
            <div class="size-pills">
              ${sizes
                .map(
                  (sz) => `
                <button
                  type="button"
                  class="size-pill ${sz === currentSize ? "is-active" : ""}"
                  data-size="${escapeHtml(sz)}"
                >
                  ${escapeHtml(sz)}
                </button>`
                )
                .join("")}
            </div>
            <div class="menu-card__footer">
              <div class="menu-card__price">${formatKzt(currentPrice)}</div>
              <button type="button" class="add-btn" data-add-id="${escapeHtml(item.id)}">
                <span>+ В заказ</span>
              </button>
            </div>
          </div>
        </article>`;
      })
      .join("");

    grid.querySelectorAll(".menu-card").forEach((card) => {
      const itemId = card.dataset.itemId;
      const item = state.data.menu.find((m) => m.id === itemId);
      if (!item) return;

      card.querySelectorAll(".size-pill").forEach((pill) => {
        pill.addEventListener("click", () => {
          state.selectedSizes[itemId] = pill.dataset.size;
          card.querySelectorAll(".size-pill").forEach((p) => p.classList.remove("is-active"));
          pill.classList.add("is-active");
          const priceEl = card.querySelector(".menu-card__price");
          if (priceEl) priceEl.textContent = formatKzt(item.prices[pill.dataset.size]);
        });
      });

      const addBtn = card.querySelector(".add-btn");
      if (addBtn) {
        addBtn.addEventListener("click", () => {
          const chosenSize = state.selectedSizes[itemId] || Object.keys(item.prices)[0];
          addToCart(item, chosenSize);
        });
      }
    });
  }

  function addToCart(item, size) {
    const price = item.prices[size];
    const defaultSyrup = item.allowSyrup ? state.data.settings.freeSyrups[0] || "Ваниль (в подарок)" : "";
    const key = `${item.id}__${size}__${defaultSyrup}`;
    const existing = state.cart.find((c) => c.key === key);
    if (existing) {
      existing.qty += 1;
    } else {
      state.cart.push({
        key,
        id: item.id,
        name: item.name,
        size,
        price,
        qty: 1,
        allowSyrup: Boolean(item.allowSyrup),
        syrup: defaultSyrup,
      });
    }
    saveCart();
    renderCart();
    showToast(`Добавлено: ${item.name} (${size})`);
  }

  function renderCart() {
    const countEl = document.getElementById("cart-count");
    const container = document.getElementById("cart-items-container");
    const totalEl = document.getElementById("cart-total-sum");
    const orderForm = document.getElementById("order-form");
    const branchSelect = document.getElementById("order-branch");

    const totalQty = state.cart.reduce((sum, i) => sum + i.qty, 0);
    const totalPrice = state.cart.reduce((sum, i) => sum + i.price * i.qty, 0);

    if (countEl) countEl.textContent = String(totalQty);
    if (totalEl) totalEl.textContent = formatKzt(totalPrice);

    if (branchSelect && branchSelect.options.length === 0) {
      const options = [
        ...state.data.branches.map((b) => `${b.name} (${b.address})`),
        "Доставка по Актобе (адрес укажу в WhatsApp)",
      ];
      branchSelect.innerHTML = options.map((opt) => `<option value="${escapeHtml(opt)}">${escapeHtml(opt)}</option>`).join("");
    }

    if (!container) return;

    if (state.cart.length === 0) {
      if (orderForm) orderForm.style.display = "none";
      container.innerHTML = `
        <div class="cart-empty">
          <div style="font-size: 2.2rem; margin-bottom: 10px;">☕</div>
          <p style="font-weight: 700; color: var(--navy); margin: 0 0 6px;">Корзина пока пуста</p>
          <p style="font-size: 0.88rem; margin: 0;">Выберите любимый кофе в меню или напишите бариста напрямую в WhatsApp.</p>
        </div>`;
      return;
    }

    if (orderForm) orderForm.style.display = "flex";
    const syrups = state.data.settings.freeSyrups || ["Без сиропа"];

    container.innerHTML = state.cart
      .map(
        (item, idx) => `
      <div class="cart-item" data-cart-idx="${idx}">
        <div class="cart-item__row">
          <div>
            <div class="cart-item__name">${escapeHtml(item.name)}</div>
            <div class="cart-item__meta">${escapeHtml(item.size)} · ${formatKzt(item.price)}</div>
          </div>
          <div class="qty-control">
            <button type="button" class="qty-btn" data-action="dec" aria-label="Уменьшить">−</button>
            <span style="min-width: 18px; text-align: center; font-weight: 800; font-size: 0.88rem;">${item.qty}</span>
            <button type="button" class="qty-btn" data-action="inc" aria-label="Увеличить">+</button>
          </div>
        </div>
        ${
          item.allowSyrup
            ? `
          <select class="syrup-select" data-syrup-idx="${idx}" aria-label="Выбрать бесплатный сироп">
            ${syrups
              .map(
                (s) =>
                  `<option value="${escapeHtml(s)}" ${s === item.syrup ? "selected" : ""}>Сироп: ${escapeHtml(s)}</option>`
              )
              .join("")}
          </select>`
            : ""
        }
      </div>`
      )
      .join("");

    container.querySelectorAll(".cart-item").forEach((row) => {
      const idx = Number(row.dataset.cartIdx);
      row.querySelector('[data-action="dec"]')?.addEventListener("click", () => {
        if (state.cart[idx].qty > 1) state.cart[idx].qty -= 1;
        else state.cart.splice(idx, 1);
        saveCart();
        renderCart();
      });
      row.querySelector('[data-action="inc"]')?.addEventListener("click", () => {
        state.cart[idx].qty += 1;
        saveCart();
        renderCart();
      });
      row.querySelector(".syrup-select")?.addEventListener("change", (e) => {
        state.cart[idx].syrup = e.target.value;
        saveCart();
      });
    });
  }

  function sendCartToWhatsApp() {
    if (state.cart.length === 0) {
      window.open(buildWhatsAppUrl(), "_blank", "noopener");
      return;
    }

    const branch = document.getElementById("order-branch")?.value || state.data.branches[0]?.name || "ГМ «Дина»";
    const readyTime = document.getElementById("order-time")?.value || "Как можно скорее";
    const guestName = (document.getElementById("order-name")?.value || "").trim();
    const comment = (document.getElementById("order-comment")?.value || "").trim();

    const total = state.cart.reduce((sum, i) => sum + i.price * i.qty, 0);
    const lines = [
      "Здравствуйте! Я с вашего сайта, хотел(а) бы сделать заказ в Minoris Coffee ☕",
      "",
      "📋 Состав заказа:",
    ];

    state.cart.forEach((item, i) => {
      lines.push(`${i + 1}. ${item.name} (${item.size}) × ${item.qty} — ${formatKzt(item.price * item.qty)}`);
      if (item.allowSyrup && item.syrup) {
        lines.push(`   └ Сироп: ${item.syrup}`);
      }
    });

    lines.push("", `💰 Итого: ${formatKzt(total)}`);
    lines.push(`📍 Точка: ${branch}`);
    lines.push(`⏱ Готовность: ${readyTime}`);
    if (guestName) lines.push(`👤 Имя: ${guestName}`);
    if (comment) lines.push(`💬 Комментарий: ${comment}`);

    window.open(buildWhatsAppUrl(lines.join("\n")), "_blank", "noopener");
  }

  function renderPromos() {
    const grid = document.getElementById("promos-grid");
    if (!grid) return;

    grid.innerHTML = state.data.promos
      .map((promo) => {
        let href = promo.ctaHref || "#menu";
        let isExternal = false;
        if (href.startsWith("whatsapp:")) {
          href = buildWhatsAppUrl(href.replace(/^whatsapp:/, ""));
          isExternal = true;
        } else if (href.startsWith("http")) {
          isExternal = true;
        }

        const stampVisual =
          promo.id === "sixth-free"
            ? `<div class="stamp-bar" aria-label="5 кофе + 6-й бесплатно">
                 <span class="stamp">1</span>
                 <span class="stamp">2</span>
                 <span class="stamp">3</span>
                 <span class="stamp">4</span>
                 <span class="stamp">5</span>
                 <span class="stamp stamp--gift">🎁</span>
               </div>`
            : "";

        return `
        <article class="promo-card promo-card--${escapeHtml(promo.accent || "navy")}">
          <div style="display: flex; flex-direction: column; gap: 12px;">
            <span class="promo-card__badge">${escapeHtml(promo.badge)}</span>
            <h3 class="promo-card__title">${escapeHtml(promo.title)}</h3>
            <p class="promo-card__desc">${escapeHtml(promo.description)}</p>
            ${stampVisual}
          </div>
          <div>
            <a
              class="btn btn--outline-light btn--sm"
              href="${escapeHtml(href)}"
              ${isExternal ? 'target="_blank" rel="noopener"' : ""}
            >
              ${escapeHtml(promo.ctaText)} →
            </a>
          </div>
        </article>`;
      })
      .join("");
  }

  function renderGallery() {
    const grid = document.getElementById("gallery-grid");
    if (!grid) return;

    grid.innerHTML = state.data.gallery
      .map(
        (photo, idx) => `
      <figure class="gallery-item" data-gallery-idx="${idx}" style="margin: 0;">
        <img src="${escapeHtml(photo.src)}" alt="${escapeHtml(photo.caption)}" loading="lazy" />
        <figcaption class="gallery-item__overlay">${escapeHtml(photo.tag)}</figcaption>
      </figure>`
      )
      .join("");

    grid.querySelectorAll(".gallery-item").forEach((el) => {
      el.addEventListener("click", () => {
        const photo = state.data.gallery[Number(el.dataset.galleryIdx)];
        if (!photo) return;
        const modal = document.getElementById("lightbox-modal");
        const img = document.getElementById("lightbox-img");
        const cap = document.getElementById("lightbox-caption");
        if (modal && img && cap) {
          img.src = photo.src;
          img.alt = photo.caption;
          cap.textContent = photo.caption;
          modal.classList.add("is-open");
        }
      });
    });
  }

  function renderReviews() {
    const grid = document.getElementById("reviews-grid");
    if (!grid) return;

    grid.innerHTML = state.data.reviews
      .map(
        (rev) => `
      <article class="review-card">
        <div class="review-card__head">
          <div>
            <div class="review-card__author">${escapeHtml(rev.author)}</div>
            <div class="review-card__date">${escapeHtml(rev.date)}</div>
          </div>
          <div class="review-card__stars" aria-label="Оценка ${rev.rating} из 5">★★★★★</div>
        </div>
        <p class="review-card__text">«${escapeHtml(rev.text)}»</p>
        <div class="review-card__source">✓ Подтверждённый отзыв · ${escapeHtml(rev.source)}</div>
      </article>`
      )
      .join("");
  }

  function renderBranches() {
    const listEl = document.getElementById("branches-list");
    if (!listEl) return;

    listEl.innerHTML = state.data.branches
      .map((b, idx) => {
        const openState = getBranchOpenStatus(b);
        const waBranchUrl = buildWhatsAppUrl(
          `Здравствуйте! Я с вашего сайта, хотел(а) бы сделать заказ в филиале ${b.name} (${b.address}) ☕`
        );
        return `
        <article class="branch-card ${idx === state.selectedBranchIndex ? "is-selected" : ""}" data-branch-idx="${idx}">
          <div class="branch-card__top">
            <div>
              <h3 class="branch-card__title">${escapeHtml(b.name)}</h3>
              <div style="font-size: 0.78rem; font-weight: 700; color: ${
                openState.isOpen ? "var(--gis-dark)" : "#b91c1c"
              }; margin-top: 3px;">
                ● ${escapeHtml(openState.label)}
              </div>
            </div>
            <span class="branch-card__rating">★ ${escapeHtml(b.rating)} · 2ГИС</span>
          </div>

          <p class="branch-card__addr">${escapeHtml(b.address)}</p>
          <p class="branch-card__landmark">${escapeHtml(b.landmark)}</p>
          <div class="branch-card__hours">🕒 ${escapeHtml(b.hoursText)}</div>

          <div class="branch-tags">
            ${(b.features || []).map((f) => `<span class="branch-tag">${escapeHtml(f)}</span>`).join("")}
          </div>

          <div class="branch-card__actions">
            <a class="btn btn--gis btn--sm" href="${escapeHtml(b.twoGisUrl)}" target="_blank" rel="noopener">
              Профиль в 2ГИС
            </a>
            <a
              class="btn btn--outline-dark btn--sm"
              href="${escapeHtml(b.twoGisRouteUrl || b.twoGisUrl)}"
              target="_blank"
              rel="noopener"
            >
              Маршрут 2ГИС
            </a>
            <a class="btn btn--wa btn--sm" href="${escapeHtml(waBranchUrl)}" target="_blank" rel="noopener">
              WhatsApp
            </a>
          </div>
        </article>`;
      })
      .join("");

    listEl.querySelectorAll(".branch-card").forEach((card) => {
      card.addEventListener("click", (e) => {
        if (e.target.closest("a")) return;
        selectBranch(Number(card.dataset.branchIdx));
      });
    });

    updateMapHeader();
  }

  function updateMapHeader() {
    const branch = state.data.branches[state.selectedBranchIndex] || state.data.branches[0];
    if (!branch) return;
    const title = document.getElementById("map-selected-title");
    const link = document.getElementById("map-open-2gis");
    if (title) title.textContent = `${branch.name} — ${branch.address}`;
    if (link) link.href = branch.twoGisUrl;
  }

  function selectBranch(idx) {
    state.selectedBranchIndex = idx;
    document.querySelectorAll(".branch-card").forEach((el, i) => {
      el.classList.toggle("is-selected", i === idx);
    });
    updateMapHeader();

    const branch = state.data.branches[idx];
    if (!branch) return;

    if (state.dgMap) {
      state.dgMap.setView([branch.lat, branch.lng], 16, { animate: true });
      if (state.dgMarkers[idx]) state.dgMarkers[idx].openPopup();
    } else {
      renderMapFallback(branch);
    }
  }

  function renderMapFallback(branch) {
    const mapEl = document.getElementById("map-2gis");
    if (!mapEl) return;
    const b = branch || state.data.branches[0];
    mapEl.innerHTML = `
      <div class="map-fallback">
        <img src="${escapeHtml(b.photo)}" alt="${escapeHtml(b.name)}" />
        <h3 style="margin: 0 0 6px; font-family: var(--font-serif); font-size: 1.4rem;">${escapeHtml(b.name)}</h3>
        <p style="margin: 0 0 4px; opacity: 0.9;">${escapeHtml(b.address)}</p>
        <p style="margin: 0 0 18px; font-size: 0.84rem; opacity: 0.72;">
          Координаты 2ГИС: ${b.lat}, ${b.lng} · ${escapeHtml(b.hoursText)}
        </p>
        <div style="display: flex; flex-wrap: wrap; gap: 10px; justify-content: center;">
          <a class="btn btn--gis btn--sm" href="${escapeHtml(b.twoGisUrl)}" target="_blank" rel="noopener">
            Открыть на карте 2ГИС
          </a>
          <a class="btn btn--outline-light btn--sm" href="${escapeHtml(b.twoGisRouteUrl || b.twoGisUrl)}" target="_blank" rel="noopener">
            Построить маршрут →
          </a>
        </div>
      </div>`;
  }

  /**
   * Инициализирует бесплатную интерактивную карту Актобе (Leaflet + Carto Voyager / OSM)
   * с фирменными маркерами обоих филиалов Minoris и прямыми ссылками в 2ГИС.
   * Не требует платных API-ключей и работает бесплатно навсегда.
   */
  function init2GisMap() {
    const mapEl = document.getElementById("map-2gis");
    if (!mapEl) return;

    const first = state.data.branches[0];
    if (!first) return;

    const script = document.createElement("script");
    script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    script.async = true;

    let loaded = false;
    const fallbackTimer = setTimeout(() => {
      if (!loaded) renderMapFallback(state.data.branches[state.selectedBranchIndex]);
    }, 5500);

    script.onload = () => {
      if (typeof window.L === "undefined") {
        renderMapFallback(first);
        return;
      }
      loaded = true;
      clearTimeout(fallbackTimer);
      mapEl.innerHTML = "";

      const map = window.L.map("map-2gis", {
        center: [first.lat, first.lng],
        zoom: 15,
        scrollWheelZoom: false,
      });

      window.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · Профиль в <a href="https://2gis.kz/aktobe/branches/70000001066380337" target="_blank" rel="noopener">2ГИС</a>',
        maxZoom: 19,
      }).addTo(map);

      const pinIcon = window.L.divIcon({
        className: "",
        html: '<div class="minoris-map-pin"><span>☕</span></div>',
        iconSize: [42, 42],
        iconAnchor: [21, 42],
        popupAnchor: [0, -38],
      });

      state.dgMap = map;
      state.dgMarkers = [];

      state.data.branches.forEach((b, idx) => {
        const popupHtml = `
          <div style="min-width: 210px;">
            <div style="font-weight: 800; color: #0d1b2a; font-size: 14px; margin-bottom: 3px;">
              Minoris — ${escapeHtml(b.shortName)}
            </div>
            <div style="font-size: 12.5px; color: #44403c; margin-bottom: 4px;">
              ${escapeHtml(b.address)}
            </div>
            <div style="font-size: 12px; font-weight: 700; color: #218535; margin-bottom: 8px;">
              🕒 ${escapeHtml(b.hoursText)}
            </div>
            <div style="display: flex; gap: 10px; flex-wrap: wrap;">
              <a href="${escapeHtml(b.twoGisUrl)}" target="_blank" rel="noopener" style="color: #218535; font-weight: 800; font-size: 12px;">
                Открыть в 2ГИС →
              </a>
              <a href="${escapeHtml(b.twoGisRouteUrl || b.twoGisUrl)}" target="_blank" rel="noopener" style="color: #0d1b2a; font-weight: 700; font-size: 12px;">
                Маршрут →
              </a>
            </div>
          </div>`;
        const marker = window.L.marker([b.lat, b.lng], { icon: pinIcon })
          .addTo(map)
          .bindPopup(popupHtml);
        marker.on("click", () => {
          state.selectedBranchIndex = idx;
          document.querySelectorAll(".branch-card").forEach((el, i) => {
            el.classList.toggle("is-selected", i === idx);
          });
          updateMapHeader();
        });
        state.dgMarkers.push(marker);
      });

      if (state.dgMarkers[0]) state.dgMarkers[0].openPopup();
    };

    script.onerror = () => {
      clearTimeout(fallbackTimer);
      renderMapFallback(first);
    };

    document.head.appendChild(script);
  }

  function updateCmsStatusUI() {
    const box = document.getElementById("cms-status-box");
    const input = document.getElementById("sheet-id-input");
    if (box) {
      const timeStr = state.cmsMeta.syncedAt
        ? ` (${state.cmsMeta.syncedAt.toLocaleTimeString("ru-RU")})`
        : "";
      box.innerHTML = `<strong>Статус:</strong> ${escapeHtml(state.cmsMeta.statusMessage)}${escapeHtml(timeStr)}`;
    }
    if (input && state.cmsMeta.sheetId) {
      input.value = state.cmsMeta.sheetId;
    }
  }

  // --- ИНТЕРАКТИВНАЯ ВИТРИНА 1: КОФЕ ВИД СВЕРХУ (стиль coffee flavours) ---
  const COFFEE_FLAVOURS = [
    {
      menuId: "cappuccino",
      title: "Капучино",
      desc: "Бархатная молочная микропенка с нежным латте-артом и насыщенный эспрессо из свежей обжарки.",
      image: "assets/images/menu/cappuccino-top.jpg",
      swatch: "#c79663",
      priceText: "от 1 090 ₸",
      syrup: true,
    },
    {
      menuId: "latte",
      title: "Латте",
      desc: "Мягкий, шелковистый сливочно-молочный кофе — идеально раскрывается с бесплатным ванильным или карамельным сиропом.",
      image: "assets/images/menu/latte-top.jpg",
      swatch: "#e2cfb8",
      priceText: "от 1 190 ₸",
      syrup: true,
    },
    {
      menuId: "raf",
      title: "Фирменный Раф",
      desc: "Воздушный сливочный кофе, взбитый паром со сливками и ванилью — хит отзывов наших гостей в 2ГИС.",
      image: "assets/images/menu/raf-top.jpg",
      swatch: "#ebd8b7",
      priceText: "от 1 290 ₸",
      syrup: true,
    },
    {
      menuId: "flat-white",
      title: "Флэт Уайт",
      desc: "Двойной шот насыщенного эспрессо и тонкий глянцевый слой шёлкового молока для ценителей яркого вкуса.",
      image: "assets/images/menu/flat-white-top.jpg",
      swatch: "#9e673e",
      priceText: "1 240 ₸",
      syrup: true,
    },
    {
      menuId: "espresso",
      title: "Эспрессо",
      desc: "Плотная тигровая крема, чистый концентрированный аромат и мгновенный заряд энергии с 7 утра до 3 ночи.",
      image: "assets/images/menu/espresso-top.jpg",
      swatch: "#3a2216",
      priceText: "от 570 ₸",
      syrup: false,
    },
  ];

  // --- ИНТЕРАКТИВНАЯ ВИТРИНА 2: BUBBLE TEA (стиль Glacé) ---
  const GLACE_ITEMS = [
    {
      menuId: "bubble-oreo",
      shortName: "Oreo Pop",
      bgWord: "Oreo Pop",
      titleHtml: "Oreo Pop<br/>&amp; Boba Cream",
      desc: "Сливочный шоколадный Bubble Tea с глянцевыми жемчужинами тапиоки, шапкой взбитых сливок и крошкой Oreo.",
      priceText: "2 100 ₸",
      image: "assets/images/menu/bubble-oreo.jpg",
      glow: "radial-gradient(circle, rgba(212, 168, 83, 0.28) 0%, transparent 70%)",
    },
    {
      menuId: "bubble-strawberry",
      shortName: "Strawberry",
      bgWord: "Strawberry",
      titleHtml: "Strawberry-kiss<br/>&amp; Berry Boba",
      desc: "Яркий слоистый клубничный Bubble Tea с сочными джус-боллами, свежим ягодным пюре и холодным молоком.",
      priceText: "1 750 ₸",
      image: "assets/images/menu/bubble-strawberry.jpg",
      glow: "radial-gradient(circle, rgba(236, 72, 121, 0.28) 0%, transparent 70%)",
    },
    {
      menuId: "bubble-vanilla",
      shortName: "Milky Vanilla",
      bgWord: "Brown Sugar",
      titleHtml: "Milky Vanilla<br/>&amp; Caramel Boba",
      desc: "Нежное ванильное молоко с карамельными тигровыми потёками и тёплой сладкой тапиокой на кристальном льду.",
      priceText: "1 750 ₸",
      image: "assets/images/menu/bubble-vanilla.jpg",
      glow: "radial-gradient(circle, rgba(217, 138, 62, 0.3) 0%, transparent 70%)",
    },
  ];

  function renderCoffeeFlavour(animate = false) {
    const item = COFFEE_FLAVOURS[state.flavourIndex] || COFFEE_FLAVOURS[0];
    const dotsEl = document.getElementById("flavour-dots");
    const imgEl = document.getElementById("flavour-img");
    const curEl = document.querySelector(".flavours-card__cur");
    const totEl = document.querySelector(".flavours-card__tot");
    const titleEl = document.getElementById("flavour-title");
    const descEl = document.getElementById("flavour-desc");
    const priceEl = document.getElementById("flavour-price");
    const syrupEl = document.getElementById("flavour-syrup");

    if (dotsEl) {
      dotsEl.innerHTML = COFFEE_FLAVOURS.map(
        (f, idx) => `
        <button
          type="button"
          class="flavour-dot ${idx === state.flavourIndex ? "is-active" : ""}"
          style="background: ${f.swatch};"
          data-flavour-idx="${idx}"
          aria-label="${escapeHtml(f.title)}"
          title="${escapeHtml(f.title)}"
        ></button>`
      ).join("");

      dotsEl.querySelectorAll(".flavour-dot").forEach((btn) => {
        btn.addEventListener("click", () => {
          const next = Number(btn.dataset.flavourIdx);
          if (next !== state.flavourIndex) {
            state.flavourIndex = next;
            renderCoffeeFlavour(true);
          }
        });
      });
    }

    const menuMatch = state.data.menu.find((m) => m.id === item.menuId);
    const liveMinPrice = menuMatch ? Math.min(...Object.values(menuMatch.prices)) : null;

    if (curEl) curEl.textContent = String(state.flavourIndex + 1).padStart(2, "0");
    if (totEl) totEl.textContent = String(COFFEE_FLAVOURS.length).padStart(2, "0");
    if (titleEl) titleEl.textContent = item.title;
    if (descEl) descEl.textContent = item.desc;
    if (priceEl) priceEl.textContent = liveMinPrice ? `от ${formatKzt(liveMinPrice)}` : item.priceText;
    if (syrupEl) syrupEl.style.display = item.syrup ? "inline-flex" : "none";

    if (imgEl) {
      if (animate) {
        imgEl.classList.add("is-switching");
        setTimeout(() => {
          imgEl.src = item.image;
          imgEl.alt = `${item.title} вид сверху`;
          imgEl.classList.remove("is-switching");
        }, 180);
      } else {
        imgEl.src = item.image;
        imgEl.alt = `${item.title} вид сверху`;
      }
    }
  }

  function renderGlaceShowcase(animate = false) {
    const item = GLACE_ITEMS[state.glaceIndex] || GLACE_ITEMS[0];
    const thumbsEl = document.getElementById("glace-thumbs");
    const imgEl = document.getElementById("glace-img");
    const titleEl = document.getElementById("glace-title");
    const descEl = document.getElementById("glace-desc");
    const priceEl = document.getElementById("glace-price");
    const bgWordEl = document.getElementById("glace-bg-word");
    const glowEl = document.getElementById("glace-glow");

    if (thumbsEl) {
      thumbsEl.innerHTML = GLACE_ITEMS.map(
        (g, idx) => `
        <button
          type="button"
          class="glace-thumb ${idx === state.glaceIndex ? "is-active" : ""}"
          data-glace-idx="${idx}"
          aria-selected="${idx === state.glaceIndex}"
        >
          <img src="${g.image}" alt="${escapeHtml(g.shortName)}" />
          <span>${escapeHtml(g.shortName)}</span>
        </button>`
      ).join("");

      thumbsEl.querySelectorAll(".glace-thumb").forEach((btn) => {
        btn.addEventListener("click", () => {
          const next = Number(btn.dataset.glaceIdx);
          if (next !== state.glaceIndex) {
            state.glaceIndex = next;
            renderGlaceShowcase(true);
          }
        });
      });
    }

    const menuMatch = state.data.menu.find((m) => m.id === item.menuId);
    const livePrice = menuMatch ? Object.values(menuMatch.prices)[0] : null;

    if (titleEl) titleEl.innerHTML = item.titleHtml;
    if (descEl) descEl.textContent = item.desc;
    if (priceEl) priceEl.textContent = livePrice ? formatKzt(livePrice) : item.priceText;
    if (bgWordEl) bgWordEl.textContent = item.bgWord;
    if (glowEl) glowEl.style.background = item.glow;

    if (imgEl) {
      if (animate) {
        imgEl.classList.add("is-switching");
        setTimeout(() => {
          imgEl.src = item.image;
          imgEl.alt = item.shortName;
          imgEl.classList.remove("is-switching");
        }, 160);
      } else {
        imgEl.src = item.image;
        imgEl.alt = item.shortName;
      }
    }
  }

  function renderAll() {
    renderSettings();
    renderCoffeeFlavour(false);
    renderGlaceShowcase(false);
    renderCategories();
    renderMenu();
    renderPromos();
    renderGallery();
    renderBranches();
    renderReviews();
    renderCart();
    updateCmsStatusUI();
  }

  function bindUIEvents() {
    // Поиск по меню
    const searchInput = document.getElementById("menu-search-input");
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        state.searchQuery = e.target.value;
        renderMenu();
      });
    }

    // Мобильное меню
    const burger = document.getElementById("burger-btn");
    const nav = document.getElementById("main-nav");
    if (burger && nav) {
      burger.addEventListener("click", () => nav.classList.toggle("is-open"));
      nav.querySelectorAll("a").forEach((a) => {
        a.addEventListener("click", () => nav.classList.remove("is-open"));
      });
    }

    // Корзина
    const drawer = document.getElementById("cart-drawer");
    const backdrop = document.getElementById("cart-backdrop");
    const openCart = () => {
      document.getElementById("toast")?.classList.remove("is-visible");
      drawer?.classList.add("is-open");
      backdrop?.classList.add("is-open");
    };
    const closeCart = () => {
      drawer?.classList.remove("is-open");
      backdrop?.classList.remove("is-open");
    };
    document.getElementById("open-cart-btn")?.addEventListener("click", openCart);
    document.getElementById("close-cart-btn")?.addEventListener("click", closeCart);
    backdrop?.addEventListener("click", closeCart);
    document.getElementById("send-wa-order-btn")?.addEventListener("click", sendCartToWhatsApp);

    // Лайтбокс
    const lightbox = document.getElementById("lightbox-modal");
    const closeLightbox = () => lightbox?.classList.remove("is-open");
    document.getElementById("close-lightbox-btn")?.addEventListener("click", closeLightbox);
    lightbox?.addEventListener("click", (e) => {
      if (e.target === lightbox) closeLightbox();
    });

    // Модалка владельца (Google Таблица)
    const ownerModal = document.getElementById("owner-modal");
    const openOwner = () => {
      updateCmsStatusUI();
      ownerModal?.classList.add("is-open");
    };
    const closeOwner = () => ownerModal?.classList.remove("is-open");
    document.getElementById("open-owner-modal")?.addEventListener("click", openOwner);
    document.getElementById("close-owner-modal")?.addEventListener("click", closeOwner);
    ownerModal?.addEventListener("click", (e) => {
      if (e.target === ownerModal) closeOwner();
    });

    document.getElementById("save-sheet-btn")?.addEventListener("click", async () => {
      const val = document.getElementById("sheet-id-input")?.value || "";
      window.MinorisCMS.setCustomSheetId(val);
      showToast("Синхронизация с Google Таблицей...");
      await syncWithSheets(true);
    });

    document.getElementById("refresh-sheet-btn")?.addEventListener("click", async () => {
      showToast("Обновляем данные из таблицы...");
      await syncWithSheets(true);
    });

    document.getElementById("reset-sheet-btn")?.addEventListener("click", async () => {
      window.MinorisCMS.setCustomSheetId("");
      const input = document.getElementById("sheet-id-input");
      if (input) input.value = "";
      await syncWithSheets(true);
      showToast("Возвращены базовые данные Minoris");
    });

    // Кнопки интерактивных витрин (кофе вид сверху + Bubble Tea Glacé)
    document.getElementById("flavour-prev")?.addEventListener("click", () => {
      state.flavourIndex = (state.flavourIndex - 1 + COFFEE_FLAVOURS.length) % COFFEE_FLAVOURS.length;
      renderCoffeeFlavour(true);
    });
    document.getElementById("flavour-next")?.addEventListener("click", () => {
      state.flavourIndex = (state.flavourIndex + 1) % COFFEE_FLAVOURS.length;
      renderCoffeeFlavour(true);
    });
    document.getElementById("flavour-order-btn")?.addEventListener("click", () => {
      const f = COFFEE_FLAVOURS[state.flavourIndex];
      const menuItem = state.data.menu.find((m) => m.id === f.menuId);
      if (menuItem) {
        const defaultSize = Object.keys(menuItem.prices)[0];
        addToCart(menuItem, defaultSize);
      }
    });
    document.getElementById("glace-order-btn")?.addEventListener("click", () => {
      const g = GLACE_ITEMS[state.glaceIndex];
      const menuItem = state.data.menu.find((m) => m.id === g.menuId);
      if (menuItem) {
        const defaultSize = Object.keys(menuItem.prices)[0];
        addToCart(menuItem, defaultSize);
        openCart();
      }
    });

    // Открывать панель настройки сразу по ?admin=1
    const params = new URLSearchParams(window.location.search);
    if (params.get("admin") === "1") {
      openOwner();
    }

    // Закрытие по Escape
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeCart();
        closeLightbox();
        closeOwner();
      }
    });
  }

  async function syncWithSheets(forceRefresh = false) {
    try {
      const res = await window.MinorisCMS.loadSiteData({ forceRefresh });
      state.data = res.data;
      state.cmsMeta = res;
      renderAll();
      if (res.source === "sheets-live") {
        showToast("Меню обновлено из Google Таблицы");
      }
    } catch (_) {
      // остаёмся на локальных данных
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    renderAll();
    bindUIEvents();
    init2GisMap();
    syncWithSheets(false);
  });
})();
