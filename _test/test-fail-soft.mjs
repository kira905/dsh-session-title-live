// 失败软着陆夹具（0.3.2）：宿主 API 缺了以后，插件必须「不抛 + 一行 warn + 零副作用」。
//
// 为什么要有这个夹具：
//   删掉 peerDependencies 之后 pnpm 不再拦宿主版本；一旦某个服务方法被改名/移除，
//   插件会在加载期直接抛，**连带整个 profile 起不来** —— 比"版本不匹配"严重得多。
//   本夹具逐个抽掉宿主 API，断言三件事：
//     ① 不抛异常  ② 打出了那条 warn（含包名与 API 名）  ③ 后续副作用一次都没执行
//
// 跑法：node _test/test-fail-soft.mjs
let pass = 0
let fail = 0
function ok(cond, label, detail = '') {
  if (cond) {
    pass += 1
    console.log(`[OK]   ${label}${detail ? ` :: ${detail}` : ''}`)
  } else {
    fail += 1
    console.log(`[FAIL] ${label}${detail ? ` :: ${detail}` : ''}`)
  }
}
function section(title) {
  console.log(`\n=== ${title} ===`)
}

const PKG = '@kira905/dsh-session-title-live'
const EXPECT_WARN = (api) => `[${PKG}] 宿主缺 ${api}（版本可能不匹配），本插件已跳过，不影响其它插件`

function captureWarn() {
  const lines = []
  const orig = console.warn
  console.warn = (...args) => lines.push(args.map((a) => String(a)).join(' '))
  return { lines, restore: () => { console.warn = orig } }
}

const plugin = await import(new URL('../lib/index.js', import.meta.url).href)

/**
 * 造一个"计数型假 ctx"：
 *   · 每个 API 是否提供由参数决定（不提供 = 宿主把它拿掉了）
 *   · 所有调用都记账，供"零副作用"断言
 */
function makeCtx(provided) {
  const calls = { on: 0, register: 0, get: 0, stream: 0, sessionsGet: 0, dispose: 0 }
  const ctx = {}
  if (provided.includes('on')) ctx.on = () => { calls.on += 1; return () => {} }
  if (provided.includes('sessionTitle.register') || provided.includes('sessionTitle.get')) {
    ctx.sessionTitle = {}
    if (provided.includes('sessionTitle.register')) {
      ctx.sessionTitle.register = () => { calls.register += 1; return () => {} }
    }
    if (provided.includes('sessionTitle.get')) {
      ctx.sessionTitle.get = () => { calls.get += 1; return undefined }
    }
  }
  if (provided.includes('llm.stream')) {
    ctx.llm = { stream: () => { calls.stream += 1; throw new Error('夹具：正常路径不该真调 llm') } }
  } else if (provided.includes('llm')) {
    ctx.llm = {}
  }
  if (provided.includes('sessions.get')) {
    ctx.sessions = { get: () => { calls.sessionsGet += 1; return undefined } }
  } else if (provided.includes('sessions')) {
    ctx.sessions = {}
  }
  return { ctx, calls }
}

async function runCase(label, provided) {
  const warn = captureWarn()
  const { ctx, calls } = makeCtx(provided)
  let threw = null
  let dispose = null
  try {
    dispose = plugin.apply(ctx)
  } catch (error) {
    threw = error
  }
  warn.restore()
  return { label, threw, dispose, calls, warnLines: warn.lines }
}

/** 断言失败路径的三件事。 */
function assertFailSoft(tag, result, missingApi) {
  ok(result.threw === null, `${tag}：apply 不抛异常`, result.threw === null ? 'threw=null' : `threw=${String(result.threw?.message ?? result.threw)}`)
  ok(
    result.warnLines.some((line) => line === EXPECT_WARN(missingApi)),
    `${tag}：打出预期 warn（包名 + ${missingApi}）`,
    result.warnLines.join(' | ') || '(没有 warn)',
  )
  ok(result.calls.register === 0, `${tag}：零 provider 注册（副作用）`, `register=${result.calls.register}`)
  ok(result.calls.on === 0, `${tag}：零事件钩子（副作用）`, `on=${result.calls.on}`)
  ok(result.calls.stream === 0, `${tag}：零 LLM 调用`, `stream=${result.calls.stream}`)
}

// ───────────────────────────────────────────────────────────────────────────
section('① 宿主连 ctx.on 都没有（最早期的一层）')
{
  const r = await runCase('①', [])
  assertFailSoft('缺 on', r, 'on')
}

section('② 宿主没有 sessionTitle.register')
{
  const r = await runCase('②', ['on'])
  assertFailSoft('缺 sessionTitle.register', r, 'sessionTitle.register')
}

section('③ 宿主没有 sessionTitle.get（register 还在）')
{
  const r = await runCase('③', ['on', 'sessionTitle.register'])
  assertFailSoft('缺 sessionTitle.get', r, 'sessionTitle.get')
}

section('④ 宿主没有 llm.stream')
{
  const r = await runCase('④', ['on', 'sessionTitle.register', 'sessionTitle.get', 'llm'])
  assertFailSoft('缺 llm.stream', r, 'llm.stream')
}

section('⑤ 宿主没有 sessions.get')
{
  const r = await runCase('⑤', ['on', 'sessionTitle.register', 'sessionTitle.get', 'llm.stream'])
  assertFailSoft('缺 sessions.get', r, 'sessions.get')
}

// ───────────────────────────────────────────────────────────────────────────
section('⑥ 不误伤：宿主 API 都在时照旧 register（一次）+ 挂钩子')
{
  const r = await runCase('⑥', ['on', 'sessionTitle.register', 'sessionTitle.get', 'llm.stream', 'sessions.get'])
  ok(r.threw === null, '正常路径不抛', r.threw === null ? 'threw=null' : String(r.threw?.message ?? r.threw))
  ok(r.warnLines.length === 0, '正常路径不 warn', r.warnLines.join(' | ') || '(没有 warn)')
  ok(r.calls.register === 1, 'title provider 注册一次（行为不变）', `register=${r.calls.register}`)
  ok(r.calls.on >= 1, '事件钩子挂上了', `on=${r.calls.on}`)
  ok(typeof r.dispose === 'function' || r.dispose === undefined, '返回清理器或 undefined', `typeof dispose=${typeof r.dispose}`)
}

// ───────────────────────────────────────────────────────────────────────────
console.log(`\n=== 结果：通过 ${pass} / 失败 ${fail} ===`)
if (fail > 0) {
  console.log('FAIL-SOFT FIXTURE FAILED')
  process.exitCode = 1
} else {
  console.log('FAIL-SOFT FIXTURE PASSED')
}
