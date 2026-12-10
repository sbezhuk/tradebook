import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type Language = 'uk' | 'en';

interface LanguageContextType {
  lang: Language;
  setLang: (lang: Language) => void;
  toggleLang: () => void;
  dateLocale: string;
  tr: (uk: string, en: string) => string;
}

const STORAGE_KEY = 'tradebook_language';

const getInitialLanguage = (): Language => {
  if (typeof window === 'undefined') return 'uk';
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === 'uk' || saved === 'en') {
    return saved;
  }
  return 'uk';
};

export const trStatic = (uk: string, en: string): string =>
  getInitialLanguage() === 'en' ? en : uk;

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(getInitialLanguage);

  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem(STORAGE_KEY, lang);
  }, [lang]);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => (prev === 'uk' ? 'en' : 'uk'));
  }, []);

  const tr = useCallback(
    (uk: string, en: string) => (lang === 'en' ? en : uk),
    [lang]
  );

  const dateLocale = lang === 'en' ? 'en-US' : 'uk-UA';

  return (
    <LanguageContext.Provider value={{ lang, setLang, toggleLang, dateLocale, tr }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
};
