import jwt from 'jsonwebtoken';

// middleware pour s'authentifier
export function authenticate(req, res, next) {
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
