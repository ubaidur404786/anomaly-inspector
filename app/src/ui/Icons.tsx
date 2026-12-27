/** Small line icons, and one drawing for each real problem. All drawn here, so there is no image to load. */
const PATHS = {
  home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
  board: "M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z",
  target: "M12 3v4M12 17v4M3 12h4M17 12h4M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12z",
  pencil: "M4 20l1-4L16 5l3 3L8 19zM14 7l3 3",
  shield: "M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5",
  book: "M12 6c-2-2-5-2-8-2v14c3 0 6 0 8 2 2-2 5-2 8-2V4c-3 0-6 0-8 2zM12 6v14",
  bag: "M4 8h16v12H4zM9 8V5h6v3M4 13h16",
  help: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.5c0-3.5 5-3.300 5 0 0 2-2.500 2-2.500 4M12 17v.1",
  down: "M6 9l6 6 6-6",
  left: "M15 6l-6 6 6 6",
  right: "M9 6l6 6-6 6",
  play: "M8 5l11 7-11 7z",
  pause: "M8 5v14M16 5v14",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4",
  tick: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12l3 3 5-6",
  cross: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 9l6 6M15 9l-6 6",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2",
  save: "M12 4v11M7 11l5 5 5-5M4 20h16",
  net: "M5 6.500a1.500 1.500 0 1 0 0-.1M5 17.500a1.500 1.500 0 1 0 0-.1M12 12a1.500 1.500 0 1 0 0-.1M19 6.500a1.500 1.500 0 1 0 0-.1M19 17.500a1.500 1.500 0 1 0 0-.1M8 7.500l4 3.500M8 16.500l4-3.500M15 11l4-3M15 13l4 3",
  checks: "M4 6l1.500 1.500L8 5M4 12l1.500 1.500L8 11M4 18l1.500 1.500L8 17M12 6h8M12 12h8M12 18h8",
  pulse: "M3 12h4l2-6 4 13 3-9 1.500 2H21",
  gauge: "M4 17a9 9 0 1 1 16 0M12 14l4-5M12 14v.1",
  tree: "M12 4v5M12 9l-6 5M12 9l6 5M6 14v5M18 14v5M3 20h6M15 20h6M10 4h4",
  stack: "M4 8l8-4 8 4-8 4zM4 12l8 4 8-4M4 16l8 4 8-4",
  wave: "M3 14l3-3 3 3 3-8 3 10 3-5 3 2",
  pin: "M12 21s-6-6-6-11a6 6 0 0 1 12 0c0 5-6 11-6 11zM12 8.500a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3z",
  tag: "M4 4h8l8 8-8 8-8-8zM8.500 8.500v.1",
  lock: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3",
  flow: "M3 5h6v5H3zM15 5h6v5h-6zM15 15h6v5h-6zM9 7.500h6M18 10v5",
  test: "M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M8 15h8",
  alert: "M12 4l9 16H3zM12 10v4M12 17v.1",
  database: "M5 6c0-4 14-4 14 0v12c0 4-14 4-14 0zM5 6c0 4 14 4 14 0M5 12c0 4 14 4 14 0",
  file: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
} as const;
export type IconName = keyof typeof PATHS;

export const Icon = ({ name, size = 20 }: { name: IconName; size?: number }) => (
  <svg className="icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path d={PATHS[name]} /></svg>
);

