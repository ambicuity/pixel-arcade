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

function fill(slot,ids,exclude) {
  const {shown,hidden}=showcase(ids,{exclude});
  if(!shown.length) return slot.replaceChildren();
  const names=[...shown,...hidden].map(b=>b.name).join(', ');
  slot.title=names;
  slot.setAttribute('role','img');
  slot.setAttribute('aria-label','Badges: '+names);
  slot.replaceChildren(...shown.map(b=>el('span','name-badges__icon',b.icon)),
    ...(hidden.length?[el('span','name-badges__more','+'+hidden.length)]:[]));
}

/**
 * Remembers each player's badges until clear(), so switching lists asks only
 * for names it has not seen. decorate(root, isCurrent, {exclude}) fills the
 * slots under root unless isCurrent() says a newer list has replaced it
 * meanwhile; exclude names badges not worth showing in that list.
 */
export function createBadgeLoader() {
  let cache=new Map();
  return {
    clear() {cache=new Map();},
    async decorate(root,isCurrent=()=>true,{exclude=[]}={}) {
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
      for(const slot of slots) fill(slot,cache.get(slot.dataset.player)||[],exclude);
    }
  };
}
