import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, relative, sep } from 'node:path';

const root=fileURLToPath(new URL('.',import.meta.url));
const publicDir=join(root,'public');
const read=(file,encoding)=>readFile(new URL(file,import.meta.url),encoding);
const assets={};
for (const entry of await readdir(new URL('public/', import.meta.url), { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const name = relative(publicDir,join(entry.parentPath,entry.name)).split(sep).join('/');
  assets[name] = await read('public/' + name, /\.(bin|webp|mp3)$/.test(name) ? 'base64' : 'utf8');
}
const brandAssets = ['campuswar-icon.png', 'campuswar-logo.png'];
for (const name of brandAssets) assets[name] = await read('design-review/branding/' + name, 'base64');
for(const name of ['MAP.md','OpenFront-assets.txt','OpenFront-credits.md'])assets['licenses/'+name]=await read('licenses/'+name,'utf8');
assets['source.tar.gz']=execFileSync('tar',['-czf','-','LICENSE','licenses','public','src','app','tools','test','drizzle',...brandAssets.map(name=>'design-review/branding/'+name),...['terrain-15000','factory','fort','rail-depot','campus-hall','townhouse','toronto','golden-gate','niagara','san-francisco','denali','space-needle','banff','grand-canyon','rushmore','gateway-arch','frontenac','liberty','chichen-itza','panama-canal'].map(name=>'design-review/sunlit-art/'+name+'.webp'),'design-review/tools','design-review/sunlit-design.js','design-review/sunlit-10000.js','design-review/sunlit-15000.js','design-review/sunlit-20000.js','design-review/sunlit-projection.js','design-review/sunlit-geography.json','build.mjs','README.md','package.json','package-lock.json'],{cwd:root,maxBuffer:8*1024*1024}).toString('base64');
const eventModules = ['grid.js', 'world.js', 'balancer-moves.js', 'balancer.js', 'event.js', 'event-view.js'];
for (const name of [...eventModules, 'practice.js']) {
  assets['practice/' + name] = await read('src/' + name, 'utf8');
}
const modules = eventModules.map(name => assets['practice/' + name]
  .replace(/^import .*?;\s*$/gm, '').replace(/^export (class|function|const) /gm, '$1 '));
for (const name of ['identity', 'profile', 'clans', 'live-site']) {
  modules.push(await read('app/' + name + '.js', 'utf8'));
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
