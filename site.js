'use strict';

const page = document.querySelector('#page');
const select = document.querySelector('#langue');
const storageKey = 'englisharcade-web-v1';
const scheduler = FSRS.fsrs();
const ui = new Intl.NumberFormat('fr-CA');
let scenes;
let elementsById;
let saved = readProgress();
let lang = saved.language === 'fr' ? 'fr' : 'en';
let family = '';
let firstRender = true;

function emptyProgress() {
  return { language: 'en', en: { cards: {}, active: null }, fr: { cards: {}, active: null } };
}

function readProgress() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey));
    return stored?.en?.cards && stored?.fr?.cards ? stored : emptyProgress();
  } catch {
    return emptyProgress();
  }
}

function updateProgress(edit) {
  const next = readProgress();
  edit(next);
  localStorage.setItem(storageKey, JSON.stringify(next));
  saved = next;
}

async function lockProgress(edit) {
  if (navigator.locks) return navigator.locks.request(storageKey, () => updateProgress(edit));
  return updateProgress(edit);
}

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function message(text) {
  const status = el('p', text, 'feedback');
  status.setAttribute('role', 'status');
  return status;
}

function heading(title, subtitle) {
  const node = el('div', null, 'heading');
  node.append(el('h1', title), el('p', subtitle));
  page.append(node);
}

function link(text, hash, className = 'outline') {
  const node = el('a', text, className);
  node.href = hash;
  return node;
}

function dueCards() {
  return Object.entries(saved[lang].cards)
    .filter(([id, entry]) => elementsById.has(id) && Date.parse(entry.card.due) <= Date.now())
    .sort((a, b) => Date.parse(a[1].card.due) - Date.parse(b[1].card.due));
}

function countDone() {
  return Object.entries(saved[lang].cards).filter(([id, entry]) => elementsById.has(id) && entry.completed).length;
}

function fillProgress(progress) {
  progress.max = scenes.length;
  progress.value = countDone();
}

function newScene() {
  return scenes.find(scene => !saved[lang].cards[scene.id]) ??
    scenes.find(scene => !saved[lang].cards[scene.id].completed);
}

function showHome() {
  page.append(document.querySelector('#accueil').content.cloneNode(true));
  document.querySelector('#titre-accueil').textContent = lang === 'en' ? 'Ton anglais, chaque jour.' : 'Ton français, chaque jour.';
  document.querySelector('#compte-accueil').textContent = ui.format(countDone()) + ' / ' + ui.format(scenes.length);
  document.querySelector('#rappels-accueil').textContent = ui.format(dueCards().length) + ' à revoir';
  fillProgress(document.querySelector('#barre-accueil'));
  const auto = document.querySelector('#auto');
  if (saved[lang].active?.mode === 'auto') auto.textContent = 'Reprendre ma lecture';
  else if (!newScene()) {
    auto.href = '#reviser';
    auto.textContent = 'Ouvrir mes révisions';
  }
}

function showProgress() {
  const count = countDone();
  heading('Mes progrès', lang === 'en' ? 'Cible anglais' : 'Cible français');
  const panel = el('section', null, 'panel lesson');
  const progress = el('progress');
  progress.setAttribute('aria-label', 'Lectures terminées');
  fillProgress(progress);
  panel.append(el('h2', 'Mon parcours'), el('p', ui.format(count) + ' / ' + ui.format(scenes.length), 'value'),
    el('p', 'Lectures terminées'), progress, link('Ouvrir les révisions', '#reviser'));
  page.append(panel);
}

function showProfile() {
  heading('Profil invité', 'Tes lectures et révisions sont enregistrées dans ce navigateur.');
}

