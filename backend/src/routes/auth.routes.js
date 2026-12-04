import express from 'express';
import * as authService from '../services/auth.service.js';
import { validate } from '../middlewares/validate.js';
import { registerSchema, loginSchema, refreshSchema } from '../schemas/auth.schemas.js';

const authRouter = express.Router();

authRouter.post('/register', validate({body: registerSchema}), async (req, res, next) => {
    const {email, password} = req.body;

    try {
        const createUserReturn = await authService.register(email, password);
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

    try {
        const {success, msg, accessToken, refreshToken} = await authService.login(email, password);
        if (!success) {
            return res.status(401).json({error: msg});
        }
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

    try {
        const {success, msg, accessToken, refreshToken} = await authService.refresh(parsed.data.refreshToken);
        if (!success) {
            return res.status(401).json({error: msg});
        }
        res.status(200).json({accessToken, refreshToken});
    } catch (err) {
        return next(err); // le middleware d'erreur centralisé journalise et répond
    }
});

authRouter.post('/logout', validate({ body: refreshSchema }), async (req, res, next) => {
    try {
        const {success, msg} = await authService.logout(req.body.refreshToken);
        if (!success) {
            return res.status(401).json({error: msg});
        }
        // 204 dans tous les cas : ce refresh token n'est plus utilisable (idempotent)
        res.status(204).end();
    } catch (err) {
        return next(err); // le middleware d'erreur centralisé journalise et répond
    }
});

export default authRouter;
