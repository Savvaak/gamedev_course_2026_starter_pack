// Local profile, shared by the harbour and the menu. No account or network.
import { SKINS, type ShipSkin } from "./skins.ts";
export type MapTheme = 'night' | 'sunset' | 'radar';
export type ShiftSummary = { delivered: number; mistakes: number; won: boolean; elapsed: number; score: number };
export const THEMES = {
  night: { title: 'Ночная бухта', cost: 0, description: 'Глубокий синий залив, тёплые портовые огни.' },
  sunset: { title: 'Медный закат', cost: 2200, description: 'Медное небо, янтарный берег и тёплые оттенки воды.' },
  radar: { title: 'Радар', cost: 3600, description: 'Тёмное поле, светящиеся зелёные линии и приборная сетка.' },
} as const;
export const ECONOMY_KEY = 'vvo-ferry.profile.v1';
type Profile = { balance: number; best: number; owned: MapTheme[]; theme: MapTheme; ownedSkins: ShipSkin[]; skin: ShipSkin; shifts: number; wins: number; last: ShiftSummary | null };
type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;
const MAX = 999999999;
const validAmount = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= MAX;
const amount = (n: unknown) => validAmount(n) ? n : 0;
const isTheme = (id: unknown): id is MapTheme => id === 'night' || id === 'sunset' || id === 'radar';
const isSkin = (id: unknown): id is ShipSkin => typeof id === 'string' && Object.hasOwn(SKINS,id);
const defaultProfile = (): Profile => ({ balance: 0, best: 0, owned: ['night'], theme: 'night', ownedSkins: ['classic'], skin: 'classic', shifts: 0, wins: 0, last: null });
const cleanLast = (value: unknown): ShiftSummary | null => {
  if (!value || typeof value !== 'object') return null;
  const a = value as Partial<ShiftSummary>;
  if (typeof a.won !== 'boolean' || !validAmount(a.delivered) || !validAmount(a.mistakes) ||
      !validAmount(a.score) || !validAmount(a.elapsed)) return null;
  return { delivered: a.delivered, mistakes: a.mistakes, won: a.won, score: a.score, elapsed: a.elapsed };
};

export function createEconomy(storage?: StorageLike) {
  let p = defaultProfile();
  try {
    const raw = storage?.getItem(ECONOMY_KEY);
    const saved = raw ? JSON.parse(raw) as Partial<Profile> : null;
    if (saved && typeof saved === 'object') {
      const owned = Array.isArray(saved.owned) ? saved.owned.filter(isTheme) : [];
      p.owned = [...new Set<MapTheme>(['night', ...owned])];
      p.balance = amount(saved.balance); p.best = amount(saved.best);
      p.theme = isTheme(saved.theme) && p.owned.includes(saved.theme) ? saved.theme : 'night';
      // v1.2 profiles have neither field; add the free skin without resetting anything.
      const ownedSkins = Array.isArray(saved.ownedSkins) ? saved.ownedSkins.filter(isSkin) : [];
      p.ownedSkins = [...new Set<ShipSkin>(['classic',...ownedSkins])];
      p.skin = isSkin(saved.skin) && p.ownedSkins.includes(saved.skin) ? saved.skin : 'classic';
      p.shifts = amount(saved.shifts); p.wins = Math.min(p.shifts, amount(saved.wins));
      p.last = cleanLast(saved.last);
    }
  } catch { /* corrupt or blocked storage starts a fresh local profile */ }
  function save(): void {
    try { storage?.setItem(ECONOMY_KEY, JSON.stringify(p)); } catch { /* profile survives in memory for this page */ }
  }
  return {
    get balance(): number { return p.balance; },
    get best(): number { return p.best; },
    get theme(): MapTheme { return p.theme; },
    get skin(): ShipSkin { return p.skin; },
    get shifts(): number { return p.shifts; },
    get wins(): number { return p.wins; },
    get last(): ShiftSummary | null { return p.last ? { ...p.last } : null; },
    owns(id: MapTheme): boolean { return p.owned.includes(id); },
    ownsSkin(id: ShipSkin): boolean { return p.ownedSkins.includes(id); },
    earn(n: number): void {
      if (!validAmount(n) || n === 0) return;
      p.balance = Math.min(MAX, p.balance + n); save();
    },
    spend(n: number): boolean {
      if (!validAmount(n) || n > p.balance) return false;
      p.balance -= n; save(); return true;
    },
    record(score: number, summary?: Omit<ShiftSummary, 'score'>): void {
      if (!validAmount(score)) return;
      p.best = Math.max(p.best, score);
      if (summary) {
        const last = cleanLast({ ...summary, elapsed: Math.floor(summary.elapsed), score });
        if (last) {
          p.last = last; p.shifts = Math.min(MAX, p.shifts + 1);
          if (last.won) p.wins = Math.min(MAX, p.wins + 1);
        }
      }
      save();
    },
    // Flatrate cosmetic unlocks. A second click on an owned theme never charges again.
    buyTheme(id: MapTheme): boolean {
      if (!isTheme(id)) return false;
      if (p.owned.includes(id)) return true;
      const cost = THEMES[id].cost;
      if (cost > p.balance) return false;
      p.balance -= cost; p.owned.push(id); save(); return true;
    },
    selectTheme(id: MapTheme): boolean {
      if (!isTheme(id) || !p.owned.includes(id)) return false;
      p.theme = id; save(); return true;
    },
    buySkin(id: ShipSkin): boolean {
      if (!isSkin(id)) return false;
      if (p.ownedSkins.includes(id)) return true;
      const cost = SKINS[id].cost;
      if (cost > p.balance) return false;
      p.balance -= cost; p.ownedSkins.push(id); save(); return true;
    },
    selectSkin(id: ShipSkin): boolean {
      if (!isSkin(id) || !p.ownedSkins.includes(id)) return false;
      p.skin = id; save(); return true;
    },
  };
}
function browserStorage(): StorageLike | undefined {
  try { return typeof localStorage === 'undefined' ? undefined : localStorage; } catch { return undefined; }
}
export const economy = createEconomy(browserStorage());
