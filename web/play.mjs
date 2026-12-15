// Made By Ritesh Rana, contact@riteshrana.engineer
import {configure,prepare,cue,silence} from './sound.mjs';
import {catalog,create,act,tick} from './games.mjs';
import {paint,thumbnail} from './art.mjs';
import {fetchTop,submitScore,formatScore,formatResetsIn,formatWeekRange,describeSaved,NAME_PATTERN,profileHref} from './leaderboard.mjs';
import {periodTabs} from './tabs.mjs';
import {badgeSlot,createBadgeLoader} from './name-badges.mjs';
// Every name in a last week's winners list has this badge, so it is left out
// there. Kept local, not imported, so this script still loads next to an older
// name-badges.mjs while a deploy is rolling out.
const WINNERS_EXCLUDE=['weekly_winner'];
import {loadLastWeekWinners} from './winners.mjs';
import {isOffensiveName} from './username-filter.mjs';

const byId=id=>document.getElementById(id);
const board=byId('board'), cover=byId('cover'), start=byId('start'), pad=byId('pad');
const pause=byId('pause'), restart=byId('restart'), sound=byId('sound');
const form=byId('submit'), nameInput=byId('name'), submitStatus=byId('submit-status');
const ranksList=byId('ranks-list'), ranksStatus=byId('ranks-status');
// Optional: an older cached page (mid-deploy) may not have these yet.
const ranksWeek=byId('ranks-week');
let state,phase,record,frame,previous,elapsed,gesture,flagging;
// Active play time for the current run, excluding pauses.
let runMs=0, runStart=null;
function get(key) {
  try {return localStorage.getItem('px.'+key);} catch {return null;}
}
function save(key,value) {
  try {localStorage.setItem('px.'+key,value);} catch { /* Private browsing may disable storage. */ }
}
let audible=get('audio')!=='off';
const volume=byId('volume');
volume.value=get('volume')??60;
function setSound() {
  sound.textContent=audible?'Sound on':'Sound off';
  sound.setAttribute('aria-pressed',String(audible));
  configure(audible,Number(volume.value));
}
sound.onclick=()=>{
  audible=!audible;
  if(audible&&Number(volume.value)===0) {volume.value=60;save('volume',60);}
  save('audio',audible?'on':'off');
  setSound();
  cue('select');
};
volume.oninput=()=>{
  audible=Number(volume.value)>0;
  save('volume',volume.value);
  save('audio',audible?'on':'off');
  setSound();
};
volume.onchange=()=>cue('select');
setSound();

// Home page banner with last week's #1 in each game. Decorative: it stays
// hidden when there are no winners, or when it cannot load (logged only).
async function winnersBanner() {
  const banner=byId('winners-banner'), list=byId('winners-banner-list');
  if(!banner||!list) return; // Older cached page without the banner.
  try {
    const {week,winners}=await loadLastWeekWinners(Object.keys(catalog));
    if(!winners.length) return;
    const me=(get('name')||'').toLowerCase();
    list.replaceChildren(...winners.map(({game,entry})=>{
      const chip=document.createElement('li');
      if(entry.username.toLowerCase()===me) chip.className='me';
      const name=document.createElement('strong'), who=document.createElement('a'), score=document.createElement('span');
      who.href=profileHref(entry.username);
      name.textContent=catalog[game][0];
      who.textContent=entry.username;
      who.title=entry.username;
      score.className='winners-banner__score';
      score.textContent='· '+formatScore(game,entry);
      chip.append(name,who,badgeSlot(entry.username),score);
      return chip;
    }));
    byId('winners-banner-range').textContent=formatWeekRange(week.start);
    banner.hidden=false;
    rankBadges.decorate(list,()=>true,{exclude:WINNERS_EXCLUDE,tooltip:true});
  } catch(error) {
    console.warn('Last week\'s winners unavailable',error);
  }
}

// "My scores" link in the library once this browser has posted under a name.
function showMyProfileLink() {
  const link=byId('my-profile');
  if(!link) return; // Older cached page without the link.
  const name=get('name')||'';
  link.hidden=!NAME_PATTERN.test(name);
  if(!link.hidden) link.href=profileHref(name);
}

