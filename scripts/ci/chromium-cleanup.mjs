// Browser test teardown: wait for the owned child, then remove its private profile.
// A cleanup failure remains a failure; callers must preserve any primary assertion.
import {rm} from 'node:fs/promises';

function terminated(child) {
  return child.exitCode !== null || child.signalCode !== null;
}

function waitForExit(child, timeoutMs) {
  if (terminated(child)) return Promise.resolve(true);
  return new Promise((resolve,reject)=>{
    let timer;
    function finish(error,value) {
      clearTimeout(timer);
      child.off('exit',onExit);
      child.off('error',onError);
      error ? reject(error) : resolve(value);
    }
    const onExit=()=>finish(null,true);
    const onError=error=>finish(error);
    child.once('exit',onExit);
    child.once('error',onError);
    timer=setTimeout(()=>finish(null,terminated(child)),timeoutMs);
    if(terminated(child))finish(null,true);
  });
}

export async function stopBrowserChild(child,{graceMs=5000,killMs=3000}={}) {
  if(terminated(child))return;
  child.kill('SIGTERM');
  if(await waitForExit(child,graceMs))return;
  child.kill('SIGKILL');
  if(!await waitForExit(child,killMs))throw Error('Owned Chromium process did not terminate');
}

export async function removeBrowserProfile(profile) {
  // Node's rm retries only transient filesystem errors (including ENOTEMPTY/EBUSY).
  // Chromium descendants can briefly hold or recreate profile entries after parent exit.
  await rm(profile,{recursive:true,force:true,maxRetries:15,retryDelay:100});
}
