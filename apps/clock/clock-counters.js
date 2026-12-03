// Keep the start instant, not a tick count: a throttled tab can still show the right elapsed time.
export class ClockCounters {
  constructor() {
    this.stopwatch = { base: 0, start: null };
    this.timer = { base: 0, start: null };
  }
  value(kind, now) {
    const s = this[kind];
    const delta = s.start === null ? 0 : Math.max(0, now - s.start);
    return kind === 'timer' ? Math.max(0, s.base - delta) : s.base + delta;
  }
  toggle(kind, now, seconds) {
    const s = this[kind];
    if (s.start !== null) {
      s.base = this.value(kind, now);
      s.start = null;
    } else {
      if (kind === 'timer' && s.base === 0) {
        if (!Number.isInteger(seconds) || seconds < 1 || seconds > 86400) return false;
        s.base = seconds * 1000;
      }
      s.start = now;
    }
    return true;
  }
  reset(kind) { this[kind] = { base: 0, start: null }; }
}
