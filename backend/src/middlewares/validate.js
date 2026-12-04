import { z } from 'zod';

// messages d'erreur par défaut en français (réglage global de Zod, valable pour tous les schémas)
z.config(z.locales.fr());

// Middleware validate({ body: schema }) ou { query: ... } ou { params: ... }
export const validate = (schemas) => (req, res, next) => {
    for (const [source, schema] of Object.entries(schemas)) {
        const result = schema.safeParse(req[source]);
        if (!result.success) {
            const message = result.error.issues
                // une règle sur l'objet entier (refine) n'a pas de champ : message seul
                .map((issue) => issue.path.length
                    ? `${issue.path.join('.')} : ${issue.message}`
                    : issue.message)
                .join(', ');
            return res.status(400).json({ error: message });
        }
        req[source] = result.data; // la route reçoit les données nettoyées
    }
    next();
};
