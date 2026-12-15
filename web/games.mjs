// Made By Ritesh Rana, contact@riteshrana.engineer
// Coordinates use a 360-unit square. Real-time games advance in 1/120 s steps.
export const catalog = {
  classic: ['Pixel Blocks','Drop the falling shapes and clear full rows.','Arrows or swipe move, Up or tap rotates, Space drops'],
  snake: ['Snake','Eat the fruit. Avoid walls and your tail.','Arrow keys or swipe'],
  breaker: ['Breaker','Break every brick with three lives.','Move with arrows or drag'],
  merge: ['Merge','Slide matching tiles together to reach 2048.','Arrow keys or swipe'],
  stack: ['Stack','Drop each moving block onto the tower. Only the overlap stays.','Tap or press Space'],
  wings: ['Wings','Fly through the crystal gates without hitting the edges.','Tap or press Space to flap'],
  mines: ['Mines','Clear all safe squares. Numbers count nearby mines.','Tap to reveal. Use Flag or right-click.']
};
const pick = items => items[Math.floor(Math.random()*items.length)];
const range = n => Array.from({length:n},(_,i)=>i);
const directions = {left:[-1,0],right:[1,0],up:[0,-1],down:[0,1]};
const clamp = (x,a,b)=>Math.max(a,Math.min(x,b));

// ---- Blocks -------------------------------------------------------------
// The falling-shape game. A 10x18 board of 20-unit cells, centred in the
// square. Shapes are drawn in a 4x4 box, so one turn of the box maps a cell
// (x,y) to (3-y,x). Every shape is centred in that box, so rotating never
// shifts the piece sideways and the O piece stays where it is.
const COLS=10, ROWS=18;
const SHAPES={
  I:[[0,1],[1,1],[2,1],[3,1]],
  O:[[1,1],[2,1],[1,2],[2,2]],
  T:[[1,0],[0,1],[1,1],[2,1]],
  S:[[1,0],[2,0],[0,1],[1,1]],
  Z:[[0,0],[1,0],[1,1],[2,1]],
  J:[[0,0],[0,1],[1,1],[2,1]],
  L:[[2,0],[0,1],[1,1],[2,1]]
};
// Shape and the colour it is painted in.
const TYPES=[['I',5],['O',2],['T',6],['S',3],['Z',0],['J',1],['L',4]];
const LINE_SCORE=[0,100,300,500,800];

// The cells of a shape, turned `rotation` times.
export function shapeCells(type,rotation) {
  let cells=SHAPES[type];
  for(let i=0;i<rotation%4;i++) cells=cells.map(([x,y])=>[3-y,x]);
  return cells;
}
export const boardSize={cols:COLS,rows:ROWS};

export function create(id) {
  const s = {id,score:0,end:null};
  switch(id) {
    case 'classic':
      Object.assign(s,{rows:Array.from({length:ROWS},()=>Array(COLS).fill(0)),
        piece:null,clock:0,move:0,level:1,lines:0,dir:0,held:new Set()});
      newPiece(s);
      break;
    case 'snake':
      Object.assign(s,{body:[188,187,186,185,184],food:193,dir:'right',queue:[],clock:0});
      break;
    case 'breaker':
      Object.assign(s,{paddle:180,lives:3,bricks:range(40),held:new Set()});
      serve(s);
      break;
    case 'merge':
      s.cells=Array(16).fill(0);
      spawn(s); spawn(s);
      break;
    case 'stack':
      s.layers=[{x:70,w:220}]; s.x=0; s.v=125;
      break;
    case 'wings':
      s.y=180; s.v=-180; s.gates=[{x:370,y:170}];
      break;
    case 'mines':
      Object.assign(s,{bombs:new Set(),flags:new Set(),open:new Set(),cursor:40});
      break;
    default: throw new Error('Unknown game');
  }
  return s;
}

export function act(s,key,n) {
  if(s.end) return;
  switch(s.id) {
    case 'classic': {
      if(key==='left'||key==='right') {
        const dir=key==='left'?-1:1;
        s.dir=dir;
        // The first press moves the piece, holding it keeps it moving.
        if(!s.held?.has(key)) {shift(s,dir);s.held?.add(key);s.move=.22;}
      } else if(key==='up'||key==='rotate') {
        if(turn(s)) s.effect?.('turn');
      } else if(key==='down') {
        if(fits(s,s.piece,0,1)) {s.piece.y++;s.score++;}
      } else if(key==='drop') {
        let dropped=0;
        while(fits(s,s.piece,0,1)) {s.piece.y++;dropped++;}
        s.score+=dropped*2;
        s.effect?.('drop');
        lock(s);
      }
      break;
    }
    case 'snake': {
      const last=s.queue.at(-1) || s.dir;
      if(directions[key] && s.queue.length<2 && directions[last][0]!==directions[key][0] &&
          directions[last][1]!==directions[key][1]) {
        s.queue.push(key);s.effect?.('turn');
      }
      break;
    }
    case 'breaker':
      if(key==='move') s.paddle=clamp(n,36,324);
      if(key==='left'||key==='right') {
        if(!s.held.has(key)) s.paddle=clamp(s.paddle+(key==='left'?-12:12),36,324);
        s.held.add(key);
      }
      break;
    case 'merge':
      if(directions[key]) slide(s,key);
      break;
    case 'stack': {
      const top=s.layers.at(-1);
      const x=Math.max(s.x,top.x);
      const w=Math.min(s.x+top.w,top.x+top.w)-x;
      if(w<=0) { s.end='Game over'; break; }
      s.effect?.(Math.abs(s.x-top.x)<2?'perfect':'drop');
      s.layers.push({x,w});
      s.score++;
      s.x=s.score%2 ? 360-w : 0;
      s.v=(s.score%2?-1:1)*Math.min(320,125+7*s.score);
      break;
    }
    case 'wings': s.effect?.('flap'); s.v=-220; break;
    case 'mines':
      if(directions[key]) {
        const [dx,dy]=directions[key];
        s.cursor=clamp(s.cursor%9+dx,0,8)+9*clamp(Math.floor(s.cursor/9)+dy,0,8);
      } else uncover(s,n??s.cursor,key==='flag');
  }
}

