// Only assets from the demo build may be fetched. A snapshot ID, table name
// or user input is never used to construct a URL.
const projects = new Set(['bookshop', 'fulfilment', 'customers'])
const reads = new Set(['overview', 'version', 'review', 'modeling', 't2o-tree', 'preview'])
const cache = new Map()

function read(name) {
  if (!cache.has(name)) {
    const url = new URL(`./data/${name}.json`, import.meta.url)
    const load = fetch(url, {credentials:'omit', redirect:'error'}).then(response => {
      if (!response.ok) throw new Error('演示数据加载失败，请刷新后重试。')
      return response.json()
    }).catch(error => {
      cache.delete(name)
      throw error
    })
    cache.set(name, load)
  }
  return cache.get(name)
}

export async function request(action, data = {}, file = null) {
  if (file != null || data.text) throw new Error('演示版仅可浏览内置数据。')
  if (action === 'sessions' || action === 'history') return []
  if (action === 'index') return structuredClone(await read('index'))
  if (!reads.has(action)) throw new Error('此操作需要本地工作台，在线演示仅供浏览。')

  const index = await read('index')
  const demo = index.demos.find(item => item.snapshot_id === data.snapshot_id)
  if (!demo || !projects.has(demo.key)) throw new Error('请选择演示项目。')
  const record = await read(demo.key)
  const version = record.overview.latest
  if (record.overview.snapshot.id !== data.snapshot_id ||
      (data.version_id != null && data.version_id !== version.id)) {
    throw new Error('演示版仅提供当前项目的最新本体，请刷新后重试。')
  }
  if (action === 'preview') {
    const {table, offset = 0, limit = 20} = data
    if (!Object.hasOwn(record.tables, table)) throw new Error('未找到这张表的样例。')
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1)
      throw new Error('样例范围无效。')
    return structuredClone(record.tables[table].slice(offset, offset + limit))
  }
  // The workbench annotates its local copy (e.g. overview.draft).
  return structuredClone(action === 'version' ? version : record[action])
}
