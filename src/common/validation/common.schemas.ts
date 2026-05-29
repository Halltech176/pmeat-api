import { z } from 'zod';

const personNamePattern = /^[A-Za-z][A-Za-z' -]*$/;
const labelPattern = /^[A-Za-z0-9][A-Za-z0-9'&().,/_ -]*$/;

export const personNameSchema = z
  .string()
  .trim()
  .min(2)
  .max(70)
  .regex(personNamePattern, 'Name can contain only letters, spaces, hyphens, and apostrophes');

export const labelSchema = z
  .string()
  .trim()
  .min(2)
  .max(120)
  .regex(labelPattern, 'Value contains unsupported characters');

export const descriptionSchema = z.string().trim().min(3).max(500);

export const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9][0-9\s().-]{7,19}$/, 'Invalid phone number');

export const urlSchema = z.string().trim().url().max(2048);
