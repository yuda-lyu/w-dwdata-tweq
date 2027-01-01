import './lib/netGuard.mjs'
import fs from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'
import { spawnSync } from 'child_process'
import _ from 'lodash-es'
import assert from 'assert/strict'
import WDwdataTweq from '../src/WDwdataTweq.mjs'
import { restoreAll, cleanRoot, mkJunction, readTree } from './lib/runTools.mjs'


//規格(sgud/rule/rulebook.md第8節R-DOC-01): README〈建立時之拒絕訊息〉之表逐列與實際訊息逐字相同, 〈執行中之錯誤訊息〉之表與src及w-dwdata-builder內之固定訊息互相一致, 各範例實際執行之輸出與所載相同
describe('readme', function() {

    //fdRoot, 本檔測試資料夾
    let fdRoot = './test/_tmp/readme'

    let readme = fs.readFileSync('./README.md', 'utf8').replace(/\r\n/g, '\n')

    afterEach(restoreAll)

    after(function() {
        cleanRoot(fdRoot)
    })

    //sectionOf, 取README內標題title(含井號)至下一個標題之文字
    let sectionOf = (title) => {
        let s = `\n${readme}`.split(`\n${title}\n`)
        assert.equal(s.length, 2, `${title}須恰有1處`)
        return s[1].split(/\n#{2,3} /)[0]
    }

    //msgsOf, 取表格首欄以反引號括住之各訊息
    let msgsOf = (title) => _.flatMap(sectionOf(title).split('\n').filter((v) => v.startsWith('| `')), (v) => {
        return [...v.split(' | ')[0].matchAll(/`([^`]+)`/g)].map((m) => m[1].replaceAll('\\|', '|')) //表格內之直線以\|表示
    })

    //fdsOf, base內之七個工作資料夾(不建立)
    let keysFolder = ['fdTagRemove', 'fdDwAttime', 'fdDwCurrent', 'fdResult', 'fdResultTemp', 'fdTaskCpActualSrc', 'fdTaskCpSrc']
    let fdsOf = (base) => _.zipObject(keysFolder, keysFolder.map((k) => `${base}/${k}`))

    //rejects, 各訊息之造法: 於base內備妥夾具, 回傳欲改之選項kp、整個opt或起日dayStart; created為拒絕時已建立部分資料夾者
    let rejects = {
        'invalid dayStart: must be a valid day in YYYY-MM-DD': () => ({ dayStart: '2025-02-30' }),
        'invalid opt: must be a readable object': () => ({ opt: [] }),
        'invalid opt.timeToleranceRemove: must be a non-negative integer': () => ({ kp: { timeToleranceRemove: '1h' } }),
        'invalid opt.keyId: must be a non-empty string': () => ({ kp: { keyId: ' ' } }),
        'invalid opt.fdResult: must be a non-empty string': () => ({ kp: { fdResult: '' } }),
        'invalid opt.fdResult: must be a non-blank string': () => ({ kp: { fdResult: '  ' } }),
        'invalid opt.fdResult: must not contain a NUL character': (base) => ({ kp: { fdResult: `${base}/a\0` } }),
        'invalid opt.fdResult: must not contain a blank path segment': (base) => ({ kp: { fdResult: `${base}/a/ /b` } }),
        'invalid opt.fdResult: must not contain a name that is reserved on Windows or ends with a dot or space': (base) => ({ kp: { fdResult: `${base}/con` }, win: true }),
        'invalid opt.fdResult: must not contain a name with control characters or <>:"|?*': (base) => ({ kp: { fdResult: `${base}/a<b` }, win: true }),
        'invalid opt.fdResult: must not contain a parent folder name with control characters or <>:"|?*': (base) => ({ kp: { fdResult: `${base}/a<b/c` }, win: true }),
        'invalid opt.funAdd: must be a function': () => ({ kp: { funAdd: 'x' } }),
        'invalid working folders: they must be paths whose real location can be read': (base) => {
            mkJunction(`${base}/none`, `${base}/fdResult`)
            return {}
        },
        'invalid working folders: they must not be the same or contain one another': (base) => ({ kp: { fdResult: `${base}/fdDwCurrent/sub` } }),
        'invalid fdDwCurrent: must not be a symbolic link or junction': (base) => {
            fs.mkdirSync(`${base}/out`)
            mkJunction(`${base}/out`, `${base}/fdDwCurrent`)
            return {}
        },
        'invalid fdResult: can not be created or used as a folder': (base) => {
            fs.writeFileSync(`${base}/fdResult`, 'x', 'utf8')
            return { created: true }
        },
    }

    it('test readme: 〈建立時之拒絕訊息〉之表所列者與本檔各案一致', function() {
        assert.deepEqual(msgsOf('### 建立時之拒絕訊息'), _.keys(rejects))
    })

    _.each(_.keys(rejects), (msg, i) => {
        it(`test readme: 建立時之拒絕訊息與實際逐字相同, 不呼叫處理函數: ${msg}`, async function() {
            let base = `${fdRoot}/reject-${i}`
            fs.rmSync(base, { recursive: true, force: true })
            fs.mkdirSync(base, { recursive: true })
            let { dayStart = '2025-01-01', opt, kp, created = false, win = false } = rejects[msg](base)
            if (win && process.platform !== 'win32') {
                this.skip() //其他平台為合法名稱
            }
            let calls = 0
            let f = async() => {
                calls++
                return []
            }
            let before = readTree(base)
            let err = await WDwdataTweq(dayStart, '2025-12-31', opt || { ...fdsOf(base), useShowLog: false, funDownload: f, funGetCurrent: f, ...kp }).then(() => null, (e) => e)
            assert.deepEqual([err && err.message, calls], [msg, 0])
            //除資料夾建不起來者外, 不建立任何資料夾
            assert.deepEqual(_.isEqual(readTree(base), before), !created)
        })
    })

    it('test readme: 〈執行中之錯誤訊息〉之表與src及w-dwdata-builder內之固定訊息互相一致', function() {

        //codeOf, 資料夾內各檔之程式碼(不含整列註解)
        let codeOf = (fd) => fs.readdirSync(fd).filter((fn) => fn.endsWith('.mjs')).map((fn) => fs.readFileSync(`${fd}/${fn}`, 'utf8')).join('\n')
            .split(/\r?\n/).filter((v) => !/^\s*(\/\/|\*|\/\*)/.test(v)).join('\n')
        let code = codeOf('./src')

        //raws, 以各固定訊息之起首字樣取得之字串
        let raws = _.uniq([...code.matchAll(/(['`])((?:failed to|invalid|result folder|can not) (?:(?!\1).)*)\1/g)].map((m) => m[2]))

        //names, 含插值者對應於表內之寫法
        /* eslint-disable no-template-curly-in-string */
        let names = {
            'can not download file, status[${res.status}]: ${res.statusText}': 'can not download file, status[404]: Not Found',
        }

        //msgsBuilder, 由w-dwdata-builder讀取fdDwCurrent時拋出者: 其程式碼內之寫法與表內之寫法, 寫法須確實存在於所裝版本
        let msgsBuilder = {
            'failed to list ${name}': 'failed to list fdDwCurrent',
            'failed to read ${name}': 'failed to read fdDwCurrent',
            'invalid ${name}: must not contain a symbolic link or junction': 'invalid fdDwCurrent: must not contain a symbolic link or junction',
        }
        let codeBuilder = codeOf('./node_modules/w-dwdata-builder/src')
        assert.deepEqual(_.keys(msgsBuilder).filter((v) => !codeBuilder.includes(`\`${v}\``)), [])

        //others, 不出現於error事件者: 建立時之拒絕訊息, 只輸出至console者, 及由外層改以他訊息拋出者
        let others = [
            'invalid dayStart: must be a valid day in YYYY-MM-DD',
            'invalid dayEnd: must be a valid day in YYYY-MM-DD',
            'invalid working folders: they must not be the same or contain one another',
            'invalid working folders: they must be paths whose real location can be read',
            'invalid ${name}: can not be created or used as a folder',
            'invalid ${name}: must not be a symbolic link or junction',
            'can not download file${brief}',
            'failed to create folder',
            'invalid fd: must be a folder or not exist',
        ]
        /* eslint-enable no-template-curly-in-string */

        let msgs = [..._.difference(raws, others).map((v) => names[v] || v), ..._.values(msgsBuilder)]
        assert.deepEqual(msgsOf('### 執行中之錯誤訊息').sort(), msgs.sort())
    })

    //examples, 各範例所在之標題
    _.each(['## 用法', '### 主鍵值'], (title, i) => {
        it(`test readme: 〈${title.replace(/^#+ /, '')}〉之範例於空資料夾實際執行, 輸出與所載相同`, function() {
            this.timeout(60000)

            //codes, 恰有1段程式
            let codes = [...sectionOf(title).matchAll(/```alias\n([\s\S]*?)```/g)].map((m) => m[1])
            assert.equal(codes.length, 1)
            let wants = [...codes[0].matchAll(/^\s*\/\/ => (.*)$/gm)].map((m) => m[1])
            assert.ok(wants.length >= 1)

            //以本庫src取代套件名, 並先匯入守門
            let name = `'w-dwdata-tweq/src/WDwdataTweq.mjs'`
            assert.equal(codes[0].split(name).length, 2)
            let toUrl = (fp) => `'${pathToFileURL(path.resolve(fp)).href}'`
            let code = `import ${toUrl('./test/lib/netGuard.mjs')}\n${codes[0].replace(name, () => toUrl('./src/WDwdataTweq.mjs'))}`

            let fd = `${fdRoot}/example-${i}`
            fs.rmSync(fd, { recursive: true, force: true })
            fs.mkdirSync(fd, { recursive: true })
            fs.writeFileSync(`${fd}/run.mjs`, code, 'utf8')
            let r = spawnSync(process.execPath, ['run.mjs'], { cwd: fd, encoding: 'utf8', windowsHide: true, timeout: 50000 })
            assert.deepEqual([r.status, r.stderr], [0, ''])
            assert.deepEqual(r.stdout.trim().split(/\r?\n/), wants)
        })
    })

})
