import {gunzipSync} from 'node:zlib';
import {isDeepStrictEqual} from 'node:util';

// A bot commit changes the tree and timestamp by itself. Ignore only these
// two fields when the complete application and all displayed data match.
function unpack(html){
  const payload=/atob\("(H4sI[A-Za-z0-9+/=]+)"\)/.exec(html)?.[1];
  if(!payload)throw Error('Missing portable snapshot');
  const data=JSON.parse(gunzipSync(Buffer.from(payload,'base64'),{maxOutputLength:64*1024*1024}));
  if(!Array.isArray(data.works)||!data.works.length||!Array.isArray(data.materials)||
     !/^[a-f0-9]{40}$/.test(data.revision)||!Number.isFinite(data.checked))throw Error('Invalid portable snapshot');
  const {revision,checked,...content}=data;
  return {app:html.replace(payload,''),content};
}

export function unchanged(previous,html){
  const next=unpack(html); // A broken new bundle must fail before publication.
  try{return isDeepStrictEqual(unpack(previous),next);}
  catch{return false;} // A missing or damaged old file can be replaced.
}