export function tick(s,dt) {
  if(s.end) return;
  if(s.id==='classic') {
    // A held direction keeps the piece moving sideways.
    if(s.held.size) {
      s.move-=dt;
      if(s.move<=0) {shift(s,s.dir);s.move=.05;}
    }
    s.clock+=dt;
    const period=Math.max(.08,.8-(s.level-1)*.07);
    if(s.clock<period) return;
    s.clock-=period;
    if(fits(s,s.piece,0,1)) s.piece.y++;
    else lock(s);
  } else if(s.id==='snake') {
    s.clock+=dt;
    const period=Math.max(.075,.18-.004*s.score);
    if(s.clock<period) return;
    s.clock-=period;
    s.dir=s.queue.shift() || s.dir;
    const [dx,dy]=directions[s.dir], head=s.body[0];
    const x=head%18+dx, next=head+dx+18*dy;
    if(x<0||x>=18||next<0||next>=324||s.body.slice(0,-1).includes(next)) {
      s.end='Game over'; return;
    }
    s.body.unshift(next);
    if(next!==s.food) s.body.pop();
    else {
      s.score++;
      s.effect?.('fruit');
      const free=range(324).filter(i=>!s.body.includes(i));
      if(!free.length) s.end='Board cleared';
      else s.food=pick(free);
    }
  } else if(s.id==='stack') {
    const limit=360-s.layers.at(-1).w;
    s.x+=s.v*dt;
    if(s.x<0||s.x>limit) {s.x=clamp(s.x,0,limit); s.v*=-1;}
  } else if(s.id==='breaker') bounce(s,dt);
  else if(s.id==='wings') {
    s.v+=650*dt;
    s.y+=s.v*dt;
    if(s.y<10||s.y>350) s.end='Game over';
    for(const gate of s.gates) {
      gate.x-=(108+Math.min(55,s.score*2))*dt;
      if(gate.x<100 && gate.x+44>76 && Math.abs(s.y-gate.y)>51) s.end='Game over';
      if(gate.x+44<=76&&!gate.passed&&!s.end) {s.effect?.('gate');gate.passed=true;s.score++;}
    }
    if(s.gates.at(-1).x<175) s.gates.push({x:370,y:100+Math.random()*160});
    if(s.gates[0].x < -44) s.gates.shift();
  }
}

function serve(s) {
  Object.assign(s,{x:s.paddle,y:308,vx:135,vy:-210,delay:.6});
}

