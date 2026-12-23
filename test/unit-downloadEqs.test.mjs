import './lib/netGuard.mjs'
import http from 'http'
import _ from 'lodash-es'
import assert from 'assert'
import { mock } from 'node:test'
import downloadEqs from '../src/downloadEqs.mjs'


describe('downloadEqs', function() {

    //規格(sgud/rule/rulebook.md第6節R-NET-01): 單次請求帶AbortSignal.timeout(60000), 含讀取回應本文; 逾時與其他下載失敗相同(輸出console後resolve null)
    //輸出為一列固定訊息: 非2xx帶狀態碼, 其他帶錯誤類別與代碼; 不帶原錯誤物件、其訊息、回應內容與網址
    //servers, 逾時測試建立之伺服器, 測試後關閉
    let servers = []

    afterEach(async function() {
        for (let close of servers.splice(0)) {
            await close()
        }
    })

    //callLocal, 以真fetch(轉至本機伺服器, 其餘參數原樣轉交)執行一次downloadEqs, 時限以150ms取代(正式碼之60000不變)
    let callLocal = async(handler) => {
        let sockets = new Set()
        let srv = http.createServer(handler)
        srv.on('connection', (s) => {
            sockets.add(s)
            s.on('close', () => sockets.delete(s))
        })
        await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve))
        servers.push(async() => {
            for (let s of sockets) {
                s.destroy()
            }
            await new Promise((resolve) => srv.close(resolve))
        })
        let fetchOri = globalThis.fetch
        globalThis.fetch = (url, o) => fetchOri(`http://127.0.0.1:${srv.address().port}/`, o)
        let limits = []
        let timeoutOri = AbortSignal.timeout
        let m = mock.method(AbortSignal, 'timeout', (v) => {
            limits.push(v)
            return timeoutOri.call(AbortSignal, 150)
        })
        let msConsole = []
        let consoleLogOri = console.log
        console.log = (e) => {
            msConsole.push(e)
        }
        try {
            let r = await Promise.race([
                downloadEqs('2022-12-24', '2022-12-24'),
                new Promise((resolve) => setTimeout(() => resolve('hang'), 8000).unref()),
            ])
            return { r, limits, msConsole }
        }
        finally {
            globalThis.fetch = fetchOri
            console.log = consoleLogOri
            m.mock.restore()
        }
    }

    it('test downloadEqs: 對端收了連線而不回應時於時限後resolve null並輸出逾時錯誤', async function() {
        let v = await callLocal(() => {})
        assert.strict.deepEqual(v.r, null)
        assert.strict.deepEqual(v.limits, [60000])
        assert.strict.deepEqual(v.msConsole, ['can not download eqs (DOMException)'])
    })

    it('test downloadEqs: 回應非JSON時resolve null, 輸出只帶錯誤類別而不帶回應內容', async function() {
        let v = await callLocal((req, res) => {
            res.writeHead(200, { 'Content-Type': 'text/html' })
            res.end('<html>body-7788</html>')
        })
        assert.strict.deepEqual(v.r, null)
        assert.strict.deepEqual(v.msConsole, ['can not download eqs (SyntaxError)'])
    })

    it('test downloadEqs: 連線中斷時resolve null, 輸出只帶錯誤類別與代碼而不帶位址', async function() {
        let v = await callLocal((req) => {
            req.socket.destroy()
        })
        assert.strict.deepEqual(v.r, null)
        assert.strict.deepEqual(v.msConsole.length, 1)
        assert.match(v.msConsole[0], /^can not download eqs \(TypeError (UND_ERR_SOCKET|ECONNRESET)\)$/)
    })

    it('test downloadEqs: 回了標頭後本文停住時亦於時限後resolve null', async function() {
        let v = await callLocal((req, res) => {
            res.writeHead(200, { 'Content-Type': 'application/json' })
            res.write('{"data":[')
        })
        assert.strict.deepEqual(v.r, null)
        assert.strict.deepEqual(v.limits, [60000])
        assert.strict.deepEqual(v.msConsole, ['can not download eqs (DOMException)'])
    })

    //call, 攔截fetch執行一次downloadEqs, 回傳所送出之請求與downloadEqs之回傳值
    let call = async(dayStart, dayEnd, opt = {}) => {

        //ok, status, statusText, body, 假回應之內容
        let ok = _.get(opt, 'ok', true)
        let status = _.get(opt, 'status', 200)
        let statusText = _.get(opt, 'statusText', 'OK')
        let body = _.get(opt, 'body', { data: [] })

        //reqs, 記錄各次呼叫fetch所收到之參數
        let reqs = []

        //攔截fetch, 不實際連線氣象署
        let fetchOri = globalThis.fetch
        globalThis.fetch = async(url, o) => {
            reqs.push({ url, o })
            return {
                ok,
                status,
                statusText,
                json: async() => {
                    return body
                },
            }
        }

        //msConsole, 攔截console.log之輸出, 供斷言下載失敗時之錯誤輸出, 亦避免污染測試報告
        let msConsole = []
        let consoleLogOri = console.log
        console.log = (...args) => {
            msConsole.push(args)
        }

        let r = null
        let err = null
        try {
            r = await downloadEqs(dayStart, dayEnd)
        }
        catch (e) {
            err = e
        }
        finally {
            globalThis.fetch = fetchOri
            console.log = consoleLogOri
        }

        //ps, 將所送出之表單內容還原成物件
        let ps = null
        if (_.size(reqs) > 0) {
            ps = Object.fromEntries(new URLSearchParams(reqs[0].o.body))
        }

        return { r, err, reqs, ps, msConsole }
    }

    //getDates, 取出所送出之查詢起訖日
    let getDates = async(dayStart, dayEnd) => {
        let v = await call(dayStart, dayEnd)
        return { txtSDate: v.ps.txtSDate, txtEDate: v.ps.txtEDate }
    }

    it('test downloadEqs: dayStart與dayEnd直接對應txtSDate與txtEDate, 不加減日', async () => {
        let r = await getDates('2022-12-24', '2022-12-24')
        let rr = { txtSDate: '2022-12-24', txtEDate: '2022-12-24' }
        assert.strict.deepEqual(r, rr)
    })

    it('test downloadEqs: 跨年區間之txtSDate與txtEDate', async () => {
        let r = await getDates('2022-01-01', '2023-12-31')
        let rr = { txtSDate: '2022-01-01', txtEDate: '2023-12-31' }
        assert.strict.deepEqual(r, rr)
    })

    it('test downloadEqs: 因僅收YYYY-MM-DD故原字串直送, 不做格式轉換', async () => {
        let r = await getDates('2022-03-05', '2022-03-09')
        let rr = { txtSDate: '2022-03-05', txtEDate: '2022-03-09' }
        assert.strict.deepEqual(r, rr)
    })

    it('test downloadEqs: 以x-www-form-urlencoded之POST送至氣象署ajaxhandler', async () => {
        let v = await call('2022-12-24', '2022-12-24')
        let r = {
            num: _.size(v.reqs),
            url: v.reqs[0].url,
            method: v.reqs[0].o.method,
            contentType: v.reqs[0].o.headers['Content-Type'],
        }
        let rr = {
            num: 1,
            url: 'https://scweb.cwa.gov.tw/zh-tw/earthquake/ajaxhandler',
            method: 'POST',
            contentType: 'application/x-www-form-urlencoded',
        }
        assert.strict.deepEqual(r, rr)
    })

    it('test downloadEqs: 查詢條件為取全部筆數並依地震時間降冪排序', async () => {
        let v = await call('2022-12-24', '2022-12-24')
        let r = {
            length: v.ps.length,
            orderColumn: v.ps['order[0][column]'],
            orderDir: v.ps['order[0][dir]'],
            orderName: v.ps['columns[2][name]'],
            cblEventNo: v.ps.cblEventNo,
        }
        let rr = {
            length: '-1',
            orderColumn: '2',
            orderDir: 'desc',
            orderName: 'OriginTime',
            cblEventNo: 'Y',
        }
        assert.strict.deepEqual(r, rr)
    })

    it('test downloadEqs: 回應2xx時回傳解析後之數據物件', async () => {
        let body = { recordsTotal: 1, data: [['2022122405175952184', '184   ', '2022-12-24 05:17:59']] }
        let v = await call('2022-12-24', '2022-12-24', { body })
        assert.strict.deepEqual(v.r, body)
    })

    it('test downloadEqs: 回應非2xx時回傳null且不拋錯, 錯誤輸出至console', async () => {
        let v = await call('2022-12-24', '2022-12-24', { ok: false, status: 500, statusText: 'Internal Server Error' })
        let r = {
            r: v.r,
            err: v.err,
            msConsole: v.msConsole,
        }
        let rr = {
            r: null,
            err: null,
            msConsole: [['can not download eqs, status[500]']],
        }
        assert.strict.deepEqual(r, rr)
    })

    //vsInvalid, 無效之日期輸入, 涵蓋非字串、非YYYY-MM-DD格式與日期不存在三類
    let vsInvalid = [
        null,
        undefined,
        '',
        2022,
        'abc',
        '2022', //僅有年
        '12-24', //缺年
        '2022-1-1', //月與日未補零
        '2022/12/24', //分隔符非-
        '2022-13-01', //月份不存在
        '2022-02-30', //日期不存在, dayjs非嚴格解析會溢位成2022-03-02
    ]

    it('test downloadEqs: dayStart無效時拋錯且不送出請求', async () => {
        let rs = []
        for (let v of vsInvalid) {
            let o = await call(v, '2022-12-24')
            rs.push({ msg: _.get(o, 'err.message', ''), num: _.size(o.reqs) })
        }
        let rr = vsInvalid.map(() => {
            return { msg: `invalid dayStart: must be a valid day in YYYY-MM-DD`, num: 0 }
        })
        assert.strict.deepEqual(rs, rr)
    })

    it('test downloadEqs: dayEnd無效時拋錯且不送出請求', async () => {
        let rs = []
        for (let v of vsInvalid) {
            let o = await call('2022-12-24', v)
            rs.push({ msg: _.get(o, 'err.message', ''), num: _.size(o.reqs) })
        }
        let rr = vsInvalid.map(() => {
            return { msg: `invalid dayEnd: must be a valid day in YYYY-MM-DD`, num: 0 }
        })
        assert.strict.deepEqual(rs, rr)
    })

})
