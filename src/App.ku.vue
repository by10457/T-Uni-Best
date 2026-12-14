<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app'
import { onMounted, ref } from 'vue'
import FgTabbar from '@/tabbar/index.vue'
import { getTabbarRedirectPath, isPageTabbar, tabbarStore } from './tabbar/store'
import { currRoute } from './utils'
import { useTokenStore } from './store/token'

const isCurrentPageTabbar = ref(true)
/** 原生切页可能绕开 uni 拦截器，按当前页面重新校验角色并同步高亮。 */
function syncVisiblePage() {
  const { path } = currRoute()
  if (!path) return
  useTokenStore().updateNowTime()
  const redirect = getTabbarRedirectPath(path)
  if (redirect) {
    isCurrentPageTabbar.value = false
    if (isPageTabbar(redirect)) uni.switchTab({ url: redirect })
    else uni.redirectTo({ url: redirect })
    return
  }
  isCurrentPageTabbar.value = isPageTabbar(path)
  if (isCurrentPageTabbar.value) tabbarStore.setAutoCurIdx(path)
}

// 微信端首次显示可能早于根组件挂载。
onMounted(syncVisiblePage)
onShow(syncVisiblePage)

const helloKuRoot = ref('Hello AppKuVue')

const exposeRef = ref('this is form app.Ku.vue')

defineExpose({
  exposeRef,
})
</script>

<template>
  <view>
    <!-- 这个先隐藏了，知道这样用就行 -->
    <view class="hidden text-center"> {{ helloKuRoot }}，这里可以配置全局的东西 </view>

    <KuRootView />

    <FgTabbar v-if="isCurrentPageTabbar" />
  </view>
</template>
