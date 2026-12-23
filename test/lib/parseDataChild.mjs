import './netGuard.mjs'
/**
 * 子行程: 以環境變數TZ指定之時區執行parseData
 *
 * 自stdin讀入氣象署端之原始數據列(JSON陣列), 於stdout輸出JSON: offsetMin為2025-07-15之本機時區偏移分鐘(供確認TZ確實生效), rs為parseData之結果
 */
import fs from 'fs'
import parseData from '../../src/parseData.mjs'


let rows = JSON.parse(fs.readFileSync(0, 'utf8'))

let offsetMin = new Date(2025, 6, 15, 12).getTimezoneOffset()

process.stdout.write(JSON.stringify({ offsetMin, rs: parseData({ data: rows }) }))
