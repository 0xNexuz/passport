"use client";

import { CREATURES } from "./creatures";
import { useLook } from "./useLook";

export { CREATURES, creatureFor } from "./creatures";

/** A pixel creature. Its pupils follow the pointer; with no pointer they rest looking down and to the right. */
export function Blip({ kind = 0, size = 160, label }: { kind?: number; size?: number; label?: string }) {
  const c = CREATURES[kind % CREATURES.length]!;
  const ref = useLook<SVGSVGElement>(260);
  return (
    <svg ref={ref} viewBox="0 0 16 13" width={size} shapeRendering="crispEdges" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} className="blip">
      {c.ears ? (<><rect x="3" y="0" width="2" height="2" fill="#17150F" /><rect x="11" y="0" width="2" height="2" fill="#17150F" /></>) : null}
      {c.antenna ? (<><rect x="7" y="0" width="1" height="1" fill="#17150F" /><rect x="8" y="0" width="2" height="1" fill="#C4291C" /></>) : null}
      <rect x="5" y="1" width="6" height="1" fill={c.body} /><rect x="3" y="2" width="10" height="1" fill={c.body} />
      <rect x="2" y="3" width="12" height="3" fill={c.body} /><rect x="1" y="6" width="14" height="6" fill={c.body} />
      <rect x="3" y="3" width="2" height="1" fill={c.light} /><rect x="2" y="4" width="1" height="2" fill={c.light} />
      <rect x="4" y="5" width="3" height="3" fill="#FBFAF6" /><rect x="9" y="5" width="3" height="3" fill="#FBFAF6" />
      <g className="pupil"><rect x="4.5" y="5.5" width="2" height="2" fill="#17150F" /><rect x="9.5" y="5.5" width="2" height="2" fill="#17150F" /></g>
      <rect className="lid" x="4" y="5" width="3" height="1" fill={c.lid} /><rect className="lid" x="9" y="5" width="3" height="1" fill={c.lid} />
      <rect x="7" y="9" width="2" height="1" fill="#17150F" /><rect x="0" y="12" width="16" height="1" fill="#17150F" />
    </svg>
  );
}

/** The big pair of eyes at the bottom of the home page. They watch the pointer wherever it is on the page. */
export function Eyes() {
  const ref = useLook<HTMLDivElement>(420);
  return (<div ref={ref} className="eyes" aria-hidden="true"><div className="eye"><i /></div><div className="eye"><i /></div></div>);
}

/** The small square face on a leaderboard row. */
export function Face({ color }: { color: string }) {
  const ref = useLook<HTMLSpanElement>(240);
  return (<span ref={ref} className="face" aria-hidden="true" style={{ background: color }}><i /><i /></span>);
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
