// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Starts a browser that cannot outlive the test. `finally` and Puppeteer's own exit hooks never run
// when a timeout or the system kills the test outright, so a separate process waits for the test to
// end, however it ends, and then stops this one browser.
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import puppeteer from 'puppeteer-core';

export async function launchBrowser(options={}){
 const tag='--awd-test-browser='+randomUUID();
 // Started first: a browser still starting up has to be found as well.
 const guard=spawn(process.execPath,[fileURLToPath(new URL('browser-guard.mjs',import.meta.url))],{detached:true,stdio:['pipe','ignore','ignore']});
 guard.stdin.on('error',()=>{});guard.stdin.write(tag);guard.stdin.unref();guard.unref();
 const browser=await puppeteer.launch({...options,args:[...(options.args||[]),tag]}),close=browser.close.bind(browser);
 // On a busy computer Chrome sometimes never answers "close"; the test is over by then, so do not wait for it.
 browser.close=async()=>{let timer;await Promise.race([close().catch(()=>{}),new Promise(resolve=>{timer=setTimeout(resolve,5000)})]);clearTimeout(timer);
  const chrome=browser.process();if(chrome.exitCode===null&&chrome.signalCode===null){const gone=once(chrome,'exit');chrome.kill('SIGKILL');await gone}
  for(const pipe of chrome.stdio)pipe?.destroy()}; // a killed browser's helpers can keep these open, and the test would never end
 return browser;
}
