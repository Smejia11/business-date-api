import { BadRequestException, ValidationPipe } from '@nestjs/common';

/** Pipe global: convierte tipos, elimina parámetros desconocidos y unifica el error 400. */
export const createValidationPipe = (): ValidationPipe =>
  new ValidationPipe({
    whitelist: true,
    transform: true,
    exceptionFactory: (validationErrors = []) => {
      const details = validationErrors
        .map((err) => Object.values(err.constraints || {}).join(', '))
        .join('; ');
      return new BadRequestException({
        error: 'InvalidParameters',
        message: details || 'Invalid input parameters',
      });
    },
  });
