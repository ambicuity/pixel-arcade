// Player profile page: /player/#name shows that player's best score and rank
// in every game, all time and this week. With no name it opens the saved
// player name from this browser, if any.
import {catalog} from './games.mjs';
import {thumbnail} from './art.mjs';
import {fetchPlayer,formatScore,formatResetsIn,NAME_PATTERN,profileHref} from './leaderboard.mjs';

const byId=id=>document.getElementById(id);
const title=byId('profile-title');
const status=byId('profile-status');
const summary=byId('profile-summary');
const grid=byId('profile-games');
const weekNote=byId('profile-week');
const form=byId('find');
const input=byId('find-name');
let request=0;

function savedName() {
  try {return localStorage.getItem('px.name')||'';} catch {return '';}
}

function nameFromHash() {
  try {return decodeURIComponent(location.hash.slice(1)).trim();} catch {return '';}
}

function el(tag,className,text) {
  const node=document.createElement(tag);
  if(className) node.className=className;
  if(text!==undefined) node.textContent=text;
  return node;
}

function standingRow(label,game,entry,none) {
  const row=el('div','profile-card__row');
  row.append(el('span','profile-card__label',label));
  if(!entry) {
    row.append(el('span','profile-card__none',none));
    return row;
  }
  const rank=el('span','profile-card__rank'+(entry.rank===1?' first':''),(entry.rank===1?'🏆 ':'')+'#'+entry.rank);
  row.append(el('span','profile-card__score',formatScore(game,entry)),rank);
  return row;
}

function gameCard({game,allTime,weekly}) {
  const [name]=catalog[game];
  const card=el('section','profile-card'+(allTime?'':' unplayed'));
  card.setAttribute('aria-labelledby','profile-'+game);
  const head=el('div','board-card__head');
  const art=el('canvas');
  art.width=art.height=360;
  art.setAttribute('aria-hidden','true');
  thumbnail(art,game);
  const heading=el('h2',null,name);
  heading.id='profile-'+game;
  const play=el('a','board-card__play','Play');
  play.href='/#'+game;
  play.setAttribute('aria-label','Play '+name);
  head.append(art,heading,play);
  card.append(head,standingRow('All time',game,allTime,'Not played yet'),standingRow('This week',game,weekly,'No run this week'));
  return card;
}

function describe(games) {
  const played=games.filter(g=>g.allTime);
  const firsts=played.filter(g=>g.allTime.rank===1).length;
  const topTens=played.filter(g=>g.allTime.rank<=10).length;
  const parts=[`${played.length} of ${games.length} games played`,`${topTens} in an all-time top 10`];
  if(firsts) parts.push(`${firsts} all-time #1`);
  return parts.join(' · ');
}

function reset(message) {
  grid.replaceChildren();
  summary.hidden=true;
  weekNote.textContent='';
  status.textContent=message;
}

async function show(name) {
  const mine=++request;
  input.value=name;
  title.replaceChildren(document.createTextNode('Player '),el('span',null,'profile'));
  document.title='Player | Pixel Arcade';
  if(!name) return reset('Enter a player name to see their best scores.');
  if(!NAME_PATTERN.test(name)) return reset('Names are 3-20 letters, numbers, _ or -.');
  reset('Loading…');
  try {
    const data=await fetchPlayer(name);
    if(mine!==request) return;
    const games=data.games.filter(({game})=>Object.hasOwn(catalog,game));
    title.replaceChildren(el('span',null,data.username));
    document.title=`${data.username} | Pixel Arcade`;
    const isMe=data.username.toLowerCase()===savedName().toLowerCase();
    summary.textContent=(isMe?'You · ':'')+describe(games);
    summary.hidden=false;
    grid.replaceChildren(...games.map(gameCard));
    weekNote.textContent='This week\'s ranks: '+formatResetsIn(data.week.resetsAt)+' (Mon 00:00 UTC).';
    status.textContent='';
  } catch(error) {
    if(mine!==request) return;
    reset(error.message);
  }
}

form.addEventListener('submit',e=>{
  e.preventDefault();
  const name=input.value.trim();
  const target=profileHref(name);
  if(location.pathname+location.hash===target) show(name);
  else location.hash=target.slice(target.indexOf('#'));
});
addEventListener('hashchange',()=>show(nameFromHash()));

const initial=nameFromHash()||savedName();
if(initial&&!location.hash) history.replaceState(null,'',profileHref(initial));
show(initial);
