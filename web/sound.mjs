// Made By Ritesh Rana, contact@riteshrana.engineer
// Load only shared cues and the selected game's sounds.
const sets={
  shared:['select','start','pause','resume','win','loss'],
  classic:['turn','drop','slide','cascade'],
  snake:['turn','fruit'], breaker:['wall','paddle','brick','miss'],
  merge:['slide','merge'], stack:['drop','perfect'], wings:['flap','gate'],
  mines:['flag','unflag','reveal','cascade','mine']
};
const files=new Map();
const buffers=new Map();
const voices=new Set();
let context,master,enabled,level,generation=0;

function load(name) {
  if(!files.has(name)) {
    files.set(name,fetch('/sfx/arcade/'+name+'.wav').then(response=>{
      if(!response.ok) throw new Error('Missing sound '+name);
      return response.arrayBuffer();
    }).catch(error=>{
      files.delete(name);
      console.warn('Could not load arcade cue',name,error);
      return null;
    }));
  }
  return files.get(name);
}

function decode(name) {
  if(!buffers.has(name)) {
    buffers.set(name,load(name).then(bytes=>{
      if(!bytes) {buffers.delete(name);return null;}
      return context.decodeAudioData(bytes.slice(0));
    }).catch(error=>{
      buffers.delete(name);
      console.warn('Could not decode arcade cue',name,error);
      return null;
    }));
  }
  return buffers.get(name);
}

export function prepare(id) {
  for(const name of [...sets.shared,...(sets[id]||[])]) load(name);
}
export function silence() {
  generation++;
  for(const voice of voices) voice.stop();
  voices.clear();
}
export function configure(on,volume) {
  enabled=on;
  level=volume/100;
  if(!enabled||!level) silence();
  if(master) master.gain.setTargetAtTime(enabled?level:0,context.currentTime,.005);
}
export async function cue(name) {
  if(!enabled||!level||!window.AudioContext) return;
  const version=generation;
  try {
    if(!context) {
      context=new AudioContext();
      master=context.createGain();
      master.gain.value=level;
      master.connect(context.destination);
    }
    if(context.state!=='running') await context.resume();
    const buffer=await decode(name);
    if(!buffer||version!==generation) return;
    if(voices.size>=4) {
      const oldest=voices.values().next().value;
      oldest.stop();voices.delete(oldest);
    }
    const source=context.createBufferSource();
    source.buffer=buffer;
    source.connect(master);
    source.onended=()=>voices.delete(source);
    voices.add(source);
    source.start();
  } catch(error) {
    console.warn('Could not play arcade cue',name,error);
  }
}
