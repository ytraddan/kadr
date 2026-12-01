const fs = require('fs');
const path = require('path');
const base = require('../api/_movies.js');
const extra = require('../api/_movies-extra.js');
const movies = [...base, ...extra];
const frameDir = path.join(__dirname, '..', 'public', 'frames');
const ids = new Set();
const names = new Set();
const frameNames = new Set();
const errors = [];

for (const movie of movies) {
  if (!movie || typeof movie !== 'object') { errors.push('Некорректная запись фильма'); continue; }
  if (!movie.id || ids.has(movie.id)) errors.push('Пустой или повторяющийся id: ' + movie.id);
  ids.add(movie.id);
  if (!movie.ru || !movie.en || !Number.isInteger(movie.year)) errors.push(movie.id + ': нужны ru, en и целый year');
  const key = String(movie.ru || '').trim().toLocaleLowerCase('ru');
  if (!key || names.has(key)) errors.push(movie.id + ': пустое или повторяющееся русское название: ' + movie.ru);
  names.add(key);
  if (!Array.isArray(movie.frames) || movie.frames.length === 0) {
    errors.push(movie.id + ': у фильма нет кадров — такой фильм нельзя добавлять в игровой пул');
    continue;
  }
  for (const frame of movie.frames) {
    if (typeof frame !== 'string' || path.basename(frame) !== frame || !/\\.(jpe?g|png|webp)$/i.test(frame)) {
      errors.push(movie.id + ': недопустимое имя файла кадра: ' + frame);
      continue;
    }
    if (frameNames.has(frame)) errors.push(movie.id + ': кадр повторно используется: ' + frame);
    frameNames.add(frame);
    if (!fs.existsSync(path.join(frameDir, frame))) errors.push(movie.id + ': файл кадра не найден: ' + frame);
  }
}

if (errors.length) {
  console.error('Проверка каталога не пройдена:');
  for (const error of errors) console.error(' - ' + error);
  process.exitCode = 1;
} else {
  console.log('Каталог OK: ' + movies.length + ' фильмов, ' + frameNames.size + ' уникальных кадров.');
  console.log('Фильмы без локальных кадров: 0.');
}
