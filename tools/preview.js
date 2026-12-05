// Local-only anonymous sessions stand in for the identity set by ChatGPT Sites.
import '../build.mjs';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {localDB} from './local-db.js';
import {createPreviewServer} from './preview-server.js';

const {default:worker, connectMatchSocket} = await import('../dist/server/index.js');
const {values} = parseArgs({options:{port:{type:'string'}, db:{type:'string'}}});
const port = Number(values.port ?? process.env.PORT ?? 4173);
const DB = localDB(values.db ?? fileURLToPath(new URL('../dist/preview.sqlite', import.meta.url)));
const server = createPreviewServer({worker, connectMatchSocket, DB});
server.on('close', () => DB.close());
server.listen(port, '127.0.0.1', () => console.log('CampusWar preview at http://localhost:' + server.address().port));
