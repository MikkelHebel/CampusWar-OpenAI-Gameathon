import test from 'node:test';
import assert from 'node:assert/strict';
import {setupTutorial} from '../public/tutorial.js';

function mount(t){
 const choices=['1','2'].map(team=>({dataset:{team}}));
 const status={};
 const dialog={
  open:false,querySelectorAll:()=>choices,querySelector:()=>status,
  showModal(){assert.equal(this.open,false);this.open=true;},
  close(){this.open=false;}
 };
 const reopen={};
 const original=Object.getOwnPropertyDescriptor(globalThis,'document');
 globalThis.document={createElement:()=>reopen};
 t.after(()=>original?Object.defineProperty(globalThis,'document',original):delete globalThis.document);
 const nodes={enlist:dialog,teams:{append(){}},viewport:{append(){}},briefing:{hidden:true,contains:()=>false}};
 const get=id=>nodes[id]??={};
 const joins=[],timers=[];
 const ui=setupTutorial(get,team=>joins.push(team),(fn,ms)=>timers.push({fn,ms}));
 const paint=(extra={})=>ui.updateEnlistment({authenticated:true,closed:false,me:null,...extra});
 return {choices,dialog,status,reopen,get,joins,timers,ui,paint};
}

for(const [team,name] of [[1,'Waterloo Goose'],[2,'Oski the Bear']]){
 test(name+' can join once and gets an eight-second briefing after confirmation',t=>{
  const {choices,dialog,get,joins,timers,paint}=mount(t);
  paint();paint();
  assert.equal(dialog.open,true);
  choices[team-1].onclick();choices[team-1].onclick();paint();
  assert.deepEqual(joins,[team]);
  assert.equal(get('briefing').hidden,true);
  paint({me:{team}});paint({me:{team}});
  assert.equal(dialog.open,false);
  assert.equal(get('guideName').textContent,name);
  assert.equal(get('briefing').hidden,false);
  assert.equal(timers.length,1);
  assert.equal(timers[0].ms,8000);
  timers[0].fn();assert.equal(get('briefing').hidden,true);
 });
}

test('spectators can reopen, retry a failed join, or dismiss their tip',t=>{
 const {paint,dialog,get,choices,reopen,ui,status}=mount(t);
 paint();get('spectate').onclick();paint();assert.equal(dialog.open,false);
 reopen.onclick();assert.equal(dialog.open,true);
 choices[0].onclick();ui.resetJoin('Try again');
 assert.equal(status.textContent,'Try again');assert.ok(choices.every(b=>!b.disabled));
 choices[1].onclick();paint({me:{team:2}});get('dismissTip').onclick();
 assert.equal(get('briefing').hidden,true);
});

test('guests, returning players, and the final scoreboard skip onboarding',t=>{
 const {paint,dialog,get}=mount(t);
 for(const state of [{authenticated:false},{me:{team:1}},{closed:true}]){
  paint(state);assert.equal(dialog.open,false);assert.equal(get('briefing').hidden,true);
 }
 paint();paint({closed:true});assert.equal(dialog.open,false);
});
