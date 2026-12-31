import './lib/netGuard.mjs'
import { spawnSync } from 'child_process'
import { fileURLToPath } from 'url'
import fs from 'fs'
import _ from 'lodash-es'
import assert from 'assert'
import parseData from '../src/parseData.mjs'
import fakeWebServer from './lib/fakeWebServer.mjs'
import { restoreAll, cleanRoot, initFolders as initFoldersAt, run, resOf, getRow, useCwa as useCwaAt } from './lib/runTools.mjs'


//規格(sgud/rule/rulebook.md第4節):
//1. 氣象署端之地震時間'YYYY-MM-DD HH:mm:ss'為臺灣時間(UTC+8): time為'YYYY-MM-DDTHH:mm:ss+08:00', timeTag、id與各網址之年月由同一字串取得, 不受執行環境之時區影響
//2. 非此格式或日期時間不存在者, time、timeTag為空字串, 年月部分為空, id為空字串; 地震編號不是正整數者id為空字串, 其他欄位照常
//3. 任一項時間無法判讀(主鍵值id為空)時, 本輪於比對階段取消(w-data-scheduler之行為), 不呼叫處理函數、不刪除既有項目
describe('parseData', function() {

    //fdRoot, 本檔測試資料夾
    let fdRoot = './test/_tmp/parseData'

    //urlHost, 氣象署端網址前段
    let urlHost = 'https://scweb.cwa.gov.tw'

    //row, 氣象署端回應之單筆原始數據, 各欄之值依序號相異, timeRec為所測之地震時間
    let row = (tag, number, timeRec) => {
        return [tag, `${number}   `, timeRec, '4.5', '22.4', `loc-${number}`, '3', `121.${number}`, `23.${number}`, 'Alert']
    }

    //pick, 取出與地震時間相關之欄位
    let pick = (v) => {
        return _.pick(v, ['time', 'timeTag', 'id', 'timeRec', 'urlPicEqReport', 'urlPicEqIntensity', 'urlPicEqPga', 'urlPicEqPgv'])
    }

    //expOf, 預期之時間相關欄位, ym與y為各網址所用之年月與年
    let expOf = (tag, number, timeRec, time, timeTag, id, y, ym) => {
        return {
            time,
            timeTag,
            id,
            timeRec,
            urlPicEqReport: `${urlHost}/webdata/OLDEQ/${ym}/${tag}.gif`,
            urlPicEqIntensity: `${urlHost}/webdata/drawTrace/plotContour/${y}/${y}${number}i.png`,
            urlPicEqPga: `${urlHost}/webdata/drawTrace/plotContour/${y}/${y}${number}a.png`,
            urlPicEqPgv: `${urlHost}/webdata/drawTrace/plotContour/${y}/${y}${number}v.png`,
        }
    }

    //casesOk, 有效時間之各案: [原始列, 預期]
    let casesOk = [
        [
            row('tag101', '101', '2025-08-19 03:55:47'),
            expOf('tag101', '101', '2025-08-19 03:55:47', '2025-08-19T03:55:47+08:00', '20250819035547', '114101', '2025', '202508'),
        ],
        [ //America/New_York之夏令空窗(2025-03-09 02:00至03:00不存在於該地), 臺灣時間存在
            row('tag102', '102', '2025-03-09 02:30:00'),
            expOf('tag102', '102', '2025-03-09 02:30:00', '2025-03-09T02:30:00+08:00', '20250309023000', '114102', '2025', '202503'),
        ],
        [ //閏日
            row('tag103', '103', '2024-02-29 23:59:59'),
            expOf('tag103', '103', '2024-02-29 23:59:59', '2024-02-29T23:59:59+08:00', '20240229235959', '113103', '2024', '202402'),
        ],
        [ //跨年前一秒
            row('tag104', '104', '2025-12-31 23:59:59'),
            expOf('tag104', '104', '2025-12-31 23:59:59', '2025-12-31T23:59:59+08:00', '20251231235959', '114104', '2025', '202512'),
        ],
        [ //跨年首秒
            row('tag105', '105', '2026-01-01 00:00:00'),
            expOf('tag105', '105', '2026-01-01 00:00:00', '2026-01-01T00:00:00+08:00', '20260101000000', '115105', '2026', '202601'),
        ],
        [ //臺灣歷史上實施夏令之期間亦固定+08:00(舊版於臺灣時區主機給+09:00)
            row('tag106', '106', '1979-08-01 12:34:56'),
            expOf('tag106', '106', '1979-08-01 12:34:56', '1979-08-01T12:34:56+08:00', '19790801123456', '68106', '1979', '197908'),
        ],
        [ //前後空白(氣象署端欄位可能補空白), timeRec照原值
            row('tag107', '107', '  2025-08-20 04:05:06  '),
            expOf('tag107', '107', '  2025-08-20 04:05:06  ', '2025-08-20T04:05:06+08:00', '20250820040506', '114107', '2025', '202508'),
        ],
        [ //以T分隔
            row('tag108', '108', '2025-08-21T07:08:09'),
            expOf('tag108', '108', '2025-08-21T07:08:09', '2025-08-21T07:08:09+08:00', '20250821070809', '114108', '2025', '202508'),
        ],
        [ //Pacific/Apia整日跳過2011-12-30, 臺灣時間存在
            row('tag109', '109', '2011-12-30 12:00:00'),
            expOf('tag109', '109', '2011-12-30 12:00:00', '2011-12-30T12:00:00+08:00', '20111230120000', '100109', '2011', '201112'),
        ],
    ]

    //kpBad, 非有效之地震時間
    let kpBad = [
        '',
        'abc',
        null,
        12345,
        ['2025-08-19 03:55:47'],
        '2025-02-30 10:00:00', //舊版溢位為2025-03-02
        '2025-02-29 10:00:00', //非閏年
        '2025-13-01 00:00:00', //舊版溢位為2026-01-01
        '2025-08-19 24:00:00',
        '2025-08-19 23:60:00',
        '2025-08-19 23:59:60',
        '2025-08-19',
        '2025/08/19 03:55:47',
        '2025-8-19 3:55:47',
        '2025-08-19  03:55:47',
        '2025-08-19 03:55:47.123',
        '2025-08-19 03:55:47Z',
        '2025-08-19 03:55:47+00:00',
    ]

    //casesBad, 非有效時間之各案: [原始列, 預期]; 另含缺地震時間欄之短列
    let casesBad = [
        ..._.map(kpBad, (timeRec, k) => {
            return [row(`tag2${k}`, '200', timeRec), expOf(`tag2${k}`, '200', timeRec, '', '', '', '', '')]
        }),
        [['tagShort', '201'], expOf('tagShort', '201', '', '', '', '', '', '')],
    ]

    let cases = [...casesOk, ...casesBad]
    let rows = _.map(cases, 0)
    let exps = _.map(cases, 1)

    it('test parseData: 有效之地震時間以臺灣時間(+08:00)取得time、timeTag、id與各網址之年月', function() {
        let rs = parseData({ data: _.map(casesOk, 0) })
        assert.strict.deepEqual(_.map(rs, pick), _.map(casesOk, 1))
    })

    it('test parseData: 非YYYY-MM-DD HH:mm:ss或日期時間不存在者, 時間相關欄位與id為空字串', function() {
        let rs = parseData({ data: _.map(casesBad, 0) })
        assert.strict.deepEqual(_.map(rs, pick), _.map(casesBad, 1))
    })

    it('test parseData: 年份0000~0099不對映為1900年代, 民國年之算式不變', function() {
        let r = parseData({ data: [row('tag300', '300', '0050-03-04 01:02:03')] })
        assert.strict.deepEqual(_.map(r, pick), [expOf('tag300', '300', '0050-03-04 01:02:03', '0050-03-04T01:02:03+08:00', '00500304010203', '-1861300', '0050', '005003')])
    })

    //規格2: 地震編號前後空白去除後須為正整數
    it('test parseData: 地震編號不是正整數者id為空字串, 編號與時間欄位照原值', function() {
        for (let number of ['', 'abc', '0', '-3', '1.5', '.5', 'Infinity', '-Infinity', 'NaN', '0x10', '0b11', '1e400', '1 2', null, undefined, {}, ['1', '2']]) {
            let v = row('tag400', '101', '2025-08-19 03:55:47')
            v[1] = number
            let [r] = parseData({ data: [v] })
            assert.strict.deepEqual([number, r.id, r.time], [number, '', '2025-08-19T03:55:47+08:00'])
        }
        for (let [number, id] of [['1', '1141'], [' 101  ', '114101'], ['007', '114007'], [101, '114101']]) {
            let v = row('tag401', '101', '2025-08-19 03:55:47')
            v[1] = number
            let [r] = parseData({ data: [v] })
            assert.strict.deepEqual([number, r.id], [number, id])
        }
    })

    //規格(R-NET-05)
    it('test parseData: data不是陣列時拋固定訊息之錯誤, code為E_RESPONSE; 沒有data欄、為null或空陣列時為空陣列', function() {
        for (let data of ['abc', '', { a: 1 }, 5, true]) {
            let err = null
            try {
                parseData({ data })
            }
            catch (e) {
                err = e
            }
            assert.strict.deepEqual([data, err.message, { ...err }], [data, 'invalid downloaded data: must be an array', { code: 'E_RESPONSE' }])
        }
        for (let o of [{}, { data: null }, { data: [] }, null, []]) {
            assert.strict.deepEqual(parseData(o), [])
        }
    })

    it('test parseData: 與地震時間無關之欄位照原值取得, 整筆內容如下', function() {
        let r = parseData({ data: [row('tag101', '101', '2025-08-19 03:55:47')] })
        assert.strict.deepEqual(r, [{
            id: '114101',
            tag: 'tag101',
            number: '101',
            time: '2025-08-19T03:55:47+08:00',
            timeRec: '2025-08-19 03:55:47',
            timeTag: '20250819035547',
            ml: '4.5',
            depth: '22.4',
            location: 'loc-101',
            intensity: '3',
            longitude: '121.101',
            latitude: '23.101',
            urlWebEqInfor: `${urlHost}/zh-TW/earthquake/Details/tag101`,
            urlWebEqReport: `${urlHost}/zh-TW/earthquake/Imgs/tag101`,
            urlWebEqIntensity: `${urlHost}/zh-TW/earthquake/ShakeMap/tag101`,
            urlWebEqWave: `${urlHost}/zh-TW/earthquake/WaveformAcc/tag101`,
            urlPicEqReport: `${urlHost}/webdata/OLDEQ/202508/tag101.gif`,
            urlPicEqIntensity: `${urlHost}/webdata/drawTrace/plotContour/2025/2025101i.png`,
            urlPicEqPga: `${urlHost}/webdata/drawTrace/plotContour/2025/2025101a.png`,
            urlPicEqPgv: `${urlHost}/webdata/drawTrace/plotContour/2025/2025101v.png`,
        }])
    })

    //kpOffset, 各測試時區於2025-07-15之getTimezoneOffset(分鐘), 用以確認子行程之TZ確實生效
    let kpOffset = {
        'Asia/Taipei': -480,
        'UTC': 0,
        'America/New_York': 240,
        'Asia/Kolkata': -330,
        'Pacific/Chatham': -765,
        'Pacific/Apia': -780,
    }

    _.each(kpOffset, (offsetMin, TZ) => {
        it(`test parseData: 主機時區為${TZ}時結果相同`, function() {
            let r = spawnSync(process.execPath, [fileURLToPath(new URL('./lib/parseDataChild.mjs', import.meta.url))], {
                env: { ...process.env, TZ },
                input: JSON.stringify(rows),
                encoding: 'utf8',
                windowsHide: true,
                timeout: 60000,
            })
            assert.ok(r.status === 0, r.stderr)
            let o = JSON.parse(r.stdout)
            assert.strict.equal(o.offsetMin, offsetMin, 'TZ未生效')
            assert.strict.deepEqual(_.map(o.rs, pick), JSON.parse(JSON.stringify(exps)))
        })
    })

    describe('預設funDownload', function() {

        //srv, 假HTTP伺服器, 供下載地震圖檔
        let srv = null

        before(async function() {
            srv = await fakeWebServer()
        })

        afterEach(restoreAll)

        after(async function() {
            await srv.close()
            cleanRoot(fdRoot)
        })

        //rowWithTime, 以getRow之數據替換地震時間
        let rowWithTime = (number, fun) => {
            let r = getRow(number)
            r[2] = fun(r[2])
            return r
        }

        //funsRecord, 只記錄呼叫之主鍵值之funAdd、funModify與funRemove
        let funsRecord = (calls) => {
            let f = (mode) => async(v) => {
                calls.push(`${mode}:${v.id}`)
            }
            return { funAdd: f('add'), funModify: f('modify'), funRemove: f('remove') }
        }

        //kpBadRounds, 含無法判讀之地震時間或編號之各種下載內容: 僅部分項目、全部項目(來源端改變時間格式)
        let kpBadRounds = {
            '僅部分項目之地震時間無法判讀': () => [getRow(115), rowWithTime(116, () => '2025-02-30 10:00:00')],
            '全部項目之地震時間無法判讀': () => [rowWithTime(115, (t) => t.replace(/-/g, '/')), rowWithTime(116, (t) => t.replace(/-/g, '/'))],
            '一個項目之地震編號不是正整數': () => [getRow(115), _.map(getRow(116), (v, k) => (k === 1 ? '1.5' : v))],
        }

        _.each(kpBadRounds, (getRows, name) => {
            it(`test parseData: ${name}時, 本輪於比對階段取消, 不呼叫處理函數、不刪除既有項目, 恢復後視為無變更`, async function() {
                let cwa = useCwaAt(srv)
                let fds = initFoldersAt(`${fdRoot}/badRound`)
                let calls = []
                let opt = funsRecord(calls)

                cwa.rows = [getRow(115), getRow(116)]
                await run(fds, opt)
                assert.strict.deepEqual(calls.sort(), ['add:114115', 'add:114116'])
                calls.length = 0

                cwa.rows = getRows()
                let r = await run(fds, opt)
                assert.strict.deepEqual(r.res, resOf({ msgCancel: 'error at proc-compare' }))
                assert.strict.deepEqual(calls, [])
                assert.strict.deepEqual(r.current, { 114115: '5.0', 114116: '5.1' })

                cwa.rows = [getRow(115), getRow(116)]
                let r2 = await run(fds, opt)
                assert.strict.deepEqual(r2.res, resOf({ msgCancel: 'no difference', same: 2 }))
                assert.strict.deepEqual(calls, [])

            })
        })

        it('test parseData: keyId為tag時, 地震時間無法判讀之項照常處理, 不取消本輪', async function() {
            let cwa = useCwaAt(srv)
            let fds = initFoldersAt(`${fdRoot}/keyTag`)
            let calls = []
            let opt = { keyId: 'tag', ...funsRecord(calls) }
            let tag116 = getRow(116)[0]

            cwa.rows = [getRow(115), getRow(116)]
            await run(fds, opt)
            calls.length = 0

            cwa.rows = [getRow(115), rowWithTime(116, () => '2025/08/22 11:31:41')]
            let r = await run(fds, opt)
            assert.strict.deepEqual(r.res, resOf({ modify: [tag116], same: 1 }))
            let o = JSON.parse(fs.readFileSync(`${fds.fdDwAttime}/${tag116}.json`, 'utf8'))
            assert.strict.deepEqual(_.pick(o, ['id', 'time', 'timeTag']), { id: '', time: '', timeTag: '' })

        })

        it('test parseData: 寫入fdDwAttime之數據time帶+08:00', async function() {
            let cwa = useCwaAt(srv)
            let fds = initFoldersAt(`${fdRoot}/written`)

            cwa.rows = [getRow(117)]
            await run(fds, funsRecord([]))
            let o = JSON.parse(fs.readFileSync(`${fds.fdDwAttime}/114117.json`, 'utf8'))
            assert.strict.deepEqual(_.pick(o, ['time', 'timeRec', 'timeTag']), {
                time: '2025-08-23T12:32:42+08:00',
                timeRec: '2025-08-23 12:32:42',
                timeTag: '20250823123242',
            })

        })

    })

})
