import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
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
  assets[name] = await read('public/' + name, /\.(bin|webp)$/.test(name) ? 'base64' : 'utf8');
}
for(const name of ['MAP.md','OpenFront-assets.txt','OpenFront-credits.md'])assets['licenses/'+name]=await read('licenses/'+name,'utf8');
assets['source.tar.gz']=execFileSync('tar',['-czf','-','LICENSE','licenses','public','src','app','tools','test','drizzle',...['terrain-15000','factory','fort','rail-depot','campus-hall','townhouse','toronto','golden-gate','niagara','san-francisco','denali','space-needle','banff','grand-canyon','rushmore','gateway-arch','frontenac','liberty','chichen-itza','panama-canal'].map(name=>'design-review/sunlit-art/'+name+'.webp'),'design-review/tools','design-review/sunlit-design.js','design-review/sunlit-10000.js','design-review/sunlit-15000.js','design-review/sunlit-20000.js','design-review/sunlit-projection.js','design-review/sunlit-geography.json','build.mjs','README.md','package.json','package-lock.json'],{cwd:root,maxBuffer:8*1024*1024}).toString('base64');
assets['index.html']=assets['index.html'].replace('src="/app.js"','src="/site-client.js"');
const modules=[];
for(const name of ['src/grid.js','src/world.js','src/bots.js','src/event.js','app/live-site.js']){
  modules.push((await read(name,'utf8')).replace(/^import .*?;\s*$/gm,'').replace(/^export (class|function|const) /gm,'$1 '));
}
const prelude='const siteAssets='+JSON.stringify(assets)+';\nconst campusMap=JSON.parse(siteAssets["map.json"]),campusTerrain=siteAssets["terrain.bin"];\n';
await mkdir(new URL('dist/server/',import.meta.url),{recursive:true});
await writeFile(new URL('dist/server/index.js',import.meta.url),prelude+modules.join('\n'));
