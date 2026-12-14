import { describe, expect, it, vi } from 'vitest'
import type { CustomRequestOptions } from './types'
import { requestInterceptor } from './interceptor'

vi.mock('@/utils', () => ({ getEnvBaseUrl: () => 'https://api.example.com/api/' }))
vi.mock('@/store', () => ({
  useTokenStore: () => ({ updateNowTime: () => ({ validToken: 'local-access' }) }),
}))

/** 使用平台注册的拦截器，覆盖请求和文件上传两种入口。 */
function intercept(options: CustomRequestOptions, method = 'request') {
  const register = vi.fn()
  vi.stubGlobal('uni', { ...uni, addInterceptor: register })
  try {
    requestInterceptor.install()
    return register.mock.calls.find(([name]) => name === method)![1].invoke(options).header
  } finally {
    vi.unstubAllGlobals()
  }
}

describe('业务凭据的发送范围', () => {
  it('业务接口的绝对地址可以携带访问令牌', () => {
    expect(intercept({ url: 'https://api.example.com/api/user' }).Authorization).toBe(
      'Bearer local-access',
    )
  })

  it('第三方上传保留独立授权，不注入业务令牌', () => {
    const url = 'https://up.qiniup.com'
    expect(intercept({ url }, 'uploadFile')).not.toHaveProperty('Authorization')
    expect(
      intercept({ url, header: { Authorization: 'Upload independent' } }, 'uploadFile')
        .Authorization,
    ).toBe('Upload independent')
  })

  it('相似域名和其他服务路径不能获得业务令牌', () => {
    for (const url of ['https://api.example.com.other.test/api', 'https://api.example.com/api2']) {
      expect(intercept({ url })).not.toHaveProperty('Authorization')
    }
  })

  it('跳过访问令牌时清除不同大小写的旧请求头', () => {
    expect(
      intercept({
        url: 'https://api.example.com/api/auth/login',
        skipAccessToken: true,
        header: { authorization: 'old' },
      }),
    ).toEqual({})
  })
})
