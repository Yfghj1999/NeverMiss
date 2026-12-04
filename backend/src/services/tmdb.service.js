// Accès à l'API externe TMDB, avec un cache en mémoire de 10 minutes.
// Renvoie { success: true, media } ou { success: false, msg } si TMDB répond une erreur ;
// une panne réseau est levée et arrive au middleware d'erreur centralisé.

// cache en RAM
const cache = new Map();
const TTL = 10 * 60 * 1000; // 10m * 60s * 1000ms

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

export async function searchMedia(q) {
    const start = performance.now();
    const key = q.toLowerCase();
    const hit = cache.get(key);
    if (hit && (Date.now() - hit.time) < TTL) {
        console.log(`Temps de réponse avec cache : ${performance.now() - start} ms`);
        return {success: true, media: hit.data};
    }
    const params = new URLSearchParams({ query: q, language: 'fr-FR' });
    const TMDBres = await fetch(`https://api.themoviedb.org/3/search/multi?${params}`, {
        headers: {Authorization: `Bearer ${process.env.API_READ_ACCESS_TOKEN}`}
    });

    if (!TMDBres.ok) return {success: false, msg: `TMDB a répondu ${TMDBres.status}`};
    const data = await TMDBres.json();
    const media = data.results
        .filter((m) => m.media_type === 'movie' || m.media_type === 'tv')
        .map(toMedia);
    if (cache.size >= 500) cache.delete(cache.keys().next().value); // supprime la plus ancienne
    cache.delete(key);
    cache.set(key, {data: media, time: Date.now()});
    console.log(`Temps de réponse sans cache : ${performance.now() - start} ms`);
    return {success: true, media};
}
