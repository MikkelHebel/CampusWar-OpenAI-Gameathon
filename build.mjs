import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root=fileURLToPath(new URL('.',import.meta.url));
const read=(file,encoding)=>readFile(new URL(file,import.meta.url),encoding);
const assets={};
for(const name of await readdir(new URL('public/',import.meta.url))){
  assets[name]=await read('public/'+name,/\.(bin|webp)$/.test(name)?'base64':'utf8');
}
for(const name of ['MAP.md','OpenFront-assets.txt','OpenFront-credits.md'])assets['licenses/'+name]=await read('licenses/'+name,'utf8');
assets['source.tar.gz']=execFileSync('tar',['-czf','-','LICENSE','licenses','public','src','app','tools','test','drizzle',...['terrain-15000','factory','fort','rail-depot','campus-hall','townhouse','toronto','golden-gate','niagara','san-francisco'].map(name=>'design-review/sunlit-art/'+name+'.webp'),'build.mjs','README.md','package.json','package-lock.json'],{cwd:root,maxBuffer:8*1024*1024}).toString('base64');
assets['index.html']=assets['index.html'].replace('src="/app.js"','src="/site-client.js"');
const modules=[];
for(const name of ['src/grid.js','src/world.js','src/bots.js','src/event.js','app/live-site.js']){
  modules.push((await read(name,'utf8')).replace(/^import .*?;\s*$/gm,'').replace(/^export (class|function|const) /gm,'$1 '));
}
// Archives exported for Sites carry the original revision even without .git.
let commit;
try { commit=(await read('SOURCE_COMMIT','utf8')).trim(); } catch(error) {
  if(error.code!=='ENOENT')throw error;
  try { commit=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim(); }
  catch { commit='unversioned'; }
}
if(commit!=='unversioned'&&!/^[a-f0-9]{40}$/.test(commit))throw Error('Invalid source revision');
const digest=createHash('sha256');
for(const name of Object.keys(assets).sort()){
  if(name!=='source.tar.gz')digest.update(JSON.stringify([name,assets[name]]));
}
digest.update(JSON.stringify(modules));
assets['release.json']=JSON.stringify({application:'CampusWar',commit,digest:digest.digest('hex')});
const prelude='const siteAssets='+JSON.stringify(assets)+';\nconst campusMap=JSON.parse(siteAssets["map.json"]),campusTerrain=siteAssets["terrain.bin"];\n';
await mkdir(new URL('dist/server/',import.meta.url),{recursive:true});
await writeFile(new URL('dist/server/index.js',import.meta.url),prelude+modules.join('\n'));
