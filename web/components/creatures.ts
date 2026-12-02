// The passport creatures. Six kinds; each wallet address maps to one, so a passport shows the same one everywhere.
// Plain data with no client code, so the server (share card) and the browser draw from the same list.
export const CREATURES = [
  { name: "Blip", body: "#8E9BF2", light: "#B9C2FA", lid: "#6E7FE8", ears: false, antenna: false },
  { name: "Ember", body: "#F08A5D", light: "#F8B79A", lid: "#D96A3C", ears: true, antenna: false },
  { name: "Moss", body: "#7FBF8E", light: "#B4DDBE", lid: "#5A9E6B", ears: false, antenna: true },
  { name: "Dusk", body: "#B28AE0", light: "#D3BBF0", lid: "#9166C7", ears: true, antenna: false },
  { name: "Sol", body: "#F2CE4B", light: "#F9E596", lid: "#D9B020", ears: false, antenna: true },
  { name: "Tide", body: "#62C2C9", light: "#A6E0E4", lid: "#3FA3AB", ears: false, antenna: false },
] as const;

export const TIERS = ["Unranked", "Tier 1", "Tier 2", "Tier 3"] as const;

export function creatureFor(address: string): number {
  let h = 0;
  for (let i = 0; i < address.length; i++) h = (h * 31 + address.charCodeAt(i)) >>> 0;
  return h % CREATURES.length;
}

/** A creature number from a link (?c=3), or null when it is missing or not one of ours. */
export function parseKind(v: unknown): number | null {
  if (typeof v !== "string" || !/^[0-9]$/.test(v)) return null;
  const n = Number(v);
  return n < CREATURES.length ? n : null;
}

/** [x, y, width, height, colour] on a 16 x 13 grid. One list, so the page and the share card cannot drift apart. */
export function creaturePixels(kind: number): Array<readonly [number, number, number, number, string]> {
  const c = CREATURES[kind % CREATURES.length]!;
  const ink = "#17150F";
  return [
    ...(c.ears ? ([[3, 0, 2, 2, ink], [11, 0, 2, 2, ink]] as const) : []),
    ...(c.antenna ? ([[7, 0, 1, 1, ink], [8, 0, 2, 1, "#C4291C"]] as const) : []),
    [5, 1, 6, 1, c.body], [3, 2, 10, 1, c.body], [2, 3, 12, 3, c.body], [1, 6, 14, 6, c.body],
    [3, 3, 2, 1, c.light], [2, 4, 1, 2, c.light],
    [4, 5, 3, 3, "#FBFAF6"], [9, 5, 3, 3, "#FBFAF6"],
    [5, 6, 2, 2, ink], [10, 6, 2, 2, ink],
    [4, 5, 3, 1, c.lid], [9, 5, 3, 1, c.lid],
    [7, 9, 2, 1, ink], [0, 12, 16, 1, ink],
  ];
}
