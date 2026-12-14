import { beforeEach, describe, expect, it, vi } from 'vitest'
import { healthCheck } from '@/api/health'
import { useTokenStore } from '@/store/token'
import { useUserStore } from '@/store/user'
import { http } from './http'

vi.hoisted(() => vi.stubEnv('VITE_AUTH_MODE', 'double'))
vi.mock('@/utils/toLoginPage', () => ({ toLoginPage: vi.fn() }))

const token = { accessToken: 'a', refreshToken: 'r', accessExpiresIn: 600, refreshExpiresIn: 3600 }
const profile = {
  userId: '2079798138285961217',
  uniqueId: '12345678',
  nickname: '测试',
  avatar: '/a.png',
  gender: 0,
  isNewUser: true,
}
const calls: string[] = []
interface Reply {
  code: number
  data?: unknown
}
let respond: (url: string) => Reply | Promise<Reply>

/** 仅替换平台 I/O，测试真实的 HTTP 封装和两个 Pinia store。 */
beforeEach(() => {
  calls.length = 0
  const storage = new Map()
  respond = () => ({ code: 2000 })
  vi.stubGlobal('uni', {
    ...uni,
    getStorageSync: (key: string) => storage.get(key),
    setStorageSync: (key: string, value: unknown) => storage.set(key, value),
    removeStorageSync: (key: string) => storage.delete(key),
    login: vi.fn(({ success }) => success({ code: 'mock' })),
    request: vi.fn(async ({ url, success, fail }) => {
      calls.push(url)
      const data = await respond(url)
      if (data.code === -1) fail({ errMsg: 'offline' })
      else success({ statusCode: 200, data })
    }),
  })
  useTokenStore().setTokenInfo({ ...token })
})

