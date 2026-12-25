import {
  $,
  esc,
  ico,
  btn,
  pill,
  tile,
  num,
  clock,
  stamp,
  row,
  tools,
  between,
  panel,
  grid,
  table,
  select,
  tabs,
  bar,
  hint,
  stack,
  metrics,
  plot,
  draw,
  feature,
  api,
  download,
  toast,
  icons,
  close,
  modal,
  page,
  go,
  screen,
  guard,
  init,
} from './ui.js'
const teal = '#008c81',
  blue = '#4272f1',
  orange = '#ee9129',
  purple = '#845aea'
const nav = [
  ['home', '湖仓概览', 'layout-dashboard', '工作空间'],
  ['ingest', '实时写入', 'radio'],
  ['rows', '数据浏览', 'table-2'],
  ['snapshots', '快照管理', 'history', '实验工具'],
  ['bench', '性能对比', 'chart-no-axes-combined'],
  ['compact', '文件合并', 'layers-3'],
  ['schema', '表结构', 'database'],
  ['spark', 'Spark 对比', 'flame'],
]
const actions = {
  append: '追加数据',
  update: '更新金额',
  delete: '删除记录',
  compact: '合并文件',
  restore: '恢复快照',
}
const help = [
  '本地 JSONL 实验，每次提交同时执行全量重写 (COW) 与增量叠加 (MOR)。首次访问会写入 12 批种子数据。',
  '依次比较两条路径的写入、合并读取时间和写入字节数。受缓存及执行顺序影响，不能用来推断生产湖仓性能。',
  'SHA-256 校验通过才会提交快照。恢复会创建新版本，保留原有历史。模拟流需要保持页面打开。',
]
let list = [],
  latest,
  metric = 'write',
  version,
  q = '',
  timer,
  busy
const names = { write: '写入耗时', read: '读取耗时', bytes: '写入体积' }
const kbs = (n) => +(n / 1024).toFixed(1)
const series = (key) => list.map((v) => (metric === 'bytes' ? kbs(v[key].bytes) : v[key][metric]))
const options = () =>
  select(
    'version',
    list
      .slice()
      .reverse()
      .map((x) => [x.id, '快照 v' + x.id]),
    version,
  )
const snapshots = (arr) =>
  table(
    ['快照版本', '变更操作', '变更行数', '当前记录', '增量文件', '提交时间', '操作'],
    arr
      .slice()
      .reverse()
      .map((v) => [
        row(tile('layers', teal), 'v' + v.id),
        actions[v.action] + (v.version ? ' v' + v.version : ''),
        num(v.delta),
        num(v.count),
        v.mor.length - 1,
        stamp(v.time),
        tools(
          btn('view:' + v.id, '浏览', '', 'link'),
          btn('meta:' + v.id, '详情', '', 'link'),
          btn('restore:' + v.id, '恢复', '', 'link'),
        ),
      ]),
  )
const chart = () =>
  panel(
    '策略对比',
    plot,
    tabs(
      'metric',
      [
        ['write', '写入'],
        ['read', '读取'],
        ['bytes', '体积'],
      ],
      metric,
    ),
  )
