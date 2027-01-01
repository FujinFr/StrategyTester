// Hyperliquid sends its figures as decimal strings; '' must not pass for 0.
import { z } from 'zod';

export const decimal = z.string().refine((s) => s.trim() !== '' && Number.isFinite(Number(s)), 'not a number');
