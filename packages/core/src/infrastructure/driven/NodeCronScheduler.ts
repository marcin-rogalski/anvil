import { CRON_FIELD_BOUNDS } from '../../domain/CronFields';
import type { ScheduleSpecDto } from '../dtos/ScheduleSpecDto';

type DueHandler = (scheduleId: string, scheduledAtMs: number | undefined) => void | Promise<void>;

interface WallClock {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
  readonly weekday: number;
}

interface CronRegistration {
  readonly spec: ScheduleSpecDto;
  readonly kind: 'cron';
  readonly fields: readonly string[];
  readonly tz: string | undefined;
  lastFiredKey: string | undefined;
}

interface OnceRegistration {
  readonly spec: ScheduleSpecDto;
  readonly kind: 'once';
  readonly instantMs: number;
  dispatched: boolean;
}

type Registration = CronRegistration | OnceRegistration;

// The timer half of the schedule surface: it holds registrations, ticks, and hands due
// schedules to a handler. It holds no facts, no store and no policy — what a fire means
// beyond the wall clock belongs to the driving adapter (ADR-0006).
export class NodeCronScheduler {
  // One second matches the finest cron granularity: six-field expressions count seconds.
  static readonly defaultTickIntervalMs = 1000;

  private static readonly weekdayNumbers: Readonly<Record<string, number>> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };

  readonly #registrations = new Map<string, Registration>();
  readonly #formatters = new Map<string, Intl.DateTimeFormat>();
  readonly #tickIntervalMs: number;
  readonly #now: () => Date;
  #timer: ReturnType<typeof setInterval> | undefined;
  #onDue: DueHandler | undefined;

  constructor(
    config: { tickIntervalMs?: number | undefined; now?: (() => Date) | undefined } = {},
  ) {
    this.#tickIntervalMs = config.tickIntervalMs ?? NodeCronScheduler.defaultTickIntervalMs;
    this.#now = config.now ?? (() => new Date());
  }

  register(scheduleId: string, spec: ScheduleSpecDto): void {
    const existing = this.#registrations.get(scheduleId);
    // Re-registering an unchanged spec keeps its fire state: a lifecycle fact must not
    // let a schedule that already fired this minute fire a second time.
    if (existing !== undefined && this.#sameSpec(existing.spec, spec)) {
      return;
    }
    if (spec.kind === 'cron') {
      this.#registrations.set(scheduleId, {
        spec,
        kind: 'cron',
        fields: spec.cron.trim().split(/\s+/),
        tz: spec.tz,
        lastFiredKey: undefined,
      });
      return;
    }
    this.#registrations.set(scheduleId, {
      spec,
      kind: 'once',
      instantMs: this.#onceInstantMs(spec.once, spec.tz),
      dispatched: false,
    });
  }

  #sameSpec(a: ScheduleSpecDto, b: ScheduleSpecDto): boolean {
    if (a.kind !== b.kind || a.tz !== b.tz) {
      return false;
    }
    if (a.kind === 'cron') {
      return b.kind === 'cron' && a.cron === b.cron;
    }
    return b.kind === 'once' && a.once === b.once;
  }

  unregister(scheduleId: string): void {
    this.#registrations.delete(scheduleId);
  }

  start(onDue: DueHandler): void {
    if (this.#timer !== undefined) {
      throw new Error('the scheduler is already started');
    }
    this.#onDue = onDue;
    this.#timer = setInterval(() => this.#onTick(), this.#tickIntervalMs);
    // A scheduler alone must not hold the process open: the Electron main is held by its
    // window, and a vitest worker has to be able to exit.
    this.#timer.unref();
  }

  stop(): void {
    if (this.#timer !== undefined) {
      clearInterval(this.#timer);
      this.#timer = undefined;
    }
    this.#onDue = undefined;
  }

  #onTick(): void {
    const now = this.#now();
    for (const [scheduleId, registration] of this.#registrations) {
      if (registration.kind === 'once') {
        if (registration.dispatched || now.getTime() < registration.instantMs) {
          continue;
        }
        registration.dispatched = true;
        void this.#onDue?.(scheduleId, registration.instantMs);
        continue;
      }
      const clock = this.#wallClock(now, registration.tz);
      const key = this.#firedKey(clock, registration.fields.length === 6);
      if (key === registration.lastFiredKey) {
        continue;
      }
      if (!this.#cronMatches(registration.fields, clock)) {
        continue;
      }
      registration.lastFiredKey = key;
      void this.#onDue?.(scheduleId, undefined);
    }
  }

  // The once string is wall clock in the schedule's zone; without a zone it is the
  // system's, and an explicit Z or offset makes it an instant already. Two offset passes
  // converge across a DST shift.
  #onceInstantMs(once: string, tz: string | undefined): number {
    if (tz === undefined || /(?:Z|[+-]\d{2}:?\d{2})$/.test(once)) {
      return Date.parse(once);
    }
    const wallAsUtc = Date.parse(`${once}Z`);
    if (Number.isNaN(wallAsUtc)) {
      return Number.NaN;
    }
    let instant = wallAsUtc;
    for (let pass = 0; pass < 2; pass += 1) {
      instant = wallAsUtc - this.#offsetMs(instant, tz);
    }
    return instant;
  }

  #offsetMs(instant: number, tz: string): number {
    const clock = this.#wallClock(new Date(instant), tz);
    const wallAsUtc = Date.UTC(
      clock.year,
      clock.month - 1,
      clock.day,
      clock.hour,
      clock.minute,
      clock.second,
    );
    return wallAsUtc - instant;
  }

  #wallClock(now: Date, tz: string | undefined): WallClock {
    const parts = this.#formatterFor(tz).formatToParts(now);
    const value = (type: Intl.DateTimeFormatPartTypes): number =>
      Number(parts.find((part) => part.type === type)?.value);
    return {
      year: value('year'),
      month: value('month'),
      day: value('day'),
      hour: value('hour'),
      minute: value('minute'),
      second: value('second'),
      weekday:
        NodeCronScheduler.weekdayNumbers[
          parts.find((part) => part.type === 'weekday')?.value ?? ''
        ] ?? 0,
    };
  }

  #formatterFor(tz: string | undefined): Intl.DateTimeFormat {
    const key = tz ?? '';
    const cached = this.#formatters.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
    });
    this.#formatters.set(key, formatter);
    return formatter;
  }

  // The dedup key is the wall-clock time at the expression's own granularity: a five-field
  // cron fires once per matching minute, a six-field one once per matching second.
  #firedKey(clock: WallClock, withSeconds: boolean): string {
    const pad = (value: number): string => String(value).padStart(2, '0');
    const seconds = withSeconds ? `:${pad(clock.second)}` : '';
    return (
      `${clock.year}-${pad(clock.month)}-${pad(clock.day)}` +
      `T${pad(clock.hour)}:${pad(clock.minute)}${seconds}`
    );
  }

  #cronMatches(fields: readonly string[], clock: WallClock): boolean {
    const values =
      fields.length === 6
        ? [clock.second, clock.minute, clock.hour, clock.day, clock.month, clock.weekday]
        : [clock.minute, clock.hour, clock.day, clock.month, clock.weekday];
    const bounds = fields.length === 6 ? CRON_FIELD_BOUNDS : CRON_FIELD_BOUNDS.slice(1);
    const weekdayIndex = fields.length - 1;
    return fields.every((field, index) => {
      if (field === '*') {
        return true;
      }
      const value = values[index] ?? 0;
      if (index === weekdayIndex) {
        return this.#weekdayMatches(field, value);
      }
      const [min, max] = bounds[index] ?? [0, 59];
      return this.#fieldMatches(field, value, min, max);
    });
  }

  // Cron day-of-week runs 0-7 with 7 also meaning Sunday; JS weekday is 0-6. Testing 7
  // as well keeps "7", "0" and ranges like "1-7" all agreeing on Sunday.
  #weekdayMatches(field: string, weekday: number): boolean {
    return (
      this.#fieldMatches(field, weekday, 0, 7) ||
      (weekday === 0 && this.#fieldMatches(field, 7, 0, 7))
    );
  }

  #fieldMatches(field: string, value: number, min: number, max: number): boolean {
    return field.split(',').some((part) => this.#partMatches(part, value, min, max));
  }

  #partMatches(part: string, value: number, min: number, max: number): boolean {
    const [range, stepText] = part.split('/');
    const step = stepText === undefined ? 1 : Number(stepText);
    if (!Number.isInteger(step) || step < 1) {
      return false;
    }
    let from = min;
    let to = max;
    if (range !== undefined && range !== '*') {
      const match = /^(\d+)(?:-(\d+))?$/.exec(range);
      if (match === null) {
        return false;
      }
      from = Number(match[1]);
      to = match[2] === undefined ? (stepText === undefined ? from : max) : Number(match[2]);
    }
    if (value < from || value > to) {
      return false;
    }
    return (value - from) % step === 0;
  }
}
