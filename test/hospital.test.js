import test from 'node:test';
import assert from 'node:assert/strict';
import { EventGame, deadline } from '../src/event.js';

const now = deadline - 60000;
const width = 20;
const spec = {width, height: 10, homes: [22, 177], landmarks: []};
const terrain = new Uint8Array(200).fill(128);
const hospital = 85;
const defended = 88;

function setup(){
  // Small test map supplies its own depots instead of continental coordinates.
  const game = new EventGame(spec, terrain, now, {
    board: btoa(String.fromCharCode(...new Array(200).fill(0))),
    counts:[0,0,0], depots:[], lastTick:now
  });
  for(const [user,team] of [['medic',1],['a',2],['b',2]]) {
    game.act(user,user,{type:'join',team},now);
  }
  game.world.grid.setOwner(hospital,1);
  game.world.grid.setOwner(defended,1);
  game.world.grid.setOwner(defended+1,2);
  game.people.medic.crates.push(0);
  assert.equal(game.act('medic','Medic',{type:'build',kind:'Hospital',tile:hospital},now),'');
  return game;
}

function attackAndDefend(game, tile, attacker='a'){
  game.act(attacker,attacker,{type:'click',tile},now);
  const damage=game.world.progress[tile];
  game.act('medic','Medic',{type:'click',tile},now);
  return damage;
}

test('hospital absorbs one of six combined attacks across players, bot clicks and reloads',()=>{
  let game=setup();
  for(let i=0;i<5;i++)assert.equal(attackAndDefend(game,defended,i%2?'a':'b'),1);
  game=new EventGame(spec,terrain,now,game.save());
  assert.ok(game.world.click(2,defended));
  assert.equal(game.world.progress[defended],0);
  assert.equal(attackAndDefend(game,defended),1);
});

test('upgrading extends the hospital radius; losing its tile suspends protection until recaptured',()=>{
  const game=setup(), farTile=defended+1;
  game.world.grid.setOwner(farTile,1);
  game.world.grid.setOwner(farTile+1,2);
  for(let i=0;i<6;i++)assert.equal(attackAndDefend(game,farTile),1);
  game.people.medic.crates.push(0);
  game.act('medic','Medic',{type:'upgrade',tile:hospital},now);
  for(let i=0;i<5;i++)assert.equal(attackAndDefend(game,farTile),1);
  game.world.grid.setOwner(hospital,2);
  assert.equal(attackAndDefend(game,farTile),1);
  game.world.grid.setOwner(hospital,1);
  assert.equal(attackAndDefend(game,farTile),0);
});

test('overlapping hospital coverage absorbs one hit, and cannot charge from an invalid attack',()=>{
  const game=setup();
  const second=hospital+1;
  game.world.grid.setOwner(second,1);
  game.people.medic.crates.push(0);
  assert.equal(game.act('medic','Medic',{type:'build',kind:'Hospital',tile:second},now),'');
  game.world.grid.setOwner(defended+1,0);
  for(let i=0;i<5;i++)assert.equal(game.world.click(2,defended),false);
  game.world.grid.setOwner(defended+1,2);
  let damage=0;
  for(let i=0;i<12;i++)damage+=attackAndDefend(game,defended,i%2?'b':'a');
  assert.equal(damage,10);
});