function library() {
  showMyProfileLink();
  const cards=byId('cards');
  cards.replaceChildren();
  for(const id of Object.keys(catalog)) {
    const link=document.createElement('a');
    link.href=id==='classic'?'/index-pixel-block.html':'#'+id;
    const art=document.createElement('canvas');
    art.width=art.height=360;
    art.setAttribute('aria-hidden','true');
    thumbnail(art,id);
    const title=document.createElement('strong'), caption=document.createElement('small');
    title.textContent=catalog[id][0];
    caption.textContent=get(id)?'Best '+get(id):'Play now';
    link.append(art,title,caption);
    cards.append(link);
  }
}
function route() {
  cancelAnimationFrame(frame);
  gesture=null;
  const id=location.hash.slice(1);
  if(id==='classic') return location.replace('/index-pixel-block.html');
  const playing=Object.hasOwn(catalog,id);
  silence();
  prepare(playing?id:null);
  byId('play').hidden=!playing;
  byId('library').hidden=playing;
  byId('back').hidden=!playing;
  phase='library';
  document.title='Pixel Arcade';
  window.scrollTo(0,0);
  if(!playing) {library();return;}
  const [name,,tip]=catalog[id];
  byId('title').textContent=name;
  document.title=name+' | Pixel Arcade';
  byId('tip').textContent=tip;
  board.setAttribute('aria-label',name+'. '+tip+(id==='mines'?' Arrows move, F flags, Enter reveals.':''));
  record=Number(get(id))||0;
  newRun(id);
  makePad();
  show('ready');
  loadRanks(id);
}
function newRun(id) {
  state=create(id);
  state.effect=cue;
  runMs=0;runStart=null;
}
function stopClock() {
  if(runStart===null) return;
  runMs+=performance.now()-runStart;
  runStart=null;
}

