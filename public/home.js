// Landing page behaviour: the system chapters, the use-case selector, and a
// preview window fed by the running simulator.

const $ = (id) => document.getElementById(id);
document.documentElement.classList.add('js');

// --- System chapters -------------------------------------------------------

const system = $('system');
const chapters = [...document.querySelectorAll('.chapter')];
const plates = [...document.querySelectorAll('.plate')];
let current = -1;

function showChapter(index) {
  if (index === current) return;
  current = index;
  chapters.forEach((chapter, i) => {
    chapter.classList.toggle('is-active', i === index);
    chapter.querySelector('button').setAttribute('aria-expanded', String(i === index));
  });
  for (const plate of plates) plate.classList.toggle('is-lit', Number(plate.dataset.layer) === index);
}

/** Distance scrolled while the stage is pinned. Zero when it is not pinned. */
const pinnedDistance = () => {
  const stage = system.firstElementChild.nextElementSibling;
  return getComputedStyle(stage).position === 'sticky' ? system.offsetHeight - stage.offsetHeight : 0;
};

function followScroll() {
  const distance = pinnedDistance();
  if (!distance) return;
  const progress = (64 - system.getBoundingClientRect().top) / distance;
  showChapter(Math.max(0, Math.min(chapters.length - 1, Math.floor(progress * chapters.length))));
}

chapters.forEach((chapter, index) => {
  chapter.querySelector('button').addEventListener('click', () => {
    const distance = pinnedDistance();
    showChapter(index);
    if (distance) {
      const top = system.getBoundingClientRect().top + scrollY - 64;
      scrollTo({ top: top + (distance * (index + 0.5)) / chapters.length, behavior: 'instant' });
    }
  });
});
addEventListener('scroll', followScroll, { passive: true });
addEventListener('resize', followScroll);
showChapter(0);
followScroll();

// --- Use cases -------------------------------------------------------------

const options = [...document.querySelectorAll('.option')];
const views = [...document.querySelectorAll('.view')];
let use = 'counts';
document.querySelector('[data-view=events] .view-title').textContent = `ws://${location.host}/live`;

function showUse(next) {
  use = next;
  for (const option of options) {
    const active = option.dataset.use === use;
    option.classList.toggle('is-active', active);
    option.querySelector('h3 button').setAttribute('aria-expanded', String(active));
  }
  drawPreview();
}
for (const option of options) {
  option.querySelector('h3 button').addEventListener('click', () => showUse(option.dataset.use));
}

// --- Live preview ----------------------------------------------------------

const number = new Intl.NumberFormat('en');
const active = new Map();
let regions = {};
let beat;
let recentEvents = [];
let connected = false;

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function drawPreview() {
  $('p-offline').hidden = connected;
  for (const view of views) view.hidden = !connected || view.dataset.view !== use;
  if (!connected) return;

  $('p-count').textContent = number.format(beat.shown);
  $('p-total').textContent = number.format(beat.total);
  $('b-count').textContent = beat.count;
  $('b-shown').textContent = beat.shown;

  $('p-sessions').replaceChildren(...[...active.values()].slice(-5).reverse().map((visitor) => {
    const row = document.createElement('li');
    row.append(element('div', `${visitor.city}, ${visitor.country}`), element('span', visitor.path));
    return row;
  }));

  const tally = Object.keys(regions).map((key) => [key, [...active.values()].filter((v) => v.region === key).length]);
  const most = Math.max(1, ...tally.map(([, count]) => count));
  const bars = $('p-regions');
  if (bars.children.length !== tally.length) {
    bars.replaceChildren(...tally.map(([key]) => {
      const row = document.createElement('li');
      row.append(element('div', regions[key]), element('span', ''), element('b', ''));
      return row;
    }));
  }
  tally.forEach(([, count], i) => {
    const [, bar, value] = bars.children[i].children;
    bar.style.setProperty('--share', count / most);
    value.textContent = count;
  });

  $('p-events').textContent = recentEvents.join('\n');
}

/** A short line per event, showing real field names and values. */
function summarise(event) {
  if (event.type === 'arrive') return { type: 'arrive', city: event.visitor.city, path: event.visitor.path };
  if (event.type === 'leave') return { type: 'leave', city: event.session.city, scrolls: event.session.scrolls };
  if (event.type === 'page') return { type: 'page', path: event.path };
  return { type: 'scroll', depth: event.depth };
}

const messages = {
  snapshot(message) {
    regions = message.regions;
    active.clear();
    for (const visitor of message.active) active.set(visitor.id, visitor);
    beat = message;
  },
  config(message) { beat = message; },
  beat(message) { beat = message; },
  events({ events }) {
    for (const event of events) {
      if (event.type === 'arrive') active.set(event.visitor.id, event.visitor);
      else if (event.type === 'leave') active.delete(event.id);
      else if (event.type === 'page' && active.has(event.id)) active.get(event.id).path = event.path;
      recentEvents.unshift(JSON.stringify(summarise(event)));
    }
    recentEvents = recentEvents.slice(0, 14);
  },
};

function connect() {
  const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/live`);
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    messages[message.type]?.(message);
    if (!connected) {
      connected = true;
      drawPreview();
    }
  });
  socket.addEventListener('close', () => {
    connected = false;
    $('p-offline').textContent = 'The simulator is not answering. Trying again.';
    drawPreview();
    setTimeout(connect, 3000);
  });
}
// Once a second reads calmly; events arrive faster than that.
setInterval(() => { if (connected && !document.hidden) drawPreview(); }, 1000);
drawPreview();
connect();
