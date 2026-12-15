// Made By Ritesh Rana, contact@riteshrana.engineer
// The "Sponsored by" strip shown on every page. This list is the one place
// sponsors are defined: tests/sponsors.test.mjs checks that each page, the
// offline cache and the README stay in step with it. The sponsors and their
// wording match https://whatsmyip.riteshrana.engineer, which is listed too.

export const SPONSOR_CONTACT = 'mailto:contact@riteshrana.engineer';

export const SPONSORS = Object.freeze([
  { name: 'New Grad Jobs', tagline: 'New grad and entry-level jobs, updated every 30 minutes.',
    url: 'https://jobs.riteshrana.engineer/', logo: '/partners/new-grad-jobs.png' },
  { name: 'Utilio', tagline: '546 free online tools that run in your browser.',
    url: 'https://utilio.riteshrana.engineer/', logo: '/partners/utilio.png' },
  { name: 'ExpertEdge', tagline: 'DevOps courses: Kubernetes, Terraform, Argo CD and OpenTelemetry.',
    url: 'https://www.expertedge.org/roles/devops-engineer?utm_source=riteshrana&utm_medium=newsletter&utm_campaign=team-partner',
    logo: '/partners/expertedge.png' },
  { name: 'Tailr', tagline: 'Truthful, ATS-ready resumes tailored to every job.',
    url: 'https://tailr.uk/', logo: '/partners/tailr.png' },
  { name: 'whatsmyip', tagline: 'Privacy-first network toolkit: your IP, leak tests, speed, MTR, DNS and more.',
    url: 'https://whatsmyip.riteshrana.engineer/', logo: '/partners/whatsmyip.png' }
].map(Object.freeze));

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function card({ name, tagline, url, logo }) {
  const link = el('a', 'sponsor');
  link.href = url;
  link.target = '_blank';
  link.rel = 'sponsored noopener noreferrer';
  const img = el('img', 'sponsor__logo');
  Object.assign(img, { src: logo, alt: '', width: 32, height: 32, decoding: 'async', loading: 'lazy' });
  const text = el('span', 'sponsor__text');
  text.append(el('span', 'sponsor__name', name), el('span', 'sponsor__tag', tagline));
  link.append(img, text);
  const item = el('li');
  item.append(link);
  return item;
}

/** Fills root (an element with id="sponsors") with the strip and shows it. */
export function renderSponsors(root) {
  if (!root) return;
  const head = el('div', 'sponsors__head');
  const title = el('h2', 'sponsors__title', 'Sponsored by');
  title.id = 'sponsors-title';
  const cta = el('a', 'sponsors__cta', 'Become a sponsor ›');
  cta.href = SPONSOR_CONTACT;
  head.append(title, cta);
  const list = el('ul', 'sponsors__list');
  list.append(...SPONSORS.map(card));
  root.setAttribute('aria-labelledby', title.id);
  root.replaceChildren(head, list);
  root.hidden = false;
}

if (globalThis.document) renderSponsors(document.getElementById('sponsors'));
