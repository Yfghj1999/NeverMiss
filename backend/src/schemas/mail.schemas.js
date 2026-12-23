import { z } from 'zod';

// Types de mails qu'on peut couper : le mail d'alertes de la nuit, le récap du lundi
export const MAIL_TYPES = ['alerts', 'recap'];

// Lien de désinscription : /unsubscribe?token=…&type=alerts|recap (dans l'adresse, pas dans le corps :
// le bouton « Se désabonner » de Gmail poste sur l'adresse telle quelle)
export const unsubscribeSchema = z.object({
    token: z.string().min(1, 'token requis'),
    type: z.enum(MAIL_TYPES),
});

// Réglages : un champ ou les deux, toujours des booléens
export const settingsSchema = z.object({
    alertsEnabled: z.boolean().optional(),
    recapEnabled: z.boolean().optional(),
}).refine((s) => s.alertsEnabled !== undefined || s.recapEnabled !== undefined, {
    message: 'alertsEnabled ou recapEnabled requis',
});
