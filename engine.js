import { mkdirSync, writeFileSync, readFileSync, renameSync, existsSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
export const port = 4311

// Each immutable manifest references a complete base and zero or more delta files.
export function lake(dir) {
  mkdirSync(dir, { recursive: true })
  const path = dir + '/catalog.json'
  const catalog = () => (existsSync(path) ? JSON.parse(readFileSync(path)) : [])
  const file = (name) => dir + '/' + name + '.jsonl'
  const scan = (files) => {
    const map = new Map()
    for (const f of files)
      for (const line of readFileSync(file(f), 'utf8').split('\n')) {
        if (!line) continue
        const r = JSON.parse(line)
        if (r.deleted) map.delete(r.id)
        else map.set(r.id, r)
      }
    return [...map.values()].sort((a, b) => a.id - b.id)
  }
  function commit(action, size = 1000, version) {
    const list = catalog(),
      last = list.at(-1),
      id = list.length + 1
    const target = action === 'restore' ? list.find((x) => x.id === version) : last
    if (!target && action !== 'append') throw Error('快照不存在')
    const prev = target?.mor || [],
      rows = scan(prev),
      max = last?.max || 0
    if (!Number.isInteger(size) || size < 1 || size > 50000) throw Error('单批 1 ~ 50000 行')
    if (action === 'append' && rows.length + size > 300000) throw Error('本地实验上限 30 万行')
    if (['delete', 'update'].includes(action) && !rows.length) throw Error('表中无可变更的记录')
    let changes = []
    if (action === 'append')
      changes = Array.from({ length: size }, (_, i) => ({
        id: max + i + 1,
        region: ['上海', '北京', '成都', '深圳'][i % 4],
        amount: 100 + ((i * 701 + id * 13) % 9700),
        version: id,
      }))
    if (action === 'update' || action === 'delete')
      changes = rows
        .slice(0, size)
        .map((r) =>
          action === 'delete' ? { id: r.id, deleted: true } : { ...r, amount: r.amount + 5, version: id },
        )
    const save = (key, items) => {
      writeFileSync(file(key), items.map((r) => JSON.stringify(r)).join('\n'))
      return statSync(file(key)).size
    }
    const measure = (kind) => {
      const t = performance.now(),
        full = kind === 'cow' || ['compact', 'restore'].includes(action) || !last
      const key = kind + id
      let output = changes
      if (full) {
        const m = new Map(scan(kind === 'cow' ? target?.cow || [] : prev).map((r) => [r.id, r]))
        for (const r of changes)
          if (r.deleted) m.delete(r.id)
          else m.set(r.id, r)
        output = [...m.values()]
      }
      const bytes = save(key, output),
        files = full ? [key] : [...prev, key]
      const t2 = performance.now(),
        out = scan(files),
        t3 = performance.now()
      return {
        files,
        bytes,
        write: +(t2 - t).toFixed(3),
        read: +(t3 - t2).toFixed(3),
        count: out.length,
        hash: createHash('sha256').update(JSON.stringify(out)).digest('hex'),
      }
    }
    const c = measure('cow'),
      m = measure('mor')
    if (c.hash !== m.hash) throw Error('结果不一致，提交已中止')
    const record = {
      id,
      action,
      version,
      cow: c.files,
      mor: m.files,
      c,
      m,
      count: m.count,
      delta: changes.length,
      max: action === 'append' ? max + size : max,
      time: Date.now(),
    }
    list.push(record)
    writeFileSync(path + '.tmp', JSON.stringify(list))
    renameSync(path + '.tmp', path)
    return record
  }
  return (route, b = {}) => {
    if (route === 'list') return catalog()
    if (route === 'rows') {
      const snapshot = catalog().find((s) => s.id === b.version)
      if (!snapshot) throw Error('快照不存在')
      return scan(snapshot.mor)
        .filter((r) => !b.q || String(r.id).includes(b.q) || r.region.includes(b.q))
        .slice(0, 200)
    }
    if (['append', 'delete', 'update', 'restore', 'compact'].includes(route))
      return commit(route, b.size, b.version)
    throw Error('不支持的操作')
  }
}
let local
export function api(route, b) {
  if (!local) {
    local = lake('.data')
    if (!local('list').length)
      for (const action of [
        'append',
        'append',
        'update',
        'delete',
        'append',
        'update',
        'compact',
        'append',
        'update',
        'delete',
        'append',
        'update',
      ])
        local(action, { size: action === 'append' ? 2000 : 300 })
  }
  return local(route, b)
}
