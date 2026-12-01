// Discover real movie frames from the curated Movie-Screencaps galleries.
// Preview downloads are parallelized and required before records enter the playable catalog.
// This creates a review report only; it never downloads images or edits the playable catalog.
const fs = require('node:fs');
const path = require('node:path');

const movies = [
  { id: 'm115', ru: 'Терминатор', en: 'The Terminator', year: 1984, studio: 'Orion Pictures', slug: 'the-terminator-1984' },
  { id: 'm116', ru: 'Охотники за привидениями', en: 'Ghostbusters', year: 1984, studio: 'Columbia Pictures', slug: 'ghostbusters-1984' },
  { id: 'm117', ru: 'Матрица', en: 'The Matrix', year: 1999, studio: 'Warner Bros.', slug: 'the-matrix-1999-4k' },
  { id: 'm118', ru: 'Один дома', en: 'Home Alone', year: 1990, studio: '20th Century Fox', slug: 'home-alone-1990' },
  { id: 'm119', ru: 'День независимости', en: 'Independence Day', year: 1996, studio: '20th Century Fox', slug: 'independence-day-1996' },
  { id: 'm120', ru: 'Мумия', en: 'The Mummy', year: 1999, studio: 'Universal Pictures', slug: 'mummy-1999' },
  { id: 'm121', ru: 'Спасти рядового Райана', en: 'Saving Private Ryan', year: 1998, studio: 'DreamWorks Pictures / Paramount Pictures', slug: 'saving-private-ryan-1998' },
  { id: 'm122', ru: 'Железный человек', en: 'Iron Man', year: 2008, studio: 'Marvel Studios / Paramount Pictures', slug: 'iron-man-2008' },
  { id: 'm123', ru: 'Марсианин', en: 'The Martian', year: 2015, studio: '20th Century Fox', slug: 'the-martian-2015' },
  { id: 'm124', ru: 'Человек-паук: Нет пути домой', en: 'Spider-Man: No Way Home', year: 2021, studio: 'Sony Pictures / Marvel Studios', slug: 'spider-man-no-way-home-2021' },
  { id: 'm125', ru: 'Дюна: Часть вторая', en: 'Dune: Part Two', year: 2024, studio: 'Warner Bros.', slug: 'dune-part-two-2024-4k' },
  { id: 'm126', ru: 'Крик', en: 'Scream', year: 1996, studio: 'Dimension Films', slug: 'scream-1996' },
  { id: 'm127', ru: 'Один дома 2: Затерянный в Нью-Йорке', en: 'Home Alone 2: Lost in New York', year: 1992, studio: '20th Century Fox', slug: 'home-alone-2-lost-in-new-york-1992' },
  { id: 'm128', ru: 'Аполлон 13', en: 'Apollo 13', year: 1995, studio: 'Universal Pictures', slug: 'apollo-13-1995' },
  { id: 'm129', ru: 'Остин Пауэрс: Человек-загадка международного масштаба', en: 'Austin Powers: International Man of Mystery', year: 1997, studio: 'New Line Cinema', slug: 'austin-powers-international-man-of-mystery-1997' },
  { id: 'm130', ru: 'Джуманджи', en: 'Jumanji', year: 1995, studio: 'TriStar Pictures', slug: 'jumanji-1995' },
  { id: 'm131', ru: 'Гарри Поттер и философский камень', en: 'Harry Potter and the Sorcerer’s Stone', year: 2001, studio: 'Warner Bros.', slug: 'harry-potter-and-the-sorcerers-stone-2001' },
  { id: 'm132', ru: 'Тёмный рыцарь: Возрождение легенды', en: 'The Dark Knight Rises', year: 2012, studio: 'Warner Bros.', slug: 'dark-knight-rises-2012' },
  { id: 'm133', ru: 'Великий Гэтсби', en: 'The Great Gatsby', year: 2013, studio: 'Warner Bros.', slug: 'great-gatsby-2013' },
  { id: 'm134', ru: 'Балбесы', en: 'The Goonies', year: 1985, studio: 'Warner Bros.', slug: 'the-goonies-1985-4k' }
];

const manualFrameNumbers = {};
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
  // Prefer anchor targets: gallery links usually point to the full-size image,
  // while the nested img src may be only a small thumbnail.
  for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const attrs = getAttrs('<a ' + match[1] + '>');
    const inner = match[2] || '';
    const img = inner.match(/<img\b[^>]*>/i);
    const imgAttrs = img ? getAttrs(img[0]) : {};
    const meta = [inner.replace(/<[^>]*>/g, ' '), imgAttrs.alt, imgAttrs.title].join(' ');
    if (attrs.href) add(attrs.href, meta);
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
  return found;
}

