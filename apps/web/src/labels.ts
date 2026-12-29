import type { ProfileSummary } from "./api.ts";

type ProfileType = ProfileSummary["type"];

export const TYPE_LABELS: Record<ProfileType, string> = {
  sme: "Επιχείρηση",
  young_entrepreneur: "Νέος επιχειρηματίας",
  freelancer: "Freelancer",
};

export const TYPE_PLURALS: Record<ProfileType, string> = {
  sme: "Επιχειρήσεις",
  young_entrepreneur: "Νέοι επιχειρηματίες",
  freelancer: "Freelancers",
};

export const SECTOR_LABELS: Record<string, string> = {
  "Tourism & Hospitality": "Τουρισμός και φιλοξενία",
  Agrifood: "Αγροδιατροφή",
  "Software & IT": "Λογισμικό και πληροφορική",
  Retail: "Λιανικό εμπόριο",
  Manufacturing: "Μεταποίηση",
  "Health & Wellness": "Υγεία και ευεξία",
  Education: "Εκπαίδευση",
  Logistics: "Μεταφορές και logistics",
  Energy: "Ενέργεια",
  "Creative & Media": "Δημιουργικά και media",
  Marketing: "Marketing",
  "Finance & Legal": "Οικονομικά και νομικά",
  "Data & AI": "Δεδομένα και AI",
  Operations: "Λειτουργίες",
};

export const REGION_LABELS: Record<string, string> = {
  Attica: "Αττική",
  "Western Greece": "Δυτική Ελλάδα",
  "Central Macedonia": "Κεντρική Μακεδονία",
  Crete: "Κρήτη",
  Epirus: "Ήπειρος",
  Thessaly: "Θεσσαλία",
  Peloponnese: "Πελοπόννησος",
  "South Aegean": "Νότιο Αιγαίο",
  "Ionian Islands": "Ιόνια Νησιά",
  "Eastern Macedonia and Thrace": "Ανατολική Μακεδονία και Θράκη",
  "North Aegean": "Βόρειο Αιγαίο",
};

const LANGUAGE_LABELS: Record<string, string> = {
  el: "Ελληνικά",
  en: "Αγγλικά",
  de: "Γερμανικά",
  fr: "Γαλλικά",
  it: "Ιταλικά",
  es: "Ισπανικά",
};

export const typeLabel = (value: string) => TYPE_PLURALS[value as ProfileType] ?? value;
export const sectorLabel = (value: string) => SECTOR_LABELS[value] ?? value;
export const regionLabel = (value: string) => REGION_LABELS[value] ?? value;
export const clusterLabel = (value: string) => {
  const [sector, term] = value.split(": ");
  return term ? `${sectorLabel(sector)}: ${term}` : sectorLabel(sector);
};
export const languageLabel = (value: string) => LANGUAGE_LABELS[value] ?? value;

const numbers = new Intl.NumberFormat("el-GR");
const percents = new Intl.NumberFormat("el-GR", { style: "percent", maximumFractionDigits: 0 });
const dates = new Intl.DateTimeFormat("el-GR", { dateStyle: "long" });
const times = new Intl.DateTimeFormat("el-GR", { dateStyle: "medium", timeStyle: "short" });

export const formatNumber = (value: number) => numbers.format(value);
export const formatPercent = (value: number) => percents.format(Math.min(value, 1));
export const formatDate = (value: string) => dates.format(new Date(value));
export const formatTime = (value: string) => times.format(new Date(value));
export const countProfiles = (count: number) => (count === 1 ? "1 προφίλ" : `${formatNumber(count)} προφίλ`);
