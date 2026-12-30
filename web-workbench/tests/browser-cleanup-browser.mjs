// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// However a test ends, the browser it started ends too.
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';

const self=fileURLToPath(import.meta.url);
const ways={
 'normal end':'close','error':'throw','error outside the test':'reject','process.exit':'exit',
 'timeout (SIGALRM)':'SIGALRM','interrupted (SIGINT)':'SIGINT','stopped (SIGTERM)':'SIGTERM','killed (SIGKILL)':'SIGKILL','killed while the browser starts':'early',
};
const running=mark=>execFileSync('ps',['-axww','-o','pid=,command='],{encoding:'utf8',maxBuffer:1e8}).split('\n').filter(line=>line.includes(mark)&&!line.includes(self)).map(line=>parseInt(line,10));

if(process.argv[2]==='child'){
 const [,,,mark,way]=process.argv;
 const {launchBrowser}=await import('./launch-browser.mjs');
 const launching=launchBrowser({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:process.env.PUPPETEER_HEADLESS==='shell'?'shell':true,args:['--use-mock-keychain','--password-store=basic',mark]});
 if(way==='early'){while(!running(mark).length)await wait(20);process.kill(process.pid,'SIGKILL')}
 const browser=await launching;await browser.newPage();
 assert(running(mark).length,'the browser should be running');console.log('started');
 if(way==='close')await browser.close();
 else if(way==='throw')throw Error('expected');
 else if(way==='reject')setTimeout(()=>Promise.reject(Error('expected')));
 else if(way==='exit')process.exit(1);
 else await new Promise(resolve=>browser.once('disconnected',resolve));
}else{
 let left=0;
 const check=async([name,way])=>{
  const mark='--awd-cleanup-check='+process.pid+'-'+way;
  const child=spawn(process.execPath,[self,'child',mark,way],{stdio:['ignore','pipe','ignore']});
  const ended=once(child,'exit');
  if(way.startsWith('SIG')){await Promise.race([once(child.stdout,'data'),ended]);child.kill(way)}
  const [code,signal]=await ended;
  if(way.startsWith('SIG')&&way!=='SIGINT'&&way!=='SIGTERM')assert.equal(signal,way);
  if(way==='early')assert.equal(signal,'SIGKILL');
  let pids;for(const end=Date.now()+8000;(pids=running(mark)).length&&Date.now()<end;)await wait(200);
  console.log((pids.length?'FAIL':'PASS')+' '+name+' ('+(signal||'exit '+code)+')'+(pids.length?': browser '+pids+' still running':''));
  for(const pid of pids){left++;try{process.kill(-pid,'SIGKILL')}catch{process.kill(pid,'SIGKILL')}}
 };
 // Two browsers at a time, so the check does not slow down everything else on the machine.
 const queue=Object.entries(ways),worker=async()=>{while(queue.length)await check(queue.shift())};
 await Promise.all([worker(),worker()]);
 assert.equal(left,0,'browsers were left running');
 console.log('PASS browser cleanup');
}