/** One picture for each real problem, 120 by 84. */
export function Picture({ id }: { id: string }) {
  return (
    <svg className={`picture ${id}`} viewBox="0 0 120 84" aria-hidden="true">
      {id === "taxi" && <>
        <path className="p-soft" d="M8 66V34h14v32M26 66V20h16v46M46 66V40h12v26M72 66V26h16v40M92 66V38h16v28" />
        <g className="p-window">{[[30, 26], [36, 34], [30, 42], [76, 32], [82, 42], [12, 40], [97, 44]].map(([x, y]) => <rect key={`${x}${y}`} x={x} y={y} width="3" height="4" />)}</g>
        <g className="move"><path className="p-yellow" d="M22 66v-9l10-2 8-12h28l10 12 14 3v8z" /><path className="p-white" d="M43 46h10v9H37zM57 46h9l7 9H57z" /><rect className="p-ink" x="48" y="37" width="14" height="5" rx="1.500" /><circle className="p-ink" cx="37" cy="67" r="7" /><circle className="p-ink" cx="78" cy="67" r="7" /><circle className="p-white" cx="37" cy="67" r="2.500" /><circle className="p-white" cx="78" cy="67" r="2.500" /></g>
        <path className="p-line" d="M4 75h112" /></>}
      {id === "machine" && <>
        <path className="p-soft" d="M12 70V32h50v38zM62 70V46h44v24z" /><path className="p-line" d="M6 71h108M24 32V14h10v18" />
        <g className="turn" style={{ transformOrigin: "84px 46px" }}><path className="p-ink" d="M81 27h6l1 6 5 2 5-4 4 4-4 5 2 5 6 1v6l-6 1-2 5 4 5-4 4-5-4-5 2-1 6h-6l-1-6-5-2-5 4-4-4 4-5-2-5-6-1v-6l6-1 2-5-4-5 4-4 5 4 5-2z" /><circle className="p-white" cx="84" cy="49" r="7" /></g>
        <circle className="p-white" cx="37" cy="50" r="13" /><circle className="p-line" cx="37" cy="50" r="13" /><path className="p-hot needle" d="M37 50l8-7" style={{ transformOrigin: "37px 50px" }} /></>}
      {id === "server" && <>
        <path className="p-line" d="M10 74h100" />
        {[12, 32, 52].map((y, i) => <g key={y}><rect className={i === 1 ? "p-ink" : "p-soft"} x="28" y={y} width="64" height="17" rx="2.500" /><path className={i === 1 ? "p-pale" : "p-line"} d={`M52 ${y + 6}h32M52 ${y + 11}h22`} /><circle className={i === 1 ? "p-red blink" : "p-green"} cx="38" cy={y + 8.500} r="3.200" /></g>)}</>}
      {id === "storage" && <>
        {[6, 44, 82].map((x, i) => <g key={x}><rect className={i === 1 ? "p-ink" : "p-soft"} x={x} y="24" width="32" height="50" rx="3" />
          {[31, 41, 51, 61].map((y, k) => <g key={y}><rect className="p-white" x={x + 5} y={y} width="22" height="7" rx="1.500" /><circle className={i === 1 && k === 2 ? "p-red blink" : "p-green"} cx={x + 23} cy={y + 3.500} r="2" /></g>)}</g>)}
        <path className="p-line" d="M22 24V12h76v12M60 24V12" /></>}
      {id === "heart" && <>
        <path className="p-red beat" style={{ transformOrigin: "60px 44px" }} d="M60 74C26 52 24 34 32 24c8-9 22-7 28 5 6-12 20-14 28-5 8 10 6 28-28 50z" />
        <path className="p-trace" d="M8 46h30l5-7 5 7h5l5-22 7 38 5-16h42" /></>}
      {id === "new-patient" && <>
        <rect className="p-soft" x="28" y="10" width="58" height="66" rx="4" /><rect className="p-ink" x="46" y="5" width="22" height="10" rx="2.500" />
        <path className="p-line" d="M36 28h42M36 60h42" /><path className="p-blue" d="M36 44h9l3-9 5 17 4-8h21" />
        <circle className="p-yellow look" cx="84" cy="56" r="14" /><circle className="p-line look" cx="84" cy="56" r="14" /><path className="p-line look" strokeWidth="4" d="M94 66l10 10" /><text className="look" x="84" y="62" textAnchor="middle">?</text></>}
      {id === "more" && <>
        <path className="p-line" d="M10 74h100" />
        <rect className="p-soft" x="14" y="48" width="14" height="26" /><rect className="p-ink" x="33" y="36" width="14" height="38" /><rect className="p-soft" x="52" y="54" width="14" height="20" />
        <circle className="p-yellow" cx="92" cy="24" r="11" /><path className="p-blue" d="M14 34l20-12 20 10 18-14" /><path className="p-line" d="M78 62h28M78 54h28" /></>}
    </svg>
  );
}
