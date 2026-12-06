/**
 * Конфигурация сайта Minoris Coffee.
 * GOOGLE_SHEET_ID берётся из ссылки таблицы:
 * https://docs.google.com/spreadsheets/d/ВОТ_ЭТОТ_КОД/edit
 */
window.MINORIS_CONFIG = {
  // Таблица «Minoris Coffee — Управление сайтом» (akksteam692@gmail.com)
  GOOGLE_SHEET_ID: "1Su_pmQ0OYu7BlmniiJYSxiS5N_PROCI_Z5eSO8Crsgw",

  SHEETS: {
    menu: "Menu",
    settings: "Settings",
    promos: "Promos",
    branches: "Branches",
  },

  // Сколько минут браузер держит копию таблицы (изменения видны максимум через это время)
  CACHE_TTL_MINUTES: 5,

  // Актобе: UTC+5
  TIMEZONE_OFFSET_HOURS: 5,
};