// ---- Blocks: board helpers ---------------------------------------------
function newPiece(s) {
  const [type,color]=TYPES[Math.floor(Math.random()*TYPES.length)];
  // The piece arrives in the top rows, so a board that reaches them ends the run.
  s.piece={type,color:color+1,rotation:0,x:3,y:0};
  if(!fits(s,s.piece)) s.end='Game over';
}
// Can the piece sit at this offset? Cells above the board are allowed.
function fits(s,piece,dx=0,dy=0,rotation=piece.rotation) {
  for(const [bx,by] of shapeCells(piece.type,rotation)) {
    const x=piece.x+bx+dx, y=piece.y+by+dy;
    if(x<0||x>=COLS||y>=ROWS) return false;
    if(y>=0&&s.rows[y][x]) return false;
  }
  return true;
}
function shift(s,dx) {
  if(!fits(s,s.piece,dx,0)) return false;
  s.piece.x+=dx;
  return true;
}
// Turn the piece, kicking it off a wall or the floor when it would not fit.
function turn(s) {
  const next=(s.piece.rotation+1)%4;
  if(fits(s,s.piece,0,0,next)) {s.piece.rotation=next;return true;}
  for(const [kx,ky] of [[-1,0],[1,0],[0,-1],[-1,-1],[1,-1],[0,-2]]) {
    if(fits(s,s.piece,kx,ky,next)) {
      s.piece.rotation=next;s.piece.x+=kx;s.piece.y+=ky;
      return true;
    }
  }
  return false;
}
// Set the piece down, clear any full rows and bring in the next one.
function lock(s) {
  for(const [bx,by] of shapeCells(s.piece.type,s.piece.rotation)) {
    const x=s.piece.x+bx, y=s.piece.y+by;
    if(y>=0&&y<ROWS&&x>=0&&x<COLS) s.rows[y][x]=s.piece.color;
  }
  const kept=s.rows.filter(row=>!row.every(Boolean));
  const cleared=ROWS-kept.length;
  if(cleared) {
    s.rows=[...Array.from({length:cleared},()=>Array(COLS).fill(0)),...kept];
    s.lines+=cleared;
    s.level=1+Math.floor(s.lines/10);
    s.score+=LINE_SCORE[cleared]*s.level;
    s.effect?.('cascade');
  } else s.effect?.('slide');
  newPiece(s);
}
export function brick(i) {return [6+44*(i%8),32+20*Math.floor(i/8)];}
function bounce(s,dt) {
  const direction=Number(s.held.has('right'))-Number(s.held.has('left'));
  s.paddle=clamp(s.paddle+direction*315*dt,36,324);
  if(s.delay>0) {s.delay-=dt;s.x=s.paddle;return;}
  const oldY=s.y;
  s.x+=s.vx*dt; s.y+=s.vy*dt;
  if(s.x<6||s.x>354) {s.effect?.('wall');s.vx*=-1;s.x=clamp(s.x,6,354);}
  if(s.y<6) {s.effect?.('wall');s.y=6;s.vy=Math.abs(s.vy);}
  if(s.vy>0&&oldY<=314&&s.y>=314&&Math.abs(s.x-s.paddle)<=41) {
    s.vx=clamp((s.x-s.paddle)*6,-225,225);
    s.vy=-Math.sqrt(260**2-s.vx**2);
    s.effect?.('paddle');
    s.y=314;
  }
  if(s.y>366) {
    if(--s.lives===0) s.end='Game over';
    else {s.effect?.('miss');serve(s);}
    return;
  }
  for(const i of s.bricks) {
    const [x,y]=brick(i);
    if(s.x<x-6||s.x>x+46||s.y<y-6||s.y>y+22) continue;
    if(oldY<=y-6||oldY>=y+22) s.vy*=-1;
    else s.vx*=-1;
    s.bricks.splice(s.bricks.indexOf(i),1);
    s.effect?.('brick');
    s.score+=10;
    if(!s.bricks.length) s.end='Board cleared';
    break;
  }
}

function spawn(s) {
  const i=pick(range(16).filter(i=>!s.cells[i]));
  if(i!==undefined) s.cells[i]=Math.random()<.9?2:4;
}
function slide(s,key) {
  const before=s.cells.slice(), previousScore=s.score;
  for(let line=0;line<4;line++) {
    const indices=range(4).map(i=>key==='left'||key==='right'?4*line+i:4*i+line);
    if(key==='right'||key==='down') indices.reverse();
    const values=indices.map(i=>before[i]).filter(Boolean);
    const result=[];
    for(let j=0;j<values.length;j++) {
      let v=values[j];
      if(v===values[j+1]) {v*=2; j++; s.score+=v;}
      result.push(v);
    }
    indices.forEach((i,j)=>s.cells[i]=result[j]||0);
  }
  if(before.some((v,i)=>v!==s.cells[i])) {
    s.effect?.(s.score>previousScore?'merge':'slide');
    spawn(s);
  }
  if(s.cells.includes(2048)) s.end='2048 reached';
  else if(s.cells.every((v,i)=>v && (i%4===3||v!==s.cells[i+1]) && v!==s.cells[i+4])) s.end='No moves left';
}

function around(i) {
  return range(81).filter(j=>Math.abs(i%9-j%9)<=1 && Math.abs(Math.floor(i/9)-Math.floor(j/9))<=1);
}
export const count=(s,i)=>around(i).filter(j=>s.bombs.has(j)).length;
function uncover(s,i,flag) {
  if(i<0||i>80||s.open.has(i)) return;
  s.cursor=i;
  if(flag) {
    if(s.flags.has(i)) {s.flags.delete(i);s.effect?.('unflag');}
    else if(s.flags.size<10) {s.flags.add(i);s.effect?.('flag');}
    return;
  }
  if(s.flags.has(i)) return;
  if(!s.bombs.size) {
    const free=range(81).filter(j=>!around(i).includes(j));
    while(s.bombs.size<10) s.bombs.add(free.splice(Math.floor(Math.random()*free.length),1)[0]);
  }
  if(s.bombs.has(i)) {s.end='Mine hit';return;}
  const todo=[i];
  while(todo.length) {
    const j=todo.pop();
    if(s.flags.has(j)||s.open.has(j)) continue;
    s.open.add(j);
    if(!count(s,j)) todo.push(...around(j));
  }
  s.effect?.(s.open.size-s.score>1?'cascade':'reveal');
  s.score=s.open.size;
  if(s.score===71) s.end='Field cleared';
}
