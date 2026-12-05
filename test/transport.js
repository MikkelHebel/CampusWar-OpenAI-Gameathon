import { Duplex, PassThrough } from 'node:stream';

export function streamConnection(server){
 const a=new PassThrough(),b=new PassThrough();
 const sides=[Duplex.from({readable:a,writable:b}),Duplex.from({readable:b,writable:a})];
 for(const s of sides){s.setTimeout=s.setNoDelay=s.setKeepAlive=()=>s;s.on('error',()=>{});}
 server.emit('connection',sides[1]);return sides[0];
}
