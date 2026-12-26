import { useState } from "react";
const STORAGE_KEY = "zhenva_language";
const SUPPORTED = ["english", "hindi", "bengali", "tamil", "telugu", "marathi"];

// localStorage can throw (private mode, blocked storage) or hold a stale value
function read() {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return SUPPORTED.includes(v) ? v : null;
  } catch {
    return null;
  }
}

export function useLanguage() {
  const [language, setLanguageState] = useState(read);

  function setLanguage(lang) {
    try { localStorage.setItem(STORAGE_KEY, lang); } catch { /* keep in memory only */ }
    setLanguageState(lang);
  }

  function clearLanguage() {
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
    setLanguageState(null);
  }
  return { language, setLanguage, clearLanguage };
}
