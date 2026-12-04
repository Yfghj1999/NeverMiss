import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import meRouter from './favorite.js';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { createUser, login, saveRefreshToken, getRefreshToken } from './database/database.js';
import { validate, registerSchema, loginSchema, refreshSchema, searchSchema } from './validation.js';
import path from 'node:path';
import { notFound, errorHandler } from './errorHandlers.js';

// config des variables d'environnement
dotenv.config({ path: '../.env'});
// Initialisation serveur
const app = express();
const authRouter = express.Router();
const mediaRouter = express.Router();
app.use(express.json());
// config port d'écoute
const PORT = process.env.PORT ?? 3000;
// Sécurité
app.use(cors());
// Documentation de l'API : page HTML autonome générée depuis openapi.yaml (npm run docs:build).
// sendFile plutôt que express.static : static redirige /docs vers /docs/, ce qui casse
// en production derrière nginx (la redirection perdrait le préfixe /api).
app.get('/docs', (req, res) => {
    res.sendFile(path.join(import.meta.dirname, 'docs', 'index.html'));
});
// cache en RAM
const cache = new Map();
const TTL = 10 * 60 * 1000; // 10m * 60s * 1000ms
// création des routes
app.use('/auth', authRouter);
app.use('/media', mediaRouter);
app.use('/me', authenticate, meRouter);
app.use(notFound); // doit être après toutes les routes
app.use(errorHandler); // doit être après toutes les routes et après notFound

// middleware pour s'authentifier
function authenticate(req, res, next) {
    // header attendu : "Authorization: Bearer <token>"
    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) {
        return res.status(401).json({ error: 'token manquant' });
    }
    try {
        const payload = jwt.verify(token, process.env.JWT_SECRET);
        req.user = {id: payload.userId}; // disponible dans la route
        next();
    } catch {
        return res.status(401).json({ error: 'token invalide ou expiré' });
    }
}

// génère un access token + un refresh token, et enregistre le refresh token en base
async function generateTokens(userId) {
    const accessToken = jwt.sign({userId}, process.env.JWT_SECRET, {expiresIn: '15m'});
    const refreshToken = jwt.sign(
        {userId, jti: crypto.randomUUID()}, // jti rend chaque refresh token unique
        process.env.JWT_REFRESH_SECRET, // secret DIFFÉRENT de l'access token
        {expiresIn: '7d'}
    );
    await saveRefreshToken(userId, refreshToken); // écrase l'ancien pour la rotation
    return {accessToken, refreshToken};
}

authRouter.post('/register', validate({body: registerSchema}), async (req, res, next) => {
    const {email, password} = req.body;

    try {
        const createUserReturn = await createUser(email, password);
        if (!createUserReturn) {
            return res.status(409).json({error: "email déjà utilisé"});
        }
        const user = email.split("@")[0];
        res.status(201).json({message: `bienvenue sur notre site ${user}`});
    } catch (err) {
        return next(err); // le middleware d'erreur centralisé journalise et répond
    }   
});

authRouter.post('/login', validate({ body: loginSchema }), async (req, res, next) => {
    const {email, password} = req.body;
    
    // const cleanEmail = email.trim().toLowerCase();
    try {
        const {success, msg, userId} = await login(email, password);
        if (!success) {
            return res.status(401).json({error: msg});
        }
        const {accessToken, refreshToken} = await generateTokens(userId);
        res.status(200).json({accessToken, refreshToken, message: msg});
    } catch (err) {
        return next(err); // le middleware d'erreur centralisé journalise et répond
    }
});

authRouter.post('/refresh', async (req, res, next) => {
    // le refresh token est attendu dans le body 
    const parsed = refreshSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
        return res.status(401).json({error: 'refresh token manquant'});
    }
    const {refreshToken} = parsed.data;

    // vérifie la signature et l'expiration
    let payload;
    try {
        payload = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    } catch {
        return res.status(401).json({error: 'refresh token invalide ou expiré'});
    }

    try {
        // vérifie que c'est bien le token courant de cet utilisateur
        const storedToken = await getRefreshToken(payload.userId);
        if (storedToken !== refreshToken) {
            return res.status(401).json({error: 'refresh token révoqué ou déjà utilisé'});
        }
        // rotation : nouvelle paire de tokens, l'ancien refresh token est écrasé en base
        const tokens = await generateTokens(payload.userId);
        res.status(200).json(tokens);
    } catch (err) {
        return next(err); // le middleware d'erreur centralisé journalise et répond
    }
});

authRouter.post('/logout', validate({ body: refreshSchema }), async (req, res, next) => {
    const {refreshToken} = req.body;

    // sans signature valide, on ne fait pas confiance au userId du token
    let payload;
    try {
        payload = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    } catch {
        return res.status(401).json({error: 'refresh token invalide ou expiré'});
    }

    try {
        // on ne révoque que le token COURANT 
        const storedToken = await getRefreshToken(payload.userId);
        if (storedToken === refreshToken) {
            await saveRefreshToken(payload.userId, null);
        }
        // 204 dans tous les cas : ce refresh token n'est plus utilisable (idempotent)
        res.status(204).end();
    } catch (err) {
        return next(err); // le middleware d'erreur centralisé journalise et répond
    }
});

mediaRouter.get('/search', validate({ query: searchSchema }), async (req, res, next) => {
    const start = performance.now();
    try {
        const {q} = req.query;
        const key = q.toLowerCase();
        const hit = cache.get(key);
        if (hit && (Date.now() - hit.time) < TTL) {
            console.log(`Temps de réponse avec cache : ${performance.now() - start} ms`);
            return res.json(hit.data);
        }
        const params = new URLSearchParams({ query: q, language: 'fr-FR' });
        const TMDBres = await fetch(`https://api.themoviedb.org/3/search/multi?${params}`, {
            headers: {Authorization: `Bearer ${process.env.API_READ_ACCESS_TOKEN}`}
        });

        if (!TMDBres.ok) return res.status(502).json({error: `TMDB a répondu ${TMDBres.status}`});
        const data = await TMDBres.json();
        const media = data.results
            .filter((m) => m.media_type === 'movie' || m.media_type === 'tv')
            .map(toMedia);
        if (cache.size >= 500) cache.delete(cache.keys().next().value); // supprime la plus ancienne
        cache.delete(key);
        cache.set(key, {data: media, time: Date.now()});
        console.log(`Temps de réponse sans cache : ${performance.now() - start} ms`);
        res.json(media);
    } catch (err) {
        return next(err); // le middleware d'erreur centralisé journalise et répond
    }
});

const IMG_BASE = 'https://image.tmdb.org/t/p/w500';
const toMedia = (m) => ({
    id: m.id,
    type: m.media_type,                              
    title: m.title ?? m.name,                      
    overview: m.overview,
    releaseDate: m.release_date ?? m.first_air_date,
    rating: m.vote_average,
    poster: m.poster_path ? IMG_BASE + m.poster_path : null,
});


export { app };

// Vitest définit VITEST pendant les tests : là, on n'ouvre pas de vrai port.
// (L'ancienne vérification via process.argv[1] échouait sous PM2 en production :
// PM2 lance son propre script qui importe index.js, donc app.listen n'était jamais appelé.)
if (!process.env.VITEST) {
    app.listen(PORT, () => {
        console.log(`Serveur démarré sur http://localhost:${PORT}`);
    });
}