// ---- Leaderboard ----
// The Top 10 panel's All time / This week tabs; the choice is remembered.
const ranksTabButtons=[...document.querySelectorAll('#ranks [role=tab]')];
const ranksTabs=periodTabs({
  tabs:ranksTabButtons,
  panel:byId('ranks-panel'),
  // Without visible tabs (older cached page) always show all-time, so the list matches its heading.
  initial:ranksTabButtons.length?get('ranksPeriod')||'alltime':'alltime',
  onChange(period) {
    save('ranksPeriod',period);
    if(Object.hasOwn(catalog,location.hash.slice(1))) loadRanks(location.hash.slice(1));
  }
});
let ranksRequest=0, ranksShown='';
function showRanksWeek(week) {
  if(!ranksWeek) return;
  ranksWeek.hidden=!week;
  if(week) ranksWeek.textContent=formatResetsIn(week.resetsAt)+' (Mon 00:00 UTC)';
}
// Badges next to Top 10 names; cleared after posting so a new badge shows.
const rankBadges=createBadgeLoader();
async function loadRanks(id) {
  const mine=++ranksRequest, period=ranksTabs.period, key=id+'/'+period;
  // Never show one game's or period's list under another's heading.
  if(ranksShown!==key) {ranksList.replaceChildren();showRanksWeek(null);ranksShown='';}
  ranksStatus.textContent='Loading…';
  try {
    const {entries,week}=await fetchTop(id,10,period);
    if(mine!==ranksRequest) return; // A newer game, tab or refresh took over.
    renderRanks(id,entries);
    rankBadges.decorate(ranksList,()=>mine===ranksRequest,{tooltip:true});
    showRanksWeek(week);
    ranksShown=key;
    ranksStatus.textContent=entries.length?'':period==='weekly'?'No scores this week yet. Be the first!':'No scores yet. Be the first!';
  } catch(error) {
    if(mine!==ranksRequest) return;
    ranksList.replaceChildren();
    showRanksWeek(null);
    ranksShown='';
    ranksStatus.textContent=error.message;
  }
}
function renderRanks(id,entries) {
  const me=(get('name')||'').toLowerCase();
  ranksList.replaceChildren(...entries.map(entry=>{
    const item=document.createElement('li');
    if(entry.username.toLowerCase()===me) item.className='me';
    const rank=document.createElement('span'), who=document.createElement('span'), link=document.createElement('a'), pts=document.createElement('span');
    link.href=profileHref(entry.username);
    link.className='player-link';
    link.textContent=entry.username;
    who.className='board-name';
    who.append(link,badgeSlot(entry.username));
    rank.textContent=entry.rank+'.';
    pts.textContent=formatScore(id,entry);
    item.append(rank,who,pts);
    return item;
  }));
}
function offerSubmit() {
  submitStatus.textContent='';
  form.hidden=!(state.score>0);
  nameInput.value=get('name')||'';
}
form.onsubmit=async e=>{
  e.preventDefault();
  if(phase!=='done'||!(state.score>0)||form.hidden) return;
  const username=nameInput.value.trim();
  if(!NAME_PATTERN.test(username)) {
    submitStatus.textContent='Use 3-20 letters, numbers, _ or -.';
    nameInput.focus();
    return;
  }
  if(isOffensiveName(username)) {
    submitStatus.textContent='Please choose a different name.';
    nameInput.focus();
    return;
  }
  const run={game:state.id,username,score:state.score,durationMs:runMs};
  const current=state;
  const button=form.querySelector('button');
  button.disabled=true;
  submitStatus.textContent='Saving…';
  try {
    const result=await submitScore(run);
    save('name',username);
    rankBadges.clear(); // This run may have earned a badge.
    if(state!==current) return; // A new run started while saving.
    form.hidden=true;
    submitStatus.textContent=describeSaved(result);
    loadRanks(run.game);
  } catch(error) {
    if(state===current) submitStatus.textContent=error.message;
  } finally {
    button.disabled=false;
  }
};
function draw() {
  const ctx=board.getContext('2d');
  ctx.setTransform(2,0,0,2,0,0);
  paint(board,state);
  const text=state.id==='mines'?state.score+'/71   ⚑ '+(10-state.flags.size):'Score '+state.score;
  if(byId('score').textContent!==text) byId('score').textContent=text;
  if(state.score>record) {
    record=state.score;save(state.id,record);
  }
  const best='Best '+record;
  if(byId('best').textContent!==best) byId('best').textContent=best;
}
function show(next) {
  if(next==='paused') {silence();cue('pause');}
  if(next==='running') cue(phase==='paused'?'resume':'start');
  if(phase==='running') stopClock();
  if(next==='running') runStart=performance.now();
  if(next!=='done') {form.hidden=true;submitStatus.textContent='';}
  phase=next;
  cancelAnimationFrame(frame);
  gesture=null;
  state.held?.clear();
  const running=next==='running';
  pause.disabled=!running&&next!=='paused';
  pause.textContent=next==='paused'?'Resume':'Pause';
  restart.disabled=next==='ready';
  cover.hidden=running;
  pad.inert=!running;
  draw();
  if(running) {
    board.focus({preventScroll:true});
    previous=performance.now();elapsed=0;
    if(!['merge','mines'].includes(state.id)) frame=requestAnimationFrame(loop);
    return;
  }
  const done=next==='done';
  cover.querySelector('h2').textContent=done?state.end:next==='paused'?'Paused':'How to play';
  cover.querySelector('p').textContent=done?'Score '+state.score+'  ·  Best '+record:catalog[state.id][1];
  start.textContent=done?'Play again':next==='paused'?'Resume':'Play';
  if(done) offerSubmit();
  if(next!=='ready') start.focus({preventScroll:true});
}
function loop(now) {
  elapsed+=Math.min(.08,(now-previous)/1000);
  previous=now;
  while(elapsed>=1/120) {tick(state,1/120);elapsed-=1/120;}
  finishFrame();
  if(phase==='running') frame=requestAnimationFrame(loop);
}
function finishFrame() {
  if(state.end) {
    show('done');
    silence();
    cue(state.end==='Mine hit'?'mine':['Game over','No moves left'].includes(state.end)?'loss':'win');
  }
  else draw();
}
function begin() {
  if(phase==='done') newRun(state.id);
  if(phase!=='paused') setFlag(false);
  show('running');
}
start.onclick=begin;
pause.onclick=()=>show(phase==='running'?'paused':'running');
restart.onclick=()=>{silence();newRun(state.id);show('ready');begin();};
function send(key,n) {
  if(phase!=='running') return;
  act(state,key,n);finishFrame();
}
// A single move (swipe or keyboard-activated pad button): never left held down.
function tap(key) {
  send(key);
  state.held?.delete(key);
}
function setFlag(value) {
  flagging=value;
  if(state.id==='mines') {
    pad.firstChild.setAttribute('aria-pressed',String(!value));
    pad.lastChild.setAttribute('aria-pressed',String(value));
  }
}
function makePad() {
  pad.replaceChildren();
  const id=state.id;
  const keys={classic:['left','right','rotate','drop'],snake:['left','up','down','right'],
    merge:['left','up','down','right'],
    breaker:['left','right'],stack:['Drop'],wings:['Flap'],mines:['Reveal','Flag']}[id];
  const labels={rotate:'Rotate',drop:'Drop',Flap:'Flap',Drop:'Drop',Reveal:'Reveal',Flag:'Flag'};
  for(const key of keys) {
    const b=document.createElement('button');
    const arrow={left:'←',up:'↑',down:'↓',right:'→'}[key];
    b.textContent=arrow||labels[key]||key;
    if(arrow) {b.className='arrow';b.setAttribute('aria-label',key);}
    if(id==='mines') b.onclick=()=>{setFlag(key==='Flag');cue('select');};
    else {
      b.onpointerdown=e=>{
        e.preventDefault();b.setPointerCapture(e.pointerId);send(key);
      };
      b.onlostpointercapture=()=>state.held?.delete(key);
      b.onclick=e=>{
        if(e.detail!==0) return;
        if(id==='breaker') send('move',state.paddle+(key==='left'?-28:28));
        else tap(key);
      };
    }
    pad.append(b);
  }
  setFlag(false);
}
const point=e=>{
  const r=board.getBoundingClientRect();
  return [(e.clientX-r.left)*360/r.width,(e.clientY-r.top)*360/r.height];
};
board.onpointerdown=e=>{
  if(!e.isPrimary||phase!=='running') return;
  const [x,y]=point(e);
  board.setPointerCapture(e.pointerId);
  gesture=[x,y,e.button];
  if(state.id==='breaker') send('move',x);
  if(['stack','wings'].includes(state.id)) send('tap');
};
board.onpointermove=e=>{
  if(gesture&&state.id==='breaker') send('move',point(e)[0]);
};
board.oncontextmenu=e=>e.preventDefault();
board.onpointercancel=()=>gesture=null;
board.onpointerup=e=>{
  if(!gesture||!e.isPrimary) return;
  const [x,y]=point(e),dx=x-gesture[0],dy=y-gesture[1],button=gesture[2];
  gesture=null;
  if(state.id==='mines'&&x>=0&&x<360&&y>=0&&y<360&&Math.hypot(dx,dy)<16)
    send(flagging||button===2?'flag':'reveal',Math.floor(x/40)+9*Math.floor(y/40));
  if(state.id==='classic') {
    if(Math.hypot(dx,dy)<16) send('rotate');
    else if(Math.abs(dx)>Math.abs(dy)) tap(dx>0?'right':'left');
    else if(dy>14) send('drop');
  }
  if(['snake','merge'].includes(state.id)&&Math.max(Math.abs(dx),Math.abs(dy))>14)
    send(Math.abs(dx)>Math.abs(dy)?dx>0?'right':'left':dy>0?'down':'up');
};
window.addEventListener('keydown',e=>{
  if(phase==='library'||e.altKey||e.ctrlKey||e.metaKey) return;
  const target=e.target instanceof Element?e.target:null;
  if(target?.closest('input,form')) return;
  const key=e.key.toLowerCase();
  if((key==='p'||key==='escape')&&!pause.disabled) {
    if(!e.repeat) pause.click();
    return;
  }
  if(target?.closest('button,a')&&[' ','enter'].includes(key)) return;
  if(phase!=='running') {
    if(!e.repeat&&(key===' '||key==='enter')) {e.preventDefault();begin();}
    return;
  }
  if(key.startsWith('arrow')) {
    e.preventDefault();
    const dir=key.slice(5);
    // Stack and Wings ignore arrows. In Blocks, holding down soft-drops the
    // piece; sideways moves repeat inside the game while the key is held.
    if(['stack','wings'].includes(state.id)) return;
    if(!e.repeat||(state.id==='classic'&&dir==='down')) send(dir);
  } else if(state.id==='mines'&&['f','enter',' '].includes(key)) {
    e.preventDefault();if(!e.repeat) send(key==='f'?'flag':'reveal');
  } else if(state.id==='classic'&&key===' ') {
    e.preventDefault();if(!e.repeat) send('drop');
  } else if(['stack','wings'].includes(state.id)&&key===' ') {
    e.preventDefault();if(!e.repeat) send('tap');
  }
});
window.addEventListener('keyup',e=>state?.held?.delete(e.key.slice(5).toLowerCase()));
function autoPause() {
  if(phase==='running') show('paused');
}
window.addEventListener('blur',autoPause);
document.addEventListener('visibilitychange',()=>{if(document.hidden) autoPause();});
window.addEventListener('hashchange',route);
document.fonts.load('20px Upheav').then(()=>{if(phase==='library') library();else if(state) draw();});
route();
winnersBanner();

if('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/service-worker.js').catch(error=>console.warn('Offline cache unavailable',error));
}
