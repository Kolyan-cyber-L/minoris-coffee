/**
 * Конфигурация сайта Minoris Coffee.
 * Для подключения Google Таблицы вставьте её ID в поле GOOGLE_SHEET_ID ниже.
 * ID берётся из ссылки таблицы:
 * https://docs.google.com/spreadsheets/d/ВОТ_ЭТОТ_КОД/edit
 */
window.MINORIS_CONFIG = {
  // Вставьте ID Google Таблицы владельца (пока пусто — используются встроенные актуальные данные)
  GOOGLE_SHEET_ID: "",

  // Названия листов внутри Google Таблицы
  SHEETS: {
    menu: "Menu",
    settings: "Settings",
    promos: "Promos",
    branches: "Branches",
  },

  // Время кэширования данных таблицы в браузере (в минутах)
  CACHE_TTL_MINUTES: 5,

  // Часовой пояс Актобе (UTC+5) для расчёта статуса "Открыто сейчас"
  TIMEZONE_OFFSET_HOURS: 5,
};
