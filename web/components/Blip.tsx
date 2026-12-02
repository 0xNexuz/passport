// The passport creatures. Six kinds; each wallet address maps to one, so a passport always shows the same one.
export const CREATURES = [
  { name: "Blip", body: "#8E9BF2", light: "#B9C2FA", lid: "#6E7FE8" },
  { name: "Ember", body: "#F08A5D", light: "#F8B79A", lid: "#D96A3C", ears: true },
  { name: "Moss", body: "#7FBF8E", light: "#B4DDBE", lid: "#5A9E6B", antenna: true },
  { name: "Dusk", body: "#B28AE0", light: "#D3BBF0", lid: "#9166C7", ears: true },
  { name: "Sol", body: "#F2CE4B", light: "#F9E596", lid: "#D9B020", antenna: true },
  { name: "Tide", body: "#62C2C9", light: "#A6E0E4", lid: "#3FA3AB" },
] as const;

export function creatureFor(address: string): number {
  let h = 0;
  for (let i = 0; i < address.length; i++) h = (h * 31 + address.charCodeAt(i)) >>> 0;
  return h % CREATURES.length;
}

export function Blip({ kind = 0, size = 160, label }: { kind?: number; size?: number; label?: string }) {
  const c = CREATURES[kind % CREATURES.length]!;
  return (
    <svg viewBox="0 0 16 13" width={size} shapeRendering="crispEdges" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} className="blip">
      {"ears" in c && c.ears ? (<><rect x="3" y="0" width="2" height="2" fill="#17150F" /><rect x="11" y="0" width="2" height="2" fill="#17150F" /></>) : null}
      {"antenna" in c && c.antenna ? (<><rect x="7" y="0" width="1" height="1" fill="#17150F" /><rect x="8" y="0" width="2" height="1" fill="#C4291C" /></>) : null}
      <rect x="5" y="1" width="6" height="1" fill={c.body} /><rect x="3" y="2" width="10" height="1" fill={c.body} />
      <rect x="2" y="3" width="12" height="3" fill={c.body} /><rect x="1" y="6" width="14" height="6" fill={c.body} />
      <rect x="3" y="3" width="2" height="1" fill={c.light} /><rect x="2" y="4" width="1" height="2" fill={c.light} />
      <rect x="4" y="5" width="3" height="3" fill="#FBFAF6" /><rect x="9" y="5" width="3" height="3" fill="#FBFAF6" />
      <rect x="5" y="6" width="2" height="2" fill="#17150F" /><rect x="10" y="6" width="2" height="2" fill="#17150F" />
      <rect className="lid" x="4" y="5" width="3" height="1" fill={c.lid} /><rect className="lid" x="9" y="5" width="3" height="1" fill={c.lid} />
      <rect x="7" y="9" width="2" height="1" fill="#17150F" /><rect x="0" y="12" width="16" height="1" fill="#17150F" />
    </svg>
  );
}

export function Logo({ size = 34 }: { size?: number }) {
  return (
    <svg viewBox="0 0 12 12" width={size} height={size} aria-hidden="true">
      <rect width="12" height="12" rx="3" fill="#17150F" />
      <g shapeRendering="crispEdges">
        <rect x="4" y="2" width="4" height="1" fill="#8E9BF2" /><rect x="3" y="3" width="6" height="1" fill="#8E9BF2" /><rect x="2" y="4" width="8" height="6" fill="#8E9BF2" />
        <rect x="3" y="5" width="2" height="2" fill="#FBFAF6" /><rect x="7" y="5" width="2" height="2" fill="#FBFAF6" />
        <rect x="4" y="6" width="1" height="1" fill="#17150F" /><rect x="8" y="6" width="1" height="1" fill="#17150F" />
      </g>
    </svg>
  );
}
