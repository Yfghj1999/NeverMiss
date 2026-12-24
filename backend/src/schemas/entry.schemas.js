import { z } from 'zod';

// longueur max d'un commentaire (même limite que FavoriteModal.vue côté front)
export const MAX_COMMENT = 280;

// En cours, À suivre, Déjà vu, À voir (déjà sorti, à voir un jour : la wishlist)
export const STATUSES = ['watching', 'waiting', 'watched', 'wishlist'];

const progress = {
    progressSeason: z.int().positive().nullable(),  // séries TMDB ; null pour un anime
    progressEpisode: z.int().min(0),                 // dernier épisode vu (0 = pas commencé)
};

export const entrySchema = z.object({
    source: z.enum(['tmdb', 'anilist']),
    sourceId: z.int().positive(),
    type: z.enum(['movie', 'tv', 'anime']),
    title: z.string().trim().min(1, 'title requis'),
    poster: z.url().nullable().default(null),
    status: z.enum(STATUSES),
    rating: z.int().min(0).max(5).default(0),
    comment: z.string().trim().max(MAX_COMMENT).default(''),
    progressSeason: progress.progressSeason.default(null),
    progressEpisode: progress.progressEpisode.default(0),
}).refine((e) => (e.source === 'anilist') === (e.type === 'anime'), {
    message: 'type : un anime vient d’AniList, un film ou une série vient de TMDB',
}).refine((e) => e.type !== 'anime' || e.progressSeason === null, {
    message: 'progressSeason : un anime n’a pas de saison (une saison AniList = une œuvre)',
});

// PATCH = modification partielle : chaque champ est facultatif, mais au moins un est requis
export const entryUpdateSchema = z.object({
    status: z.enum(STATUSES).optional(),
    rating: z.int().min(0).max(5).optional(),
    comment: z.string().trim().max(MAX_COMMENT).optional(),
    progressSeason: progress.progressSeason.optional(),
    progressEpisode: progress.progressEpisode.optional(),
}).refine((data) => Object.keys(data).length > 0, {
    message: 'rien à modifier : envoyer status, rating, comment, progressSeason ou progressEpisode',
});

export const entryIdSchema = z.object({
    id: z.coerce.number().int().positive(),
});

export const entryListSchema = z.object({
    status: z.enum(STATUSES).optional(),
});
