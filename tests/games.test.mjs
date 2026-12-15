// Made By Ritesh Rana, contact@riteshrana.engineer
import test from 'node:test';
import assert from 'node:assert/strict';
import {create,act,tick,count} from '../web/games.mjs';
function run(s,n=1) { for(let i=0;i<n;i++) tick(s,1/120); }

test('snake grows, ignores reversals, handles queued corners',()=>{
  const s=create('snake');s.food=189;
  act(s,'left'); run(s,22);
  assert.equal(s.score,1);assert.equal(s.body.length,6);
  assert.ok(!s.body.includes(s.food));
  act(s,'up');act(s,'left');run(s,43);
  assert.equal(s.body[0],170);
});
test('snake detects walls and self collisions',()=>{
  const s=create('snake');run(s,250);assert.equal(s.end,'Game over');
  const t=create('snake');t.body=[20,2,3,21,39];run(t,22);assert.equal(t.end,'Game over');
});
test('breaker paddle moves and returns ball',()=>{
  const s=create('breaker');act(s,'right');run(s,24);
  assert.ok(s.paddle>230);
  Object.assign(s,{delay:0,x:s.paddle,y:313,vy:210});
  run(s);assert.ok(s.vy<0);
});
test('breaker clears final brick and freezes',()=>{
  const s=create('breaker');Object.assign(s,{bricks:[0],delay:0,x:22,y:55,vy:-210});
  run(s,5);assert.equal(s.score,10);assert.equal(s.end,'Board cleared');
});
test('breaker allows three misses',()=>{
  const s=create('breaker');
  for(let i=2;i>=0;i--) {s.y=370;s.delay=0;run(s);assert.equal(s.lives,i);}
  assert.equal(s.end,'Game over');
});
test('merge combines each tile once and spawns one new tile',()=>{
  const s=create('merge');s.cells.fill(0);s.cells.splice(0,4,2,2,2,2);
  act(s,'left');assert.deepEqual(s.cells.slice(0,2),[4,4]);assert.equal(s.score,8);
  assert.equal(s.cells.filter(Boolean).length,3);
});
test('merge no-op does not spawn, vertical win and blocked loss',()=>{
  const s=create('merge');s.cells.fill(0);s.cells[0]=1024;
  act(s,'left');assert.equal(s.cells.filter(Boolean).length,1);
  s.cells[4]=1024;act(s,'down');assert.equal(s.cells[12],2048);assert.equal(s.end,'2048 reached');
  const b=create('merge');b.cells=[2,4,2,4,4,2,4,2,2,4,2,4,4,2,4,2];
  act(b,'right');assert.equal(b.end,'No moves left');
});
test('stack trims on both sides, ends on missed drop',()=>{
  const s=create('stack');act(s,'tap');assert.deepEqual(s.layers.at(-1),{x:70,w:150});
  s.x=140;act(s,'tap');assert.deepEqual(s.layers.at(-1),{x:140,w:80});
  act(s,'tap');assert.equal(s.end,'Game over');assert.equal(s.score,2);
});
test('stack reverses at edge and perfect alignment keeps width',()=>{
  const s=create('stack');run(s,140);assert.ok(s.v<0);
  s.x=70;act(s,'tap');assert.equal(s.layers.at(-1).w,220);
});
test('wings flaps, scores once per gate, and hits ground',()=>{
  const s=create('wings');s.gates[0].x=32;act(s,'tap');run(s,3);
  assert.equal(s.score,1);assert.ok(s.y<180);
  run(s,250);assert.equal(s.end,'Game over');
});
test('wings gate collision',()=>{
  const s=create('wings');s.gates=[{x:90,y:100}];run(s);assert.equal(s.end,'Game over');
});
test('mines protects first click and neighbors at every position',()=>{
  for(let i=0;i<81;i++) {
    const s=create('mines');act(s,'reveal',i);
    assert.equal(count(s,i),0);assert.equal(s.bombs.size,10);
    for(const j of s.open) assert.ok(!s.bombs.has(j));
  }
});
test('mines flag protects, unflag allows mine hit',()=>{
  const s=create('mines');act(s,'reveal',40);const i=[...s.bombs][0];
  act(s,'flag',i);act(s,'reveal',i);assert.equal(s.end,null);
  act(s,'flag',i);act(s,'reveal',i);assert.equal(s.end,'Mine hit');
});
test('mines clear all safe tiles',()=>{
  const s=create('mines');act(s,'reveal',40);
  for(let i=0;i<81;i++) if(!s.bombs.has(i)) act(s,'reveal',i);
  assert.equal(s.score,71);assert.equal(s.end,'Field cleared');
});

