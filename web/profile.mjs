// Player profile page: /player/#name shows that player's best score and rank
// in every game, all time and this week. With no name it opens the saved
// player name from this browser, if any.
import {catalog} from './games.mjs';
import {thumbnail} from './art.mjs';
import {fetchPlayer,formatScore,formatResetsIn,NAME_PATTERN,profileHref} from './leaderboard.mjs';
import {achievementsFor,showcase} from './achievements.mjs';

const HEADER_BADGES=4;

const byId=id=>document.getElementById(id);
const title=byId('profile-title');
const status=byId('profile-status');
const summary=byId('profile-summary');
const grid=byId('profile-games');
const weekNote=byId('profile-week');
const form=byId('find');
// Optional: an older cached page has no badges section.
const badges=byId('badges');
const badgesList=byId('badges-list');
const badgesCount=byId('badges-count');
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

function badgeItem(badge) {
  const item=el('li','badge'+(badge.earned?' earned':''));
  const icon=el('span','badge__icon',badge.icon);
  icon.setAttribute('aria-hidden','true');
  const text=el('div','badge__text');
  text.append(el('strong',null,badge.name),el('small',null,badge.description));
  const {current,target}=badge.progress;
  if(badge.earned) {
    text.append(el('span','badge__state','Earned'));
  } else if(target>1) {
    const bar=el('span','badge__bar');
    bar.setAttribute('aria-hidden','true');
    const fill=el('span');
    fill.style.width=Math.round(current/target*100)+'%';
    bar.append(fill);
    text.append(el('span','badge__state',`${current.toLocaleString()} / ${target.toLocaleString()}`),bar);
  } else {
    text.append(el('span','badge__state','Locked'));
  }
  item.append(icon,text);
  return item;
}

// Badge pills under the player's name, built here so the page markup needs no
// change. "+N more" scrolls to the Achievements section; it is a button
// because the hash names the player.
const headline=el('ul','profile-headline');
headline.setAttribute('aria-label','Top badges');
headline.hidden=true;
title.after(headline);

function showHeadline(list) {
  const {shown,hidden}=showcase(list.filter(b=>b.earned).map(b=>b.id),{limit:HEADER_BADGES});
  headline.hidden=!shown.length;
  const pills=shown.map(b=>{
    const pill=el('li','profile-headline__badge');
    pill.title=b.description;
    const icon=el('span',null,b.icon);
    icon.setAttribute('aria-hidden','true');
    pill.append(icon,document.createTextNode(' '+b.name));
    return pill;
  });
  if(hidden.length&&badges) {
    const more=el('button','profile-headline__more','+'+hidden.length+' more');
    more.type='button';
    more.setAttribute('aria-label',`${hidden.length} more badges: see Achievements`);
    more.addEventListener('click',()=>badges.scrollIntoView({behavior:'smooth',block:'start'}));
    const item=el('li');
    item.append(more);
    pills.push(item);
  }
  headline.replaceChildren(...pills);
}

function showBadges(data,games) {
  const list=achievementsFor({...data,games});
  showHeadline(list);
  if(!badges) return;
  badgesCount.textContent=`${list.filter(b=>b.earned).length} of ${list.length}`;
  badgesList.replaceChildren(...list.map(badgeItem));
  badges.hidden=false;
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
  headline.hidden=true;
  if(badges) badges.hidden=true;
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
    showBadges(data,games);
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
