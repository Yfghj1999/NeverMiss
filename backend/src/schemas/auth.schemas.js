import { z } from 'zod';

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
