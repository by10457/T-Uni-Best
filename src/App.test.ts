import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import App from './App.vue'

/** 模拟应用级生命周期，保留真实的入口参数处理。 */
const hooks = vi.hoisted(() => ({ show: vi.fn(), invoke: vi.fn(), sync: vi.fn() }))
vi.mock('@dcloudio/uni-app', () => ({
  onAppShow: hooks.show,
  onLaunch: vi.fn(),
  onHide: vi.fn(),
}))
vi.mock('@/router/interceptor', () => ({ navigateToInterceptor: { invoke: hooks.invoke } }))
vi.mock('@/router/permission', () => ({ permission: { install: vi.fn() } }))
vi.mock('@/tabbar/store', () => ({ tabbarStore: { syncCurIdxByCurrentPageAsync: hooks.sync } }))
vi.mock('@/utils/updateManager.wx', () => ({ default: vi.fn() }))

describe('应用入口', () => {
  it('分享进入保留路径和参数，重新进入时没有路径则检查根路由', () => {
    const wrapper = mount({ ...App, render: () => null })
    const show = hooks.show.mock.calls[0][0]
    const query = { from: 'share' }
    show({ path: 'pages/about/about', query })
    expect(hooks.invoke).toHaveBeenCalledWith({ url: '/pages/about/about', query })
    show()
    expect(hooks.invoke).toHaveBeenLastCalledWith({ url: '/' })
    wrapper.unmount()
  })

  it('在 H5 恢复页面时同步 TabBar，卸载后清理监听', () => {
    const wrapper = mount({ ...App, render: () => null })
    window.dispatchEvent(new Event('pageshow'))
    expect(hooks.sync).toHaveBeenCalledTimes(1)
    wrapper.unmount()
    window.dispatchEvent(new Event('pageshow'))
    expect(hooks.sync).toHaveBeenCalledTimes(1)
  })
})
