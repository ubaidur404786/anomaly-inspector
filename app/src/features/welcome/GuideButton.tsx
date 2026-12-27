/** The way into the guide: in the first popup, and in the middle of the bar on every page. */
export const GuideButton = ({ small, onClick }: { /** in the bar */ small?: boolean; onClick: () => void }) => (
  <button type="button" className={small ? "guide-call small" : "guide-call"} onClick={onClick}>
    <svg viewBox="0 0 44 28" aria-hidden="true"><path d="M2 17h9l4-5 4 5h4l4-14 5 22 4-8h6" /><path pathLength="1" d="M2 17h9l4-5 4 5h4l4-14 5 22 4-8h6" /></svg>
    <strong>Guide</strong>
  </button>
);
