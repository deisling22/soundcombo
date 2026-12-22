export interface Fix {
  latitude: number;
  longitude: number;
  accuracy: number;
  /** m/s; null when the device does not report it. */
  speed: number | null;
  /** Milliseconds. */
  timestamp: number;
}

const STANDSTILL_KMH = 0.8;
const MAX_FALLBACK_ACCURACY_M = 50;
const FALLBACK_WINDOW_MS = 3000;
const STALE_MS = 6000;

export function distanceMeters(a: Fix, b: Fix): number {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLon = (b.longitude - a.longitude) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export class SpeedTracker {
  private history: Fix[] = [];
  private kmh = 0;
  private receivedAt = -Infinity;

  reset() {
    this.history = [];
    this.kmh = 0;
    this.receivedAt = -Infinity;
  }

  add(fix: Fix, now: number) {
    this.receivedAt = now;
    if (fix.speed !== null && Number.isFinite(fix.speed) && fix.speed >= 0) {
      this.history = [fix];
      this.set(fix.speed * 3.6);
      return;
    }
    if (fix.accuracy > MAX_FALLBACK_ACCURACY_M) return;

    this.history = this.history.filter((f) => fix.timestamp - f.timestamp <= FALLBACK_WINDOW_MS * 2);
    this.history.push(fix);
    // Newest fix that is at least a window old, else the oldest one available.
    const reference =
      this.history.filter((f) => fix.timestamp - f.timestamp >= FALLBACK_WINDOW_MS).pop() ??
      this.history[0];
    const seconds = (fix.timestamp - reference.timestamp) / 1000;
    if (seconds < 0.8) return;
    const meters = distanceMeters(reference, fix);
    // Position jitter while standing must not rev the engine.
    this.set(meters < Math.min(3, fix.accuracy * 0.2) ? 0 : (meters / seconds) * 3.6);
  }

  /** Current speed in km/h; falls back to 0 once the signal is lost. */
  current(now: number): number {
    return this.isStale(now) ? 0 : this.kmh;
  }

  isStale(now: number): boolean {
    return now - this.receivedAt > STALE_MS;
  }

  private set(kmh: number) {
    this.kmh = kmh < STANDSTILL_KMH ? 0 : kmh;
  }
}
