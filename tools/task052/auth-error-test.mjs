import assert from 'node:assert/strict';
import {authErrorMessage} from '../../preview052/modules/auth-errors.mjs';
const cases=[
 ['内测拒绝', 'send', {status:500,code:'unexpected_failure',message:'Unexpected status code returned from hook: 403'}, '尚未加入内测名单'],
 ['短信服务拒绝', 'send', {status:500,code:'unexpected_failure',message:'Unexpected status code returned from hook: 502'}, '短信发送失败'],
 ['频控','send',{status:429,code:'SMS_RATE_LIMIT'},'过于频繁'],
 ['验证码错误','verify',{status:403,code:'otp_expired',message:'Token has expired or is invalid'},'验证码错误或已过期'],
 ['超时','send',{status:504,code:'UPSTREAM_TIMEOUT'},'响应超时'],
 ['实际网络异常','send',{name:'TypeError',message:'Failed to fetch'},'网络连接'],
 ['验证码未通过','send',{status:400,code:'captcha_failed'},'人机验证未通过'],
 ['未知拒绝','send',{status:403,code:'unknown_error'},'短信请求被拒绝'],
 ['未知发送错误','send',{status:400,code:'unknown_error'},'暂时无法发送'],
 ['验证码输入不全','verify',{code:'INVALID_ARGUMENT'},'输入六位短信验证码']
];
for(const [label,stage,error,expected] of cases){const result=authErrorMessage(error,stage);assert.ok(result.includes(expected),label);console.log('PASS',label,result);}
