// Discover real movie frames from the curated Movie-Screencaps galleries.
// This creates a review report only; it never downloads images or edits the playable catalog.
const fs = require('node:fs');
const path = require('node:path');

const movies = [
  { id: 'm115', ru: 'Назад в будущее', en: 'Back to the Future', year: 1985, studio: 'Universal Pictures', slug: 'back-to-the-future-1985' },
  { id: 'm116', ru: 'Терминатор', en: 'The Terminator', year: 1984, studio: 'Orion Pictures', slug: 'the-terminator-1984' },
  { id: 'm117', ru: 'Охотники за привидениями', en: 'Ghostbusters', year: 1984, studio: 'Columbia Pictures', slug: 'ghostbusters-1984' },
  { id: 'm118', ru: 'Крепкий орешек', en: 'Die Hard', year: 1988, studio: '20th Century Fox', slug: 'die-hard-1988-4k' },
  { id: 'm119', ru: 'Сияние', en: 'The Shining', year: 1980, studio: 'Warner Bros.', slug: 'the-shining-1980' },
  { id: 'm120', ru: 'Матрица', en: 'The Matrix', year: 1999, studio: 'Warner Bros.', slug: 'matrix-1999' },
  { id: 'm121', ru: 'Криминальное чтиво', en: 'Pulp Fiction', year: 1994, studio: 'Miramax', slug: 'pulp-fiction-1994' },
  { id: 'm122', ru: 'Парк Юрского периода', en: 'Jurassic Park', year: 1993, studio: 'Universal Pictures', slug: 'jurassic-park-1993' },
  { id: 'm123', ru: 'Один дома', en: 'Home Alone', year: 1990, studio: '20th Century Fox', slug: 'home-alone-1990' },
  { id: 'm124', ru: 'Титаник', en: 'Titanic', year: 1997, studio: '20th Century Fox / Paramount Pictures', slug: 'titanic-1997' },
  { id: 'm125', ru: 'Властелин колец: Братство кольца', en: 'The Lord of the Rings: The Fellowship of the Ring', year: 2001, studio: 'New Line Cinema', slug: 'lord-rings-fellowship-ring-2001' },
  { id: 'm126', ru: 'Тёмный рыцарь', en: 'The Dark Knight', year: 2008, studio: 'Warner Bros.', slug: 'dark-knight-2008' },
  { id: 'm127', ru: 'Начало', en: 'Inception', year: 2010, studio: 'Warner Bros.', slug: 'inception-2010' },
  { id: 'm128', ru: 'Интерстеллар', en: 'Interstellar', year: 2014, studio: 'Paramount Pictures / Warner Bros.', slug: 'interstellar-2014' },
  { id: 'm129', ru: 'Мстители: Финал', en: 'Avengers: Endgame', year: 2019, studio: 'Marvel Studios', slug: 'avengers-end-game-2019-4k' },
  { id: 'm130', ru: 'Дюна: Часть вторая', en: 'Dune: Part Two', year: 2024, studio: 'Warner Bros.', slug: 'dune-part-two-2024-4k' },
  { id: 'm131', ru: 'Джокер', en: 'Joker', year: 2019, studio: 'Warner Bros.', slug: 'joker-2019' },
  { id: 'm132', ru: 'Оппенгеймер', en: 'Oppenheimer', year: 2023, studio: 'Universal Pictures', slug: 'oppenheimer-2023' },
  { id: 'm133', ru: 'Барби', en: 'Barbie', year: 2023, studio: 'Warner Bros.', slug: 'barbie-2023' },
  { id: 'm134', ru: 'Человек-паук: Нет пути домой', en: 'Spider-Man: No Way Home', year: 2021, studio: 'Sony Pictures', slug: 'spider-man-no-way-home-2021' }
];

