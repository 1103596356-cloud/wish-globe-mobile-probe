'use strict';
// One foreground task, not a scheduler. Wait for this one-time login, then run once.
const {hasState,cfg,sanitize}=require('./runtime.cjs'),{execFile}=require('node:child_process'),path=require('node:path');
(async()=>{const stop=Date.now()+20*60*1000;while(Date.now()<stop){if(hasState('A')&&hasState('B')){console.log('TWO_PROTECTED_STATES_READY_RUNNING_REAL_TESTS');execFile(process.execPath,[path.join(__dirname,'run-live.cjs')],{env:process.env,maxBuffer:1024*1024},(e,out)=>{if(out)process.stdout.write(out);if(e)process.exitCode=2;});return;}await new Promise(r=>setTimeout(r,2000));}console.log(JSON.stringify({state:'BLOCKED',reason:'REAL_A_B_LOGIN_NOT_COMPLETED',sms_requests_by_waiter:0}));process.exitCode=2;})().catch(e=>{console.error(sanitize(e));process.exitCode=1;});
