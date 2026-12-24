/** Map Auth's public error envelope, preserving failure stage without exposing provider internals. */
export function authErrorMessage(error, stage) {
  const code = String(error?.code || error?.error?.code || '');
  const message = String(error?.message || '');
  const status = Number(error?.status || error?.statusCode || 0);
  if (stage === 'send' && (/outside the test scope/i.test(message) || /unexpected status code returned from hook:\s*403\b/i.test(message))) {
    return '该手机号尚未加入内测名单，请联系项目负责人。';
  }
  if (code === 'captcha_failed' || /captcha/i.test(code)) return '人机验证未通过，请重新验证。';
  if (status === 429 || /rate_limit|over_sms_send_rate_limit|sms_rate_limit/i.test(code+' '+message)) return '验证码请求过于频繁，请稍后再试。';
  if (stage === 'verify' && (['otp_expired','invalid_credentials','validation_failed'].includes(code) || /expired|invalid.*(?:otp|token)|验证码/i.test(message))) return '验证码错误或已过期，请核对后重试。';
  if (status === 504 || code === 'UPSTREAM_TIMEOUT' || /timeout|timed out/i.test(message) || ['TimeoutError','AbortError'].includes(error?.name)) return '认证服务响应超时，请稍后重试。';
  if (stage === 'send' && (['sms_send_failed','unexpected_failure','hook_timeout','hook_timeout_after_retry'].includes(code) || /hook|sms provider|sms sending/i.test(message) || status >= 500)) return '短信发送失败，请稍后重试。';
  if (stage === 'send' && status === 403) return '短信请求被拒绝，请联系项目负责人。';
  if (stage === 'verify' && code === 'INVALID_ARGUMENT') return '请输入六位短信验证码。';
  if (stage === 'verify' && code === 'AUTH_SESSION_INVALID') return '身份验证未完成，请重新登录。';
  if (!status && (error?.name === 'TypeError' || /failed to fetch|networkerror|network request failed/i.test(message))) return '网络连接暂不可用，请检查网络后重试。';
  return stage === 'send' ? '暂时无法发送验证码，请稍后重试。' : '验证失败，请核对验证码后重试。';
}
