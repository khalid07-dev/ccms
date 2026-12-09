import { createContext, useContext, useState, type ReactNode } from "react";
import type { Lang } from "../lib/demo";
const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: (bn: string, en: string) => string }>({ lang: "bn", setLang: () => {}, t: (bn) => bn });
export const useLang = () => useContext(Ctx);
export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>("bn");
  const t = (bn: string, en: string) => (lang === "bn" ? bn : en);
  return <Ctx.Provider value={{ lang, setLang, t }}>{children}</Ctx.Provider>;
}