function scoreGalleryLink(href, anchorText, movie) {
  let host = '';
  try { host = new URL(href).hostname; } catch (_) { return -1; }
  if (!host.endsWith('movie-screencaps.com')) return -1;
  if (/\/(category|theme|tag|author|page)\/|[?&]s=|\/movie-directory|\/wp-content\//i.test(href)) return -1;
  const haystack = norm(href + ' ' + anchorText);
  const titleWords = norm(movie.en).split(' ').filter((w) => w.length > 2 && !['the', 'of', 'and'].includes(w));
  const hits = titleWords.filter((word) => haystack.includes(word)).length;
  if (!haystack.includes(String(movie.year)) || hits < Math.max(1, Math.ceil(titleWords.length * 0.7))) return -1;
  let score = hits * 4 + 10;
  const normalizedPath = new URL(href).pathname.replace(/^\/|\/$/g, '');
  if (normalizedPath === movie.slug) score += 100;
  if (anchorText.toLowerCase().includes(movie.en.toLowerCase())) score += 12;
  if (/\/page\/\d+\/?$/.test(href)) score -= 20;
  return score;
}

async function findGallery(movie) {
  const fallback = 'https://movie-screencaps.com/' + movie.slug + '/';
  const searchUrl = 'https://movie-screencaps.com/?s=' + encodeURIComponent(movie.en + ' ' + movie.year);
  let search;
  try { search = await fetchHtml(searchUrl); }
  catch (_) { return fallback; }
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
  return links.length ? links[0].href : fallback;
}

async function discover(movie) {
  const pageUrl = await findGallery(movie);
  const makePage = (n) => pageUrl.replace(/\/?$/, '/page/' + n + '/');
  // Mid-gallery pages avoid opening logos/credits while keeping frames from
  // the curated movie-only screencap archive.
  const pages = [makePage(3), makePage(5), pageUrl, makePage(2)];
  const pageSets = [];
  const errors = [];
  for (const page of pages) {
    try {
      const result = await fetchHtml(page);
      const images = extractImages(result.html);
      if (images.length) pageSets.push({ page: result.url, images });
    } catch (error) {
      errors.push(String(error.message || error));
    }
    if (pageSets.length >= 2 && pageSets.reduce((n, p) => n + p.images.length, 0) >= 12) break;
    await sleep(350);
  }
  const all = [...new Set(pageSets.flatMap((p) => p.images))];
  const fullSize = all.filter((url) => {
    try { const parsed = new URL(url); return parsed.hostname === 'i0.wp.com' && parsed.pathname.includes('/imgs.screencaps.us/'); }
    catch (_) { return false; }
  });
  const usable = fullSize.length >= 2 ? fullSize : all;
  if (usable.length < 2) {
    return { ...movie, sourceUrl: pageUrl, imageCount: usable.length, selected: [], errors, status: 'insufficient-images' };
  }

  let selectedUrls = [
    usable[Math.min(usable.length - 1, Math.floor(usable.length * 0.34))],
    usable[Math.min(usable.length - 1, Math.floor(usable.length * 0.78))]
  ];
  if (manualFrameNumbers[movie.id]) {
    const overrides = manualFrameNumbers[movie.id].map((number) => usable.find((url) => {
      try { return new URL(url).pathname.endsWith('-' + number + '.jpg'); } catch (_) { return false; }
    }));
    if (overrides.every(Boolean) && overrides[0] !== overrides[1]) selectedUrls = overrides;
  }
  selectedUrls = [...new Set(selectedUrls)].filter(Boolean).slice(0, 2);
  if (selectedUrls.length < 2) {
    return { ...movie, sourceUrl: pageUrl, imageCount: all.length, selected: [], errors, status: 'insufficient-images' };
  }

  const needsExtraReview = ['m118', 'm120', 'm121'].includes(movie.id);
  const candidateIndexes = [0.12, 0.26, 0.40, 0.54, 0.68, 0.92].map((ratio) => Math.min(usable.length - 1, Math.floor(usable.length * ratio)));
  const candidates = needsExtraReview
    ? [...new Set(candidateIndexes.map((index) => usable[index]).filter((url) => url && !selectedUrls.includes(url)))].map((url) => ({ url }))
    : [];
  const selected = selectedUrls.map((url) => ({
    url,
    sourceUrl: pageUrl,
    attribution: '© ' + movie.studio + ' — frame from ' + movie.en + '; gallery: Movie-Screencaps.com',
    rightsStatus: 'Copyrighted; source archive states non-commercial entertainment/education use only; no studio licence verified',
    rightsUrl: pageUrl
  }));
  return { ...movie, sourceUrl: pageUrl, imageCount: usable.length, selected, candidates, errors, status: 'needs-visual-check' };
}

async function savePreviews(report) {
  const previewDir = path.join(process.cwd(), 'artifacts', 'previews');
  fs.mkdirSync(previewDir, { recursive: true });
  const jobs = [];
  for (const film of report.films) {
    const reviewFrames = [...(film.selected || []), ...(film.candidates || [])];
    for (let index = 0; index < reviewFrames.length; index++) {
      jobs.push({ film, frame: reviewFrames[index], index });
    }
  }
  let cursor = 0;
  async function worker() {
    while (cursor < jobs.length) {
      const job = jobs[cursor++];
      const { film, frame, index } = job;
      try {
        const response = await fetch(frame.url, {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KadrCatalogReview/1.0)', 'Referer': film.sourceUrl },
          signal: AbortSignal.timeout(12000),
          redirect: 'follow'
        });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const type = (response.headers.get('content-type') || '').toLowerCase();
        if (!type.startsWith('image/')) throw new Error('Not an image: ' + type);
        const bytes = Buffer.from(await response.arrayBuffer());
        if (!bytes.length || bytes.length > 12 * 1024 * 1024) throw new Error('Unexpected image size: ' + bytes.length);
        const ext = type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : type.includes('avif') ? 'avif' : 'jpg';
        const filename = film.id + '-' + (index + 1) + '.' + ext;
        fs.writeFileSync(path.join(previewDir, filename), bytes);
        frame.previewFile = 'previews/' + film.id + '-' + (index + 1) + '.' + ext;
        frame.previewBytes = bytes.length;
      } catch (error) {
        frame.previewError = String(error.message || error);
      }
    }
  }
  await Promise.all(Array.from({ length: 5 }, () => worker()));
}

