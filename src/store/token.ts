import type { ILoginForm } from '@/api/login'
import type { IAuthLoginRes, IDoubleTokenRes } from '@/api/types/login'
import type { HttpError } from '@/http/types'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import {
  wxLogin as exchange,
  getWxCode,
  login as passwordLogin,
  refreshToken as refresh,
  logout as revoke,
} from '@/api/login'
import { isDoubleTokenRes, isSingleTokenRes } from '@/api/types/login'
import { createHttpError, HttpErrorType } from '@/http/tools/enum'
import { useUserStore } from './user'

/** 认证模式由构建环境确定。 */
export const isDoubleTokenMode = import.meta.env.VITE_AUTH_MODE === 'double'

/** 生成独立的空会话，避免账号之间共享对象。 */
function emptyToken(): IAuthLoginRes {
  return isDoubleTokenMode
    ? { accessToken: '', refreshToken: '', accessExpiresIn: 0, refreshExpiresIn: 0 }
    : { token: '', expiresIn: 0 }
}

export const useTokenStore = defineStore(
  'token',
  () => {
    /** 只有凭据需要随应用重启恢复。 */
    const tokenInfo = ref<IAuthLoginRes>(emptyToken())
    /** 前台恢复、路由校验及每次请求前更新时间。 */
    const nowTime = ref(Date.now())
    /** 注销和显式切换账号后，旧异步任务不得再写入。 */
    let generation = 0
    /** 同一会话并发恢复共享任务，不持久化 Promise。 */
    let recovery: Promise<void> | undefined
    let refreshing: Promise<IDoubleTokenRes> | undefined
    let signingIn: Promise<IAuthLoginRes> | undefined
    let signingOut: Promise<boolean> | undefined
    /** 页面用来阻止重复登录和退出。 */
    const authenticating = ref(false)
    /** 恢复期间也禁止重复触发按钮。 */
    const recovering = ref(false)
    const authLoading = computed(() => authenticating.value || recovering.value)

    /** 当前会话编号，供 HTTP 拒绝旧账号的请求重放。 */
    function sessionId() {
      return generation
    }

    /** 同步时间并返回当前 store，供路由和请求拦截器链式调用。 */
    function updateNowTime() {
      nowTime.value = Date.now()
      return useTokenStore()
    }

    /** 写入令牌前确认响应与配置模式匹配。 */
    function setTokenInfo(value: IAuthLoginRes) {
      const dual = isDoubleTokenRes(value)
      if (
        dual !== isDoubleTokenMode ||
        (dual ? !value.accessToken || !value.refreshToken : !value.token)
      ) {
        throw new Error('登录凭据格式错误')
      }
      const now = Date.now()
      const seconds = dual ? value.accessExpiresIn : value.expiresIn
      if (!(seconds > 0) || (dual && !(value.refreshExpiresIn > 0)))
        throw new Error('登录有效期无效')
      uni.setStorageSync('accessTokenExpireTime', now + seconds * 1000)
      if (dual) uni.setStorageSync('refreshTokenExpireTime', now + value.refreshExpiresIn * 1000)
      nowTime.value = now
      tokenInfo.value = { ...value }
    }

    /** 保留实际到期时间，避免把短期有效凭据提前判为无效。 */
    const validToken = computed(() => {
      const info = tokenInfo.value
      if (!(Number(uni.getStorageSync('accessTokenExpireTime')) > nowTime.value)) return ''
      if (isDoubleTokenMode) return isDoubleTokenRes(info) ? info.accessToken : ''
      return isSingleTokenRes(info) ? info.token : ''
    })
    /** 登录状态只取决于当前有效凭据，不依赖昵称等可选字段。 */
    const hasLogin = computed(() => !!validToken.value)

    /** 清空本地凭据和用户权限，阻止迟到的登录或刷新结果恢复旧会话。 */
    function clearLocalSession() {
      generation++
      recovery = undefined
      recovering.value = false
      refreshing = undefined
      signingIn = undefined
      authenticating.value = !!signingOut
      resetCredentials()
    }

    /** 恢复过程中仅清除失效数据，保留共享任务供等待者复用。 */
    function resetCredentials() {
      tokenInfo.value = emptyToken()
      uni.removeStorageSync('accessTokenExpireTime')
      uni.removeStorageSync('refreshTokenExpireTime')
      uni.removeStorageSync('token')
      useUserStore().clearUserInfo()
    }

    /** 退出中及已切换的会话不能继续写入或发送业务请求。 */
    function assertSession(id: number) {
      if (id !== generation || signingOut)
        throw createHttpError({ type: HttpErrorType.Auth, message: '登录状态已变更' })
    }

    /** 取回资料时使用新凭据直接请求，禁止再次进入认证恢复流程。 */
    async function signIn(request: () => Promise<IAuthLoginRes>) {
      const id = generation
      assertSession(id)
      if (signingIn) return signingIn
      authenticating.value = true
      signingIn = (async () => {
        const result = await request()
        assertSession(id)
        setTokenInfo(result)
        const user = useUserStore()
        user.clearUserInfo()
        try {
          await user.fetchUserInfo(true)
        } catch (error) {
          assertSession(id)
          if ((error as HttpError)?.type === HttpErrorType.Auth) {
            clearLocalSession()
            throw error
          }
          // 资料服务暂不可用时保留登录，用户可在“我的”独立重试。
          console.warn('用户资料暂时无法加载')
        }
        assertSession(id)
        return result
      })().finally(() => {
        if (id === generation) {
          signingIn = undefined
          authenticating.value = !!signingOut
        }
      })
      return signingIn
    }

    /** 主动账号登录先隔离原有会话。 */
    function login(form: ILoginForm) {
      assertSession(generation)
      clearLocalSession()
      return signIn(() => passwordLogin(form))
    }

    /** 并发微信登录只兑换一次凭证。 */
    function wxLogin() {
      if (recovery) return recovery.then(() => tokenInfo.value)
      if (!signingIn) {
        assertSession(generation)
        clearLocalSession()
      }
      return signInWithWeChat()
    }

    /** 内部恢复保留当前请求的会话编号，不反向等待 recovery。 */
    function signInWithWeChat() {
      const id = generation
      return signIn(async () => {
        const { code } = await getWxCode()
        assertSession(id)
        return exchange({ code })
      })
    }

    /** 服务端注销失败仍清空本地信息，返回值用于区分提示。 */
    function logout() {
      if (signingOut) return signingOut
      authenticating.value = true
      signingOut = revoke()
        .then(
          () => true,
          () => false,
        )
        .finally(() => {
          signingOut = undefined
          clearLocalSession()
        })
      return signingOut
    }

    /** 同一刷新凭据只发送一次请求，网络异常原样交由调用方处理。 */
    function refreshToken() {
      const id = generation
      assertSession(id)
      if (refreshing) return refreshing
      const info = tokenInfo.value
      if (!isDoubleTokenMode || !isDoubleTokenRes(info) || !info.refreshToken)
        throw new Error('缺少刷新凭据')
      refreshing = refresh(info.refreshToken)
        .then((result) => {
          assertSession(id)
          setTokenInfo(result)
          return result
        })
        .finally(() => {
          if (id === generation) refreshing = undefined
        })
      return refreshing
    }

    /** 刷新被明确拒绝或已过期时才重新登录，网络故障不清除原有凭据。 */
    async function restore(id: number) {
      const info = tokenInfo.value
      if (
        isDoubleTokenMode &&
        isDoubleTokenRes(info) &&
        info.refreshToken &&
        Number(uni.getStorageSync('refreshTokenExpireTime')) > Date.now()
      ) {
        try {
          await refreshToken()
          return
        } catch (error) {
          assertSession(id)
          if ((error as HttpError)?.type !== HttpErrorType.Auth) throw error
        }
      }
      assertSession(id)
      // 同一轮恢复的等待者仍需接收结果，保留会话编号和共享任务。
      resetCredentials()
      // #ifdef MP-WEIXIN
      await signInWithWeChat()
      return
      // #endif
      // #ifndef MP-WEIXIN
      throw createHttpError({ type: HttpErrorType.Auth, message: '登录已过期，请重新登录' })
      // #endif
    }

    /** 请求前和响应后共用恢复任务；迟到的旧令牌错误复用已刷新的结果。 */
    async function ensureToken(rejectedToken?: string) {
      const id = generation
      assertSession(id)
      updateNowTime()
      if (recovery) await recovery
      else if (signingIn) await signingIn
      else if (!validToken.value || validToken.value === rejectedToken) {
        recovering.value = true
        recovery = restore(id).finally(() => {
          if (id === generation) {
            recovery = undefined
            recovering.value = false
          }
        })
        await recovery
      }
      assertSession(id)
      updateNowTime()
      if (!validToken.value)
        throw createHttpError({ type: HttpErrorType.Auth, message: '登录凭据已失效' })
      return validToken.value
    }

    /** 仅尝试现有凭据和刷新，不主动发起微信登录。 */
    async function tryGetValidToken() {
      updateNowTime()
      if (
        !validToken.value &&
        isDoubleTokenMode &&
        Number(uni.getStorageSync('refreshTokenExpireTime')) > Date.now()
      ) {
        try {
          await refreshToken()
        } catch {
          return ''
        }
      }
      return validToken.value
    }

    return {
      tokenInfo,
      authLoading,
      validToken,
      hasLogin,
      login,
      wxLogin,
      logout,
      refreshToken,
      clearLocalSession,
      sessionId,
      assertSession,
      ensureToken,
      tryGetValidToken,
      updateNowTime,
      setTokenInfo,
    }
  },
  { persist: { paths: ['tokenInfo'] } },
)
