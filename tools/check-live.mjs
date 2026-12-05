import {appendFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export async function matchesLive(url, expected, request=fetch){
  const origin=new URL(url);
  if(origin.protocol!=='https:'||origin.username||origin.password)throw Error('Use a public HTTPS Site URL');
  async function get(path){
    const res=await request(new URL(path,origin),{redirect:'error',signal:AbortSignal.timeout(15000),headers:{'Cache-Control':'no-cache'}});
    if(!res.ok)return null;
    return res.headers.get('content-type')?.includes('application/json')?res.json():null;
  }
  const release=await get('/release.json');
  if(!release||release.application!=='CampusWar'||release.commit!==expected.commit||release.digest!==expected.digest)return false;
  const game=await get('/api/live');
  return typeof game?.state==='string'&&game.state.length>0&&Array.isArray(game.scores);
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const {default:worker}=await import('../dist/server/index.js');
  const expected=await (await worker.fetch(new Request('https://local.test/release.json'),{})).json();
  if(expected.commit!==process.env.GITHUB_SHA)throw Error('Build revision differs from the workflow commit');
  const live=await matchesLive(process.env.CAMPUSWAR_SITE_URL,expected);
  appendFileSync(process.env.GITHUB_OUTPUT,'live='+live+'\n');
  console.log(live?'Public Site serves the verified commit.':'This revision has not been verified on the public Site.');
}
