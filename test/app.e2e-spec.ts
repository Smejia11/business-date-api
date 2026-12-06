import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { createValidationPipe } from './../src/validation.pipe';

describe('GET /api/v1/business-date (e2e)', () => {
  let app: INestApplication<App>;
  const url = '/api/v1/business-date';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(createValidationPipe());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('200: suma días y horas saltando Jueves y Viernes Santo', () => {
    return request(app.getHttpServer())
      .get(url)
      .query({ date: '2025-04-10T15:00:00Z', days: 5, hours: 4 })
      .expect(200)
      .expect({ date: '2025-04-21T20:00:00Z' });
  });

  it('400: sin parámetros', () => {
    return request(app.getHttpServer()).get(url).expect(400).expect({
      error: 'InvalidParameters',
      message: "You must provide at least 'date' 'days' or 'hours'.",
    });
  });

  it('400: days fuera de rango', () => {
    return request(app.getHttpServer())
      .get(url)
      .query({ days: 31 })
      .expect(400)
      .expect({
        error: 'InvalidParameters',
        message: 'days cannot be greater than 30',
      });
  });

  it('400: date no es ISO 8601', () => {
    return request(app.getHttpServer())
      .get(url)
      .query({ date: 'abc' })
      .expect(400)
      .expect((res) => {
        expect(res.body).toMatchObject({ error: 'InvalidParameters' });
      });
  });
});
