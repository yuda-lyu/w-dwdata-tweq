import './lib/netGuard.mjs'
import http from 'http'
import util from 'util'
import _ from 'lodash-es'
import assert from 'assert'
import { mock } from 'node:test'
import downloadEqs from '../src/downloadEqs.mjs'


describe('downloadEqs', function() {

    //規格(sgud/rule/rulebook.md第6節R-NET-01): 單次請求帶AbortSignal.timeout(60000), 含讀取回應本文; 下載失敗(逾時、連線失敗、非2xx、回應不是JSON)一律reject固定訊息之錯誤並設code, 有HTTP回應而未讀得JSON者(含本文讀到一半斷線或逾時)另設httpStatus
    //規格(同節R-NET-04): 非2xx者取消不讀取之本文, 不等待取消完成, 取消失敗不影響錯誤之回報
    //錯誤不帶網址、對端位址、回應內容、原錯誤與其訊息; 本函數不輸出至console
    //servers, 逾時測試建立之伺服器, 測試後關閉
    let servers = []

    afterEach(async function() {
        for (let close of servers.splice(0)) {
            await close()
        }
    })

    //getErr, 取錯誤之訊息、型別、cause與全部自有可列舉屬性, 未拋錯者為null
    let getErr = (err) => {
        return err && { msg: err.message, isErr: err instanceof Error, cause: err.cause, props: { ...err } }
    }

    //errOf, 預期之錯誤
    let errOf = (msg, props) => ({ msg: `failed to download data: ${msg}`, isErr: true, cause: undefined, props })

    //callLocal, 以真fetch(轉至本機伺服器, 其餘參數原樣轉交)執行一次downloadEqs, 時限以ms取代(正式碼之60000不變)
    let callLocal = async(handler, ms = 150) => {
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
            return timeoutOri.call(AbortSignal, ms)
        })
        let msConsole = []
        let mcs = _.map(['log', 'info', 'warn', 'error'], (k) => mock.method(console, k, (...args) => {
            msConsole.push(args)
        }))
        try {
            let v = await Promise.race([
                downloadEqs('2022-12-24', '2022-12-24').then((r) => ({ r }), (err) => ({ err })),
                new Promise((resolve) => setTimeout(() => resolve({ r: 'hang' }), 8000).unref()),
            ])
            return { r: v.r, err: getErr(v.err), text: util.inspect(v.err), port: `${srv.address().port}`, limits, msConsole }
        }
        finally {
            globalThis.fetch = fetchOri
            _.each(mcs, (o) => o.mock.restore())
            m.mock.restore()
        }
    }

    //chkClean, 錯誤不帶回應內容、網址與對端位址, 且未輸出至console
    let chkClean = (v) => {
        assert.strict.deepEqual(_.filter(['body-7788', 'http:', 'https:', 'cwa.gov', '127.0.0.1', v.port], (s) => v.text.replace(/file:\S+/g, '').includes(s)), [])
        assert.strict.deepEqual(v.msConsole, [])
    }

    it('test downloadEqs: 對端收了連線而不回應時於時限後reject固定訊息, code為E_TIMEOUT', async function() {
        let v = await callLocal(() => {})
        assert.strict.deepEqual(v.err, errOf('timeout', { code: 'E_TIMEOUT' }))
        assert.strict.deepEqual(v.limits, [60000])
        chkClean(v)
    })

    it('test downloadEqs: 回了標頭後本文停住時亦於時限後reject固定訊息, code為E_TIMEOUT並帶httpStatus', async function() {
        let v = await callLocal((req, res) => {
            res.writeHead(200, { 'Content-Type': 'application/json' })
            res.write('{"data":[')
        })
        assert.strict.deepEqual(v.err, errOf('timeout', { code: 'E_TIMEOUT', httpStatus: 200 }))
        assert.strict.deepEqual(v.limits, [60000])
        chkClean(v)
    })

    _.each([
        ['網頁', 200, '<html>body-7788</html>'],
        ['空白本文', 200, ''],
        ['截斷之JSON', 200, '{"data":[["body-7788"'],
        ['無本文之204', 204, undefined],
    ], ([name, status, body]) => {
        it(`test downloadEqs: 回應內容為${name}時reject固定訊息, code為E_RESPONSE並帶httpStatus, 不帶回應內容`, async function() {
            let v = await callLocal((req, res) => {
                res.writeHead(status, { 'Content-Type': 'text/html' })
                res.end(body)
            })
            assert.strict.deepEqual(v.err, errOf('response is not valid json', { code: 'E_RESPONSE', httpStatus: status }))
            chkClean(v)
        })
    })

    _.each([
        ['未回應即中斷', {}, (req) => req.socket.destroy()],
        ['本文傳到一半中斷', { httpStatus: 206 }, (req, res) => {
            res.writeHead(206, { 'Content-Type': 'application/json', 'Content-Length': 1000 })
            res.write('{"data":[', () => setTimeout(() => res.destroy(), 30))
        }],
    ], ([name, kp, handler]) => {
        it(`test downloadEqs: 連線${name}時reject固定訊息, code為系統錯誤碼, 已收到狀態碼者帶httpStatus, 不帶位址`, async function() {
            let v = await callLocal(handler)
            assert.strict.deepEqual(v.err, errOf('connection failed', { code: _.get(v, 'err.props.code'), ...kp }))
            assert.match(v.err.props.code, /^(UND_ERR_SOCKET|ECONNRESET)$/)
            chkClean(v)
        })
    })

    it('test downloadEqs: 連線失敗之原錯誤沒有代碼時, code為E_NETWORK', async function() {
        let m = mock.method(globalThis, 'fetch', () => Promise.reject(new TypeError('fetch failed body-7788')))
        let err = null
        try {
            await downloadEqs('2022-12-24', '2022-12-24')
        }
        catch (e) {
            err = e
        }
        finally {
            m.mock.restore()
        }
        assert.strict.deepEqual(getErr(err), errOf('connection failed', { code: 'E_NETWORK' }))
    })

    //errBy, 以fetch之替身執行一次downloadEqs, 回傳其錯誤; 1秒內未結束者為'waiting'
    let errBy = async(res) => {
        let m = mock.method(globalThis, 'fetch', async() => res)
        let t = null
        try {
            return await Promise.race([
                downloadEqs('2022-12-24', '2022-12-24').then(() => null, getErr),
                new Promise((resolve) => {
                    t = setTimeout(() => resolve('waiting'), 1000)
                }),
            ])
        }
        finally {
            clearTimeout(t)
            m.mock.restore()
        }
    }

    it('test downloadEqs: 讀取本文失敗而原錯誤沒有代碼時, code為E_NETWORK並帶httpStatus', async function() {
        let err = await errBy({ ok: true, status: 203, json: () => Promise.reject(new TypeError('terminated body-7788')) })
        assert.strict.deepEqual(err, errOf('connection failed', { code: 'E_NETWORK', httpStatus: 203 }))
    })

    it('test downloadEqs: 非2xx而對端未結束本文時, 取消不讀取之本文使連線關閉', async function() {
        let onClose = null
        let pmClose = new Promise((resolve) => {
            onClose = () => resolve('closed')
        })
        let v = await callLocal((req, res) => {
            res.on('close', onClose)
            res.writeHead(503, { 'Content-Type': 'application/json' })
            res.write('{"data":[')
        }, 60000) //不由逾時中止
        assert.strict.deepEqual(v.err, errOf('unexpected http status', { code: 'E_HTTP', httpStatus: 503 }))
        let t = null
        let pmLate = new Promise((resolve) => {
            t = setTimeout(() => resolve('still open'), 2000)
        })
        assert.strict.deepEqual(await Promise.race([pmClose, pmLate]), 'closed')
        clearTimeout(t)
    })

    _.each([
        ['永不完成', () => new Promise(() => {})],
        ['被reject', () => Promise.reject(new Error('cancel failed body-7788'))],
        ['同步拋錯', () => {
            throw new Error('cancel failed body-7788')
        }],
        ['沒有本文', null],
    ], ([name, cancel]) => {
        it(`test downloadEqs: 非2xx而取消本文${name}時, 仍回報同一錯誤而不等待, 無未處理之rejection`, async function() {
            let n = 0
            let body = null
            if (cancel !== null) {
                body = {
                    cancel: () => {
                        n++
                        return cancel()
                    },
                }
            }
            let rejections = []
            let onRejection = (err) => {
                rejections.push(err.message)
            }
            process.on('unhandledRejection', onRejection)
            try {
                let err = await errBy({ ok: false, status: 502, body })
                assert.strict.deepEqual(err, errOf('unexpected http status', { code: 'E_HTTP', httpStatus: 502 }))
                assert.strict.deepEqual(n, cancel === null ? 0 : 1)
                await new Promise((resolve) => setImmediate(() => setImmediate(resolve)))
            }
            finally {
                process.off('unhandledRejection', onRejection)
            }
            assert.strict.deepEqual(rejections, [])
        })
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

    it('test downloadEqs: 回應非2xx時reject固定訊息, code為E_HTTP並帶httpStatus, 不輸出至console', async () => {
        for (let status of [404, 429, 500, 503]) {
            let v = await call('2022-12-24', '2022-12-24', { ok: false, status, statusText: 'Internal Server Error' })
            assert.strict.deepEqual([v.r, getErr(v.err), v.msConsole], [null, errOf('unexpected http status', { code: 'E_HTTP', httpStatus: status }), []])
        }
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
