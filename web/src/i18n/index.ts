import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import ar from "./ar.json";
import en from "./en.json";

export const supportedLanguages = ["ar", "en"] as const;
export type Language = (typeof supportedLanguages)[number];

void LanguageDetector;

i18n.use(initReactI18next).init({
  resources: {
    ar: { translation: ar },
    en: { translation: en },
  },
  lng: localStorage.getItem("nile_lang") === "en" ? "en" : "ar",
  fallbackLng: "ar",
  interpolation: { escapeValue: false },
});

export function applyDirection(language: Language): void {
  document.documentElement.lang = language;
  document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  localStorage.setItem("nile_lang", language);
}

applyDirection(i18n.language as Language);

export function formatMoney(piastres: number, language: Language): string {
  return new Intl.NumberFormat(language === "ar" ? "ar-EG" : "en-EG", {
    style: "currency",
    currency: "EGP",
  }).format(piastres / 100);
}

export function formatDateTime(value: string | number | Date, language: Language): string {
  return new Intl.DateTimeFormat(language === "ar" ? "ar-EG" : "en-GB", {
    timeZone: "Africa/Cairo",
    dateStyle: "medium",
    timeStyle: "short",
    numberingSystem: "latn",
  }).format(new Date(value));
}

export function formatDate(value: string | number | Date, language: Language): string {
  return new Intl.DateTimeFormat(language === "ar" ? "ar-EG" : "en-GB", {
    timeZone: "Africa/Cairo",
    dateStyle: "medium",
    numberingSystem: "latn",
  }).format(new Date(value));
}

export default i18n;