function showExplorer() {
  heading('Explorer les lectures', 'Choisis une famille pour ouvrir une scène.');
  const filter = el('label', 'Famille', 'filter');
  const dropdown = el('select');
  dropdown.setAttribute('aria-label', 'Famille');
  const defaultOption = el('option', 'Toutes les familles');
  defaultOption.value = '';
  dropdown.append(defaultOption);
  for (const name of [...new Set(scenes.map(scene => scene.famille))].sort((a, b) => a.localeCompare(b, 'fr-CA'))) {
    dropdown.append(el('option', name));
  }
  dropdown.value = family;
  filter.append(dropdown);
  const list = el('div', null, 'stack lesson');
  page.append(filter, list);
  function showResults() {
    const rows = scenes.filter(scene => !family || scene.famille === family);
    const total = message(ui.format(rows.length) + ' lectures');
    const cards = el('div', null, 'stack');
    const more = el('button', 'Afficher les lectures suivantes', 'outline');
    let shown = 0;
    function next() {
      for (const scene of rows.slice(shown, shown + 24)) {
        const item = link('', '#scene/' + encodeURIComponent(scene.id), 'tile');
        const summary = el('span');
        const title = el('strong', scene.phrases[0][lang]);
        title.lang = lang;
        summary.append(title, el('small', scene.famille));
        item.append(summary);
        cards.append(item);
      }
      shown = cards.children.length;
      more.hidden = shown >= rows.length;
    }
    more.addEventListener('click', () => {
      const first = shown;
      next();
      cards.children[first]?.focus();
    });
    list.replaceChildren(total, cards, more);
    next();
  }
  dropdown.addEventListener('change', () => {
    family = dropdown.value;
    showResults();
  });
  showResults();
}

function showReview() {
  const queue = dueCards();
  heading('Réviser', queue.length ? ui.format(queue.length) + ' lectures à revoir aujourd’hui.' : 'Tu es à jour.');
  const panel = el('section', null, 'panel lesson stack');
  if (queue.length || saved[lang].active?.mode === 'review') {
    panel.append(link(saved[lang].active?.mode === 'review' ? 'Reprendre ma révision' : 'Commencer la révision', '#scene/revision'));
  } else {
    panel.append(el('p', 'Après une lecture, FSRS programme son prochain rappel.'), link('Retour à mon parcours', '#apprendre'));
  }
  page.append(panel);
}

function startScene(mode, id) {
  const current = saved[lang].active;
  if (current && current.mode === mode && (!id || current.id === id) && elementsById.has(current.id)) return current;
  const scene = id ? elementsById.get(id) : mode === 'review' ? elementsById.get(dueCards()[0]?.[0]) : newScene();
  if (!scene) return null;
  const entry = saved[lang].cards[scene.id];
  const active = { id: scene.id, mode, answered: null, exercise: 1 + (entry?.card.reps ?? 0) % (scene.phrases.length - 1) };
  updateProgress(state => { state[lang].active = active; });
  return active;
}

