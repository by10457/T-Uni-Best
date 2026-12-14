// @vitest-environment node

import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { WotResolver } from '../wot-ui-resolver'

/** 检查解析路径在安装的 Wot UI 版本中仍对应实际组件文件。 */
const resolveFile = createRequire(import.meta.url).resolve
const resolver = WotResolver()
const resolveComponent = typeof resolver === 'function' ? resolver : resolver.resolve

describe('组件自动引入', () => {
  it.each(['WdButton', 'wd-button'])('解析 %s 并确认安装包包含该组件', async (name) => {
    const from = '@wot-ui/ui/components/wd-button/wd-button.vue'
    expect(await resolveComponent(name)).toEqual({ name, from })
    expect(resolveFile(from)).toContain('wd-button.vue')
  })

  it('不拦截业务组件', async () => {
    expect(await resolveComponent('FgTabbar')).toBeUndefined()
  })
})
