import {createMedia} from './handler.mjs';
// Public GETs are authorized by database publication state before and after reading bytes.
// The built-in server credential is used only in this runtime and never returned or logged.
Deno.serve(createMedia({env:(name:string)=>Deno.env.get(name)}));
