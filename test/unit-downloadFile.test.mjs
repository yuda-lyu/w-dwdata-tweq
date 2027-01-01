import './lib/netGuard.mjs'
import fs from 'fs'
import http from 'http'
import assert from 'assert'
import { mock } from 'node:test'
import downloadFile from '../src/downloadFile.mjs'
import { addUndo, restoreAll, cleanRoot, runWiring } from './lib/runTools.mjs'


//規格(sgud/rule/rulebook.md第6節R-NET-01、R-NET-02):
//1. 單次嘗試之fetch帶AbortSignal.timeout(60000), 含讀取回應本文
//2. 最多3次嘗試, 兩次之間等1000毫秒, 成功即返回不再等待
//3. 寫檔為原子寫入(暫存檔改名), 失敗時不留半份檔亦不留暫存檔; 不建立上層資料夾
//4. reject最後一次嘗試之原錯誤; fetch於網址不能解析或帶帳密時之錯誤訊息含完整網址, 改固定訊息
//5. 每次嘗試失敗於console輸出一列固定訊息: 非2xx帶狀態碼, 其他帶錯誤類別與代碼; 不帶原錯誤物件、其訊息、statusText、位址、本機路徑與網址
//6. 非2xx者取消不讀取之本文, 不等待取消完成(R-NET-04)
//7. 204、205與本文0位元組之回應為失敗: 照常重試, 輸出與訊息帶狀態碼或'empty response', 不寫檔, 既有之檔不變(R-NET-06)
//全部使用本機假伺服器(listen(0))或fetch之替身, 不連外部網站
describe('downloadFile', function() {

    //fdRoot, 本檔測試資料夾
    let fdRoot = './test/_tmp/downloadFile'

    //servers, 本測試建立之伺服器, 測試後關閉
    let servers = []

    let body = Buffer.from('0123456789abcdefghij')

    //serve, 以handler建立本機伺服器, 回傳{ url, reqs }
    let serve = async(handler) => {
        let reqs = []
        let sockets = new Set()
        let srv = http.createServer((req, res) => {
            reqs.push(req.url)
            handler(req, res, reqs.length)
        })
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
        return { url: `http://127.0.0.1:${srv.address().port}`, reqs }
    }

    let ok = (req, res) => {
        res.writeHead(200, { 'Content-Length': body.length })
        res.end(body)
    }

    //logs, 各次console.log之全部引數
    let logs = []

    //waits, 本測試期間呼叫之setTimeout延遲值
    let waits = []

    //limits, AbortSignal.timeout所收到之毫秒數
    let limits = []

    //shorten, 以較短時限取代AbortSignal.timeout(只改測試行程內之時限, 正式碼之60000不變)
    let shorten = (ms) => {
        let ori = AbortSignal.timeout
        let m = mock.method(AbortSignal, 'timeout', (v) => {
            limits.push(v)
            return ori.call(AbortSignal, ms)
        })
        addUndo(() => m.mock.restore())
    }

    beforeEach(function() {
        logs = []
        waits = []
        limits = []
        fs.rmSync(fdRoot, { recursive: true, force: true })
        fs.mkdirSync(fdRoot, { recursive: true })
        let consoleLogOri = console.log
        console.log = (...args) => {
            logs.push(args)
        }
        let setTimeoutOri = globalThis.setTimeout
        globalThis.setTimeout = (f, ms, ...args) => {
            waits.push(ms)
            return setTimeoutOri(f, ms === 1000 ? 5 : ms, ...args)
        }
        addUndo(() => {
            console.log = consoleLogOri
            globalThis.setTimeout = setTimeoutOri
        })
    })

    afterEach(async function() {
        restoreAll()
        for (let close of servers.splice(0)) {
            await close()
        }
    })

    after(function() {
        cleanRoot(fdRoot)
    })

    //numWaits, 本測試中等待1000毫秒之次數
    let numWaits = () => waits.filter((v) => v === 1000).length

    let msgOf = async(p) => p.then(() => null, (e) => e)

    //logs3, 3次嘗試皆因同一原因失敗時之輸出, brief為錯誤類別與代碼之摘要
    let logs3 = (brief) => [1, 2, 3].map(() => [`can not download file ${brief}`])

    //assertLogsCode, 3次嘗試各輸出一列, 錯誤類別為errType而代碼為codes之一(連線中斷之代碼依時機而異)
    let assertLogsCode = (errType, codes) => {
        assert.strict.deepEqual(logs.length, 3)
        for (let args of logs) {
            assert.ok(codes.some((c) => args.length === 1 && args[0] === `can not download file (${errType} ${c})`), JSON.stringify(args))
        }
    }

    it('test downloadFile: 成功即返回, 不等待不重試, 寫入完整內容且不留暫存檔', async function() {
        let srv = await serve(ok)
        let r = await downloadFile(`${srv.url}/a.png`, `${fdRoot}/a.png`)
        assert.strict.deepEqual(r, undefined)
        assert.strict.deepEqual(srv.reqs, ['/a.png'])
        assert.strict.deepEqual(numWaits(), 0)
        assert.strict.deepEqual(fs.readFileSync(`${fdRoot}/a.png`), body)
        assert.strict.deepEqual(fs.readdirSync(fdRoot), ['a.png'])
    })

    it('test downloadFile: 覆寫既有檔案', async function() {
        let srv = await serve(ok)
        fs.writeFileSync(`${fdRoot}/a.png`, 'old', 'utf8')
        await downloadFile(`${srv.url}/a.png`, `${fdRoot}/a.png`)
        assert.strict.deepEqual(fs.readFileSync(`${fdRoot}/a.png`), body)
    })

    it('test downloadFile: 前兩次回應500而第3次成功時, 共3次嘗試、等待2次、返回成功', async function() {
        let srv = await serve((req, res, n) => {
            if (n < 3) {
                res.writeHead(500, 'Internal Server Error')
                res.end('err')
                return
            }
            ok(req, res)
        })
        await downloadFile(`${srv.url}/a.png`, `${fdRoot}/a.png`)
        assert.strict.deepEqual(srv.reqs.length, 3)
        assert.strict.deepEqual(numWaits(), 2)
        assert.strict.deepEqual(logs, [['can not download file, status[500]'], ['can not download file, status[500]']])
        assert.strict.deepEqual(fs.readFileSync(`${fdRoot}/a.png`), body)
    })

    it('test downloadFile: 3次皆失敗時reject最後一次嘗試之原錯誤, 不多不少3次請求、等待2次, 不留任何檔', async function() {
        let srv = await serve((req, res, n) => {
            res.writeHead(400 + n, `S${n}`)
            res.end('err')
        })
        let err = await msgOf(downloadFile(`${srv.url}/a.png?token=SECRET`, `${fdRoot}/a.png`))
        assert.strict.deepEqual(err.message, 'can not download file, status[403]: S3')
        assert.strict.deepEqual(err instanceof Error, true)
        assert.strict.deepEqual(srv.reqs.length, 3)
        assert.strict.deepEqual(numWaits(), 2)
        assert.strict.deepEqual(logs, [['can not download file, status[401]'], ['can not download file, status[402]'], ['can not download file, status[403]']])
        assert.ok(!err.message.includes('SECRET'))
        assert.strict.deepEqual(fs.readdirSync(fdRoot), [])
    })

    it('test downloadFile: 回應中途斷線時不留半份檔, 既有檔案不變', async function() {
        let srv = await serve((req, res) => {
            res.writeHead(200, { 'Content-Length': body.length * 2 })
            res.write(body)
            setImmediate(() => res.socket.destroy())
        })
        fs.writeFileSync(`${fdRoot}/a.png`, 'old', 'utf8')
        let err = await msgOf(downloadFile(`${srv.url}/a.png`, `${fdRoot}/a.png`))
        assert.ok(err instanceof Error)
        assert.strict.deepEqual(srv.reqs.length, 3)
        assert.strict.deepEqual(fs.readFileSync(`${fdRoot}/a.png`, 'utf8'), 'old')
        assert.strict.deepEqual(fs.readdirSync(fdRoot), ['a.png'])
        assertLogsCode('TypeError', ['UND_ERR_SOCKET', 'ECONNRESET'])
    })

    it('test downloadFile: 連線未回應即中斷時, 每次嘗試之輸出只帶錯誤類別與代碼而不帶位址與網址, reject原錯誤', async function() {
        let srv = await serve((req) => {
            req.socket.destroy()
        })
        let err = await msgOf(downloadFile(`${srv.url}/a.png?token=SECRET`, `${fdRoot}/a.png`))
        assert.strict.deepEqual([err.name, err.message], ['TypeError', 'fetch failed'])
        assert.strict.deepEqual(srv.reqs.length, 3)
        assertLogsCode('TypeError', ['UND_ERR_SOCKET', 'ECONNRESET'])
        assert.strict.deepEqual(fs.readdirSync(fdRoot), [])
    })

    it('test downloadFile: 寫檔中途失敗(磁碟滿)時既有檔案不變且不留半份檔與暫存檔', async function() {
        let srv = await serve(ok)
        fs.writeFileSync(`${fdRoot}/a.png`, 'old', 'utf8')
        //寫入一半後拋ENOSPC, 模擬寫入中途失敗
        let writeOri = fs.writeFileSync
        let m = mock.method(fs, 'writeFileSync', (fp, data, o) => {
            writeOri(fp, data.slice(0, Math.floor(data.length / 2)), o)
            let err = new Error('ENOSPC: no space left on device, mock')
            err.code = 'ENOSPC'
            throw err
        })
        addUndo(() => m.mock.restore())
        let err = await msgOf(downloadFile(`${srv.url}/a.png`, `${fdRoot}/a.png`))
        m.mock.restore()
        assert.strict.deepEqual(fs.readFileSync(`${fdRoot}/a.png`, 'utf8'), 'old')
        assert.strict.deepEqual(fs.readdirSync(fdRoot), ['a.png'])
        assert.strict.deepEqual([err.message, err.code], ['failed to write file', 'ENOSPC'])
        assert.strict.deepEqual(srv.reqs.length, 3)
        assert.strict.deepEqual(logs, logs3('(Error ENOSPC)'))
    })

    it('test downloadFile: 上層資料夾不存在時reject而不建立資料夾', async function() {
        let srv = await serve(ok)
        let err = await msgOf(downloadFile(`${srv.url}/a.png`, `${fdRoot}/missing/a.png`))
        assert.strict.deepEqual(err.message, 'failed to write file')
        assert.strict.deepEqual(fs.existsSync(`${fdRoot}/missing`), false)
        assert.strict.deepEqual(err.code, 'ENOENT') //wsemi所給之狀態不合代碼
        assert.strict.deepEqual(logs, logs3('(Error ENOENT)'))
    })

    it('test downloadFile: 目標為資料夾時reject固定訊息', async function() {
        let srv = await serve(ok)
        fs.mkdirSync(`${fdRoot}/a.png`)
        let err = await msgOf(downloadFile(`${srv.url}/a.png`, `${fdRoot}/a.png`))
        assert.strict.deepEqual(err.message, 'failed to write file')
        assert.strict.deepEqual(err.code, 'EISDIR')
        assert.strict.deepEqual(fs.statSync(`${fdRoot}/a.png`).isDirectory(), true)
        assert.strict.deepEqual(logs, logs3('(Error EISDIR)'))
    })

    it('test downloadFile: 對端收了連線而不回應時於單次時限後放棄, 3次後reject逾時錯誤', async function() {
        let srv = await serve(() => {})
        shorten(150)
        let r = await Promise.race([
            msgOf(downloadFile(`${srv.url}/a.png`, `${fdRoot}/a.png`)),
            new Promise((resolve) => setTimeout(() => resolve('hang'), 8000).unref()),
        ])
        assert.notStrictEqual(r, 'hang')
        assert.strict.deepEqual(r.name, 'TimeoutError')
        assert.strict.deepEqual(logs, logs3('(DOMException)'))
        assert.strict.deepEqual(limits, [60000, 60000, 60000])
        assert.strict.deepEqual(srv.reqs.length, 3)
        assert.strict.deepEqual(fs.readdirSync(fdRoot), [])
    })

    it('test downloadFile: 回了標頭後本文停住時於單次時限後放棄, 不留半份檔', async function() {
        let srv = await serve((req, res) => {
            res.writeHead(200, { 'Content-Length': body.length * 2 })
            res.write(body)
        })
        shorten(150)
        let r = await Promise.race([
            msgOf(downloadFile(`${srv.url}/a.png`, `${fdRoot}/a.png`)),
            new Promise((resolve) => setTimeout(() => resolve('hang'), 8000).unref()),
        ])
        assert.notStrictEqual(r, 'hang')
        assert.strict.deepEqual(r.name, 'TimeoutError')
        assert.strict.deepEqual(logs, logs3('(DOMException)'))
        assert.strict.deepEqual(limits, [60000, 60000, 60000])
        assert.strict.deepEqual(srv.reqs.length, 3)
        assert.strict.deepEqual(fs.readdirSync(fdRoot), [])
    })

    for (let [name, numBad, msg] of [
        ['第3次成功者返回成功', 2, null],
        ['3次皆非2xx者回報最後一次之錯誤', 3, 'can not download file, status[503]: Busy 3'],
    ]) {
        it(`test downloadFile: 取消非2xx之本文永不完成時, 仍等待固定間隔後再次嘗試, ${name}`, async function() {
            let n = 0
            let numCancel = 0
            let fetchOri = globalThis.fetch
            globalThis.fetch = async() => {
                n++
                if (n > numBad) {
                    return new Response(body)
                }
                return {
                    ok: false,
                    status: 503,
                    statusText: `Busy ${n}`,
                    body: {
                        cancel: () => {
                            numCancel++
                            return new Promise(() => {})
                        },
                    },
                }
            }
            addUndo(() => {
                globalThis.fetch = fetchOri
            })
            let err = await Promise.race([
                msgOf(downloadFile('http://127.0.0.1:1/a.png', `${fdRoot}/a.png`)),
                new Promise((resolve) => setTimeout(() => resolve({ message: 'waiting' }), 2000).unref()),
            ])
            assert.strict.deepEqual(err && err.message, msg)
            assert.strict.deepEqual([n, numCancel, numWaits()], [3, numBad, 2])
            assert.strict.deepEqual(logs, Array.from({ length: numBad }, () => ['can not download file, status[503]']))
            assert.strict.deepEqual(fs.readdirSync(fdRoot), msg === null ? ['a.png'] : [])
        })
    }

    //useResponses, 以替身取代fetch, 依序交出gens所產生之回應(逾個數者取最後一個), 回傳取得請求次數之函數
    let useResponses = (gens) => {
        let n = 0
        let fetchOri = globalThis.fetch
        globalThis.fetch = async() => {
            n++
            return gens[Math.min(n, gens.length) - 1]()
        }
        addUndo(() => {
            globalThis.fetch = fetchOri
        })
        return () => n
    }

    for (let [name, gen, reason, text] of [
        ['204', () => new Response(null, { status: 204, statusText: 'No Content' }), 'status[204]', ': No Content'],
        ['205', () => new Response(null, { status: 205, statusText: 'Reset Content' }), 'status[205]', ': Reset Content'],
        ['200而本文0位元組', () => new Response('', { status: 200 }), 'empty response', ''],
        ['200而沒有本文', () => new Response(null, { status: 200 }), 'empty response', ''],
        ['206而本文0位元組', () => new Response('', { status: 206 }), 'empty response', ''],
    ]) {
        it(`test downloadFile: 回應為${name}時為失敗, 3次嘗試各輸出一列, 不寫出檔案, 既有之檔不變`, async function() {
            let num = useResponses([gen])
            let err = await msgOf(downloadFile('http://127.0.0.1:1/a.png?token=SECRET', `${fdRoot}/a.png`))
            assert.strict.deepEqual(err instanceof Error, true)
            assert.strict.deepEqual(err.message, `can not download file, ${reason}${text}`)
            assert.strict.deepEqual([num(), numWaits()], [3, 2])
            assert.strict.deepEqual(logs, [1, 2, 3].map(() => [`can not download file, ${reason}`]))
            assert.strict.deepEqual(fs.readdirSync(fdRoot), [])

            fs.writeFileSync(`${fdRoot}/a.png`, 'old', 'utf8')
            await msgOf(downloadFile('http://127.0.0.1:1/a.png', `${fdRoot}/a.png`))
            assert.strict.deepEqual(fs.readFileSync(`${fdRoot}/a.png`, 'utf8'), 'old')
            assert.strict.deepEqual(fs.readdirSync(fdRoot), ['a.png'])
        })
    }

    it('test downloadFile: 前兩次為204與本文0位元組而第3次有內容時, 返回成功並寫入該內容', async function() {
        let num = useResponses([() => new Response(null, { status: 204 }), () => new Response(''), () => new Response(body)])
        await downloadFile('http://127.0.0.1:1/a.png', `${fdRoot}/a.png`)
        assert.strict.deepEqual([num(), numWaits()], [3, 2])
        assert.strict.deepEqual(logs, [['can not download file, status[204]'], ['can not download file, empty response']])
        assert.ok(fs.readFileSync(`${fdRoot}/a.png`).equals(body))
    })

    it('test downloadFile: 本文只有1位元組, 或為200以外有內容之2xx時, 照常寫入', async function() {
        for (let [status, content] of [[200, 'x'], [201, 'ab'], [206, 'abc']]) {
            let num = useResponses([() => new Response(content, { status })])
            await downloadFile('http://127.0.0.1:1/a.png', `${fdRoot}/a.png`)
            assert.strict.deepEqual([status, num(), fs.readFileSync(`${fdRoot}/a.png`, 'utf8')], [status, 1, content])
        }
        assert.strict.deepEqual(logs, [])
    })

    it('test downloadFile: 網址不能解析或帶帳密時錯誤訊息與輸出不含網址與查詢字串', async function() {
        for (let [url, brief] of [['http://[bad/x?key=SECRET', '(TypeError ERR_INVALID_URL)'], ['/rel?key=SECRET', '(TypeError ERR_INVALID_URL)'], ['http://u:p@127.0.0.1:1/x?key=SECRET', '(TypeError)']]) {
            logs = []
            let err = await msgOf(downloadFile(url, `${fdRoot}/a.png`))
            assert.strict.deepEqual([url, err.message], [url, 'can not download file, invalid url'])
            assert.strict.deepEqual(err.cause, undefined)
            assert.strict.deepEqual(logs, logs3(brief))
        }
        assert.strict.deepEqual(fs.readdirSync(fdRoot), [])
    })

    it('test downloadFile: 嘗試次數與間隔皆明給wsemi之pmRetry, 不依賴其預設值', function() {
        assert.strict.deepEqual(runWiring('retry', fdRoot), { maxAttempts: 3, delayMs: 1000 })
    })

})
