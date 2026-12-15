// Made By Ritesh Rana, contact@riteshrana.engineer
// Shared "All time / This week" tab switch (WAI-ARIA tabs pattern), used by
// the leaderboard page and the in-game Top 10 panel.
export const PERIODS = Object.freeze(['alltime', 'weekly']);

/** Which tab a key press selects, or null if the key is not a tab key. */
export function nextTab(current, key, order) {
  const i = order.indexOf(current);
  switch (key) {
    case 'ArrowRight': return order[(i + 1) % order.length];
    case 'ArrowLeft': return order[(i - 1 + order.length) % order.length];
    case 'Home': return order[0];
    case 'End': return order[order.length - 1];
    default: return null;
  }
}

/**
 * Wires buttons with role="tab" and data-period to a panel.
 * periods lists the tabs in order (default All time, This week); the
 * leaderboard page adds 'lastweek'.
 * onChange(period) runs whenever the selection changes (not on setup).
 * Returns {select(period, {focus}), period}.
 */
export function periodTabs({ tabs, panel, initial = 'alltime', periods = PERIODS, onChange }) {
  let current = periods.includes(initial) ? initial : 'alltime';

  function paint(focus) {
    for (const tab of tabs) {
      const selected = tab.dataset.period === current;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected) {
        panel?.setAttribute('aria-labelledby', tab.id);
        if (focus) tab.focus();
      }
    }
  }

  function select(period, { focus = false } = {}) {
    if (!periods.includes(period)) return;
    const changed = period !== current;
    current = period;
    paint(focus);
    if (changed) onChange(current);
  }

  for (const tab of tabs) {
    tab.addEventListener('click', () => select(tab.dataset.period));
    tab.addEventListener('keydown', event => {
      const next = nextTab(current, event.key, periods);
      if (!next) return;
      // Keep arrow keys away from page-level handlers (such as game controls).
      event.preventDefault();
      event.stopPropagation();
      select(next, { focus: true });
    });
  }
  paint(false);
  return { select, get period() { return current; } };
}
