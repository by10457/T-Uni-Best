import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

/** WSL 仅同步当前仓库的开发产物，标记文件放在小程序目录外。 */
export function syncWeixin(root, source, project = process.cwd()) {
  if (!path.isAbsolute(root)) throw new Error('请使用绝对路径配置 MP_WINDOWS_ROOT')
  const owner = fs.realpathSync(project)
  const key = createHash('sha256').update(owner).digest('hex').slice(0, 10)
  const folder = path.join(root, `${path.basename(owner)}-${key}`)
  const target = path.join(folder, 'dev-mp-weixin')
  const marker = path.join(folder, 'source.txt')
  fs.mkdirSync(folder, { recursive: true })
  if (fs.lstatSync(folder).isSymbolicLink()) throw new Error('同步目录不能是符号链接')
  if (!fs.existsSync(marker)) {
    if (fs.readdirSync(folder).length) throw new Error(`拒绝接管已有目录 ${folder}`)
    fs.writeFileSync(marker, owner, { flag: 'wx' })
  }
  if (fs.readFileSync(marker, 'utf8') !== owner) throw new Error('同步目录已由其他项目使用')
  fs.mkdirSync(target, { recursive: true })
  if (
    fs.lstatSync(target).isSymbolicLink() ||
    fs.realpathSync(target).startsWith(fs.realpathSync(source) + path.sep)
  )
    throw new Error('同步目录不能指向构建源')
  if (!fs.existsSync(path.join(source, 'app.json'))) throw new Error('微信构建尚不完整，取消同步')
  // 仅镜像带本仓库标记的专用目录，排除开发者工具生成的本地偏好。
  execFileSync(
    'rsync',
    [
      '-rc',
      '--delete-delay',
      '--exclude=/project.private.config.json',
      '--exclude=/.git/',
      '--',
      source + path.sep,
      target + path.sep,
    ],
    { stdio: 'inherit' },
  )
  return target
}

/** 仅在显式选择 Windows 同步且完成本轮写盘时执行。 */
export default function syncWeixinPlugin(root) {
  return {
    name: 'sync-weixin-windows',
    enforce: 'post',
    writeBundle: {
      order: 'post',
      sequential: true,
      handler({ dir }) {
        if (!dir || path.basename(dir) !== 'mp-weixin') return
        const target = syncWeixin(root, dir)
        console.log(
          '微信开发目录已同步',
          execFileSync('wslpath', ['-w', target], { encoding: 'utf8' }).trim(),
        )
      },
    },
  }
}
