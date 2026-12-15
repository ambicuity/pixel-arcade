// Made By Ritesh Rana, contact@riteshrana.engineer
// Namespace import: while a deploy rolls out this file can load next to an
// older games.mjs without the Blocks helpers, and a named import would fail.
import * as games from './games.mjs';
const {brick,count}=games;
const boardSize=games.boardSize??{cols:10,rows:18};

const colors=['#ff5478','#ff9648','#ffda50','#8eeb57','#28e6ca','#47bbff','#9a91ff','#ef86ff'];
export function paint(canvas,s,preview=false) {
  const ctx=canvas.getContext('2d');
  const rect=(x,y,w,h,c)=>{
    ctx.fillStyle=c;
    ctx.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));
  };
  function block(x,y,w,h,c) {
    rect(x,y,w,h,c);
    rect(x,y,w,Math.min(4,h),'#ffffff55');
    rect(x,y+h-5,w,5,'#06134345');
    rect(x+w-3,y,3,h,'#06134325');
  }
  function label(text,x,y,size,c='#fff') {
    ctx.font=size+'px Upheav, monospace';
    ctx.fillStyle=c;
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.fillText(text,x,y);
  }
  const sky=ctx.createLinearGradient(0,0,0,360);
  sky.addColorStop(0,'#040d26');
  sky.addColorStop(1,s.id==='wings'||s.id==='stack'?'#337bd7':'#102954');
  rect(0,0,360,360,sky);
  for(let i=0;i<45;i++) rect((i*137)%360,(i*i*17)%360,2,2,'#92ceff88');
  if(['wings','stack'].includes(s.id)) {
    for(let j=-5;j<=5;j++) {
      const w=Math.round(Math.sqrt(31-j*j))*4;
      rect(263-w,60+j*4,2*w,4,'#fff3ad');
    }
    for(let x=0;x<360;x+=8) {
      const y=274+Math.round(6*Math.sin(x/47)+2*Math.cos(x/14))*6;
      rect(x,y,8,360-y,'#194e98');
      rect(x,316+Math.round(Math.sin(x/30)*3)*6,8,90,'#103571');
    }
  }
  switch(s.id) {
    case 'snake':
      for(let i=0;i<324;i++) rect(i%18*20,Math.floor(i/18)*20,19,19,'#15335666');
      s.body.forEach((p,i)=>{
        const x=p%18*20,y=Math.floor(p/18)*20;
        block(x,y,19,19,i?colors[3]:'#d4ff71');
        if(!i) {rect(x+4,y+5,4,6,'#071732');rect(x+12,y+5,4,6,'#071732');}
      });
      if(!s.end||s.body.length<324) {
        const x=s.food%18*20,y=Math.floor(s.food/18)*20;
        block(x+2,y+4,16,15,colors[0]);rect(x+9,y,7,4,colors[3]);rect(x+5,y+7,4,4,'white');
      }
      break;
    case 'breaker':
      for(const i of s.bricks) block(...brick(i),40,16,colors[Math.floor(i/8)]);
      block(s.paddle-36,320,72,13,colors[5]);
      rect(s.x-6,s.y-6,12,12,'#fff7cc');
      for(let i=0;i<s.lives;i++) rect(10+i*15,10,10,8,colors[0]);
      break;
    case 'merge':
      s.cells.forEach((v,i)=>{
        const x=i%4*88+7,y=Math.floor(i/4)*88+7;
        if(!v) return rect(x,y,82,82,'#1b365f');
        block(x,y,82,82,colors[(Math.log2(v)+4)%8]);
        label(v,x+41,y+42,v>999?23:v>99?30:40,'#071731');
      });
      break;
    case 'stack':
      s.layers.slice(-10).reverse().forEach(({x,w},i)=>{
        block(x,300-Math.min(9,s.score)*24+i*24,w,23,colors[(s.score-i)%8]);
      });
      block(s.x,276-Math.min(9,s.score)*24,s.layers.at(-1).w,23,colors[(s.score+1)%8]);
      break;
    case 'wings':
      for(const {x,y} of s.gates) {
        for(const [top,h] of [[0,y-61],[y+61,360-y-61]]) {
          block(x+4,top,36,h,'#228bb7');
          rect(x+9,top,6,h,'#67efff');
          block(x,top===0?h-16:top,44,16,colors[4]);
        }
      }
      rect(60,s.y+1,25,6,'#ff3b43');
      rect(55,s.y+5,10,5,'#ff3b43');
      block(76,s.y-12,24,24,'#fff6d6');
      rect(76,s.y+5,24,5,'#ff442d');
      rect(85,s.y-6,3,6,'#131936');rect(94,s.y-6,3,6,'#131936');
      break;
    case 'mines':
      for(let i=0;i<81;i++) {
        const x=i%9*40+1,y=Math.floor(i/9)*40+1;
        if(s.open.has(i)) {
          rect(x,y,38,38,'#122849');
          const n=count(s,i);
          if(n) label(n,x+19,y+20,28,colors[(6-n)%8]||'#fff');
        } else if(s.end && s.bombs.has(i)) {
          block(x,y,38,38,colors[0]);rect(x+10,y+10,18,18,'#37183e');rect(x+13,y+13,5,5,'white');
        } else {
          block(x,y,38,38,'#3569ac');
          if(s.flags.has(i)) {
            rect(x+12,y+7,4,24,'#fff');rect(x+16,y+7,14,11,colors[2]);rect(x+8,y+29,15,3,'#fff');
          }
        }
        if(s.cursor===i&&!preview) {
          ctx.strokeStyle='#ffdf5d';ctx.lineWidth=3;ctx.strokeRect(x+2,y+2,34,34);
        }
      }
      break;
    case 'classic': {
      const {cols,rows}=boardSize, cell=20, x0=(360-cols*cell)/2;
      rect(x0-3,0,cols*cell+6,360,'#0a1f42');
      for(let y=0;y<rows;y++) for(let x=0;x<cols;x++) {
        const c=s.rows[y][x];
        if(c) block(x0+x*cell+1,y*cell+1,cell-2,cell-2,colors[c-1]);
        else rect(x0+x*cell+1,y*cell+1,cell-2,cell-2,'#12305a');
      }
      const p=s.piece;
      if(p&&typeof games.shapeCells==='function') for(const [bx,by] of games.shapeCells(p.type,p.rotation)) {
        const x=p.x+bx, y=p.y+by;
        if(y>=0&&y<rows&&x>=0&&x<cols) block(x0+x*cell+1,y*cell+1,cell-2,cell-2,colors[p.color-1]);
      }
      label('LV '+s.level,x0+18,13,15,'#9dcdfc');
      break;
    }
  }
}

