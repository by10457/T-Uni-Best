import { http } from '@/http/http'

/** 公开的健康检查不依赖登录状态，失败时由调用方处理。 */
export function healthCheck() {
  return http.get('/health', undefined, undefined, {
    timeout: 5000,
    ignoreAuth: true,
    skipAccessToken: true,
    hideErrorToast: true,
  })
}
