// The all-games leaderboard page (/leaderboard/).
import {catalog} from './games.mjs';
import {thumbnail} from './art.mjs';
import {fetchAll,formatScore} from './leaderboard.mjs';

const grid=document.getElementById('boards');
const status=document.getElementById('boards-status');
const updated=document.getElementById('boards-updated');
const refresh=document.getElementById('refresh');

function myName() {
  try {return (localStorage.getItem('px.name')||'').toLowerCase();} catch {return '';}
}

function el(tag,className,text) {
  const node=document.createElement(tag);
  if(className) node.className=className;
  if(text!==undefined) node.textContent=text;
  return node;
}

function boardCard(game,entries,me) {
  const [name]=catalog[game];
  const card=el('section','board-card');
  card.setAttribute('aria-labelledby','board-'+game);

  const head=el('div','board-card__head');
  const art=el('canvas');
  art.width=art.height=360;
  art.setAttribute('aria-hidden','true');
  thumbnail(art,game);
  const title=el('h2',null,name);
  title.id='board-'+game;
  const play=el('a','board-card__play','Play');
  play.href='/#'+game;
  play.setAttribute('aria-label','Play '+name);
  head.append(art,title,play);
  card.append(head);

  if(!entries.length) {
    card.append(el('p','board-card__empty','No scores yet. Be the first!'));
    return card;
  }
  const list=el('ol','board-card__list');
  for(const entry of entries) {
    const item=el('li',entry.username.toLowerCase()===me?'me':'');
    item.append(el('span',null,entry.rank+'.'),el('span',null,entry.username),el('span',null,formatScore(game,entry)));
    list.append(item);
  }
  card.append(list);
  return card;
}

async function load() {
  refresh.disabled=true;
  status.textContent='Loading…';
  try {
    // Thumbnails use the pixel font; wait for it, but never fail on it.
    const [{games}]=await Promise.all([fetchAll(10),document.fonts.load('20px Upheav').catch(()=>null)]);
    const me=myName();
    grid.replaceChildren(...games.filter(({game})=>Object.hasOwn(catalog,game))
      .map(({game,entries})=>boardCard(game,entries,me)));
    status.textContent='';
    updated.textContent='Updated '+new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
  } catch(error) {
    status.textContent=error.message+(grid.childElementCount?' Showing the last loaded scores.':'');
  } finally {
    refresh.disabled=false;
  }
}

refresh.onclick=load;
load();

if('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/service-worker.js').catch(error=>console.warn('Offline cache unavailable',error));
}