function showScene(mode, id) {
  const active = startScene(mode, id);
  if (!active) {
    showReview();
    return;
  }
  const language = lang;
  const other = language === 'en' ? 'fr' : 'en';
  const scene = elementsById.get(active.id);
  heading(scene.famille, mode === 'review' ? 'Révision de lecture' : 'Lecture et compréhension');
  const lesson = el('article', null, 'lesson stack');
  const passage = el('section', null, 'panel passage');
  passage.lang = language;
  for (const sentence of scene.phrases) passage.append(el('p', sentence[language]));
  const exercise = el('section', null, 'panel');
  const question = el('fieldset', null, 'question');
  question.append(el('legend', 'Quelle phrase du texte correspond à cette traduction ?'));
  const clue = el('p', scene.phrases[active.exercise][other]);
  clue.lang = other;
  const feedback = message('');
  const next = el('button', mode === 'browse' ? 'Retour aux lectures' : 'Continuer', 'outline next');
  const translation = el('details', null, 'translation');
  translation.append(el('summary', 'Afficher la traduction du texte'));
  const translations = el('div', null, 'passage');
  translations.lang = other;
  for (const sentence of scene.phrases) translations.append(el('p', sentence[other]));
  translation.append(translations);
  const choices = [active.exercise, (active.exercise + 1) % scene.phrases.length, (active.exercise + 2) % scene.phrases.length];
  const shift = (scenes.indexOf(scene) + active.exercise) % choices.length;
  choices.push(...choices.splice(0, shift));
  const buttons = new Map();

  function showAnswer(index) {
    for (const [number, button] of buttons) {
      button.disabled = true;
      if (number === active.exercise) button.dataset.result = 'correct';
      else if (number === index) button.dataset.result = 'error';
    }
    feedback.textContent = index === active.exercise ? 'Bonne réponse. Lecture terminée.' : 'Relis la réponse surlignée. Cette lecture est à revoir.';
    translation.hidden = false;
    next.hidden = false;
  }

  question.append(clue);
  for (const index of choices) {
    const button = el('button', scene.phrases[index][language]);
    button.type = 'button';
    button.lang = language;
    buttons.set(index, button);
    question.append(button);
    button.addEventListener('click', async () => {
      for (const option of buttons.values()) option.disabled = true;
      try {
        await lockProgress(state => {
          const progress = state[language];
          const current = progress.active;
          if (current?.id !== scene.id || current.mode !== mode || current.exercise !== active.exercise) throw new Error('La lecture a changé dans un autre onglet. Recharge la page.');
          if (current.answered !== null) return;
          const previous = progress.cards[scene.id];
          const now = new Date();
          const card = previous ? { ...previous.card, due: new Date(previous.card.due), last_review: new Date(previous.card.last_review) } : FSRS.createEmptyCard(now);
          const correct = index === active.exercise;
          const changed = scheduler.repeat(card, now)[correct ? FSRS.Rating.Good : FSRS.Rating.Again].card;
          progress.cards[scene.id] = { card: changed, completed: correct || previous?.completed === true };
          current.answered = index;
        });
        showAnswer(saved[language].active.answered);
        next.focus();
      } catch (error) {
        feedback.textContent = error.message;
        for (const option of buttons.values()) option.disabled = false;
      }
    });
  }
  next.type = 'button';
  next.hidden = true;
  translation.hidden = true;
  next.addEventListener('click', () => {
    updateProgress(state => { state[language].active = null; });
    if (mode === 'browse') location.hash = '#explorer';
    else if (mode === 'auto' && !newScene()) location.hash = '#apprendre';
    else if (mode === 'review' && !dueCards().length) location.hash = '#reviser';
    else render();
  });
  exercise.append(question, feedback, translation, next);
  lesson.append(passage, exercise);
  page.append(lesson);
  if (active.answered !== null) showAnswer(active.answered);
}

function render() {
  saved = readProgress();
  const route = location.hash.slice(1) || 'apprendre';
  const tab = route === 'scene/revision' ? 'reviser' : route.startsWith('scene/') ? 'explorer' : route === 'scene' ? 'apprendre' : route;
  for (const item of document.querySelectorAll('nav a')) {
    if (item.hash === '#' + tab) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
  page.replaceChildren();
  if (route === 'reviser') showReview();
  else if (route === 'explorer') showExplorer();
  else if (route === 'progres') showProgress();
  else if (route === 'profil') showProfile();
  else if (route === 'scene') showScene('auto');
  else if (route === 'scene/revision') showScene('review');
  else if (route.startsWith('scene/')) {
    const scene = scenes.find(item => encodeURIComponent(item.id) === route.slice(6));
    if (scene) showScene('browse', scene.id);
    else showExplorer();
  } else showHome();
  if (!firstRender) {
    const title = page.querySelector('h1');
    title.tabIndex = -1;
    title.focus();
    window.scrollTo(0, 0);
  }
  firstRender = false;
}

async function init() {
  try {
    const response = await fetch('./lectures.json');
    if (!response.ok) throw new Error('Lectures indisponibles');
    scenes = await response.json();
    elementsById = new Map(scenes.map(scene => [scene.id, scene]));
    select.value = lang;
    select.addEventListener('change', () => {
      lang = select.value;
      updateProgress(state => { state.language = lang; });
      render();
    });
    window.addEventListener('hashchange', render);
    render();
  } catch {
    page.replaceChildren(el('h1', 'Lectures indisponibles'), message('Recharge la page pour réessayer.'));
  }
}

init();
