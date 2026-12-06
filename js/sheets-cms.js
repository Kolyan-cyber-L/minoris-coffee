/**
 * CMS на Google Таблицах (публичный gviz endpoint, без сервера и без оплаты).
 * Владелец меняет меню, цены, акции, контакты и часы работы с телефона в приложении Google Таблицы.
 * Таблица должна быть открыта: «Все, у кого есть ссылка → Читатель».
 */
(function () {
  const CACHE_KEY = "minoris_sheets_cache_v2";
  const CUSTOM_SHEET_KEY = "minoris_custom_sheet_id_v1";

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
    del(k) { try { localStorage.removeItem(k); } catch (_) {} },
  };

  function extractSheetId(input) {
    if (!input) return "";
    const trimmed = String(input).trim();
    const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    return match ? match[1] : trimmed;
  }

  /** Ссылки Google Диска → прямые картинки. Старые локальные пути assets/... заменяются новыми фото. */
  function normalizeImageUrl(url, fallback) {
    if (!url || !String(url).trim()) return fallback;
    const clean = String(url).trim();
    if (/^(\.\/)?assets\//.test(clean)) return fallback || clean;
    const driveMatch =
      clean.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9-_]+)/) ||
      clean.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9-_]+)/) ||
      clean.match(/drive\.google\.com\/uc\?.*id=([a-zA-Z0-9-_]+)/);
    if (driveMatch) return `https://lh3.googleusercontent.com/d/${driveMatch[1]}`;
    return clean;
  }

  function isTruthy(val, defaultVal = true) {
    if (val === undefined || val === null || val === "") return defaultVal;
    const s = String(val).trim().toLowerCase();
    return !["нет", "no", "false", "0", "-", "выкл", "скрыть"].includes(s);
  }

  function parsePrice(val) {
    if (val === undefined || val === null || val === "") return null;
    const num = parseInt(String(val).replace(/[^\d]/g, ""), 10);
    return Number.isFinite(num) && num > 0 ? num : null;
  }

  async function fetchSheetRows(sheetId, sheetName) {
    const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
      sheetId
    )}/gviz/tq?tqx=out:json&headers=1&sheet=${encodeURIComponent(sheetName)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const resp = await fetch(url, { signal: controller.signal });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const text = await resp.text();
      const s = text.indexOf("{");
      const e = text.lastIndexOf("}");
      if (s === -1 || e === -1) throw new Error("Некорректный ответ Google Sheets");
      const json = JSON.parse(text.slice(s, e + 1));
      if (json.status === "error") throw new Error("Лист не найден или нет публичного доступа");
      const cols = (json.table.cols || []).map((c, i) => (c.label || `col_${i}`).trim().toLowerCase());
      return (json.table.rows || []).map((r) => {
        const obj = {};
        (r.c || []).forEach((cell, i) => {
          obj[cols[i] || `col_${i}`] = cell && cell.v !== null && cell.v !== undefined ? cell.v : "";
        });
        return obj;
      });
    } finally {
      clearTimeout(timer);
    }
  }

  function pick(row, keys) {
    for (const k of keys) {
      const v = row[k.toLowerCase()];
      if (v !== undefined && v !== "") return v;
    }
    return "";
  }

  function parseMenuRows(rows, fallbackMenu) {
    const byName = {};
    const norm = (t) => String(t).toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9]/g, "");
    fallbackMenu.forEach((m) => [m.name, ...(m.aliases || [])].forEach((n) => (byName[norm(n)] = m)));
    const defaultImg = fallbackMenu[0] ? fallbackMenu[0].image : "";
    const parsed = [];
    rows.forEach((row, index) => {
      const name = String(pick(row, ["название", "name", "позиция", "товар"])).trim();
      if (!name) return;
      if (!isTruthy(pick(row, ["активен", "active", "в наличии", "показывать"]), true)) return;
      const prices = {};
      const p250 = parsePrice(pick(row, ["цена 250", "250 мл", "price_250", "price250", "s"]));
      const p350 = parsePrice(pick(row, ["цена 350", "350 мл", "price_350", "price350", "m"]));
      const p450 = parsePrice(pick(row, ["цена 450", "450 мл", "price_450", "price450", "l"]));
      const pSingle = parsePrice(pick(row, ["цена", "price", "цена 1 шт", "price_unit"]));
      const unit = String(pick(row, ["объём", "объем", "unit", "размер"]) || "1 шт").trim();
      if (p250) prices["250 мл"] = p250;
      if (p350) prices["350 мл"] = p350;
      if (p450) prices["450 мл"] = p450;
      if (!p250 && !p350 && !p450 && pSingle) prices[unit] = pSingle;
      if (!Object.keys(prices).length) return;
      const fb = byName[norm(name)];
      parsed.push({
        id: `sheet_${index}_${name.toLowerCase().replace(/[^a-zа-яё0-9]/gi, "")}`,
        category: String(pick(row, ["категория", "category", "раздел"]) || "Меню").trim(),
        name,
        description: String(pick(row, ["описание", "description", "состав"]) || (fb ? fb.description : "")).trim(),
        prices,
        image: normalizeImageUrl(pick(row, ["фото", "image", "картинка", "photo"]), fb ? fb.image : defaultImg),
        badge: String(pick(row, ["бейдж", "badge", "метка", "тег"])).trim(),
        allowSyrup: isTruthy(pick(row, ["сироп", "allow_syrup", "сироп в подарок"]), fb ? fb.allowSyrup : false),
        active: true,
      });
    });
    return parsed.length ? parsed : fallbackMenu;
  }

  function parseSettingsRows(rows, fb) {
    const merged = { ...fb };
    const mapKey = {
      "название": "brandName", brandname: "brandName",
      "слоган": "slogan", slogan: "slogan",
      "перевод слогана": "sloganTranslation", slogantranslation: "sloganTranslation",
      "манифест": "manifesto", manifesto: "manifesto",
      "телефон": "phoneDisplay", phonedisplay: "phoneDisplay",
      whatsapp: "whatsappNumber", whatsappnumber: "whatsappNumber", "номер whatsapp": "whatsappNumber",
      "сообщение whatsapp": "whatsappDefaultMessage", whatsappdefaultmessage: "whatsappDefaultMessage",
      instagram: "instagramUrl", instagramurl: "instagramUrl",
      "баннер акции": "promoBanner", promobanner: "promoBanner",
      "рейтинг 2гис": "ratingScore", ratingscore: "ratingScore",
      "оценки 2гис": "ratingCount", ratingcount: "ratingCount",
      "сиропы": "freeSyrups", freesyrups: "freeSyrups",
    };
    rows.forEach((row) => {
      const k = String(pick(row, ["ключ", "key", "параметр"])).trim().toLowerCase();
      const v = String(pick(row, ["значение", "value"])).trim();
      const target = mapKey[k];
      if (!k || !v || !target) return;
      if (target === "freeSyrups") {
        merged.freeSyrups = v.split(",").map((s) => s.replace(/\(.*?\)/g, "").trim())
          .filter((s) => s && !/^без/i.test(s));
      } else if (target === "whatsappNumber") {
        merged.whatsappNumber = v.replace(/[^\d]/g, "");
      } else {
        merged[target] = v;
      }
    });
    // Телефон: принимаем любой формат (8 778…, +7 778…, 7778…), мусор вроде #ERROR! отбрасываем
    const fmtPhone = (raw) => {
      let d = String(raw || "").replace(/\D/g, "");
      if (d.length === 11 && d[0] === "8") d = "7" + d.slice(1);
      if (d.length === 10) d = "7" + d;
      if (d.length !== 11) return null;
      return { raw: "+" + d, display: `+${d[0]} ${d.slice(1, 4)} ${d.slice(4, 7)} ${d.slice(7, 9)} ${d.slice(9)}` };
    };
    const ph = fmtPhone(merged.phoneDisplay) || fmtPhone(fb.phoneDisplay);
    if (ph) { merged.phoneDisplay = ph.display; merged.phoneRaw = ph.raw; }
    const wa = String(merged.whatsappNumber || "").replace(/\D/g, "");
    merged.whatsappNumber = wa.length >= 10 ? wa : fb.whatsappNumber;
    return merged;
  }

  function parsePromosRows(rows, fb) {
    const parsed = [];
    rows.forEach((row, idx) => {
      const title = String(pick(row, ["заголовок", "title", "название"])).trim();
      if (!title || !isTruthy(pick(row, ["активен", "active"]), true)) return;
      parsed.push({
        id: `promo_${idx}`,
        badge: String(pick(row, ["бейдж", "badge", "метка"]) || "Акция").trim(),
        title,
        description: String(pick(row, ["описание", "description"])).trim(),
        ctaText: String(pick(row, ["кнопка", "cta", "ctatext"]) || "Подробнее").trim(),
        ctaHref: String(pick(row, ["ссылка", "href", "ctahref"]) || "#menu").trim(),
        accent: String(pick(row, ["стиль", "accent"]) || ["gold", "navy", "espresso"][idx % 3]).trim(),
        active: true,
      });
    });
    return parsed.length ? parsed : fb;
  }

  function parseBranchesRows(rows, fbList) {
    const parsed = [];
    rows.forEach((row, idx) => {
      const name = String(pick(row, ["название", "name", "филиал"])).trim();
      if (!name || !isTruthy(pick(row, ["активен", "active"]), true)) return;
      const fb = fbList[idx] || fbList[0];
      const num = (v, d) => parseFloat(String(v).replace(",", ".")) || d;
      const twoGisUrl = String(pick(row, ["ссылка 2гис", "2gis", "twogisurl"]) || fb.twoGisUrl).trim();
      const featuresRaw = String(pick(row, ["удобства", "features"]) || "").trim();
      const openH = parseInt(pick(row, ["открытие", "openhour"]), 10);
      const closeH = parseInt(pick(row, ["закрытие", "closehour"]), 10);
      parsed.push({
        ...fb,
        id: `branch_${idx}`,
        name,
        shortName: String(pick(row, ["короткое название", "shortname"]) || name).trim(),
        address: String(pick(row, ["адрес", "address"]) || fb.address).trim(),
        landmark: String(pick(row, ["ориентир", "landmark"]) || fb.landmark).trim(),
        hoursText: String(pick(row, ["график", "hours", "hourstext"]) || fb.hoursText).trim(),
        openHour: Number.isFinite(openH) ? openH : fb.openHour,
        closeHour: Number.isFinite(closeH) ? closeH : fb.closeHour,
        rating: (() => {
          const r = String(pick(row, ["рейтинг", "rating"])).trim().replace(",", ".");
          return /^\d(\.\d)?\*?$/.test(r) ? r : fb.rating; // таблица иногда превращает 4.9 в дату
        })(),
        phone: String(pick(row, ["телефон", "phone"]) || fb.phone).trim(),
        lat: num(pick(row, ["широта", "lat"]), fb.lat),
        lng: num(pick(row, ["долгота", "lng"]), fb.lng),
        twoGisUrl,
        twoGisReviewsUrl: twoGisUrl.replace(/\/tab\/reviews$/, "") + "/tab/reviews",
        photo: normalizeImageUrl(pick(row, ["фото", "photo"]), fb.photo),
        features: featuresRaw ? featuresRaw.split(",").map((s) => s.trim()).filter(Boolean) : fb.features,
        isMain: idx === 0,
      });
    });
    return parsed.length ? parsed : fbList;
  }

  function getActiveSheetId() {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = extractSheetId(params.get("sheet"));
    if (fromUrl) { store.set(CUSTOM_SHEET_KEY, fromUrl); return fromUrl; }
    const fromStorage = extractSheetId(store.get(CUSTOM_SHEET_KEY));
    if (fromStorage) return fromStorage;
    return extractSheetId(window.MINORIS_CONFIG && window.MINORIS_CONFIG.GOOGLE_SHEET_ID);
  }

  async function loadSiteData({ forceRefresh = false } = {}) {
    const base = JSON.parse(JSON.stringify(window.MINORIS_DEFAULT_DATA));
    const sheetId = getActiveSheetId();
    if (!sheetId) {
      return { data: base, source: "local", sheetId: "", syncedAt: null,
        statusMessage: "Таблица не подключена: показаны встроенные данные" };
    }

    const bypass = forceRefresh || new URLSearchParams(location.search).get("refresh") === "1";
    if (!bypass) {
      try {
        const cached = JSON.parse(store.get(CACHE_KEY) || "null");
        const ttl = ((window.MINORIS_CONFIG && window.MINORIS_CONFIG.CACHE_TTL_MINUTES) || 5) * 60000;
        if (cached && cached.sheetId === sheetId && Date.now() - cached.ts < ttl) {
          return { data: cached.data, source: "sheets-cache", sheetId, syncedAt: new Date(cached.ts),
            statusMessage: "Данные из кэша Google Таблицы" };
        }
      } catch (_) {}
    }

    const cfg = (window.MINORIS_CONFIG && window.MINORIS_CONFIG.SHEETS) ||
      { menu: "Menu", settings: "Settings", promos: "Promos", branches: "Branches" };
    const r = await Promise.allSettled([
      fetchSheetRows(sheetId, cfg.menu),
      fetchSheetRows(sheetId, cfg.settings),
      fetchSheetRows(sheetId, cfg.promos),
      fetchSheetRows(sheetId, cfg.branches),
    ]);
    const synced = [];
    if (r[0].status === "fulfilled") { base.menu = parseMenuRows(r[0].value, base.menu); synced.push(cfg.menu); }
    if (r[1].status === "fulfilled") { base.settings = parseSettingsRows(r[1].value, base.settings); synced.push(cfg.settings); }
    if (r[2].status === "fulfilled") { base.promos = parsePromosRows(r[2].value, base.promos); synced.push(cfg.promos); }
    if (r[3].status === "fulfilled") { base.branches = parseBranchesRows(r[3].value, base.branches); synced.push(cfg.branches); }

    if (!synced.length) {
      return { data: base, source: "fallback", sheetId, syncedAt: null,
        statusMessage: "Таблица недоступна (проверьте доступ «Все, у кого есть ссылка → Читатель»). Показаны встроенные данные." };
    }
    store.set(CACHE_KEY, JSON.stringify({ sheetId, ts: Date.now(), data: base }));
    return { data: base, source: "sheets-live", sheetId, syncedAt: new Date(),
      statusMessage: `Синхронизировано с Google Таблицей (${synced.join(", ")})` };
  }

  window.MinorisCMS = {
    loadSiteData,
    extractSheetId,
    getActiveSheetId,
    setCustomSheetId(val) {
      const id = extractSheetId(val);
      if (id) store.set(CUSTOM_SHEET_KEY, id); else store.del(CUSTOM_SHEET_KEY);
      store.del(CACHE_KEY);
      return id;
    },
    clearCache() { store.del(CACHE_KEY); },
  };
})();
