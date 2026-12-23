// Gabarit commun des mails (alertes, récap) : une version texte et une version HTML sobre.
// HTML volontairement simple : fond clair (les mails sombres passent mal dans beaucoup de messageries),
// une colonne, styles écrits dans les balises (les messageries ignorent souvent <style>),
// ni image distante ni police externe (elles coûtent des points anti-spam).

const appUrl = () => process.env.APP_URL ?? 'https://nevermiss.emaigne.fr';

// Tout texte qui vient des sources (titres AniList, TMDB…) passe par ici avant d'entrer dans le HTML
export function escapeHtml(text) {
    return String(text)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

/** Adresse d'une page du site : appLink('/en-cours') */
export const appLink = (path) => `${appUrl()}${path}`;

/** Lien du pied de mail : page de confirmation (un antivirus qui ouvre le lien ne désinscrit pas) */
export function unsubscribeUrl(user, type) {
    return appLink(`/desinscription?token=${encodeURIComponent(user.unsubscribeToken)}&type=${type}`);
}

/** En-têtes reconnus par Gmail & co : bouton « Se désabonner » qui coupe en un clic (POST direct) */
export function unsubscribeHeaders(user, type) {
    const url = appLink(`/api/unsubscribe?token=${encodeURIComponent(user.unsubscribeToken)}&type=${type}`);
    return { 'List-Unsubscribe': `<${url}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' };
}

/**
 * @param {{ heading: string, sections: Array<{ title: string, lines: string[] }>,
 *           action: { label: string, url: string }, footer: Array<{ label: string, url: string }> }} mail
 * @returns {{ text: string, html: string }}
 */
export function renderMail({ heading, sections, action, footer }) {
    const text = [
        heading,
        '',
        ...sections.flatMap(({ title, lines }) => [title, ...lines.map((line) => `  • ${line}`), '']),
        `${action.label} : ${action.url}`,
        '—',
        footer.map(({ label, url }) => `${label} : ${url}`).join('\n'),
    ].join('\n');

    const sectionHtml = sections.map(({ title, lines }) => `
      <h2 style="margin:24px 0 8px;font-size:15px;color:#5b4fd6;">${escapeHtml(title)}</h2>
      <ul style="margin:0;padding-left:20px;">
        ${lines.map((line) => `<li style="margin:6px 0;">${escapeHtml(line)}</li>`).join('')}
      </ul>`).join('');

    const html = `<!doctype html>
<html lang="fr">
<body style="margin:0;padding:0;background:#f4f4f7;">
  <div style="max-width:560px;margin:0 auto;padding:24px 16px;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;font-size:15px;line-height:1.5;color:#1d1f26;">
    <p style="margin:0 0 4px;font-size:20px;font-weight:800;">never<span style="color:#5b4fd6;">miss</span></p>
    <h1 style="margin:0;font-size:17px;font-weight:600;">${escapeHtml(heading)}</h1>
    ${sectionHtml}
    <p style="margin:28px 0;">
      <a href="${escapeHtml(action.url)}" style="display:inline-block;padding:10px 18px;border-radius:10px;background:#5b4fd6;color:#ffffff;text-decoration:none;font-weight:600;">${escapeHtml(action.label)}</a>
    </p>
    <p style="margin:0;font-size:12px;color:#6b6f7b;">
      ${footer.map(({ label, url }) => `<a href="${escapeHtml(url)}" style="color:#6b6f7b;">${escapeHtml(label)}</a>`).join(' · ')}
    </p>
  </div>
</body>
</html>`;

    return { text, html };
}
