import test from 'node:test';
import assert from 'node:assert/strict';
import {practiceCampus,guestCampus} from '../public/tutorial.js';

test('guest keeps their first campus across reloads and conflicting practice links',async t=>{
 const storage=new Map();
 const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}});
 t.after(()=>previous?Object.defineProperty(globalThis,'localStorage',previous):delete globalThis.localStorage);
 assert.equal(await practiceCampus(2,{authenticated:false}),2);
 const reload=await import('../public/tutorial.js?reload');
 assert.equal(reload.guestCampus(),2);
 assert.equal(await reload.practiceCampus(1,{authenticated:false}),2);
 assert.equal(guestCampus(),2);
 assert.equal(await reload.practiceCampus(2,{authenticated:true,team:1}),1);
});

test('only the selected tutorial launch consumes the briefing, once',async t=>{
 const values=new Map();
 const previous=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
 Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{
  getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)
 }});
 t.after(()=>previous?Object.defineProperty(globalThis,'sessionStorage',previous):delete globalThis.sessionStorage);
 const {queueFirstBriefing,takeFirstBriefing}=await import('../public/tutorial.js');
 assert.equal(takeFirstBriefing(1),false);
 queueFirstBriefing(1);
 assert.equal(takeFirstBriefing(2),false);
 assert.equal(takeFirstBriefing(1),true);
 assert.equal(takeFirstBriefing(1),false);
});

test('the mascot tutorial waits for live enrollment and opens the shared map', async t => {
  const {enterLiveMatch} = await import('../public/launch.js');
  const {takeFirstBriefing} = await import('../public/tutorial.js');
  const values = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', {configurable:true, value:{
    getItem:key=>values.get(key), setItem:(key,value)=>values.set(key,value), removeItem:key=>values.delete(key)
  }});
  t.after(()=>previous ? Object.defineProperty(globalThis,'sessionStorage',previous) : delete globalThis.sessionStorage);
  const opened = [];
  const open = async (path, enroll) => { await enroll(); opened.push(path); };
  await assert.rejects(enterLiveMatch(1,true,async()=>{throw Error('Match closed');},open), /Match closed/);
  assert.deepEqual(opened, []);
  assert.equal(takeFirstBriefing(1), false);
  for (const team of [1,2]) {
    await enterLiveMatch(team,true,async requested=>{assert.equal(requested,team);return team;},open);
    assert.equal(opened.at(-1), '/?world=default');
    assert.equal(takeFirstBriefing(team), true);
    assert.equal(takeFirstBriefing(team), false);
  }
});
