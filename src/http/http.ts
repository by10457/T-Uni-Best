import type { CustomRequestOptions, HttpError, IResponse } from '@/http/types'
import { useTokenStore } from '@/store/token'
import { toLoginPage } from '@/utils/toLoginPage'
import {
  createHttpError,
  getResponseMessage,
  HttpErrorType,
  isSuccessCode,
  isTokenExpiredCode,
  ShowMessage,
} from './tools/enum'

/** 业务请求最多重放一次。公开接口和登录内部请求直接返回错误，不等待自己的恢复任务。 */
export async function http<T>(options: CustomRequestOptions): Promise<T> {
  if (options.ignoreAuth) return send<T>(options)
  const store = useTokenStore()
  const id = store.sessionId()
  try {
    let token = await store.ensureToken()
    for (let attempt = 0; ; attempt++) {
      store.assertSession(id)
      try {
        const result = await send<T>(options)
        store.assertSession(id)
        return result
      } catch (error) {
        store.assertSession(id)
        if ((error as HttpError)?.type !== HttpErrorType.Auth) throw error
        if (attempt >= 1) {
          if (store.validToken === token) store.clearLocalSession()
          throw error
        }
        token = await store.ensureToken(token)
      }
    }
  } catch (error) {
    // #ifdef H5
    if ((error as HttpError)?.type === HttpErrorType.Auth && !store.hasLogin && !store.authLoading)
      toLoginPage()
    // #endif
    throw error
  }
}

/** 一次平台请求只做响应分类，避免异步回调抛错后外层 Promise 无法结束。 */
function send<T>(options: CustomRequestOptions) {
  return new Promise<T>((resolve, reject) => {
    uni.request({
      ...options,
      dataType: 'json',
      // #ifndef MP-WEIXIN
      responseType: 'json',
      // #endif
      // 响应成功
      success: (res) => {
        const responseData = res.data as Partial<IResponse<T>>
        const code = responseData?.code

        // 检查是否是Token失效错误（包括HTTP状态码401或业务码）
        const isTokenExpired =
          res.statusCode === 401 || (code !== undefined && isTokenExpiredCode(code))

        if (isTokenExpired) {
          return reject(
            createHttpError({
              type: HttpErrorType.Auth,
              code,
              statusCode: res.statusCode,
              message: getResponseMessage(responseData, '登录认证失败'),
              data: responseData?.data,
            }),
          )
        }
        // 处理其他成功状态（HTTP状态码200-299）
        if (res.statusCode >= 200 && res.statusCode < 300) {
          // 处理业务逻辑错误
          if (code === undefined || !isSuccessCode(code)) {
            const httpError = createHttpError({
              type: HttpErrorType.Business,
              code,
              statusCode: res.statusCode,
              message: getResponseMessage(responseData),
              data: responseData?.data,
              raw: responseData,
            })

            if (!options.hideErrorToast) {
              uni.showToast({
                icon: 'none',
                title: httpError.message,
              })
            }
            return reject(httpError)
          }
          return resolve(responseData.data as T)
        }

        const httpError = createHttpError({
          type: HttpErrorType.Http,
          code,
          statusCode: res.statusCode,
          message: getResponseMessage(responseData, ShowMessage(res.statusCode)),
          data: responseData?.data,
          raw: res,
        })

        if (!options.hideErrorToast) {
          uni.showToast({
            icon: 'none',
            title: httpError.message,
          })
        }
        reject(httpError)
      },
      // 响应失败
      fail(err) {
        const httpError = createHttpError({
          type: HttpErrorType.Network,
          message: '网络错误，换个网络试试',
          raw: err,
        } satisfies HttpError)

        if (!options.hideErrorToast) {
          uni.showToast({
            icon: 'none',
            title: httpError.message,
          })
        }
        reject(httpError)
      },
    })
  })
}

/**
 * GET 请求
 * @param url 后台地址
 * @param query 请求query参数
 * @param header 请求头，默认为json格式
 * @returns
 */
export function httpGet<T>(
  url: string,
  query?: Record<string, any>,
  header?: Record<string, any>,
  options?: Partial<CustomRequestOptions>,
) {
  return http<T>({
    url,
    query,
    method: 'GET',
    header,
    ...options,
  })
}

/**
 * POST 请求
 * @param url 后台地址
 * @param data 请求body参数
 * @param query 请求query参数，post请求也支持query，很多微信接口都需要
 * @param header 请求头，默认为json格式
 * @returns
 */
export function httpPost<T>(
  url: string,
  data?: Record<string, any>,
  query?: Record<string, any>,
  header?: Record<string, any>,
  options?: Partial<CustomRequestOptions>,
) {
  return http<T>({
    url,
    query,
    data,
    method: 'POST',
    header,
    ...options,
  })
}

/**
 * PUT 请求
 */
export function httpPut<T>(
  url: string,
  data?: Record<string, any>,
  query?: Record<string, any>,
  header?: Record<string, any>,
  options?: Partial<CustomRequestOptions>,
) {
  return http<T>({
    url,
    data,
    query,
    method: 'PUT',
    header,
    ...options,
  })
}

/**
 * DELETE 请求（无请求体，仅 query）
 */
export function httpDelete<T>(
  url: string,
  query?: Record<string, any>,
  header?: Record<string, any>,
  options?: Partial<CustomRequestOptions>,
) {
  return http<T>({
    url,
    query,
    method: 'DELETE',
    header,
    ...options,
  })
}

// 支持与 axios 类似的API调用
http.get = httpGet
http.post = httpPost
http.put = httpPut
http.delete = httpDelete

// 支持与 alovaJS 类似的API调用
http.Get = httpGet
http.Post = httpPost
http.Put = httpPut
http.Delete = httpDelete
