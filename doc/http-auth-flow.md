# 客户端认证与请求恢复

业务接口从 `src/api` 调用 `src/http/http.ts`。身份凭据由 `src/store/token.ts` 管理，用户资料和客户端角色由 `src/store/user.ts` 管理。

## 请求如何恢复

1. 普通请求记录当前会话编号并调用 `ensureToken()`。现有令牌有效时直接使用，已有恢复任务时等待同一个 Promise。
2. 双令牌模式优先调用 `/auth/refreshToken`。临时网络错误直接返回调用方并保留原会话。缺少刷新凭据、已过期或服务端明确拒绝时清空不可用的资料和凭据。
3. 微信小程序通过 `uni.login` 获取凭证再调用 `/auth/wxLogin`。其他平台在没有可用凭据时返回认证错误，H5 使用路由配置中的登录页。配套 Java 客户端服务只提供微信登录。
4. 请求遇到 HTTP 401 或 `isTokenExpiredCode` 识别的业务码时，使用被拒绝的令牌再次调用 `ensureToken`。并发请求如果已经取得新令牌，迟到的错误复用新令牌。每个请求最多重放一次。
5. 重放仍鉴权失败时清理对应会话。退出或切换账号会改变会话编号，旧请求的响应、重试和刷新结果不能进入新会话。

认证状态按实际到期时间判断。应用恢复、页面显示、路由检查以及请求前都会更新当前时间。存储中只持久化 tokenInfo、userInfo 和到期时间，不保存正在执行的任务。

## 请求选项

| 场景                         | ignoreAuth | skipAccessToken | hideErrorToast |
| ---------------------------- | ---------- | --------------- | -------------- |
| 普通业务请求                 | false      | false           | false          |
| 微信登录                     | true       | true            | false          |
| 刷新、开发环境健康检查       | true       | true            | true           |
| 登录时首次获取资料、主动退出 | true       | false           | true           |

`ignoreAuth` 会跳过请求前认证和响应后的自动恢复。登录过程中的资料请求必须直接返回错误，否则它可能等待自身所在的登录任务。`skipAccessToken` 控制请求头，独立于自动恢复。`hideErrorToast` 仅关闭通用提示，调用方仍需处理拒绝结果。

## 资料与退出

- 用 `tokenStore.hasLogin` 判断登录状态，用 `userStore.userInfoLoaded` 判断资料是否就绪。首次资料获取遭遇网络故障时可单独调用 `fetchUserInfo()`。服务端明确拒绝新凭据时丢弃会话。
- `/user/getUserInfo` 的 userId 按十进制字符串保存。uniqueId 用于展示，保留前导零。avatar 映射为 avatarUrl，缺失时回退到默认头像。无需 username 即可登录。
- 自定义 TabBar 只读取有效客户端会话的 role 或 roles。后端未提供角色时，仅显示公开入口。管理端身份不参与客户端授权。
- `await tokenStore.logout()` 无论远端是否成功都清理本地信息，返回 false 时只能确认本机退出。清理本地状态使用 `clearLocalSession()`，避免对已失效的会话重复发起注销。
- 请求失败时按 HttpError 的 type 区分 auth、business、http 和 network。日志不要输出令牌、微信登录凭证、完整用户对象或原始请求。

## 验证

运行 `pnpm test:run`。认证回归用例位于 `src/http/auth.test.ts`，使用模拟的 uni 平台 I/O 验证请求和状态变化。真实微信登录需要有权限的 AppID、可用的后端服务和测试账号。
