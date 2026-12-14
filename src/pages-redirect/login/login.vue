<script lang="ts" setup>
import { HOME_PAGE } from '@/utils'

definePage({ style: { navigationBarTitleText: '登录' } })

/** 配套服务仅提供微信客户端登录，其他平台保留可返回的说明页。 */
function backToHome() {
  uni.reLaunch({ url: HOME_PAGE })
}
</script>

<template>
  <view class="px-6 text-center pt-safe">
    <view class="mt-16 text-xl font-semibold">登录</view>
    <view class="mt-3 text-gray-500">请在微信小程序中登录</view>
    <button class="mt-6 w-40" @click="backToHome">返回首页</button>
  </view>
</template>