test('arcade scores signal game-specific effects, independent of personal bests',()=>{
  const cues=[];
  function game(id) {
    const s=create(id);
    s.effect=name=>cues.push(name);
    return s;
  }
  const snake=game('snake');snake.food=189;run(snake,22);act(snake,'up');
  const breaker=game('breaker');
  Object.assign(breaker,{delay:0,x:22,y:55,vy:-210});run(breaker);
  Object.assign(breaker,{x:180,y:313,vy:210});run(breaker);
  Object.assign(breaker,{x:5,y:200,vx:-120});run(breaker);
  breaker.y=370;run(breaker);
  const merge=game('merge');merge.cells.fill(0);merge.cells[0]=2;
  act(merge,'left');act(merge,'right');
  merge.cells.fill(0);merge.cells[0]=merge.cells[1]=2;act(merge,'left');
  const stack=game('stack');stack.x=70;act(stack,'tap');act(stack,'tap');
  const wings=game('wings');act(wings,'tap');wings.gates[0].x=32;run(wings);
  const mines=game('mines');act(mines,'flag',0);act(mines,'reveal',0);act(mines,'flag',0);
  mines.bombs=new Set([0,1,2,3,4,5,6,7,8,9]);act(mines,'reveal',10);act(mines,'reveal',80);
  assert.deepEqual(cues,['fruit','turn','brick','paddle','wall','miss','slide','merge',
    'perfect','drop','flap','gate','flag','unflag','reveal','cascade']);
});

// ---- Blocks (the falling-shape game) ----
test('blocks fall, lock on the floor and bring in the next piece',()=>{
  const s=create('classic');
  s.piece={type:'O',color:3,rotation:0,x:3,y:14};
  run(s,120);
  assert.equal(s.piece.y,15);
  run(s,120);
  assert.ok(s.rows[16].some(Boolean));
  assert.equal(s.piece.y,0);
});
test('blocks keep to the walls and turn in place',()=>{
  const s=create('classic');
  s.piece={type:'I',color:6,rotation:0,x:0,y:0};
  act(s,'left');
  assert.equal(s.piece.x,0);
  act(s,'right');
  assert.equal(s.piece.x,1);
  s.piece={type:'I',color:6,rotation:0,x:3,y:0};
  act(s,'rotate');
  assert.equal(s.piece.rotation,1);
});
test('blocks clear a full row and score it',()=>{
  const s=create('classic');
  s.rows[17]=Array(10).fill(5);
  s.rows[17][5]=0;
  s.piece={type:'I',color:6,rotation:1,x:3,y:14};
  run(s,120);
  assert.equal(s.lines,1);
  assert.equal(s.score,100);
  assert.equal(s.rows[17][5],6);
});
test('blocks end the run when the top rows fill up',()=>{
  const s=create('classic');
  // The top row is one cell short of full, and the row below blocks every shape.
  s.rows[0]=Array(10).fill(5);s.rows[0][9]=0;
  for(const x of [3,4,5,6]) s.rows[1][x]=5;
  s.piece={type:'I',color:6,rotation:0,x:3,y:0};
  act(s,'drop');
  assert.equal(s.end,'Game over');
});
test('blocks hard drop scores the distance and lands on the floor',()=>{
  const s=create('classic');
  s.piece={type:'O',color:3,rotation:0,x:3,y:0};
  act(s,'drop');
  assert.ok(s.score>0);
  assert.ok(s.rows[17].some(Boolean));
  assert.equal(s.piece.y,0);
});
test('blocks clear several full rows at once and keep the board 18 rows tall',()=>{
  const s=create('classic');
  for(const r of [14,15,16,17]) {s.rows[r]=Array(10).fill(5);s.rows[r][0]=0;}
  s.rows[13][4]=2;
  s.piece={type:'I',color:6,rotation:1,x:-2,y:0};
  act(s,'drop');
  assert.equal(s.lines,4);
  assert.equal(s.rows.length,18);
  assert.equal(s.rows.filter(r=>r.every(Boolean)).length,0);
  // The cell above the cleared rows falls four rows, to the floor.
  assert.equal(s.rows[17][4],2);
});