// Hand-composed title illustrations use the same sprites as the playable boards.
export function thumbnail(canvas,id) {
  const samples={
    classic:(()=>{
      const rows=Array.from({length:boardSize.rows},()=>Array(boardSize.cols).fill(0));
      for(let x=0;x<8;x++) rows[17][x]=x%2?4:6;
      for(let x=1;x<5;x++) rows[16][x]=2;
      return {rows,level:3,piece:{type:'T',color:7,rotation:0,x:3,y:5}};
    })(),
    snake:{body:[191,190,189,188,170,152,134,133,132,131,130,148,166,184,202],food:194},
    breaker:{bricks:Array.from({length:40},(_,i)=>i).filter(i=>![27,28,34,35,36,37].includes(i)),paddle:180,x:226,y:208,lives:3},
    merge:{cells:[2,0,4,0,0,32,64,4,2,8,16,0,0,4,0,2]},
    stack:{score:6,x:164,layers:Array.from({length:7},(_,i)=>({x:56+i*8,w:222-i*14}))},
    wings:{y:165,gates:[{x:175,y:171},{x:314,y:225}]},
    mines:{open:new Set([20,21,22,29,30,31,32,38,39,40,41,42,48,49,50,51,57,58]),flags:new Set([23,37,59]),bombs:new Set([23,37,59,43,12])}
  };
  paint(canvas,{id,...samples[id]},true);
}