const blocked = /\b(poster|logo|title.?card|title.?screen|credits?|cover|wallpaper|banner|promo|promotional|dvd|blu.?ray|soundtrack|book.?cover|fan.?art|making.?of|behind.?the.?scenes|on.?set|choreography|cosplay|toy|figure|figurine|review|premiere|screening|merchandise|press.?kit|avatar|favicon|header|site.?logo)\b/i;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clean = (s = '') => String(s).replace(/&amp;/g, '&').replace(/&#038;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").trim();
const norm = (s = '') => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

async function fetchHtml(url) {
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; KadrCatalogResearch/1.0; +https://github.com/ytraddan/kadr)',
      'Accept': 'text/html,application/xhtml+xml'
    },
    redirect: 'follow'
  });
  if (!response.ok) throw new Error('HTTP ' + response.status + ' for ' + url);
  return { html: await response.text(), url: response.url };
}

function getAttrs(tag) {
  const attrs = {};
  for (const match of tag.matchAll(/([:\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    attrs[match[1].toLowerCase()] = clean(match[2] ?? match[3] ?? match[4] ?? '');
  }
  return attrs;
}

function isImageUrl(value) {
  if (!value || !/^https?:\/\//i.test(value)) return false;
  const pathOnly = value.split('?')[0].split('#')[0].toLowerCase();
  return /\.(jpe?g|png|webp|avif)$/i.test(pathOnly);
}

function extractImages(html) {
  const found = [];
  const seen = new Set();

  function add(url, meta = '') {
    url = clean(url).replace(/&amp;/g, '&');
    if (!isImageUrl(url) || blocked.test(meta) || seen.has(url)) return;
    if (/gravatar|logo|favicon|sprite|avatar|banner|header|placeholder/i.test(url)) return;
    seen.add(url);
    found.push(url);
  }

  for (const match of html.matchAll(/<img\b[^>]*>/gi)) {
    const attrs = getAttrs(match[0]);
    const meta = [attrs.alt, attrs.title, attrs.class, attrs.id].join(' ');
    const preferred = attrs['data-full-url'] || attrs['data-original'] || attrs['data-lazy-src'] ||
      attrs['data-src'] || attrs.src || '';
    if (preferred) add(preferred, meta);
    if (attrs.srcset) {
      const candidates = attrs.srcset.split(',').map((part) => part.trim().split(/\s+/)[0]).filter(Boolean);
      if (candidates.length) add(candidates[candidates.length - 1], meta);
    }
  }

  for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const attrs = getAttrs('<a ' + match[1] + '>');
    const inner = match[2] || '';
    const img = inner.match(/<img\b[^>]*>/i);
    const meta = [inner.replace(/<[^>]*>/g, ' '), img ? getAttrs(img[0]).alt : ''].join(' ');
    if (attrs.href) add(attrs.href, meta);
  }

  return found;
}

function scoreGalleryLink(href, anchorText, movie) {
  if (!href.startsWith('https://movie-screencaps.com/')) return -1;
  if (/\/(category|theme|tag|author|page)\/|[?&]s=|\/movie-directory|\/wp-content\//i.test(href)) return -1;
  const haystack = norm(href + ' ' + anchorText);
  const titleWords = norm(movie.en).split(' ').filter((w) => w.length > 2 && !['the', 'of', 'and'].includes(w));
  let score = titleWords.filter((word) => haystack.includes(word)).length * 4;
  if (haystack.includes(String(movie.year))) score += 10;
  if (anchorText.toLowerCase().includes(movie.en.toLowerCase())) score += 12;
  if (/\/page\/\d+\/?$/.test(href)) score -= 20;
  return score;
}

async function findGallery(movie) {
  const searchUrl = 'https://movie-screencaps.com/?s=' + encodeURIComponent(movie.en + ' ' + movie.year);
  const search = await fetchHtml(searchUrl);
  const links = [];
  for (const match of search.html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const attrs = getAttrs('<a ' + match[1] + '>');
    if (!attrs.href) continue;
    const href = new URL(attrs.href, search.url).href;
    const anchorText = (match[2] || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    const score = scoreGalleryLink(href, anchorText, movie);
    if (score > 0) links.push({ href, anchorText, score });
  }
  links.sort((a, b) => b.score - a.score);
  if (links.length) return links[0].href;
  return 'https://movie-screencaps.com/' + movie.slug + '/';
}

async function discover(movie) {
  const pageUrl = await findGallery(movie);
  const pages = [pageUrl, pageUrl.replace(/\/?$/, '/page/2/')];
  const images = [];
  const errors = [];
  for (const page of pages) {
    try {
      const result = await fetchHtml(page);
      images.push(...extractImages(result.html));
    } catch (error) {
      errors.push(String(error.message || error));
    }
    if (images.length >= 12) break;
    await sleep(350);
  }
  const unique = [...new Set(images)];
  if (unique.length < 2) {
    return { ...movie, sourceUrl: pageUrl, imageCount: unique.length, selected: [], errors, status: 'insufficient-images' };
  }

  // Pick two well-separated screenshots from the curated gallery, not its hero artwork.
  const indexes = [...new Set([
    Math.min(unique.length - 1, Math.max(2, Math.floor(unique.length * 0.28))),
    Math.min(unique.length - 1, Math.max(3, Math.floor(unique.length * 0.76)))
  ])];
  const selected = indexes.map((index) => ({
    url: unique[index],
    sourceUrl: pageUrl,
    attribution: '© ' + movie.studio + ' — frame from ' + movie.en + '; gallery: Movie-Screencaps.com',
    rightsStatus: 'Copyrighted; source archive states non-commercial entertainment/education use only; no studio licence verified',
    rightsUrl: pageUrl
  }));
  return { ...movie, sourceUrl: pageUrl, imageCount: unique.length, selected, errors, status: 'needs-visual-check' };
}

(async () => {
  const report = {
    generatedAt: new Date().toISOString(),
    source: 'Movie-Screencaps.com',
    note: 'Review candidates visually before importing. The archive states non-commercial entertainment/education use only; this is not a licence from the film studios.',
    films: []
  };

  for (const movie of movies) {
    try {
      const result = await discover(movie);
      report.films.push(result);
      console.log(movie.en + ': ' + result.imageCount + ' image URLs — ' + result.status);
    } catch (error) {
      report.films.push({ ...movie, imageCount: 0, selected: [], errors: [String(error.message || error)], status: 'discovery-error' });
      console.log(movie.en + ': ERROR ' + String(error.message || error));
    }
    await sleep(700);
  }

  fs.mkdirSync(path.join(process.cwd(), 'artifacts'), { recursive: true });
  fs.writeFileSync('artifacts/movie-screencaps-discovery.json', JSON.stringify(report, null, 2));
  const lines = [
    '# Kadr — подборка кадров из Movie-Screencaps',
    '',
    'Сформировано: ' + report.generatedAt,
    '',
    '> Кандидаты из галерей скриншотов. Перед добавлением обязательна визуальная проверка. Архив указывает некоммерческое использование для развлечения и образования; это не лицензия киностудии.',
    '',
    '| Фильм | Год | Найдено изображений | Статус |',
    '|---|---:|---:|---|'
  ];
  for (const film of report.films) {
    lines.push('| ' + film.en + ' | ' + film.year + ' | ' + film.imageCount + ' | ' + film.status + ' |');
  }
  lines.push('', '## Выбранные кандидаты', '');
  for (const film of report.films) {
    if (!film.selected?.length) continue;
    lines.push('### ' + film.en + ' (' + film.year + ')');
    for (const frame of film.selected) lines.push('- ' + frame.url);
    lines.push('- Gallery: ' + film.sourceUrl, '');
  }
  fs.writeFileSync('artifacts/movie-screencaps-discovery.md', lines.join('\n'));
})();
