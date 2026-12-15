// The all-games leaderboard page (/leaderboard/).
import {catalog} from './games.mjs';
import {thumbnail} from './art.mjs';
import {fetchAll,formatScore,formatResetsIn} from './leaderboard.mjs';

const grid=document.getElementById('boards');
const status=document.getElementById('boards-status');
const updated=document.getElementById('boards-updated');
const refresh=document.getElementById('refresh');
// During a deploy the CDN can briefly pair this script with an older page,
// so the tab and week elements are optional: the boards still render.
const weekInfo=document.getElementById('week-info');
const tabs=[...document.querySelectorAll('[role=tab]')];
const PERIODS=['alltime','weekly'];
let period=location.hash==='#weekly'?'weekly':'alltime';
let request=0;

function myName() {
  try {return (localStorage.getItem('px.name')||'').toLowerCase();} catch {return '';}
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
    item.append(el('span',null,entry.rank+'.'),el('span',null,entry.username),el('span',null,formatScore(game,entry)));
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

async function load() {
  const mine=++request, wanted=period;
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
  } catch(error) {
    if(mine!==request) return;
    status.textContent=error.message+(grid.childElementCount?' Showing the last loaded scores.':'');
  } finally {
    if(mine===request) refresh.disabled=false;
  }
}

function selectTab(next,{focus=false}={}) {
  period=next;
  for(const tab of tabs) {
    const selected=tab.dataset.period===next;
    tab.setAttribute('aria-selected',String(selected));
    tab.tabIndex=selected?0:-1;
    if(selected) {
      grid.setAttribute('aria-labelledby',tab.id);
      if(focus) tab.focus();
    }
  }
  // Clear the other period's cards so the two boards are never mixed up.
  grid.replaceChildren();
  if(weekInfo) weekInfo.hidden=true;
  history.replaceState(null,'',next==='weekly'?'#weekly':location.pathname);
  load();
}

for(const tab of tabs) {
  tab.onclick=()=>{if(tab.dataset.period!==period) selectTab(tab.dataset.period);};
  tab.onkeydown=e=>{
    const step={ArrowRight:1,ArrowLeft:-1}[e.key];
    if(!step) return;
    e.preventDefault();
    const next=PERIODS[(PERIODS.indexOf(period)+step+PERIODS.length)%PERIODS.length];
    selectTab(next,{focus:true});
  };
}
window.addEventListener('hashchange',()=>{
  const next=location.hash==='#weekly'?'weekly':'alltime';
  if(next!==period) selectTab(next);
});

refresh.onclick=load;
selectTab(period);

if('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/service-worker.js').catch(error=>console.warn('Offline cache unavailable',error));
}
