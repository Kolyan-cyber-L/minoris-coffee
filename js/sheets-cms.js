/**
 * CMS-движок на базе Google Таблиц (Google Visualization API).
 * Позволяет владельцу менять меню, цены, акции, контакты и часы работы прямо с телефона
 * в приложении Google Таблицы без сервера, без платных тарифов и без программистов.
 */
(function () {
  const CACHE_KEY = "minoris_sheets_cache_v1";
  const CUSTOM_SHEET_KEY = "minoris_custom_sheet_id_v1";

  /**
   * Извлекает ID Google Таблицы как из полной ссылки, так и из чистого ID.
   */
  function extractSheetId(input) {
    if (!input) return "";
    const trimmed = String(input).trim();
    const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    return match ? match[1] : trimmed;
  }

  /**
   * Конвертирует ссылки Google Диска (которые владелец вставляет с телефона)
   * в прямые URL картинок, отображаемые в <img>.
   */
  function normalizeImageUrl(url, fallback) {
    if (!url || !String(url).trim()) return fallback || "assets/images/cup-navy-logo.jpg";
    const clean = String(url).trim();
    const driveMatch =
      clean.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9-_]+)/) ||
      clean.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9-_]+)/) ||
      clean.match(/drive\.google\.com\/uc\?.*id=([a-zA-Z0-9-_]+)/);
    if (driveMatch) {
      return `https://lh3.googleusercontent.com/d/${driveMatch[1]}`;
    }
    return clean;
  }

  function isTruthy(val, defaultVal = true) {
    if (val === undefined || val === null || val === "") return defaultVal;
    const s = String(val).trim().toLowerCase();
    return !["нет", "no", "false", "0", "-", "выкл", "скрыть"].includes(s);
  }

  function parsePrice(val) {
    if (val === undefined || val === null || val === "") return null;
    const cleaned = String(val).replace(/[^\d]/g, "");
    const num = parseInt(cleaned, 10);
    return Number.isFinite(num) && num > 0 ? num : null;
  }

  /**
   * Загружает один лист Google Таблицы через публичный gviz endpoint (CORS разрешён).
   */
  async function fetchSheetRows(sheetId, sheetName) {
    const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
      sheetId
    )}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(sheetName)}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);

    try {
      const resp = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const text = await resp.text();
      const startIdx = text.indexOf("{");
      const endIdx = text.lastIndexOf("}");
      if (startIdx === -1 || endIdx === -1) throw new Error("Некорректный ответ Google Sheets");
      const json = JSON.parse(text.slice(startIdx, endIdx + 1));
      if (json.status === "error") throw new Error("Лист не найден или нет публичного доступа");

      const cols = (json.table.cols || []).map((c, idx) =>
        (c.label || `col_${idx}`).trim().toLowerCase()
      );
      const rows = (json.table.rows || []).map((r) => {
        const obj = {};
        (r.c || []).forEach((cell, i) => {
          const key = cols[i] || `col_${i}`;
          obj[key] = cell && cell.v !== null && cell.v !== undefined ? cell.v : "";
        });
        return obj;
      });
      return rows;
    } finally {
      clearTimeout(timer);
    }
  }

  function pick(row, keys) {
    for (const k of keys) {
      const low = k.toLowerCase();
      if (row[low] !== undefined && row[low] !== "") return row[low];
    }
    return "";
  }

  function parseMenuRows(rows, fallbackMenu) {
    const fallbackByName = {};
    fallbackMenu.forEach((m) => {
      fallbackByName[m.name.toLowerCase()] = m;
    });

    const parsed = [];
    rows.forEach((row, index) => {
      const name = String(pick(row, ["название", "name", "позиция", "товар"])).trim();
      if (!name) return;
      const active = isTruthy(pick(row, ["активен", "active", "в наличии", "показывать"]), true);
      if (!active) return;

      const category = String(pick(row, ["категория", "category", "раздел"]) || "Меню").trim();
      const description = String(pick(row, ["описание", "description", "состав"])).trim();
      const badge = String(pick(row, ["бейдж", "badge", "метка", "тег"])).trim();
      const allowSyrup = isTruthy(pick(row, ["сироп", "allow_syrup", "сироп в подарок"]), false);

      const prices = {};
      const p250 = parsePrice(pick(row, ["цена 250", "250 мл", "price_250", "price250", "s"]));
      const p350 = parsePrice(pick(row, ["цена 350", "350 мл", "price_350", "price350", "m"]));
      const p450 = parsePrice(pick(row, ["цена 450", "450 мл", "price_450", "price450", "l"]));
      const pSingle = parsePrice(pick(row, ["цена", "price", "цена 1 шт", "price_unit"]));
      const unitLabel = String(pick(row, ["объём", "объем", "unit", "размер"]) || "1 шт").trim();

      if (p250) prices["250 мл"] = p250;
      if (p350) prices["350 мл"] = p350;
      if (p450) prices["450 мл"] = p450;
      if (!p250 && !p350 && !p450 && pSingle) {
        prices[unitLabel] = pSingle;
      }
      if (Object.keys(prices).length === 0) return;

      const fb = fallbackByName[name.toLowerCase()];
      const imageRaw = pick(row, ["фото", "image", "картинка", "photo"]);
      const image = normalizeImageUrl(imageRaw, fb ? fb.image : "assets/images/cup-navy-logo.jpg");

      parsed.push({
        id: `sheet_${index}_${name.toLowerCase().replace(/[^a-zа-я0-9]/gi, "")}`,
        category,
        name,
        description,
        prices,
        image,
        badge,
        allowSyrup,
        active: true,
      });
    });

    return parsed.length > 0 ? parsed : fallbackMenu;
  }

  function parseSettingsRows(rows, fallbackSettings) {
    const merged = { ...fallbackSettings };
    const mapKey = {
      "название": "brandName",
      "brandname": "brandName",
      "слоган": "slogan",
      "slogan": "slogan",
      "перевод слогана": "sloganTranslation",
      "slogantranslation": "sloganTranslation",
      "манифест": "manifesto",
      "manifesto": "manifesto",
      "телефон": "phoneDisplay",
      "phonedisplay": "phoneDisplay",
      "whatsapp": "whatsappNumber",
      "whatsappnumber": "whatsappNumber",
      "номер whatsapp": "whatsappNumber",
      "сообщение whatsapp": "whatsappDefaultMessage",
      "whatsappdefaultmessage": "whatsappDefaultMessage",
      "instagram": "instagramUrl",
      "instagramurl": "instagramUrl",
      "баннер акции": "promoBanner",
      "promobanner": "promoBanner",
      "рейтинг 2гис": "ratingScore",
      "ratingscore": "ratingScore",
      "оценки 2гис": "ratingCount",
      "ratingcount": "ratingCount",
      "сиропы": "freeSyrups",
      "freesyrups": "freeSyrups",
    };

    rows.forEach((row) => {
      const k = String(pick(row, ["ключ", "key", "параметр"])).trim().toLowerCase();
      const v = String(pick(row, ["значение", "value"])).trim();
      if (!k || !v) return;
      const target = mapKey[k];
      if (!target) return;
      if (target === "freeSyrups") {
        merged.freeSyrups = v.split(",").map((s) => s.trim()).filter(Boolean);
      } else if (target === "whatsappNumber") {
        merged.whatsappNumber = v.replace(/[^\d]/g, "");
      } else {
        merged[target] = v;
      }
    });

    if (merged.phoneDisplay) {
      merged.phoneRaw = "+" + merged.phoneDisplay.replace(/[^\d]/g, "");
    }
    return merged;
  }

  function parsePromosRows(rows, fallbackPromos) {
    const parsed = [];
    rows.forEach((row, idx) => {
      const title = String(pick(row, ["заголовок", "title", "название"])).trim();
      if (!title) return;
      if (!isTruthy(pick(row, ["активен", "active"]), true)) return;
      parsed.push({
        id: `promo_${idx}`,
        badge: String(pick(row, ["бейдж", "badge", "метка"]) || "Акция").trim(),
        title,
        description: String(pick(row, ["описание", "description"])).trim(),
        ctaText: String(pick(row, ["кнопка", "cta", "ctatext"]) || "Узнать подробнее").trim(),
        ctaHref: String(pick(row, ["ссылка", "href", "ctahref"]) || "#menu").trim(),
        accent: String(pick(row, ["стиль", "accent"]) || (idx % 2 === 0 ? "gold" : "navy")).trim(),
        active: true,
      });
    });
    return parsed.length > 0 ? parsed : fallbackPromos;
  }

  function parseBranchesRows(rows, fallbackBranches) {
    const parsed = [];
    rows.forEach((row, idx) => {
      const name = String(pick(row, ["название", "name", "филиал"])).trim();
      if (!name) return;
      if (!isTruthy(pick(row, ["активен", "active"]), true)) return;
      const fb = fallbackBranches[idx] || fallbackBranches[0];
      const lat = parseFloat(String(pick(row, ["широта", "lat"])).replace(",", ".")) || fb.lat;
      const lng = parseFloat(String(pick(row, ["долгота", "lng"])).replace(",", ".")) || fb.lng;
      const twoGisUrl = String(pick(row, ["ссылка 2гис", "2gis", "twogisurl"]) || fb.twoGisUrl).trim();
      const featuresRaw = String(pick(row, ["удобства", "features"]) || "").trim();

      parsed.push({
        ...fb,
        id: `branch_${idx}`,
        name,
        shortName: String(pick(row, ["короткое название", "shortname"]) || name).trim(),
        address: String(pick(row, ["адрес", "address"]) || fb.address).trim(),
        landmark: String(pick(row, ["ориентир", "landmark"]) || fb.landmark).trim(),
        hoursText: String(pick(row, ["график", "hours", "hourstext"]) || fb.hoursText).trim(),
        openHour: parseInt(pick(row, ["открытие", "openhour"]), 10) || fb.openHour,
        closeHour: parseInt(pick(row, ["закрытие", "closehour"]), 10) || fb.closeHour,
        rating: String(pick(row, ["рейтинг", "rating"]) || fb.rating).trim(),
        phone: String(pick(row, ["телефон", "phone"]) || fb.phone).trim(),
        lat,
        lng,
        twoGisUrl,
        twoGisReviewsUrl: twoGisUrl.endsWith("/tab/reviews") ? twoGisUrl : `${twoGisUrl}/tab/reviews`,
        photo: normalizeImageUrl(pick(row, ["фото", "photo"]), fb.photo),
        features: featuresRaw ? featuresRaw.split(",").map((s) => s.trim()).filter(Boolean) : fb.features,
        isMain: idx === 0,
      });
    });
    return parsed.length > 0 ? parsed : fallbackBranches;
  }

  function getActiveSheetId() {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = extractSheetId(params.get("sheet"));
    if (fromUrl) {
      localStorage.setItem(CUSTOM_SHEET_KEY, fromUrl);
      return fromUrl;
    }
    const fromStorage = extractSheetId(localStorage.getItem(CUSTOM_SHEET_KEY));
    if (fromStorage) return fromStorage;
    return extractSheetId(window.MINORIS_CONFIG && window.MINORIS_CONFIG.GOOGLE_SHEET_ID);
  }

  async function loadSiteData({ forceRefresh = false } = {}) {
    const base = structuredClone(window.MINORIS_DEFAULT_DATA);
    const sheetId = getActiveSheetId();

    if (!sheetId) {
      return {
        data: base,
        source: "local",
        sheetId: "",
        syncedAt: null,
        statusMessage: "Работают встроенные данные Minoris Coffee (таблица ещё не подключена)",
      };
    }

    const params = new URLSearchParams(window.location.search);
    const bypassCache = forceRefresh || params.get("refresh") === "1";

    if (!bypassCache) {
      try {
        const cachedRaw = localStorage.getItem(CACHE_KEY);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw);
          const ttlMs = ((window.MINORIS_CONFIG && window.MINORIS_CONFIG.CACHE_TTL_MINUTES) || 5) * 60 * 1000;
          if (cached.sheetId === sheetId && Date.now() - cached.ts < ttlMs) {
            return {
              data: cached.data,
              source: "sheets-cache",
              sheetId,
              syncedAt: new Date(cached.ts),
              statusMessage: "Данные загружены из кэша Google Таблицы",
            };
          }
        }
      } catch (_) {
        // игнорируем битый кэш
      }
    }

    const sheetsCfg = (window.MINORIS_CONFIG && window.MINORIS_CONFIG.SHEETS) || {
      menu: "Menu",
      settings: "Settings",
      promos: "Promos",
      branches: "Branches",
    };

    const results = await Promise.allSettled([
      fetchSheetRows(sheetId, sheetsCfg.menu),
      fetchSheetRows(sheetId, sheetsCfg.settings),
      fetchSheetRows(sheetId, sheetsCfg.promos),
      fetchSheetRows(sheetId, sheetsCfg.branches),
    ]);

    const syncedSheets = [];
    if (results[0].status === "fulfilled") {
      base.menu = parseMenuRows(results[0].value, base.menu);
      syncedSheets.push(sheetsCfg.menu);
    }
    if (results[1].status === "fulfilled") {
      base.settings = parseSettingsRows(results[1].value, base.settings);
      syncedSheets.push(sheetsCfg.settings);
    }
    if (results[2].status === "fulfilled") {
      base.promos = parsePromosRows(results[2].value, base.promos);
      syncedSheets.push(sheetsCfg.promos);
    }
    if (results[3].status === "fulfilled") {
      base.branches = parseBranchesRows(results[3].value, base.branches);
      syncedSheets.push(sheetsCfg.branches);
    }

    if (syncedSheets.length === 0) {
      return {
        data: base,
        source: "fallback",
        sheetId,
        syncedAt: null,
        statusMessage:
          "Не удалось загрузить Google Таблицу (проверьте доступ «Все, у кого есть ссылка — Читатель»). Показаны резервные данные.",
      };
    }

    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ sheetId, ts: Date.now(), data: base }));
    } catch (_) {
      // квота localStorage
    }

    return {
      data: base,
      source: "sheets-live",
      sheetId,
      syncedAt: new Date(),
      statusMessage: `Синхронизировано с Google Таблицей (листы: ${syncedSheets.join(", ")})`,
    };
  }

  window.MinorisCMS = {
    loadSiteData,
    extractSheetId,
    getActiveSheetId,
    setCustomSheetId(val) {
      const id = extractSheetId(val);
      if (id) localStorage.setItem(CUSTOM_SHEET_KEY, id);
      else localStorage.removeItem(CUSTOM_SHEET_KEY);
      localStorage.removeItem(CACHE_KEY);
      return id;
    },
    clearCache() {
      localStorage.removeItem(CACHE_KEY);
    },
  };
})();
