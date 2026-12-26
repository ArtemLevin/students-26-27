// Browser tests share the lifetime of a Chromium child with a private profile.
import {readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

function terminated(child) {
  return child.exitCode !== null || child.signalCode !== null;
}

export async function waitForDevToolsPort(child, profile, {attempts = 150, intervalMs = 100} = {}) {
  const activePortPath = join(profile, 'DevToolsActivePort');
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (terminated(child)) throw new Error('Chrome terminated before DevTools was ready');
    const contents = await readFile(activePortPath, 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return '';
    });
    // Chromium can create the file before writing the complete first line.
    const match = contents.match(/^([1-9]\d{0,4})\r?\n/);
    const port = match ? Number(match[1]) : 0;
    if (port > 0 && port <= 65535) return port;
    if (attempt + 1 < attempts) await delay(intervalMs);
  }
  throw new Error('DevTools port unavailable');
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
