import data from "@/data/leaders.json";
import photos from "@/data/photos.json";

export type Leader = {
  code: string;
  country: string;
  leader: string;
  title: string;
  region: string;
  aliases: string;
};
export const LEADERS: Leader[] = data;
export const byCode = new Map(LEADERS.map((l) => [l.code, l]));
export const photoOf = (code: string) => (photos as Record<string, string>)[code];

export const fold = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[ʻʼ'’.]/g, "").replace(/-/g, " ").toLowerCase();

const haystack = new Map(LEADERS.map((l) => [l.code, fold(`${l.country} ${l.leader} ${l.aliases}`)]));

export function matches(l: Leader, query: string) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return words.every((w) => ` ${haystack.get(l.code)}`.includes(` ${w}`));
}

export function initials(name: string) {
  const parts = name.replace(/[^\p{L}\s-]/gu, "").split(/[\s-]+/).filter((p) => /^\p{Lu}/u.test(p));
  return (parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "");
}
