import { fdPkg, msgNet, msgWrite, blocked, kpWrite, isAllowedUrl } from './lib/netGuard.mjs'
import fs from 'fs'
import path from 'path'
import _ from 'lodash-es'
import assert from 'assert'
import { spawn } from 'child_process'
import { pathToFileURL } from 'url'
import { keysFolder, cleanRoot, readHash } from './lib/runTools.mjs'
import { eq114115 } from './lib/genEqs.mjs'


//規格(sgud/rule/rulebook.md第7節R-TEST-01、R-TEST-02):
//1. 測試不得對外連線: 每個測試檔與test/lib內會載入src者第一行匯入test/lib/netGuard.mjs, 只放行http://127.0.0.1與http://localhost, 其餘以固定訊息拒絕而不送出
//2. 測試不得寫入套件根目錄之執行產物資料夾(<套件根>/_*): 由同一模組攔下, 測試之暫存一律置於test/_tmp/<案名>/
//各情境於test/_tmp內之套件複本以子行程執行, 其底層fetch與TCP連線為只記錄之替身(netRecord.mjs), 故守門失效時亦不會真的外連, 亦不會動到套件根目錄之產物
//對照組以不作用之守門取代netGuard.mjs, 證明同一情境於無守門時確會送出請求並寫入
//netRecord.mjs只供子行程載入, 不得由測試檔匯入: 循序執行時各測試檔共用行程, 會使他檔之本機請求亦不送出
describe('netGuard', function() {

    //msgRecord, netRecord.mjs之底層替身所回之訊息
    let msgRecord = 'recorded by test'

    //fdRoot, 本檔測試資料夾
    let fdRoot = './test/_tmp/netGuard'

    //reGuard, 測試檔與test/lib內檔案之第一行(只匯入, 或另取其匯出)
    let reGuard = /^import (\{ [\w, ]+ \} from )?'\.\/lib\/netGuard\.mjs'$/
    let reGuardLib = /^import (\{ [\w, ]+ \} from )?'\.\/netGuard\.mjs'$/

    //fds, 預設之資料夾名稱
    let fdsDefault = _.map(keysFolder, (k) => k.replace(/^fd(.)/, (m, c) => `_${c.toLowerCase()}`))

    //srcNoGuard, 不作用之守門, 匯出名稱同netGuard.mjs
    let srcNoGuard = `export let blocked = { fetch: 0, connect: 0, write: 0 }\n`

    //mkPkg, 建立套件複本(src與test/lib), 回傳其根目錄
    let mkPkg = (name, { useGuard = true, useSeed = false } = {}) => {
        let fd = `${fdRoot}/${name}`
        fs.cpSync('./src', `${fd}/src`, { recursive: true })
        fs.cpSync('./test/lib', `${fd}/test/lib`, { recursive: true })
        if (!useGuard) {
            fs.writeFileSync(`${fd}/test/lib/netGuard.mjs`, srcNoGuard, 'utf8')
        }
        if (useSeed) {
            _.each(fdsDefault, (v) => {
                fs.mkdirSync(`${fd}/${v}`)
                fs.writeFileSync(`${fd}/${v}/keep.json`, JSON.stringify(eq114115), 'utf8')
            })
        }
        return fd
    }

    //runChild, 於套件複本執行子行程之指定情境
    let runChild = (fd, scene) => new Promise((resolve, reject) => {
        let args = ['--import', pathToFileURL(path.resolve(fd, 'test/lib/netRecord.mjs')).href, path.resolve(fd, 'test/lib/netGuardChild.mjs'), scene]
        let p = spawn(process.execPath, args, { cwd: path.resolve(fd), windowsHide: true, timeout: 60000 })
        let out = ''
        let err = ''
        p.stdout.on('data', (v) => {
            out += v
        })
        p.stderr.on('data', (v) => {
            err += v
        })
        p.on('error', reject)
        p.on('close', (code) => {
            if (code !== 0) {
                reject(new Error(`child exit ${code}: ${err}`))
                return
            }
            resolve(JSON.parse(out))
        })
    })

    //artifacts, 套件複本根目錄內之_*項目
    let artifacts = (fd) => fs.readdirSync(fd).filter((v) => v.startsWith('_')).sort()

    //rs, 各情境之結果
    let rs = {}

    before(async function() {
        this.timeout(120000)
        fs.rmSync(fdRoot, { recursive: true, force: true })
        await Promise.all(_.map([true, false], async(useGuard) => {
            let k = useGuard ? 'on' : 'off'
            let fdNet = mkPkg(`${k}-net`, { useGuard })
            let fdFresh = mkPkg(`${k}-fresh`, { useGuard })
            let fdSeeded = mkPkg(`${k}-seeded`, { useGuard, useSeed: true })
            let hash = () => _.map(fdsDefault, (v) => (fs.existsSync(`${fdSeeded}/${v}`) ? readHash(`${fdSeeded}/${v}`) : null))
            let hashBefore = hash()
            let [rNet, rFresh, rSeeded] = await Promise.all([runChild(fdNet, 'net'), runChild(fdFresh, 'fresh'), runChild(fdSeeded, 'seeded')])
            rs[k] = { net: rNet, fresh: { ...rFresh, artifacts: artifacts(fdFresh) }, seeded: { ...rSeeded, hashBefore, hashAfter: hash() } }
        }))
    })

    after(function() {
        cleanRoot(fdRoot)
        let fp = path.join(fdPkg, '_netGuardProbe') //僅於守門失效時存在
        if (fs.existsSync(fp)) {
            fs.rmSync(fp, { recursive: true, force: true })
        }
    })

    //urlQuery, urlPic, 預設funDownload之查詢網址與預設funAdd之第1個圖檔網址
    let urlQuery = 'https://scweb.cwa.gov.tw/zh-tw/earthquake/ajaxhandler'
    let urlPic = 'https://scweb.cwa.gov.tw/webdata/'

    describe('連線', function() {

        it('test netGuard: 預設funDownload與預設funAdd對氣象署網址之請求全被拒絕, 沒有任何請求或連線到達底層', function() {
            let r = rs.on.net.download
            assert.strict.deepEqual(r.reqsQuery, [urlQuery])
            assert.strict.deepEqual(r.reqsPic.map((v) => v.startsWith(urlPic)), [true, true, true]) //第1個圖檔之3次嘗試
            assert.strict.deepEqual(r.blocked, { fetch: 4, connect: 0, write: 0 })
            assert.strict.deepEqual(r.sent, { fetch: [], connect: [] })
            assert.strict.deepEqual([r.cancel !== '', r.failed.length], [true, 1])
        })

        it('test netGuard: 對照, 無守門時同一情境之請求全部到達底層', function() {
            let r = rs.off.net.download
            assert.strict.deepEqual(r.sent.fetch, [...r.reqsQuery, ...r.reqsPic])
            assert.strict.deepEqual(r.sent.fetch.length, 4)
        })

        it('test netGuard: http、https、tls與net對外部主機之連線亦被拒絕而不送出, 本機照放行', function() {
            let r = rs.on.net
            assert.strict.deepEqual(r.external, [msgNet, msgNet, msgNet, msgNet])
            assert.strict.deepEqual(r.numExternal, { blocked: 4, sent: 0 })
            assert.strict.deepEqual(r.local, [msgRecord, msgRecord, msgRecord, msgRecord])
            assert.strict.deepEqual(r.sent, { fetch: ['http://127.0.0.1:1/x', 'http://localhost:1/x'], connect: ['127.0.0.1', 'localhost'] })
        })

        it('test netGuard: 以解析後之主機名判定放行, 形似本機之外部網址不放行, 不能解析者交由fetch自行拒絕', function() {
            let r = _.map([
                'http://127.0.0.1:8000/a',
                'http://localhost:8000/a',
                new URL('http://127.0.0.1:8000/a'),
                'http://[bad/x',
                '/rel',
                urlQuery,
                new URL(urlQuery),
                new Request(urlQuery),
                'http://127.0.0.1.example.invalid/a',
                'http://127.0.0.1:8000@example.invalid/a',
                'https://127.0.0.1:8000/a',
                'http://example.invalid/?u=http://127.0.0.1:8000',
            ], isAllowedUrl)
            assert.strict.deepEqual(r, [true, true, true, true, true, false, false, false, false, false, false, false])
        })

    })

    describe('寫檔', function() {

        it('test netGuard: 未給opt而預設資料夾皆不存在時, 不於套件根目錄建立任何_*資料夾', function() {
            assert.strict.deepEqual(rs.on.fresh.artifacts, [])
            assert.strict.deepEqual([rs.on.fresh.msg !== '', rs.on.fresh.numWrite > 0], [true, true])
        })

        it('test netGuard: 對照, 無守門時同一情境於套件根目錄建立預設資料夾', function() {
            assert.strict.deepEqual(rs.off.fresh, { msg: '', numWrite: 0, artifacts: _.without(fdsDefault, '_tagRemove').sort() })
        })

        it('test netGuard: 預設資料夾皆已存在且下載成功時, 其內既有檔案逐位元組不變且不增不減', function() {
            assert.strict.deepEqual(rs.on.seeded.hashAfter, rs.on.seeded.hashBefore)
            assert.strict.deepEqual(rs.on.seeded.numWrite > 0, true)
        })

        it('test netGuard: 對照, 無守門時同一情境清空並覆寫既有之預設資料夾', function() {
            let i = fdsDefault.indexOf('_dwAttime')
            assert.strict.deepEqual(rs.off.seeded.hashBefore[i].length, 1)
            assert.strict.deepEqual(rs.off.seeded.hashAfter[i].map((v) => v.split(':')[0]), ['114116.json'])
        })

        //callAll, 以fp為寫入對象逐一呼叫fs各寫入類函數之三種形式, 回傳各次之錯誤訊息(未失敗者為null)
        let callAll = async(fp, fpOther) => {
            let r = {}
            for (let [name, inds] of Object.entries(kpWrite)) {
                for (let i of inds) {
                    let args = inds.length > 1 || i === 1 ? [fpOther, fpOther] : [fp]
                    args[i] = fp
                    if (name === 'writeFile' || name === 'appendFile') {
                        args.push('x')
                    }
                    if (name === 'open') {
                        args.push('w')
                    }
                    if (name === 'chmod') {
                        args.push(0o666)
                    }
                    if (name === 'utimes') {
                        args.push(1, 1)
                    }
                    let msg = async(f) => {
                        try {
                            await f()
                            return null
                        }
                        catch (err) {
                            return err.message
                        }
                    }
                    if (fs[`${name}Sync`]) {
                        r[`${name}Sync/${i}`] = await msg(() => fs[`${name}Sync`](...args))
                    }
                    if (fs.promises[name]) {
                        r[`promises.${name}/${i}`] = await msg(() => fs.promises[name](...args))
                    }
                    r[`${name}/${i}`] = await msg(() => {
                        if (name === 'createWriteStream') {
                            return fs[name](...args)
                        }
                        return new Promise((resolve, reject) => {
                            fs[name](...args, (err) => (err ? reject(err) : resolve()))
                        })
                    })
                }
            }
            return r
        }

        it('test netGuard: fs各寫入、建立、改名與刪除函數(同步、回呼、promises)對套件根目錄之_*皆以固定訊息拒絕', async function() {
            //對象為不存在之名稱, 守門失效時亦不動到既有產物
            let fp = path.join(fdPkg, '_netGuardProbe')
            let fpOther = `${fdRoot}/none/x`
            let n = blocked.write
            let rsErr = { ...await callAll(fp, fpOther), ...await callAll('./_netGuardProbe/a.txt', fpOther) }
            assert.strict.deepEqual(_.uniq(Object.values(rsErr)), [msgWrite], JSON.stringify(rsErr))
            assert.strict.deepEqual(Object.keys(rsErr).length, 52)
            assert.strict.deepEqual(blocked.write - n, 52 * 2)
            assert.strict.deepEqual(fs.existsSync(fp), false)
        })

        it('test netGuard: 其他位置之寫入與套件根目錄_*之讀取不受影響', async function() {
            let n = blocked.write
            let fd = `${fdRoot}/ok/_dwAttime`
            fs.mkdirSync(fd, { recursive: true })
            fs.writeFileSync(`${fd}/a.txt`, 'a', 'utf8')
            await fs.promises.rename(`${fd}/a.txt`, `${fd}/b.txt`)
            await new Promise((resolve, reject) => fs.unlink(`${fd}/b.txt`, (err) => (err ? reject(err) : resolve())))
            assert.strict.deepEqual(fs.readdirSync(fd), [])
            let fp = path.join(fdPkg, '_netGuardProbe')
            assert.throws(() => fs.openSync(fp, 'r'), { code: 'ENOENT' })
            assert.throws(() => fs.readFileSync(fp), { code: 'ENOENT' })
            assert.strict.deepEqual(blocked.write - n, 0)
        })

    })

    describe('匯入', function() {

        //isGuarded, 第一行是否即為指定之匯入
        let isGuarded = (c, re) => re.test(c.split(/\r?\n/)[0])

        it('test netGuard: 掃描本身可辨別漏匯入、匯入於其後各行、註解掉者與CRLF', function() {
            let line = `import './lib/netGuard.mjs'`
            let r = _.map([
                `${line}\nimport fs from 'fs'\n`,
                `${line}\r\nimport fs from 'fs'\r\n`,
                `import { blocked, fdPkg } from './lib/netGuard.mjs'\nimport fs from 'fs'\n`,
                `import fs from 'fs'\n`,
                `import fs from 'fs'\n${line}\n`,
                `//${line}\nimport fs from 'fs'\n`,
                `import './lib/netGuardOther.mjs'\n`,
                '',
            ], (c) => isGuarded(c, reGuard))
            assert.strict.deepEqual(r, [true, true, true, false, false, false, false, false])
        })

        it('test netGuard: test內每個測試檔之第一行皆匯入守門', function() {
            let fns = fs.readdirSync(path.join(fdPkg, 'test')).filter((v) => v.endsWith('.test.mjs'))
            assert.ok(fns.length >= 13 && fns.includes('unit-fsError.test.mjs'), `掃描範圍異常: ${fns.length}`)
            let r = fns.filter((v) => !isGuarded(fs.readFileSync(path.join(fdPkg, 'test', v), 'utf8'), reGuard))
            assert.strict.deepEqual(r, [])
        })

        it('test netGuard: test/lib內會載入src者(含以子行程執行者)之第一行皆匯入守門', function() {
            let fns = fs.readdirSync(path.join(fdPkg, 'test/lib')).filter((v) => {
                return v !== 'netGuard.mjs' && fs.readFileSync(path.join(fdPkg, 'test/lib', v), 'utf8').includes('../../src/')
            })
            assert.strict.deepEqual(fns.sort(), ['cwdChild.mjs', 'netGuardChild.mjs', 'parseDataChild.mjs', 'runTools.mjs', 'wiringChild.mjs'])
            let r = fns.filter((v) => !isGuarded(fs.readFileSync(path.join(fdPkg, 'test/lib', v), 'utf8'), reGuardLib))
            assert.strict.deepEqual(r, [])
        })

    })

})
