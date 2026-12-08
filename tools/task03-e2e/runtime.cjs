'use strict';
const fs=require('node:fs'),path=require('node:path'),cfg=require('./config.cjs');
process.umask(0o077);
function playwright(){try{return require(process.env.PLAYWRIGHT_MODULE||'playwright');}catch{throw Error('PLAYWRIGHT_MODULE_REQUIRED: install pinned Playwright or set PLAYWRIGHT_MODULE to an installed module directory');}}
function privateDirectory(){fs.mkdirSync(cfg.privateDir,{recursive:true,mode:0o700});fs.chmodSync(path.dirname(cfg.privateDir),0o700);fs.chmodSync(cfg.privateDir,0o700);if(fs.lstatSync(cfg.privateDir).isSymbolicLink())throw Error('PRIVATE_DIR_SYMLINK_DENIED');}
function statePath(role){if(!['A','B'].includes(role))throw Error('INVALID_ROLE');privateDirectory();return path.join(cfg.privateDir,role+'.auth-state.json');}
function hasState(role){const p=statePath(role);if(!fs.existsSync(p))return false;const st=fs.lstatSync(p);if(!st.isFile()||st.isSymbolicLink()||(st.mode&0o077)!==0||(process.getuid&&st.uid!==process.getuid()))throw Error('STATE_PERMISSIONS_UNSAFE');return true;}
async function saveState(context,role){const p=statePath(role),tmp=p+'.tmp';await context.storageState({path:tmp});fs.chmodSync(tmp,0o600);fs.renameSync(tmp,p);}
async function identity(page){return page.evaluate(async({key,storageKey})=>{
 let state;try{state=JSON.parse(localStorage.getItem(storageKey)||'null');}catch{return {ok:false,reason:'STATE_PARSE_FAILED'};}
 if(!state?.access_token)return {ok:false,reason:'NO_SESSION'};
 const r=await fetch('/supabase/auth/v1/user',{headers:{apikey:key,Authorization:'Bearer '+state.access_token},signal:AbortSignal.timeout(25000)});if(!r.ok)return {ok:false,status:r.status,reason:'SESSION_REJECTED'};
 const u=await r.json();return {ok:!!u.phone_confirmed_at&&!u.is_anonymous,id:u.id,status:r.status,reason:u.phone_confirmed_at?'VERIFIED':'PHONE_UNVERIFIED'};
 },{key:cfg.key,storageKey:cfg.storageKey});}
async function openBrowser(headless=true){return playwright().chromium.launch({executablePath:cfg.chrome,headless});}
function sanitize(error){return String(error?.message||error||'Unknown failure').replace(/Bearer\s+\S+|eyJ[A-Za-z0-9_.-]+|sb_secret_[A-Za-z0-9_-]+/g,'[redacted]').replace(/(?:\+?86)?1[3-9]\d{9}/g,'[phone]').replace(/\b\d{6}\b/g,'[digits]').slice(0,700);}
module.exports={cfg,playwright,privateDirectory,statePath,hasState,saveState,identity,openBrowser,sanitize};
