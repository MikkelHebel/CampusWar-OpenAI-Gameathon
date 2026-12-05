// Node preview of the Site's D1 binding. Production uses the hosted DB binding.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
export function localDB(path=':memory:'){
  const sqlite=new DatabaseSync(path);
  sqlite.function('unixepoch',()=>Math.floor(Date.now()/1000));
  sqlite.exec(readFileSync(new URL('../drizzle/0003_campus_event.sql',import.meta.url),'utf8'));
  sqlite.exec(readFileSync(new URL('../drizzle/0005_sunlit_world.sql',import.meta.url),'utf8'));
  return {close:()=>sqlite.close(),prepare(sql){
    const stmt=sqlite.prepare(sql);
    function bound(args){return {bind:(...values)=>bound(values),first:async()=>stmt.get(...args),run:async()=>({meta:{changes:stmt.run(...args).changes}})};}
    return bound([]);
  }};
}
