import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { DateTime } from 'luxon';
import Holidays from 'date-holidays';
import { IBusinessDateService } from '../domain/businessDay';

const ZONE = 'America/Bogota';

/** Tramos de la jornada, en minutos desde medianoche: 08:00–12:00 y 13:00–17:00. */
const WORK_BLOCKS: ReadonlyArray<readonly [number, number]> = [
  [8 * 60, 12 * 60],
  [13 * 60, 17 * 60],
];
const DAY_START = WORK_BLOCKS[0][0];
const DAY_END = WORK_BLOCKS[WORK_BLOCKS.length - 1][1];

const minutesOfDay = (dt: DateTime): number => dt.hour * 60 + dt.minute;

const atMinutes = (dt: DateTime, minutes: number): DateTime =>
  dt.set({
    hour: Math.floor(minutes / 60),
    minute: minutes % 60,
    second: 0,
    millisecond: 0,
  });

@Injectable()
export class BusinessDateService extends IBusinessDateService {
  private readonly hd = new Holidays('CO');

  private isBusinessDay(dt: DateTime): boolean {
    const isWeekend = dt.weekday > 5;
    // date-holidays evalúa el instante en la zona horaria de Colombia.
    const isHoliday = Boolean(this.hd.isHoliday(dt.toJSDate()));
    return !isWeekend && !isHoliday;
  }

  private previousBusinessDayEnd(dt: DateTime): DateTime {
    let d = dt.minus({ days: 1 });
    while (!this.isBusinessDay(d)) d = d.minus({ days: 1 });
    return atMinutes(d, DAY_END);
  }

  private nextBusinessDayStart(dt: DateTime): DateTime {
    let d = dt.plus({ days: 1 });
    while (!this.isBusinessDay(d)) d = d.plus({ days: 1 });
    return atMinutes(d, DAY_START);
  }

  /**
   * Si la fecha cae fuera de la jornada, la lleva hacia atrás al momento
   * laboral más cercano: fin de semana, festivo o antes de las 08:00 → 17:00
   * del día hábil anterior; después de las 17:00 → 17:00; almuerzo → 12:00.
   */
  normalize(dt: DateTime): DateTime {
    const d = dt.set({ second: 0, millisecond: 0 });
    if (!this.isBusinessDay(d)) return this.previousBusinessDayEnd(d);

    const m = minutesOfDay(d);
    if (m < DAY_START) return this.previousBusinessDayEnd(d);
    if (m > DAY_END) return atMinutes(d, DAY_END);
    const [, morningEnd] = WORK_BLOCKS[0];
    const [afternoonStart] = WORK_BLOCKS[1];
    if (m > morningEnd && m < afternoonStart) return atMinutes(d, morningEnd);
    return d;
  }

  /** Avanza días hábiles conservando la hora (ya normalizada). */
  private addBusinessDays(start: DateTime, days: number): DateTime {
    let d = start;
    let remaining = days;
    while (remaining > 0) {
      d = d.plus({ days: 1 });
      if (this.isBusinessDay(d)) remaining--;
    }
    return d;
  }

  /** Consume minutos hábiles tramo a tramo, saltando almuerzo, noches y días no hábiles. */
  private addBusinessHours(start: DateTime, hours: number): DateTime {
    let d = start;
    let remaining = hours * 60;
    while (remaining > 0) {
      const m = minutesOfDay(d);
      const block = WORK_BLOCKS.find(([from, to]) => m >= from && m < to);
      if (!block) {
        const next = WORK_BLOCKS.find(([from]) => from > m);
        d = next ? atMinutes(d, next[0]) : this.nextBusinessDayStart(d);
        continue;
      }
      const step = Math.min(remaining, block[1] - m);
      d = d.plus({ minutes: step });
      remaining -= step;
    }
    return d;
  }

  calculate(days?: number, hours?: number, date?: string): Promise<string> {
    if (!date && !hours && !days) {
      throw new BadRequestException({
        error: 'InvalidParameters',
        message: "You must provide at least 'date' 'days' or 'hours'.",
      });
    }
    const start = date
      ? DateTime.fromISO(date, { zone: 'utc' }).setZone(ZONE)
      : DateTime.now().setZone(ZONE);

    let current = this.normalize(start);
    if (days) current = this.addBusinessDays(current, days);
    if (hours) current = this.addBusinessHours(current, hours);

    const res = current.setZone('UTC').toISO({ suppressMilliseconds: true });

    if (!res)
      throw new InternalServerErrorException({
        error: 'Internal Server Error',
        message: 'Failed implementation',
      });

    return Promise.resolve(res);
  }
}