function applyCatalog(report) {
  const catalogPath = path.join(process.cwd(), 'api', '_movies-extra.js');
  let source = fs.readFileSync(catalogPath, 'utf8');
  const existingIds = new Set([...source.matchAll(/\bid\s*:\s*['"]([^'"]+)['"]/g)].map((match) => match[1]));
  const additions = report.films
    .filter((film) => film.selected && film.selected.length >= 2 && film.selected.every((frame) => frame.previewFile && !frame.previewError) && !existingIds.has(film.id))
    .map((film) => ({
      id: film.id,
      ru: film.ru,
      en: film.en,
      aliases: [film.ru, film.en],
      year: film.year,
      frames: film.selected.slice(0, 2).map(({ url, sourceUrl, attribution, rightsStatus, rightsUrl }) => ({ url, sourceUrl, attribution, rightsStatus, rightsUrl }))
    }));
  if (!additions.length) return [];
  const insertion = source.lastIndexOf('];');
  if (insertion < 0) throw new Error('Cannot find end of api/_movies-extra.js');
  const before = source.slice(0, insertion).trimEnd();
  const after = source.slice(insertion);
  const block = additions.map((record) => JSON.stringify(record, null, 2)).join(',\n');
  source = before + ',\n' + block + '\n' + after;
  fs.writeFileSync(catalogPath, source);
  return additions.map((record) => record.id);
}

(async () => {
  const report = {
    generatedAt: new Date().toISOString(),
    source: 'Movie-Screencaps.com',
    note: 'Review candidates visually before importing. The archive states non-commercial entertainment/education use only; this is not a licence from the film studios. Preview files must download successfully before any record is added.',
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
    '> Два кадра из середины каждой галереи добавляются только в PR-предпросмотр. Перед слиянием обязательна визуальная проверка. Архив указывает некоммерческое использование для развлечения и образования; это не лицензия киностудии.',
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
  if (process.argv.includes('--preview') || process.argv.includes('--apply')) {
    await savePreviews(report);
    fs.writeFileSync('artifacts/movie-screencaps-discovery.json', JSON.stringify(report, null, 2));
  }
  if (process.argv.includes('--apply')) {
    report.addedMovieIds = applyCatalog(report);
    fs.writeFileSync('artifacts/movie-screencaps-discovery.json', JSON.stringify(report, null, 2));
    console.log('Added to playable catalog: ' + report.addedMovieIds.length + ' films');
  }
})();
