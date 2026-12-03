import { z } from 'zod';

// messages d'erreur par défaut en français
z.config(z.locales.fr());

// email nettoyé (espaces, majuscules) PUIS vérifié
const email = z.string().trim().toLowerCase().pipe(z.email('email invalide'));

export const registerSchema = z.object({
    email,
    // bcrypt ignore tout ce qui dépasse 72 octets
    password: z.string().min(8, 'le mot de passe doit faire au moins 8 caractères').max(72),
});

export const loginSchema = z.object({
    email,
    password: z.string().min(1, 'mot de passe requis'), // pas de règle de longueur au login
});

export const refreshSchema = z.object({
    refreshToken: z.string().min(1),
});

export const searchSchema = z.object({
    q: z.string().trim().min(1, 'paramètre q requis').max(100),
});

export const favoriteSchema = z.object({
    tmdbId: z.int().positive(),
    type: z.enum(['movie', 'tv']),
    title: z.string().trim().min(1, 'title requis'),
    poster: z.url().nullable().default(null),
    rating: z.int().min(0).max(5).default(0),
    comment: z.string().max(280).default(''),
});

export const favoriteIdSchema = z.object({
    id: z.coerce.number().int().positive(), 
});

// Middleware validate({ body: schema }) ou { query: ... } ou { params: ... }
export const validate = (schemas) => (req, res, next) => {
    for (const [source, schema] of Object.entries(schemas)) {
        const result = schema.safeParse(req[source]);
        if (!result.success) {
            const message = result.error.issues
                .map((issue) => `${issue.path.join('.')} : ${issue.message}`)
                .join(', ');
            return res.status(400).json({ error: message });
        }
        req[source] = result.data; // la route reçoit les données nettoyées
    }
    next();
};