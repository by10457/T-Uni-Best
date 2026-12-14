<script lang="ts" setup>
import { onShow } from '@dcloudio/uni-app'
import { storeToRefs } from 'pinia'
import { LOGIN_PAGE } from '@/router/config'
import { useTokenStore } from '@/store/token'
import { useUserStore } from '@/store/user'

definePage({ style: { navigationBarTitleText: '我的' } })

/** 当前登录凭据和认证任务。 */
const tokenStore = useTokenStore()
/** 资料与登录凭据独立加载。 */
const userStore = useUserStore()
/** 资料失败时仍允许退出或手动重试。 */
const { userInfo, userInfoLoaded, loading } = storeToRefs(userStore)

// 返回个人页时更新有效期，避免后台停留后继续显示旧状态。
onShow(() => {
  tokenStore.updateNowTime()
})

/** 微信端交换登录凭证，其他平台使用项目配置的登录页。 */
async function handleLogin() {
  if (tokenStore.authLoading) return
  // #ifdef MP-WEIXIN
  try {
    await tokenStore.wxLogin()
  } catch {
    uni.showToast({ title: '登录失败，请稍后重试', icon: 'none' })
  }
  // #endif
  // #ifndef MP-WEIXIN
  uni.navigateTo({ url: LOGIN_PAGE })
  // #endif
}

/** 资料加载失败不清空登录凭据。 */
async function retryProfile() {
  if (loading.value || tokenStore.authLoading) return
  try {
    await userStore.fetchUserInfo()
  } catch {
    // 普通网络和业务错误由公共请求层提示。
    if (!tokenStore.hasLogin) uni.showToast({ title: '请重新登录', icon: 'none' })
  }
}

/** 用户确认后等待服务端注销，区分本地退出与远程注销。 */
function handleLogout() {
  if (tokenStore.authLoading) return
  uni.showModal({
    title: '退出登录',
    content: '确定要退出当前账号吗？',
    success: async ({ confirm }) => {
      if (!confirm) return
      const revoked = await tokenStore.logout()
      uni.showToast({
        title: revoked ? '已退出登录' : '已在本机退出，服务端注销未确认',
        icon: 'none',
      })
    },
  })
}
</script>

<template>
  <view class="px-6 pt-safe">
    <view class="mt-14 flex flex-col items-center gap-3 text-center">
      <image
        class="h-20 w-20 rounded-full"
        mode="aspectFill"
        :src="(tokenStore.hasLogin && userInfo.avatarUrl) || '/static/images/default-avatar.png'"
      />
      <template v-if="tokenStore.hasLogin">
        <text class="text-xl font-semibold">{{ userInfo.nickname || '已登录' }}</text>
        <text v-if="userInfoLoaded && userInfo.uniqueId" class="text-sm text-gray-500"
          >用户编号 {{ userInfo.uniqueId }}</text
        >
        <button
          v-if="!userInfoLoaded && !tokenStore.authLoading"
          size="mini"
          :loading="loading"
          :disabled="loading"
          @click="retryProfile"
        >
          重新加载资料
        </button>
        <button
          class="mt-5 w-48"
          type="warn"
          :loading="tokenStore.authLoading"
          :disabled="tokenStore.authLoading"
          @click="handleLogout"
        >
          退出登录
        </button>
      </template>
      <template v-else>
        <text class="text-xl font-semibold">未登录</text>
        <button
          class="mt-5 w-48"
          type="primary"
          :loading="tokenStore.authLoading"
          :disabled="tokenStore.authLoading"
          @click="handleLogin"
        >
          登录
        </button>
      </template>
    </view>
  </view>
</template>
