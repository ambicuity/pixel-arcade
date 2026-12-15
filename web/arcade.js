// Made By Ritesh Rana, contact@riteshrana.engineer
const wrapper = document.querySelector('#gameWrapper');
const modes = document.querySelector('#leftPanel .mode-section');
wrapper.insertBefore(modes, document.querySelector('#gameContainer'));

const panel = document.querySelector('#panel');
for (const trigger of document.querySelectorAll('[data-panel]')) {
  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.setAttribute("aria-controls", panel.id);
  trigger.addEventListener('click', () => {
    const rapid = modes.querySelector('.mode-button--active')?.textContent === 'Rapid';
    if (rapid && trigger.dataset.panel === '.leaderboard') {
      const notice = document.createElement('section');
      notice.className = 'leaderboard';
      const title = document.createElement('h2');
      title.className = 'leaderboard__title';
      title.textContent = 'Leaderboard';
      const message = document.createElement('p');
      message.className = 'leaderboard__status';
      message.textContent = 'Rapid has no leaderboard. Choose Classic or 5 Colors to view rankings.';
      notice.append(title, message);
      panel.append(notice);
      panel.setAttribute('aria-label', title.textContent);
      panel.addEventListener('close', () => notice.remove(), {once:true});
      panel.showModal();
      return;
    }
    const content = document.querySelector(trigger.dataset.panel);
    if (!content) return;
    const home = content.parentElement;
    panel.setAttribute('aria-label', trigger.textContent.trim());
    panel.append(content);
    if (content.id === "settingsMenu") styleSettings(content);
    if (content.matches(".leaderboard")) setupRankings(content);
    panel.addEventListener('close', () => home.append(content), { once: true });
    panel.showModal();
    content.scrollTop = 0;
    panel.scrollTop = 0;
  });
}
panel.addEventListener('click', event => {
  if (event.target === panel && !panel.matches(':hover')) panel.close();
});

// Keep the game's inputs and event handlers, including mode-specific visibility.
function styleSettings(menu) {
  if (menu.querySelector('.categories')) return;
  const sections = {
    Visuals: ['colorOptions','textureSelect','stripeThicknessInput','mcBlockOptions','bgInput','sidebarSelect','flyingTextInput','fpsDisplayInput','topScoresDisplayInput'],
    Gameplay: ['resolutionScaleSelect','startLevelInput','levelUpLinesInput','speedRampInput','infiniteSpeedRampInput','useDiagonalsInput'],
    Sound: ['muteSoundsInput','clearSoundVolumeInput','placeSoundVolumeInput']
  };
  const categories = document.createElement('div');
  categories.className = 'categories';
  categories.setAttribute('role','group');
  categories.setAttribute('aria-label','Settings category');
  menu.querySelector('h1').after(categories);
  for (const [name, ids] of Object.entries(sections)) {
    const rows = [];
    for (const id of ids) {
      const field = menu.querySelector('#' + id);
      if (!field) continue;
      const row = field.closest('#settingsMenu > div');
      rows.push(row);
      if (field === row) continue;
      row.classList.add('setting');
      row.querySelector('label').htmlFor = id;
      if (field.id.endsWith('VolumeInput')) {
        const slider = document.createElement('input');
        slider.type = 'range';
        slider.setAttribute('aria-label', row.querySelector('label').textContent);
        slider.value = field.value;
        slider.addEventListener('input', () => {
          field.value = slider.value;
          field.dispatchEvent(new Event('input',{bubbles:true}));
        });
        slider.addEventListener('change', () => field.dispatchEvent(new Event('change',{bubbles:true})));
        field.addEventListener('input', () => slider.value = field.value);
        field.before(slider);
      }
    }
    if (!rows.some(row => getComputedStyle(row).display !== 'none')) continue;
    const button = document.createElement('button');
    button.textContent = name;
    categories.append(button);
    for (const row of rows) row.dataset.category = name;
    button.onclick = () => {
      for (const item of categories.children) item.setAttribute('aria-pressed',String(item === button));
      for (const row of menu.querySelectorAll('[data-category]')) {
        row.classList.toggle('inactive',row.dataset.category !== name);
      }
      menu.scrollTop = 0;
    };
  }
  for (const picker of menu.querySelectorAll('[data-color]')) {
    picker.setAttribute('aria-label','Customize ' + picker.dataset.color);
  }
  const actions = menu.querySelector(':scope > div > button:not(.categories button)').parentElement;
  actions.className = 'settings-actions';
  actions.addEventListener('click', () => {
    for (const slider of menu.querySelectorAll('.setting input[type=range]')) {
      slider.value = slider.nextElementSibling.value;
    }
  });
  categories.firstChild.click();
}

function setupRankings(board) {
  const sections = [...board.querySelectorAll('.leaderboard__section')];
  const controls = document.createElement('div');
  controls.className = 'ranking-filter';
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Score period');
  const search = document.createElement('input');
  search.type = 'search';
  search.placeholder = 'Find a player';
  search.setAttribute('aria-label', 'Find a player in the top 50');
  const empty = document.createElement('p');
  empty.setAttribute('role', 'status');
  empty.textContent = 'No matching players in the top 50.';
  const allTime = board.querySelector('.leaderboard__list--alltime');
  allTime.before(search, empty);
  board.querySelector('.leaderboard__identity').after(controls);

  function filterPlayers() {
    const query = search.value.trim().toLowerCase();
    let matches = 0;
    for (const row of allTime.children) {
      const name = row.querySelector('.leaderboard__name').dataset.username;
      row.hidden = !name.toLowerCase().includes(query);
      if (!row.hidden) matches++;
    }
    empty.hidden = !query || matches > 0;
  }
  search.oninput = filterPlayers;
  let selected;
  function refresh() {
    // The game determines which boards exist for the current mode.
    const available = sections.filter(section => section.style.display !== 'none');
    if (!available.includes(selected)) selected = available[0];
    controls.hidden = available.length < 2;
    sections.forEach((section, index) => {
      section.classList.toggle('unselected', available.includes(section) && section !== selected);
      const button = controls.children[index];
      button.hidden = !available.includes(section);
      button.setAttribute('aria-pressed', String(section === selected));
    });
    filterPlayers();
  }
  for (const section of sections) {
    const button = document.createElement('button');
    button.textContent = section.querySelector('h3').textContent;
    button.onclick = () => {
      selected = section;
      refresh();
      board.scrollTop = 0;
    };
    controls.append(button);
  }
  const observer = new MutationObserver(refresh);
  for (const section of sections) observer.observe(section, {attributeFilter:['style']});
  observer.observe(allTime, {childList:true});
  refresh();
  panel.addEventListener('close', () => {
    observer.disconnect();
    search.value = '';
    filterPlayers();
    controls.remove();
    search.remove();
    empty.remove();
    sections.forEach(section => section.classList.remove('unselected'));
  }, {once:true});
}

// The footer makes the page scrollable; keep game keys from scrolling it mid-run.
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ']);
const TEXT_ENTRY = 'input, select, textarea, [contenteditable]';
const ACTIVATES_ON_SPACE = 'button, a, summary, [role=button]';
window.addEventListener('keydown', event => {
  if (!SCROLL_KEYS.has(event.key) || panel.open) return;
  const target = event.target instanceof Element ? event.target : null;
  if (target?.closest(TEXT_ENTRY)) return;
  if (event.key === ' ' && target?.closest(ACTIVATES_ON_SPACE)) return;
  event.preventDefault();
});

for (const year of document.querySelectorAll('.site-footer [data-year]')) {
  year.textContent = String(new Date().getFullYear());
}
