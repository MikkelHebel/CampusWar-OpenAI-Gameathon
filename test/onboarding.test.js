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
