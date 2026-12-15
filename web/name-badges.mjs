// Made By Ritesh Rana, contact@riteshrana.engineer
// Badge icons next to player names, shared by the leaderboard page and the
// in-game Top 10. Lists render first with empty slots (badgeSlot), then
// decorate() fills every slot from one request. Decorative: on failure the
// slots stay empty.
import {fetchBadges} from './leaderboard.mjs';
import {showcase} from './achievements.mjs';

function el(tag,className,text) {
  const node=document.createElement(tag);
  node.className=className;
  if(text!==undefined) node.textContent=text;
  return node;
}

/** An empty slot for `name`'s badges, to place after the name. */
export function badgeSlot(name) {
  const slot=el('span','name-badges');
  slot.dataset.player=name.toLowerCase();
  return slot;
}

let tipCount=0;

// Dismissed with Escape until the pointer or focus leaves (WCAG 1.4.13).
// Escape closes an open tooltip first and goes no further, so it does not
// also pause a running game; the next Escape reaches the page as usual.
function dismissible(item) {
  if(item.dataset.tipReady) return;
  item.dataset.tipReady='1';
  item.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||item.classList.contains('tip-off')) return;
    item.classList.add('tip-off');
    e.stopPropagation();
  });
  const restore=()=>item.classList.remove('tip-off');
  item.addEventListener('mouseleave',restore);
  item.addEventListener('focusout',restore);
}

// A tooltip on the slot's list item naming every notable badge, including any
// left out of the icons. It shows on hover and keyboard focus, and the item's
// link points to it with aria-describedby.
function tooltip(slot,ids) {
  const item=slot.closest('li');
  if(!item) return false;
  item.querySelector('.badge-tip')?.remove();
  const link=item.querySelector('a');
  const {shown}=showcase(ids,{limit:Infinity});
  if(!shown.length) {
    link?.removeAttribute('aria-describedby');
    return false;
  }
  const tip=el('div','badge-tip');
  tip.id='badge-tip-'+(++tipCount);
  tip.setAttribute('role','tooltip');
  const box=el('div','badge-tip__box');
  box.append(el('strong','badge-tip__title','Badges'));
  for(const badge of shown) {
    const row=el('div','badge-tip__row');
    const icon=el('span','badge-tip__icon',badge.icon);
    icon.setAttribute('aria-hidden','true');
    row.append(icon,el('span','badge-tip__name',badge.name));
    box.append(row);
  }
  tip.append(box);
  item.append(tip);
  item.classList.add('has-tip');
  link?.setAttribute('aria-describedby',tip.id);
  dismissible(item);
  return true;
}

function fill(slot,ids,exclude,withTooltip) {
  const hasTip=withTooltip&&tooltip(slot,ids);
  const {shown,hidden}=showcase(ids,{exclude});
  if(!shown.length) return slot.replaceChildren();
  const names=[...shown,...hidden].map(b=>b.name).join(', ');
  if(!hasTip) slot.title=names; // The tooltip already names them.
  slot.setAttribute('role','img');
  slot.setAttribute('aria-label','Badges: '+names);
  slot.replaceChildren(...shown.map(b=>el('span','name-badges__icon',b.icon)),
    ...(hidden.length?[el('span','name-badges__more','+'+hidden.length)]:[]));
}

/**
 * Remembers each player's badges until clear(), so switching lists asks only
 * for names it has not seen. decorate(root, isCurrent, {exclude}) fills the
 * slots under root unless isCurrent() says a newer list has replaced it
 * meanwhile; exclude names badges not worth showing in that list, and
 * tooltip adds a badge tooltip to each slot's list item.
 */
export function createBadgeLoader() {
  let cache=new Map();
  return {
    clear() {cache=new Map();},
    async decorate(root,isCurrent=()=>true,{exclude=[],tooltip:withTooltip=false}={}) {
      const slots=[...root.querySelectorAll('.name-badges')];
      const missing=[...new Set(slots.map(s=>s.dataset.player))].filter(n=>!cache.has(n));
      try {
        if(missing.length) {
          const {players}=await fetchBadges(missing);
          const known=new Map(players.map(p=>[p.username.toLowerCase(),p.badges]));
          for(const name of missing) cache.set(name,known.get(name)||[]);
        }
      } catch(error) {
        console.warn('Badges unavailable',error);
        return;
      }
      if(!isCurrent()) return;
      for(const slot of slots) fill(slot,cache.get(slot.dataset.player)||[],exclude,withTooltip);
    }
  };
}
