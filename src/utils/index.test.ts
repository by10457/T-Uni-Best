import { afterEach, describe, expect, it, vi } from 'vitest'
import { getAllPages, getEnvBaseUrl, HOME_PAGE } from './index'

/** 模拟裁剪分包的模板，同时让首页位于页面数组中间。 */
const config = vi.hoisted(() => ({
  pages: [
    { path: 'pages/about/about' },
    { path: 'pages/index/index', type: 'home', excludeLoginPath: true },
  ],
}))
vi.mock('@/pages.json', () => ({
  pages: config.pages,
  get subPackages() {
    return Reflect.get(config, 'subPackages')
  },
}))

afterEach(() => {
  Reflect.deleteProperty(config, 'subPackages')
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('页面配置', () => {
  it('没有分包字段时仍按首页标记选取首页并枚举主包', () => {
    expect(HOME_PAGE).toBe('/pages/index/index')
    expect(getAllPages().map((page) => page.path)).toEqual([
      '/pages/about/about',
      '/pages/index/index',
    ])
  })

  it('合并分包根目录并按登录策略过滤主包和分包', () => {
    Object.assign(config, {
      subPackages: [
        {
          root: 'pages-redirect',
          pages: [{ path: 'login/login', excludeLoginPath: true }, { path: '404/index' }],
        },
      ],
    })
    expect(getAllPages('excludeLoginPath').map((page) => page.path)).toEqual([
      '/pages/index/index',
      '/pages-redirect/login/login',
    ])
  })
})

describe('微信请求地址', () => {
  it.each(['develop', 'trial', 'release'])(
    '按 %s 选择地址，未配置时回退到默认地址',
    (envVersion) => {
      vi.stubGlobal('uni', { getAccountInfoSync: () => ({ miniProgram: { envVersion } }) })
      vi.stubEnv('VITE_SERVER_BASEURL', 'https://default.example')
      const key = `VITE_SERVER_BASEURL__WEIXIN_${envVersion.toUpperCase()}`
      vi.stubEnv(key, `https://${envVersion}.example`)
      expect(getEnvBaseUrl()).toBe(`https://${envVersion}.example`)
      vi.stubEnv(key, '')
      expect(getEnvBaseUrl()).toBe('https://default.example')
    },
  )
})
