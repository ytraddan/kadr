const fs = require('fs');
const path = require('path');
const base = require('../api/_movies.js');
const extra = require('../api/_movies-extra.js');
const movies = [...base, ...extra];
const frameDir = path.join(__dirname, '..', 'public', 'frames');
const ids = new Set();
const names = new Set();
const frameNames = new Set();
const remoteUrls = new Set();
const errors = [];

for (const movie of movies) {
  if (!movie || typeof movie !== 'object') { errors.push('Некорректная запись фильма'); continue; }
  if (!movie.id || ids.has(movie.id)) errors.push('Пустой или повторяющийся id: ' + movie.id);
  ids.add(movie.id);
  if (!movie.ru || !movie.en || !Number.isInteger(movie.year)) errors.push(movie.id + ': нужны ru, en и целый year');
  const key = String(movie.ru || '').trim().toLocaleLowerCase('ru');
  if (!key || names.has(key)) errors.push(movie.id + ': пустое или повторяющееся русское название: ' + movie.ru);
  names.add(key);
  if (!Array.isArray(movie.frames) || movie.frames.length < 2) {
    errors.push(movie.id + ': нужно минимум 2 пригодных кадра — такой фильм нельзя добавлять в игровой пул');
    continue;
  }
  for (const frame of movie.frames) {
    if (typeof frame === 'string') {
      if (path.basename(frame) !== frame || !/\.(jpe?g|png|webp)$/i.test(frame)) {
        errors.push(movie.id + ': недопустимое имя файла кадра: ' + frame);
        continue;
      }
      if (frameNames.has(frame)) errors.push(movie.id + ': кадр повторно используется: ' + frame);
      frameNames.add(frame);
      if (!fs.existsSync(path.join(frameDir, frame))) errors.push(movie.id + ': файл кадра не найден: ' + frame);
      continue;
    }
    if (!frame || typeof frame !== 'object' || Array.isArray(frame)) {
      errors.push(movie.id + ': кадр должен быть именем локального файла или объектом внешнего источника');
      continue;
    }
    const isHttps = (value) => {
      try { return new URL(value).protocol === 'https:'; } catch (_) { return false; }
    };
    if (!isHttps(frame.url)) errors.push(movie.id + ': внешний кадр должен иметь HTTPS url');
    if (!isHttps(frame.sourceUrl)) errors.push(movie.id + ': у внешнего кадра должна быть HTTPS-ссылка на страницу источника');
    const hasLicense = isHttps(frame.licenseUrl) && typeof frame.license === 'string' && frame.license.trim();
    const hasRightsNote = isHttps(frame.rightsUrl) && typeof frame.rightsStatus === 'string' && frame.rightsStatus.trim();
    if (!hasLicense && !hasRightsNote) errors.push(movie.id + ': нужен либо текст/ссылка лицензии, либо явный статус прав со ссылкой на источник/политику');
    if (typeof frame.attribution !== 'string' || !frame.attribution.trim()) errors.push(movie.id + ': у внешнего кадра не указана атрибуция автора/правообладателя');
    if (frame.url && remoteUrls.has(frame.url)) errors.push(movie.id + ': внешний URL кадра повторно используется: ' + frame.url);
    if (frame.url) remoteUrls.add(frame.url);
  }
}

if (errors.length) {
  console.error('Проверка каталога не пройдена:');
  for (const error of errors) console.error(' - ' + error);
  process.exitCode = 1;
} else {
  const remoteCount = movies.reduce((n, m) => n + m.frames.filter((f) => f && typeof f === 'object').length, 0);
  console.log('Каталог OK: ' + movies.length + ' фильмов, ' + frameNames.size + ' локальных и ' + remoteCount + ' внешних кадров.');
}
