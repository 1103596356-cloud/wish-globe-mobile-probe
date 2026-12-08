import { Webhook } from './vendor/standardwebhooks.mjs';
import { createHandler } from './handler.mjs';
import { createOutbox } from './outbox.mjs';
import { sendAliyun } from './aliyun.mjs';
import { relayKey, relayFetcher } from './relay.mjs';

// Supabase Auth HTTP hooks authenticate using Standard Webhooks, not an end-user JWT.
// No credentials are shipped to the test website. No fixed OTPs or simulated success.
const env=(key:string)=>Deno.env.get(key);
const log=(event:Record<string,unknown>)=>console.info(JSON.stringify(event));
let signingKey:ReturnType<typeof relayKey> | undefined;
const outbox=createOutbox({env,log,waitUntil:(task:Promise<unknown>)=>EdgeRuntime.waitUntil(task),
  send:async(args:Parameters<typeof sendAliyun>[0])=>sendAliyun({...args,fetcher:relayFetcher(await(signingKey??=relayKey(env('SEND_SMS_HOOK_SECRET')||'')))})});
const hook=createHandler({
  env:(key:string)=>Deno.env.get(key),
  verify:(raw:string,headers:Record<string,string>,secret:string)=>new Webhook(secret.replace(/^v1,whsec_/, '')).verify(raw,headers),
  send:outbox.enqueue,
  log
});
Deno.serve((req:Request)=>new URL(req.url).pathname.endsWith('/worker')?outbox.worker(req):hook(req));