const run = btn('go:ingest', '写入实验', 'plus', 'primary')
const exp = btn('export', '导出报告', 'download')
async function render() {
  list = await api('list')
  latest = list.at(-1)
  version ||= latest.id
  const m = latest.m,
    c = latest.c,
    inc = latest.mor.length - 1
  const sub = 'orders · 快照 v' + latest.id + ' · ' + stamp(latest.time)
  const stats = metrics([
    ['database', '有效记录', num(latest.count), '行', '订单明细表', teal, list.map((x) => x.count)],
    ['layers', '快照版本', 'v' + latest.id, '', '保留全部历史', blue, list.map((x) => x.id)],
    ['files', '增量文件', inc, '个', 'MOR 待读取', purple, list.map((x) => x.mor.length - 1)],
    ['shield-check', '一致性校验', m.hash === c.hash ? '通过' : '异常', '', '全表内容摘要', orange],
  ])
  switch (page()) {
    case 0:
      screen(
        sub,
        exp + run,
        stats +
          grid(
            'split',
            chart(),
            feature(
              'layers-3',
              '快照管理',
              'v' + latest.id + ' · ' + actions[latest.action],
              '<p>订单表 · 双策略提交</p>' +
                hint(
                  '本次 COW 写入 ' +
                    kbs(c.bytes) +
                    ' KB，MOR 写入 ' +
                    kbs(m.bytes) +
                    ' KB。当前读取需合并 ' +
                    inc +
                    ' 个增量文件。',
                ),
              btn('go:snapshots', '时间旅行', 'history', 'primary') +
                btn('go:compact', '文件合并', '', 'link'),
            ),
          ) +
          panel(
            '最近提交',
            snapshots(list.slice(-6)),
            btn('go:snapshots', '全部快照', 'arrow-right', 'link'),
          ),
      )
      break
    case 1:
      screen(
        '每次提交将同时更新两条存储路径',
        timer ? btn('stop', '停止写入', 'square', 'primary') : '',
        grid(
          '',
          panel(
            '变更配置',
            stack(
              '<label>写入方式' +
                select('action', Object.entries(actions).slice(0, 3), 'append') +
                '</label>',
              '<label>单批行数<input id="size" min="1" max="50000" type="number" value="1000"></label>',
              hint(
                '更新会给前 N 行金额加 5，删除会写入对应主键的墓碑记录。模拟流每两秒提交一次，最多 30 次。',
              ),
              tools(btn('submit', '提交一批', 'play', 'primary'), btn('stream', '模拟流写入', 'radio')),
            ),
          ),
          panel('实验进度', stack('<div id="progress">' + sub + '</div>', ...help.map(hint))),
        ),
      )
      break
    case 2: {
      const rows = await api('rows', { version, q })
      screen(
        '按指定版本合并读取 · 最多展示 200 条',
        options() + btn('rows', '导出当前行', 'download'),
        panel(
          'orders · v' + version,
          table(
            ['订单 ID', '地区', '金额', '最后变更版本'],
            rows.map((r) => [r.id, r.region, r.amount, 'v' + r.version]),
          ),
          tools(
            '<input id="query" placeholder="订单 ID 或地区" value="' + esc(q) + '">',
            btn('search', '查询', 'search'),
          ),
        ),
      )
      $('#version').onchange = guard((e) => {
        version = +e.target.value
        q = ''
        return render()
      })
      break
    }
    case 3:
      screen(sub, run, panel('提交时间线', snapshots(list)))
      break
    case 4:
      screen(
        '同一批变更 · 本地 JSONL · 先执行 COW，再执行 MOR',
        exp,
        chart() +
          '<div class="block">' +
          panel(
            '实测数据',
            table(
              [
                '快照',
                '操作',
                'COW 写入 ms',
                'MOR 写入 ms',
                'COW 读取 ms',
                'MOR 读取 ms',
                'COW / MOR 写入 KB',
              ],
              list
                .slice()
                .reverse()
                .map((v) => [
                  'v' + v.id,
                  actions[v.action],
                  v.c.write,
                  v.m.write,
                  v.c.read,
                  v.m.read,
                  kbs(v.c.bytes) + ' / ' + kbs(v.m.bytes),
                ]),
            ),
          ) +
          '</div>',
      )
      break
    case 5:
      screen(
        sub,
        btn('compact', '创建合并快照', 'layers', 'primary'),
        grid(
          '',
          panel(
            '当前文件布局',
            stack(
              hint(
                '读取时按顺序应用右侧清单中的变更。合并会将当前有效记录写入一个新基线文件，旧文件仍可用于时间旅行。',
              ),
              '<h3>当前读放大</h3><div class="number">' + latest.mor.length + ' 个文件 → 1 个文件</div>',
            ),
          ),
          panel(
            'MOR 清单',
            table(
              ['文件名', '角色'],
              latest.mor.map((f, i) => [f + '.jsonl', i ? '增量' : '基线']),
            ),
          ),
        ),
      )
      break
    case 6:
      screen(
        '本地表 · orders',
        '',
        panel(
          '字段定义',
          table(
            ['字段', '类型', '约束 / 说明'],
            [
              ['id', 'integer', '唯一主键，自增'],
              ['region', 'string', '订单地区'],
              ['amount', 'integer', '订单金额'],
              ['version', 'integer', '最后写入版本'],
              ['deleted', 'boolean', '仅删除记录使用'],
            ],
          ),
        ) + stack(...help.map(hint)),
      )
      break
    case 7:
      screen(
        '导入在 Spark 集群实测的两组结果，独立于本地 JSONL 计时',
        '',
        panel(
          'Paimon 与 Iceberg',
          stack(
            hint('先按 README 配置两个 catalog，在 Spark 环境运行脚本。文件仅在浏览器读取。'),
            '<pre>spark-submit spark_compare.py --batch-size 100000 --batches 5</pre>',
            '<label>载入 comparison.json<input id="file" type="file" accept=".json"></label>',
            '<div id="compare"></div>',
          ),
        ),
      )
      $('#file').onchange = guard(async (e) => {
        const file = e.target.files[0]
        if (!file || file.size > 1000000) throw Error('需要小于 1 MB 的报告')
        const d = JSON.parse(await file.text())
        const rows = ['paimon', 'iceberg'].flatMap((fmt) =>
          d[fmt].results.map((r, i) => [
            fmt,
            i + 1,
            esc(r.rows),
            esc(r.total),
            esc(r.write_ms),
            esc(r.read_ms),
          ]),
        )
        $('#compare').innerHTML =
          '<h3>Spark ' +
          esc(d.spark) +
          ' · ' +
          esc(d.run) +
          '</h3>' +
          table(['格式', '批次', '累计行数', '金额校验和', '写入 ms', '聚合 ms'], rows)
      })
      break
  }
  if ($('#plot'))
    draw(
      list.map((v) => 'v' + v.id),
      [
        ['COW · ' + names[metric], series('c'), teal],
        ['MOR · ' + names[metric], series('m'), blue],
      ],
      metric === 'bytes' ? ' KB' : ' ms',
      undefined,
      'bar',
    )
}
function stop() {
  clearInterval(timer)
  timer = null
}
window.addEventListener('hashchange', stop)
async function action(cmd, arg) {
  if (cmd === 'metric') metric = arg
  if (cmd === 'export') return download('benchmark.json', list)
  if (cmd === 'rows') return download('orders-v' + version + '.json', await api('rows', { version, q }))
  if (cmd === 'view') {
    version = +arg
    q = ''
    return go('rows')
  }
  if (cmd === 'search') q = $('#query').value
  if (cmd === 'meta')
    return modal('快照清单', '<pre>' + esc(JSON.stringify(list[arg - 1], null, 2)) + '</pre>')
  if (cmd === 'restore' || cmd === 'compact') {
    if (!confirm(cmd === 'restore' ? '用 v' + arg + ' 的数据生成新快照？' : '合并增量并创建新快照？')) return
    version = (await api(cmd, { version: arg ? +arg : undefined })).id
    toast('已创建 v' + version)
  }
  if (cmd === 'stop') stop()
  if (cmd === 'submit' || cmd === 'stream') {
    if (timer) return toast('请先停止当前写入')
    const op = $('#action').value,
      size = Number($('#size').value)
    if (op === 'delete' && !confirm('确认按批删除模拟订单？可从历史快照恢复。')) return
    let count = 0
    const submit = async () => {
      if (busy) return
      busy = true
      try {
        const v = await api(op, { size })
        version = v.id
        count++
        if ($('#progress'))
          $('#progress').innerHTML = hint(
            '已提交 ' + count + ' 批 · v' + v.id + ' · 共 ' + num(v.count) + ' 行',
          )
        if (count >= 30) {
          stop()
          await render()
        }
      } catch (e) {
        stop()
        throw e
      } finally {
        busy = false
      }
    }
    await submit()
    if (cmd === 'stream' && page() === 1) {
      timer = setInterval(guard(submit), 2000)
      $('#progress').insertAdjacentHTML('beforebegin', btn('stop', '停止写入', 'square', 'primary'))
      icons()
    }
    return
  }
  await render()
}
init({
  name: 'LakeHouseLab',
  repo: 'LakeHouseLab',
  nav,
  color: teal,
  help,
  action,
  render,
  status: () => pill('本地湖仓 · JSONL', teal),
})
