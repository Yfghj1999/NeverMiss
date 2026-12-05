import { z } from 'zod';

export const searchSchema = z.object({
    q: z.string().trim().min(1, 'paramètre q requis').max(100),
});

// GET /media/:source/:id — anime : id AniList ; série : id TMDB
export const workParamsSchema = z.object({
    source: z.enum(['anilist', 'tmdb']),
    id: z.coerce.number().int().positive(),
});

// GET /media/:source/:id/episodes/:number?season= — season obligatoire pour une série TMDB
export const episodeParamsSchema = workParamsSchema.extend({
    number: z.coerce.number().int().positive(),
});

export const episodeQuerySchema = z.object({
    season: z.coerce.number().int().positive().optional(),
});
