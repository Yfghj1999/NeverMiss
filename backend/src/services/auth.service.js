import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import * as db from '../../database/database.js';

// Logique d'authentification, sans req/res : la route choisit le code HTTP.
// Un échec prévu renvoie { success: false, msg } ; une erreur inattendue (base...) est levée
// et arrive au middleware d'erreur centralisé.

// génère un access token + un refresh token, et enregistre le refresh token en base
export async function generateTokens(userId) {
    const accessToken = jwt.sign({userId}, process.env.JWT_SECRET, {expiresIn: '15m'});
    const refreshToken = jwt.sign(
        {userId, jti: crypto.randomUUID()}, // jti rend chaque refresh token unique
        process.env.JWT_REFRESH_SECRET, // secret DIFFÉRENT de l'access token
        {expiresIn: '7d'}
    );
    await db.saveRefreshToken(userId, refreshToken); // écrase l'ancien pour la rotation
    return {accessToken, refreshToken};
}

// renvoie l'id du nouvel utilisateur, ou false si l'email est déjà utilisé
export async function register(email, password) {
    return db.createUser(email, password);
}

// renvoie { success, msg } et, si la connexion réussit, la paire de tokens
export async function login(email, password) {
    const {success, msg, userId} = await db.login(email, password);
    if (!success) {
        return {success, msg};
    }
    const {accessToken, refreshToken} = await generateTokens(userId);
    return {success, msg, accessToken, refreshToken};
}

// rotation : renvoie une nouvelle paire de tokens si le refresh token est le token courant
export async function refresh(refreshToken) {
    // vérifie la signature et l'expiration
    let payload;
    try {
        payload = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    } catch {
        return {success: false, msg: 'refresh token invalide ou expiré'};
    }

    // vérifie que c'est bien le token courant de cet utilisateur
    const storedToken = await db.getRefreshToken(payload.userId);
    if (storedToken !== refreshToken) {
        return {success: false, msg: 'refresh token révoqué ou déjà utilisé'};
    }
    // rotation : nouvelle paire de tokens, l'ancien refresh token est écrasé en base
    const {accessToken, refreshToken: newRefreshToken} = await generateTokens(payload.userId);
    return {success: true, accessToken, refreshToken: newRefreshToken};
}

// révoque le refresh token s'il est le token courant de l'utilisateur
export async function logout(refreshToken) {
    // sans signature valide, on ne fait pas confiance au userId du token
    let payload;
    try {
        payload = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    } catch {
        return {success: false, msg: 'refresh token invalide ou expiré'};
    }

    // on ne révoque que le token COURANT
    const storedToken = await db.getRefreshToken(payload.userId);
    if (storedToken === refreshToken) {
        await db.saveRefreshToken(payload.userId, null);
    }
    return {success: true};
}
