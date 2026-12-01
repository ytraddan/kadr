// Bulk discovery only: never imports images into the playable catalog automatically.
// Every candidate needs a human visual check (no poster/title card/text) and license verification.
const fs = require('node:fs');
const path = require('node:path');

const films = [
  ['The Lord of the Rings: The Fellowship of the Ring', 2001],
  ['The Lord of the Rings: The Two Towers', 2002],
  ['The Lord of the Rings: The Return of the King', 2003],
  ['Harry Potter and the Philosopher’s Stone', 2001],
  ['Harry Potter and the Chamber of Secrets', 2002],
  ['Harry Potter and the Prisoner of Azkaban', 2004],
  ['Harry Potter and the Goblet of Fire', 2005],
  ['Pirates of the Caribbean: The Curse of the Black Pearl', 2003],
  ['The Dark Knight', 2008],
  ['Batman Begins', 2005],
  ['Inception', 2010],
  ['Interstellar', 2014],
  ['The Prestige', 2006],
  ['Django Unchained', 2012],
  ['Inglourious Basterds', 2009],
  ['Pulp Fiction', 1994],
  ['The Matrix', 1999],
  ['The Matrix Reloaded', 2003],
  ['Gladiator', 2000],
  ['King Kong', 2005],
  ['Avatar', 2009],
  ['Titanic', 1997],
  ['The Avengers', 2012],
  ['Iron Man', 2008],
  ['Guardians of the Galaxy', 2014],
  ['Spider-Man 2', 2004],
  ['Spider-Man: Into the Spider-Verse', 2018],
  ['Jurassic Park', 1993],
  ['Jurassic World', 2015],
  ['The Hunger Games', 2012],
  ['Mad Max: Fury Road', 2015],
  ['The Grand Budapest Hotel', 2014],
  ['Whiplash', 2014],
  ['La La Land', 2016],
  ['The Social Network', 2010],
  ['The Wolf of Wall Street', 2013],
  ['Parasite', 2019],
  ['Everything Everywhere All at Once', 2022],
  ['Oppenheimer', 2023],
  ['Barbie', 2023]
];

