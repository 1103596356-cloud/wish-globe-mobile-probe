'use strict';
const {replyPresentation}=require('../client/rules.mjs');
function presentReply(row){if(!row||typeof row!=='object')return row;const {owner_id,author_id,uploader_id,idempotency_key,request_id,...safe}=row;return {...safe,...replyPresentation(row.text)};}
module.exports={presentReply,replyPresentation};
