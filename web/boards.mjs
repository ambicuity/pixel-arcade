// The all-games leaderboard page (/leaderboard/).
import {catalog} from './games.mjs';
import {thumbnail} from './art.mjs';
import {fetchAll,fetchBadges,formatScore,formatResetsIn,formatWeekRange,profileHref} from './leaderboard.mjs';
import {showcase} from './achievements.mjs';
import {periodTabs} from './tabs.mjs';
import {loadLastWeekWinners} from './winners.mjs';

const grid=document.getElementById('boards');
const status=document.getElementById('boards-status');
const updated=document.getElementById('boards-updated');
const refresh=document.getElementById('refresh');
// During a deploy the CDN can briefly pair this script with an older page,
// so the tab and week elements are optional: the boards still render.
const weekInfo=document.getElementById('week-info');
// Last week's winners (optional for the same reason).
const winners=document.getElementById('winners');
const winnersList=document.getElementById('winners-list');
const winnersRange=document.getElementById('winners-range');
const winnersStatus=document.getElementById('winners-status');
let winnersRequest=0;
const periodFromHash=()=>location.hash==='#weekly'?'weekly':'alltime';
let request=0;
// Earned badge ids by lower-case name, kept until Refresh.
let badgeCache=new Map();

function myName() {
  try {return (localStorage.getItem('px.name')||'').toLowerCase();} catch {return '';}
}

function playerLink(name,className) {
  const link=el('a',className||'player-link',name);
  link.href=profileHref(name);
  return link;
}

function el(tag,className,text) {
  const node=document.createElement(tag);
  if(className) node.className=className;
  if(text!==undefined) node.textContent=text;
  return node;
}

function boardCard(game,entries,me,empty) {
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
    card.append(el('p','board-card__empty',empty));
    return card;
  }
  const list=el('ol','board-card__list');
  for(const entry of entries) {
    const item=el('li',entry.username.toLowerCase()===me?'me':'');
    const who=el('span','board-name');
    const badges=el('span','name-badges');
    badges.dataset.player=entry.username.toLowerCase();
    who.append(playerLink(entry.username),badges);
    item.append(el('span',null,entry.rank+'.'),who,el('span',null,formatScore(game,entry)));
    list.append(item);
  }
  card.append(list);
  return card;
}

function showWeek(week) {
  if(!weekInfo) return;
  weekInfo.hidden=!week;
  if(!week) return;
  const start=new Date(week.start+'T00:00:00Z').toLocaleDateString([], {day:'numeric',month:'short',timeZone:'UTC'});
  weekInfo.textContent='Week of '+start+' · '+formatResetsIn(week.resetsAt)+' (Mon 00:00 UTC)';
}

function fillBadges(slot,ids) {
  const {shown,hidden}=showcase(ids);
  if(!shown.length) return slot.replaceChildren();
  const names=[...shown,...hidden].map(b=>b.name).join(', ');
  slot.title=names;
  slot.setAttribute('role','img');
  slot.setAttribute('aria-label','Badges: '+names);
  slot.replaceChildren(...shown.map(b=>el('span','name-badges__icon',b.icon)),
    ...(hidden.length?[el('span','name-badges__more','+'+hidden.length)]:[]));
}

// Adds badges next to every name on the boards. Decorative: on failure the
// boards stay as they are.
async function loadBadges(mine) {
  const slots=[...grid.querySelectorAll('.name-badges')];
  const missing=[...new Set(slots.map(s=>s.dataset.player))].filter(n=>!badgeCache.has(n));
  try {
    if(missing.length) {
      const {players}=await fetchBadges(missing);
      for(const name of missing) badgeCache.set(name,[]);
      for(const {username,badges} of players) badgeCache.set(username.toLowerCase(),badges);
    }
  } catch(error) {
    console.warn('Badges unavailable',error);
    return;
  }
  if(mine!==request) return;
  for(const slot of slots) fillBadges(slot,badgeCache.get(slot.dataset.player)||[]);
}

async function load() {
  const mine=++request, wanted=tabs.period;
  refresh.disabled=true;
  status.textContent='Loading…';
  try {
    // Thumbnails use the pixel font; wait for it, but never fail on it.
    const [data]=await Promise.all([fetchAll(10,wanted),document.fonts.load('20px Upheav').catch(()=>null)]);
    if(mine!==request) return; // A newer tab or refresh superseded this one.
    const me=myName();
    const empty=wanted==='weekly'?'No scores this week yet. Be the first!':'No scores yet. Be the first!';
    grid.replaceChildren(...data.games.filter(({game})=>Object.hasOwn(catalog,game))
      .map(({game,entries})=>boardCard(game,entries,me,empty)));
    showWeek(data.week);
    status.textContent='';
    updated.textContent='Updated '+new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
    loadBadges(mine);
  } catch(error) {
    if(mine!==request) return;
    status.textContent=error.message+(grid.childElementCount?' Showing the last loaded scores.':'');
  } finally {
    if(mine===request) refresh.disabled=false;
  }
}

function winnerTile(game,entry,me) {
  const tile=el('li','winner'+(entry&&entry.username.toLowerCase()===me?' me':''));
  const art=el('canvas');
  art.width=art.height=360;
  art.setAttribute('aria-hidden','true');
  thumbnail(art,game);
  const text=el('div','winner__text');
  text.append(el('strong',null,catalog[game][0]));
  if(entry) {
    const who=el('span','winner__name');
    who.title=entry.username; // full name when the tile truncates it
    who.append(el('span','winner__trophy','🏆'),document.createTextNode(' '),playerLink(entry.username));
    who.firstChild.setAttribute('aria-hidden','true');
    text.append(who,el('small',null,formatScore(game,entry)));
  } else {
    text.append(el('small','winner__none','No winner'));
  }
  tile.append(art,text);
  return tile;
}

async function loadWinners() {
  if(!winners) return;
  const mine=++winnersRequest;
  winnersStatus.textContent='Loading…';
  try {
    const {week,all,winners:won}=await loadLastWeekWinners(Object.keys(catalog));
    if(mine!==winnersRequest) return;
    const me=myName();
    winnersRange.textContent=formatWeekRange(week.start);
    const anyWinner=won.length>0;
    winnersList.replaceChildren(...(anyWinner?all.map(({game,entry})=>winnerTile(game,entry,me)):[]));
    winnersStatus.textContent=anyWinner?'':'No winners last week. Top this week\'s board to be the first!';
  } catch(error) {
    if(mine!==winnersRequest) return;
    winnersStatus.textContent='Could not load last week\'s winners. '+error.message;
  }
}

const tabs=periodTabs({
  tabs:[...document.querySelectorAll('[role=tab]')],
  panel:grid,
  initial:periodFromHash(),
  onChange(period) {
    // Clear the other period's cards so the two boards are never mixed up.
    grid.replaceChildren();
    if(weekInfo) weekInfo.hidden=true;
    history.replaceState(null,'',period==='weekly'?'#weekly':location.pathname);
    load();
  }
});
window.addEventListener('hashchange',()=>tabs.select(periodFromHash()));

refresh.onclick=()=>{badgeCache=new Map();load();loadWinners();};
load();
loadWinners();

if('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/service-worker.js').catch(error=>console.warn('Offline cache unavailable',error));
}
