import type { IUserInfoRes } from '@/api/types/login'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { getUserInfo } from '@/api/login'

const userInfoState: IUserInfoRes = {
  userId: '-1',
  uniqueId: '',
  username: '',
  nickname: '',
  avatarUrl: '/static/images/default-avatar.png',
  gender: 0,
}

export const useUserStore = defineStore(
  'user',
  () => {
    /** 当前账号的展示资料与业务角色。 */
    const userInfo = ref<IUserInfoRes>({ ...userInfoState })
    /** 用请求序号阻止旧账号或较早请求覆盖最新资料。 */
    let revision = 0
    /** 资料加载与令牌状态分别维护，允许单独重试。 */
    const userInfoLoaded = computed(() => !!userInfo.value.userId && userInfo.value.userId !== '-1')
    /** 标记资料请求是否进行中。 */
    const loading = ref(false)

    /** 复制接口响应并补充默认头像，不修改调用方对象。 */
    function setUserInfo(value: IUserInfoRes) {
      revision++
      loading.value = false
      userInfo.value = { ...value, avatarUrl: value.avatarUrl || userInfoState.avatarUrl }
    }
    /** 更新展示头像。 */
    function setUserAvatar(avatar: string) {
      userInfo.value.avatarUrl = avatar
    }
    /** 清空旧账号资料、角色和待写入的请求。 */
    function clearUserInfo() {
      setUserInfo(userInfoState)
      uni.removeStorageSync('user')
    }
    /** 仅允许最后一次请求写回同一会话。 */
    async function fetchUserInfo(duringLogin = false) {
      const id = ++revision
      loading.value = true
      try {
        const result = await getUserInfo(duringLogin)
        if (id === revision) setUserInfo(result)
        return result
      } finally {
        if (id === revision) loading.value = false
      }
    }
    return {
      userInfo,
      userInfoLoaded,
      loading,
      clearUserInfo,
      fetchUserInfo,
      setUserInfo,
      setUserAvatar,
    }
  },
  { persist: { paths: ['userInfo'] } },
)
