import { Test, TestingModule } from '@nestjs/testing';
import { BusinessDateService } from './business-date.service';

describe('BusinessDateService', () => {
  let service: BusinessDateService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [BusinessDateService],
    }).compile();

    service = module.get<BusinessDateService>(BusinessDateService);
  });

  const calc = (q: { days?: number; hours?: number; date?: string }) =>
    service.calculate(q.days, q.hours, q.date);

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('horas con minutos', () => {
    it('viernes 16:30 + 1 h → lunes 08:30', async () => {
      await expect(
        calc({ hours: 1, date: '2025-09-26T21:30:00Z' }),
      ).resolves.toBe('2025-09-29T13:30:00Z');
    });

    it('11:30 + 1 h → 13:30 (salta el almuerzo)', async () => {
      await expect(
        calc({ hours: 1, date: '2025-09-23T16:30:00Z' }),
      ).resolves.toBe('2025-09-23T18:30:00Z');
    });

    it('16:00 + 1 h → 17:00 del mismo día', async () => {
      await expect(
        calc({ hours: 1, date: '2025-09-23T21:00:00Z' }),
      ).resolves.toBe('2025-09-23T22:00:00Z');
    });

    it('12:00 + 1 h → 14:00', async () => {
      await expect(
        calc({ hours: 1, date: '2025-09-23T17:00:00Z' }),
      ).resolves.toBe('2025-09-23T19:00:00Z');
    });

    it('jornada completa: 08:00 + 16 h → 17:00 del día hábil siguiente', async () => {
      await expect(
        calc({ hours: 16, date: '2025-09-23T13:00:00Z' }),
      ).resolves.toBe('2025-09-24T22:00:00Z');
    });
  });

  describe('normalización de la fecha de inicio (hacia atrás)', () => {
    it('martes 06:00 + 1 día → martes 17:00 (parte del lunes 17:00)', async () => {
      await expect(
        calc({ days: 1, date: '2025-09-23T11:00:00Z' }),
      ).resolves.toBe('2025-09-23T22:00:00Z');
    });

    it('martes 06:00 + 1 h → martes 09:00', async () => {
      await expect(
        calc({ hours: 1, date: '2025-09-23T11:00:00Z' }),
      ).resolves.toBe('2025-09-23T14:00:00Z');
    });

    it('Jueves Santo 10:00 + 1 día → lunes 17:00 (parte del miércoles 17:00)', async () => {
      await expect(
        calc({ days: 1, date: '2025-04-17T15:00:00Z' }),
      ).resolves.toBe('2025-04-21T22:00:00Z');
    });

    it('24 dic 17:00 + 2 h → 26 dic 10:00 (el 25 es festivo)', async () => {
      await expect(
        calc({ hours: 2, date: '2025-12-24T22:00:00Z' }),
      ).resolves.toBe('2025-12-26T15:00:00Z');
    });

    it('usa la fecha de Bogotá: 24 dic 20:00 (25 dic en UTC) no es festivo', async () => {
      await expect(
        calc({ hours: 1, date: '2025-12-25T01:00:00Z' }),
      ).resolves.toBe('2025-12-26T14:00:00Z');
    });

    it('descarta segundos de la fecha de entrada', async () => {
      await expect(
        calc({ hours: 1, date: '2025-09-23T14:00:45.123Z' }),
      ).resolves.toBe('2025-09-23T15:00:00Z');
    });
  });

  it('sin date, la respuesta no incluye segundos ni milisegundos', async () => {
    const res = await calc({ hours: 1 });
    expect(res).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00Z$/);
  });
});
