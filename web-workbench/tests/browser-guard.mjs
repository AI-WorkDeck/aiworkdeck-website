// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Started by launch-browser.mjs. Its input ends when the test process is gone, for any reason.
import {execFileSync} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';

let tag='';for await(const chunk of process.stdin)tag+=chunk;
if(!/^--awd-test-browser=[0-9a-f-]{36}$/.test(tag))process.exit(1);
// Only the browser carrying this test's own tag, never one matched by name. Several looks, because
// the test may have ended while the browser was still starting.
for(let i=0;i<5;i++){
 for(const line of execFileSync('ps',['-axww','-o','pid=,command='],{encoding:'utf8',maxBuffer:1e8}).split('\n')){
  if(!line.split(/\s+/).includes(tag))continue;
  const pid=parseInt(line,10);
  // Puppeteer makes the browser a group leader, so its helpers go with it.
  try{process.kill(-pid,'SIGKILL')}catch{try{process.kill(pid,'SIGKILL')}catch{}}
 }
 await wait(500);
}
