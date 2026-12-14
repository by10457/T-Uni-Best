<script setup lang="ts">
import type { Router } from 'vue-router'
import { onAppShow, onHide, onLaunch } from '@dcloudio/uni-app'
import { getCurrentInstance, onMounted, onUnmounted } from 'vue'
import { navigateToInterceptor } from '@/router/interceptor'
import { permission } from '@/router/permission'
import { useTokenStore } from '@/store/token'
import { tabbarStore } from '@/tabbar/store'
import updateManager from '@/utils/updateManager.wx'

const router = (getCurrentInstance()?.proxy as { $router?: Router } | null)?.$router
router && permission.install(router)

onLaunch(() => {
  // #ifdef MP-WEIXIN
  // 检查更新
  updateManager()
  // #endif
})
onAppShow((options) => {
  // 从后台恢复时重新判断令牌有效期。
  useTokenStore().updateNowTime()
  // 处理直接进入页面路由的情况：如h5直接输入路由、微信小程序分享后进入等
  // https://github.com/unibest-tech/unibest/issues/192
  if (options?.path) {
    navigateToInterceptor.invoke({ url: `/${options.path}`, query: options.query })
  } else {
    navigateToInterceptor.invoke({ url: '/' })
  }
})
onHide(() => {
  console.log('App Hide')
})

// #ifdef H5
function syncTabbarWhenPageVisible() {
  if (document.visibilityState === 'visible') {
    useTokenStore().updateNowTime()
    tabbarStore.syncCurIdxByCurrentPageAsync()
  }
}

onMounted(() => {
  document.addEventListener('visibilitychange', syncTabbarWhenPageVisible)
  window.addEventListener('pageshow', syncTabbarWhenPageVisible)
})

onUnmounted(() => {
  document.removeEventListener('visibilitychange', syncTabbarWhenPageVisible)
  window.removeEventListener('pageshow', syncTabbarWhenPageVisible)
})
// #endif
</script>

<style lang="scss">
/* 隐藏页面scroll-view滚动条 */
::-webkit-scrollbar {
  display: none;
  width: 0 !important;
  height: 0 !important;
  color: transparent;
  background: transparent;
  appearance: none;
}
</style>
