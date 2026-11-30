import type { AppLocale } from '@/i18n/routing';

/**
 * Market (docs/adr/0015-entry-gate-and-hero.md, 0016-qualification-and-markets.md, 0018-seven-capital-centres.md). A market is NOT a
 * language: it says which part of the world a visitor writes from. (Until 30.11.2026 it set the currency and the minimum of the briefing form and
 * tagged the briefing; both were deleted, docs/adr/0039-root-cut.md.) The language stays in the path (CLAUDE.md "i18n ve pazar"); the market
 * lives in the address too, as the query parameter `m`. There is no cookie and nothing is stored in the browser.
 *
 * Seven markets, the seven capital centres of the entry gate, each with the language it suggests:
 *   us      United States / Global          English   USD
 *   tr      Türkiye                         Türkçe    TRY
 *   me      Middle East (Dubai and the Gulf) العربية   AED
 *   dach    Germany, Austria, Switzerland   Deutsch   EUR
 *   fr      Monaco and France               Français  EUR
 *   wealth  Global wealth (Spanish-speaking) Español   USD
 *   asia    Asia hubs                       中文       USD
 * The pairing is only a suggestion: the visitor can read any market in any public language.
 *
 * Plain module, no server-only code: the language switcher and the breakdown dialog (client) and proxy.ts (edge) import it.
 */
export const MARKETS = ['us', 'tr', 'me', 'dach', 'fr', 'wealth', 'asia'] as const;
export type Market = (typeof MARKETS)[number];

/** The address parameter that carries the market, and also marks the gate as passed: "/tr?m=tr". */
export const MARKET_PARAM = 'm';

/**
 * Values of earlier gates that are still valid in old links: "int" (International, 12.10.2026) meant the dollar market, and "eu"
 * (Europe, English, 13.10.2026) the euro market, which became the German-speaking one when France split from it.
 */
const LEGACY: Record<string, Market> = { int: 'us', eu: 'dach' };

/** Whitelist parse for anything that came from a URL. Unknown values are ignored, never echoed. */
export function parseMarket(value: unknown): Market | null {
  const first = Array.isArray(value) ? value[0] : value;
  if (typeof first !== 'string') return null;
  if ((MARKETS as readonly string[]).includes(first)) return first as Market;
  return LEGACY[first] ?? null;
}

/** The language a market suggests. Only a suggestion: the visitor chooses (and only public languages are offered). */
export const MARKET_DEFAULT_LOCALE: Record<Market, AppLocale> = { us: 'en', tr: 'tr', me: 'ar', dach: 'de', fr: 'fr', wealth: 'es', asia: 'zh' };
