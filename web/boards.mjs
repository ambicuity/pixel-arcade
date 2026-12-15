// Made By Ritesh Rana, contact@riteshrana.engineer
// The all-games leaderboard page (/leaderboard/).
import {catalog} from './games.mjs';
import {thumbnail} from './art.mjs';
import {fetchAll,formatScore,formatResetsIn,formatWeekRange,profileHref} from './leaderboard.mjs';
import {badgeSlot,createBadgeLoader} from './name-badges.mjs';

// Every name in a last week's winners list has this badge, so it is left out
// there. Kept local, not imported, so this script still loads next to an older
// name-badges.mjs while a deploy is rolling out.
const WINNERS_EXCLUDE=['weekly_winner'];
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
// The tabs this page offers. Kept local (not in tabs.mjs's PERIODS) so the
// in-game Top 10 keeps its two tabs.
const BOARD_PERIODS=['alltime','weekly','lastweek'];
const periodFromHash=()=>{
  const period=location.hash.slice(1);
  return BOARD_PERIODS.includes(period)?period:'alltime';
};
const EMPTY={
  alltime:'No scores yet. Be the first!',
  weekly:'No scores this week yet. Be the first!',
  lastweek:'No scores last week.'
};
let request=0;
// Badges next to names, kept until Refresh.
const nameBadges=createBadgeLoader();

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
  play.href=game==='classic'?'/index-pixel-block.html':'/#'+game;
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
    who.append(playerLink(entry.username),badgeSlot(entry.username));
    item.append(el('span',null,entry.rank+'.'),who,el('span',null,formatScore(game,entry)));
    list.append(item);
  }
  card.append(list);
  return card;
}

function showWeek(week,period) {
  if(!weekInfo) return;
  weekInfo.hidden=!week;
  if(!week) return;
  if(period==='lastweek') {
    weekInfo.textContent=formatWeekRange(week.start)+' · Final standings';
    return;
  }
  const start=new Date(week.start+'T00:00:00Z').toLocaleDateString([], {day:'numeric',month:'short',timeZone:'UTC'});
  weekInfo.textContent='Week of '+start+' · '+formatResetsIn(week.resetsAt)+' (Mon 00:00 UTC)';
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
    const empty=EMPTY[wanted]||EMPTY.alltime;
    grid.replaceChildren(...data.games.filter(({game})=>Object.hasOwn(catalog,game))
      .map(({game,entries})=>boardCard(game,entries,me,empty)));
    showWeek(data.week,wanted);
    status.textContent='';
    updated.textContent='Updated '+new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
    nameBadges.decorate(grid,()=>mine===request,{tooltip:true});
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
    const badges=el('span','winner__badges');
    badges.append(badgeSlot(entry.username));
    text.append(who,badges,el('small',null,formatScore(game,entry)));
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
    nameBadges.decorate(winnersList,()=>mine===winnersRequest,{exclude:WINNERS_EXCLUDE,tooltip:true});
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
  periods:BOARD_PERIODS,
  onChange(period) {
    // Clear the other period's cards so the two boards are never mixed up.
    grid.replaceChildren();
    if(weekInfo) weekInfo.hidden=true;
    history.replaceState(null,'',period==='alltime'?location.pathname:'#'+period);
    load();
  }
});
window.addEventListener('hashchange',()=>tabs.select(periodFromHash()));

refresh.onclick=()=>{nameBadges.clear();load();loadWinners();};
load();
loadWinners();

if('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/service-worker.js').catch(error=>console.warn('Offline cache unavailable',error));
}
