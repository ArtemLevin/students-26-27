import {connect} from '../ui/online.mjs';
export {statement} from './math.mjs';

// The bundle has exactly one data slot. The build verifies it before writing.
export async function start(receive,mode,button){
  const bytes=Uint8Array.from(atob('HAOS_BUNDLE_PAYLOAD'),c=>c.charCodeAt(0));
  const baseline=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
  const key='haos-'+baseline.revision;
  const saved={
    load:()=>JSON.parse(localStorage.getItem(key)),
    save:next=>localStorage.setItem(key,JSON.stringify(next))
  };
  return connect(receive,mode,button,baseline,saved);
}