const blocked = /\b(poster|logo|title.?card|title.?screen|credits?|cover|wallpaper|banner|promo|promotional|dvd|blu.?ray|soundtrack|book.?cover|fan.?art|making of|behind.?the.?scenes|on.?set|choreography|cosplay|toy|figure|figurine|review|premiere|screening|merchandise|arcade|ride|concert|band|book|magazine|interview|press.?kit|contaminated)\b/i;
const stripHtml = (s = '') => String(s).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const norm = (s = '') => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'KadrMovieFrameResearch/1.0 (catalog research; contact via GitHub repo)' } });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url);
  return res.json();
}
function titleMatch(title, film) {
  const a = norm(title), b = norm(film);
  if (!a || !b) return false;
  const ignored = new Set(['the', 'a', 'an', 'of', 'and', 'to', 'in']);
  const words = b.split(' ').filter((w) => w.length > 2 && !ignored.has(w));
  if (words.length < 2) return a.includes(b);
  const hits = words.filter((w) => a.split(' ').includes(w)).length;
  return hits >= Math.max(2, Math.ceil(words.length * 0.8));
}
function rejectReason(title, tags = '') {
  const text = title + ' ' + tags;
  return blocked.test(text) ? 'poster/title/credits/logo-like metadata' : null;
}
async function openverseSearch(film) {
  const u = new URL('https://api.openverse.org/v1/images/');
  u.searchParams.set('q', film + ' film still');
  u.searchParams.set('page_size', '20');
  u.searchParams.set('license', 'cc0,pdm,by,by-sa,by-nc,by-nc-sa');
  u.searchParams.set('filter_dead', 'true');
  u.searchParams.set('mature', 'false');
  u.searchParams.set('category', 'photograph');
  u.searchParams.set('extension', 'jpg,jpeg,png,webp');
  const data = await getJson(u);
  return (data.results || []).map((r) => {
    const tags = (r.tags || []).map((t) => t.name).join(' ');
    const title = stripHtml(r.title || '');
    const rejected = rejectReason(title, tags);
    return {
      provider: 'Openverse/' + (r.source || 'unknown'),
      title, creator: stripHtml(r.creator || ''),
      imageUrl: r.url, sourceUrl: r.foreign_landing_url,
      license: r.license, licenseVersion: r.license_version,
      licenseUrl: r.license_url, attribution: stripHtml(r.attribution || ''),
      width: r.width, height: r.height, tags,
      match: titleMatch(title, film),
      rejected
    };
  }).filter((r) => r.match && !r.rejected && r.imageUrl && r.sourceUrl && r.licenseUrl);
}
async function commonsSearch(film) {
  const u = new URL('https://commons.wikimedia.org/w/api.php');
  u.searchParams.set('action', 'query');
  u.searchParams.set('generator', 'search');
  u.searchParams.set('gsrsearch', '"' + film + '" (film still OR screenshot)');
  u.searchParams.set('gsrnamespace', '6');
  u.searchParams.set('gsrlimit', '20');
  u.searchParams.set('prop', 'imageinfo');
  u.searchParams.set('iiprop', 'url|extmetadata|mime');
  u.searchParams.set('iiurlwidth', '900');
  u.searchParams.set('format', 'json');
  let data;
  for (let attempt = 0; attempt < 4; attempt++) {
    try { data = await getJson(u); break; }
    catch (e) {
      if (!String(e.message).includes('HTTP 429') || attempt === 3) throw e;
      await sleep(3000 * (attempt + 1));
    }
  }
  return Object.values(data.query?.pages || {}).map((p) => {
    const ii = p.imageinfo?.[0] || {};
    const meta = ii.extmetadata || {};
    const title = stripHtml(p.title || '');
    const artist = stripHtml(meta.Artist?.value || '');
    const credit = stripHtml(meta.Credit?.value || '');
    const description = stripHtml(meta.ImageDescription?.value || '');
    const license = stripHtml(meta.LicenseShortName?.value || '');
    const licenseUrl = meta.LicenseUrl?.value || '';
    const rejected = rejectReason(title + ' ' + credit + ' ' + description);
    return {
      provider: 'Wikimedia Commons',
      title, creator: artist, imageUrl: ii.thumburl || ii.url,
      sourceUrl: 'https://commons.wikimedia.org/wiki/' + encodeURIComponent(p.title).replace(/%3A/g, ':').replace(/%20/g, '_'),
      license, licenseUrl, attribution: credit || artist,
      width: ii.width, height: ii.height, mime: ii.mime, description,
      match: titleMatch(title, film),
      rejected
    };
  }).filter((r) => r.match && !r.rejected && /^image\/(jpeg|png|webp)$/.test(r.mime || '') && r.imageUrl && r.sourceUrl && r.license && r.licenseUrl && r.attribution);
}
(async () => {
  const report = { generatedAt: new Date().toISOString(), minimumFramesPerFilm: 2, note: 'High-precision shortlist only. Film title must appear in image title; BTS, merchandise, posters, logos, credits, and non-image files are filtered. Visual inspection and license verification are still mandatory; nothing is imported automatically.', films: [] };
  for (const [title, year] of films) {
    const item = { title, year, candidates: [], errors: [] };
    try { item.candidates.push(...await openverseSearch(title)); } catch (e) { item.errors.push('Openverse: ' + e.message); }
    await sleep(1000);
    try { item.candidates.push(...await commonsSearch(title)); } catch (e) { item.errors.push('Commons: ' + e.message); }
    await sleep(2200);
    const seen = new Set();
    item.candidates = item.candidates.filter((r) => {
      const key = r.imageUrl;
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    item.candidateCount = item.candidates.length;
    item.status = item.candidateCount >= 2 ? 'needs-visual-and-license-review' : 'insufficient-candidates';
    report.films.push(item);
    console.log(title + ': ' + item.candidateCount + ' candidates');
    await sleep(350);
  }
  fs.mkdirSync(path.join(process.cwd(), 'artifacts'), { recursive: true });
  fs.writeFileSync('artifacts/frame-discovery.json', JSON.stringify(report, null, 2));
  const lines = [
    '# Kadr — массовый поиск кинокадров',
    '',
    'Сформировано: ' + report.generatedAt,
    '',
    '> Это список кандидатов, а не автоматически одобренные кадры. Перед добавлением нужно визуально проверить отсутствие постеров, титров, логотипов и текста, а также перепроверить лицензию на странице источника.',
    '',
    '| Фильм | Год | Кандидатов | Статус |',
    '|---|---:|---:|---|'
  ];
  for (const f of report.films) lines.push('| ' + f.title.replace(/\|/g, '\\|') + ' | ' + f.year + ' | ' + f.candidateCount + ' | ' + f.status + ' |');
  lines.push('', '## Найденные материалы', '');
  for (const f of report.films) {
    if (!f.candidates.length) continue;
    lines.push('### ' + f.title + ' (' + f.year + ')', '');
    for (const c of f.candidates) lines.push('- [' + c.title.replace(/\]/g, '\\]') + '](' + c.sourceUrl + ') — ' + c.provider + '; ' + c.license + '; автор: ' + (c.creator || c.attribution || 'не указан') + '; [файл](' + c.imageUrl + ')');
    lines.push('');
  }
  fs.writeFileSync('artifacts/frame-discovery.md', lines.join('\n'));
  console.log('Report: artifacts/frame-discovery.md');
})().catch((e) => { console.error(e); process.exitCode = 1; });
