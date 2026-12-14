import type {
  IAuthLoginRes,
  ICaptcha,
  IDoubleTokenRes,
  IUpdateInfo,
  IUpdatePassword,
  IUserInfoRes,
} from './types/login'
import { http } from '@/http/http'

/**
 * 登录表单
 */
export interface ILoginForm {
  username: string
  password: string
}

/**
 * 获取验证码
 * @returns ICaptcha 验证码
 */
export function getCode() {
  return http.get<ICaptcha>('/user/getCode')
}

/**
 * 用户登录
 * @param loginForm 登录表单
 */
export function login(loginForm: ILoginForm) {
  return http.post<IAuthLoginRes>('/auth/login', loginForm, undefined, undefined, {
    ignoreAuth: true,
    skipAccessToken: true,
  })
}

/**
 * 刷新token
 * @param refreshToken 刷新token
 */
export function refreshToken(refreshToken: string) {
  return http.post<IDoubleTokenRes>('/auth/refreshToken', { refreshToken }, undefined, undefined, {
    hideErrorToast: true,
    ignoreAuth: true,
    skipAccessToken: true,
  })
}

/**
 * 获取用户信息
 */
export async function getUserInfo(duringLogin = false): Promise<IUserInfoRes> {
  // 登录内的资料请求仍携带新令牌，但不能触发递归刷新。
  const data = await http.get<IUserInfoRes & { avatar?: string | null }>(
    '/user/getUserInfo',
    undefined,
    undefined,
    {
      ignoreAuth: duringLogin,
      hideErrorToast: duringLogin,
    },
  )
  // 兼容旧接口的小整数，拒绝已丢失精度或缺失的 ID。
  if (!(typeof data?.userId === 'string' && data.userId) && !Number.isSafeInteger(data?.userId)) {
    throw new Error('用户编号格式错误')
  }
  const { avatar, ...user } = data
  return { ...user, userId: String(user.userId), avatarUrl: avatar || user.avatarUrl }
}

/**
 * 退出登录
 */
export function logout() {
  return http.post<void>('/auth/logout', undefined, undefined, undefined, {
    ignoreAuth: true,
    hideErrorToast: true,
  })
}

/**
 * 修改用户信息
 */
export function updateInfo(data: IUpdateInfo) {
  return http.post('/user/updateInfo', data)
}

/**
 * 修改用户密码
 */
export function updateUserPassword(data: IUpdatePassword) {
  return http.post('/user/updatePassword', data)
}

/**
 * 获取微信登录凭证
 * @returns Promise 包含微信登录凭证(code)
 */
export function getWxCode() {
  return new Promise<UniApp.LoginRes>((resolve, reject) => {
    uni.login({
      provider: 'weixin',
      success: (res) => resolve(res),
      fail: () => reject(new Error('无法获取微信登录凭证')),
    })
  })
}

/**
 * 微信登录
 * @param data 微信登录参数，包含code
 * @returns Promise 包含登录结果
 */
export function wxLogin(data: { code: string }) {
  return http.post<IAuthLoginRes>('/auth/wxLogin', data, undefined, undefined, {
    ignoreAuth: true,
    skipAccessToken: true,
  })
}
