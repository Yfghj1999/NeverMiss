import { z } from 'zod';

// longueur max d'un commentaire (même limite que FavoriteModal.vue côté front)
export const MAX_COMMENT = 280;

export const favoriteSchema = z.object({
    tmdbId: z.int().positive(),
    type: z.enum(['movie', 'tv']),
    title: z.string().trim().min(1, 'title requis'),
    poster: z.url().nullable().default(null),
    rating: z.int().min(0).max(5).default(0),
    comment: z.string().max(MAX_COMMENT).default(''),
});

// PATCH = modification partielle : chaque champ est facultatif, mais au moins un est requis
export const favoriteUpdateSchema = z.object({
    rating: z.int().min(0).max(5).optional(),
    comment: z.string().trim().max(MAX_COMMENT).optional(),
}).refine((data) => data.rating !== undefined || data.comment !== undefined, {
    message: 'rien à modifier : envoyer rating et/ou comment',
});

export const favoriteIdSchema = z.object({
    id: z.coerce.number().int().positive(),
});