describe('会话恢复与隔离', () => {
  it('退出清空用户与角色，迟到的资料不能覆盖空会话', async () => {
    const user = useUserStore()
    user.setUserInfo({ ...profile, username: 'test', role: 'admin' })
    let finish!: (reply: Reply) => void
    respond = (url) =>
      url === '/user/getUserInfo'
        ? new Promise<Reply>((resolve) => {
            finish = resolve
          })
        : { code: 2006 }
    const request = user.fetchUserInfo().catch(() => undefined)
    await vi.waitFor(() => expect(finish).toBeDefined())
    await useTokenStore().logout()
    finish({ code: 2000, data: profile })
    await request
    expect(user.userInfo.userId).toBe('-1')
    expect(user.userInfo.role).toBeUndefined()
    expect(useTokenStore().hasLogin).toBe(false)
  })

  it('静默登录后资料再次失效，所有请求都能结束', async () => {
    respond = (url) => {
      if (url === '/auth/refreshToken') return { code: 3306 }
      if (url === '/auth/wxLogin') return { code: 2000, data: token }
      return { code: 3304 }
    }
    const results = await Promise.allSettled([http.get('/a'), http.get('/b')])
    expect(results.every((item) => item.status === 'rejected')).toBe(true)
    expect(uni.login).toHaveBeenCalledTimes(1)
    expect(useTokenStore().hasLogin).toBe(false)
  }, 1500)

  it('并发失效只刷新一次，原请求各重试一次', async () => {
    respond = (url) =>
      url === '/auth/refreshToken'
        ? { code: 2000, data: { ...token, accessToken: 'new' } }
        : calls.filter((path) => path === url).length === 1
          ? { code: 3303 }
          : { code: 2000, data: url }
    expect(await Promise.all([http.get('/a'), http.get('/b')])).toEqual(['/a', '/b'])
    expect(calls.filter((url) => url === '/auth/refreshToken')).toHaveLength(1)
    expect(calls).toHaveLength(5)
  })

  it('刷新时网络故障不清除会话或触发微信登录', async () => {
    respond = (url) => ({ code: url === '/auth/refreshToken' ? -1 : 3303 })
    await expect(http.get('/a')).rejects.toMatchObject({ type: 'network' })
    expect(useTokenStore().tokenInfo).toEqual(token)
    expect(uni.login).not.toHaveBeenCalled()
  })

  it('公开健康检查收到鉴权错误也不触发静默登录', async () => {
    useTokenStore().clearLocalSession()
    respond = () => ({ code: 3304 })
    await expect(healthCheck()).rejects.toMatchObject({ type: 'auth' })
    expect(calls).toEqual(['/health'])
  })

  it('资料网络失败保留有效登录，允许独立重试并映射后端字段', async () => {
    respond = (url) => (url === '/auth/wxLogin' ? { code: 2000, data: token } : { code: -1 })
    await useTokenStore().wxLogin()
    expect(useTokenStore().hasLogin).toBe(true)
    respond = () => ({ code: 2000, data: profile })
    const user = useUserStore()
    await user.fetchUserInfo()
    expect(user.userInfo).toMatchObject({
      avatarUrl: '/a.png',
      userId: profile.userId,
      isNewUser: true,
    })
    expect(uni.login).toHaveBeenCalledTimes(1)
  })

  it('无凭据并发请求只静默登录一次，资料和业务请求都能完成', async () => {
    const store = useTokenStore()
    store.clearLocalSession()
    respond = (url) => ({
      code: 2000,
      data: url === '/auth/wxLogin' ? token : url === '/user/getUserInfo' ? profile : url,
    })
    expect(await Promise.all([http.get('/a'), http.get('/b')])).toEqual(['/a', '/b'])
    expect(uni.login).toHaveBeenCalledTimes(1)
    expect(useUserStore().userInfoLoaded).toBe(true)
    expect(store.authLoading).toBe(false)
  })
  it('重试仍失效只请求两次并清理角色', async () => {
    useUserStore().setUserInfo({ ...profile, roles: ['admin'] })
    respond = (url) =>
      url === '/auth/refreshToken'
        ? { code: 2000, data: { ...token, accessToken: 'next' } }
        : { code: 3303 }
    await expect(http.get('/a')).rejects.toMatchObject({ type: 'auth' })
    expect(calls).toEqual(['/a', '/auth/refreshToken', '/a'])
    expect(useUserStore().userInfo.roles).toBeUndefined()
  })
  it('刷新返回前退出，旧令牌和请求均不可恢复', async () => {
    let finish!: (reply: Reply) => void
    respond = (url) =>
      url === '/auth/refreshToken'
        ? new Promise<Reply>((resolve) => {
            finish = resolve
          })
        : { code: url === '/auth/logout' ? 2006 : 3303 }
    const pending = Promise.allSettled([http.get('/a')])
    await vi.waitFor(() => expect(finish).toBeDefined())
    await useTokenStore().logout()
    finish({ code: 2000, data: token })
    expect((await pending)[0].status).toBe('rejected')
    expect(useTokenStore().hasLogin).toBe(false)
    expect(calls.filter((url) => url === '/a')).toHaveLength(1)
  })
  it('服务端退出失败仍清理本机并返回失败状态', async () => {
    respond = () => ({ code: -1 })
    expect(await useTokenStore().logout()).toBe(false)
    expect(useTokenStore().hasLogin).toBe(false)
  })
  it('后台停留后请求前先刷新，避免发送过期凭据', async () => {
    const store = useTokenStore()
    store.setTokenInfo({ ...token, accessExpiresIn: 1 })
    vi.useFakeTimers()
    try {
      vi.advanceTimersByTime(2000)
      store.updateNowTime()
      expect(store.hasLogin).toBe(false)
      respond = (url) => ({ code: 2000, data: url === '/auth/refreshToken' ? token : 'ok' })
      expect(await http.get('/a')).toBe('ok')
      expect(calls).toEqual(['/auth/refreshToken', '/a'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('切换账号后迟到的鉴权失败不得重放或清空新会话', async () => {
    const store = useTokenStore()
    let finish!: (reply: Reply) => void
    respond = (url) =>
      url === '/old'
        ? new Promise<Reply>((resolve) => {
            finish = resolve
          })
        : {
            code: 2000,
            data: url === '/auth/wxLogin' ? { ...token, accessToken: 'second' } : profile,
          }
    const pending = Promise.allSettled([http.get('/old')])
    await vi.waitFor(() => expect(finish).toBeDefined())
    await store.wxLogin()
    finish({ code: 3303 })
    expect((await pending)[0].status).toBe('rejected')
    expect(store.validToken).toBe('second')
    expect(calls).toEqual(['/old', '/auth/wxLogin', '/user/getUserInfo'])
  })

  it('旧接口返回不安全的数值主键时拒绝写入用户资料', async () => {
    respond = () => ({ code: 2000, data: { ...profile, userId: Number.MAX_SAFE_INTEGER + 1 } })
    await expect(useUserStore().fetchUserInfo()).rejects.toThrow('用户编号格式错误')
    expect(useUserStore().userInfoLoaded).toBe(false)
  })
  it('并发登录过程中退出后不得再兑换微信凭证', async () => {
    let done!: (r: { code: string }) => void
    vi.stubGlobal('uni', {
      ...uni,
      login: ({ success }: { success: typeof done }) => {
        done = success
      },
    })
    const store = useTokenStore()
    const pending = Promise.allSettled([store.wxLogin(), store.wxLogin()])
    await store.logout()
    done({ code: 'mock' })
    expect((await pending).every((item) => item.status === 'rejected')).toBe(true)
    expect(calls).toEqual(['/auth/logout'])
  })
})
