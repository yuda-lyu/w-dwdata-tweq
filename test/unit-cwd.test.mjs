import './lib/netGuard.mjs'
import fs from 'fs'
import path from 'path'
import { spawnSync } from 'child_process'
import _ from 'lodash-es'
import assert from 'assert/strict'
import { treeOfPics, readTree, readCurrent, resOf } from './lib/runTools.mjs'


//規格(sgud/rule/rulebook.md第6節R-OPT-05): 工作資料夾於呼叫當下定案為絕對路徑, 呼叫後使用端改變工作目錄者, 各階段仍只操作呼叫當下所指之資料夾
//切換工作目錄只於子行程(test/lib/cwdChild.mjs)內為之; 氣象署查詢為替身, 圖檔取自本機假伺服器, 不連外部網站
describe('cwd', function() {

    let fdRoot = path.resolve('./test/_tmp/cwd')
    let fpChild = path.resolve('./test/lib/cwdChild.mjs')

    after(function() {
        fs.rmSync(fdRoot, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }) //曾作子行程工作目錄之夾, 子行程結束後短時間內可能刪不掉
    })

    //names, 各工作資料夾之預設名稱
    let names = {
        fdTagRemove: '_tagRemove',
        fdDwAttime: '_dwAttime',
        fdDwCurrent: '_dwCurrent',
        fdResult: '_result',
        fdResultTemp: '_resultTemp',
        fdTaskCpActualSrc: '_taskCpActualSrc',
        fdTaskCpSrc: '_taskCpSrc',
    }

    //write, 於fd寫入前次之數據與結果
    let write = (fd, ids, ml) => {
        _.each(names, (name) => {
            fs.mkdirSync(path.join(fd, name), { recursive: true })
        })
        _.each(ids, (id) => {
            fs.writeFileSync(path.join(fd, names.fdDwCurrent, `${id}.json`), JSON.stringify({ id, ml }), 'utf8')
            fs.mkdirSync(path.join(fd, names.fdResult, id))
            fs.writeFileSync(path.join(fd, names.fdResult, id, 'old.txt'), ml, 'utf8')
        })
    }

    //snap, 資料夾內全部項目之相對路徑與各檔內容
    let snap = (fd) => _.map(readTree(fd), (v) => [v, v.endsWith('/') ? '' : fs.readFileSync(path.join(fd, v), 'utf8')])

    _.each({
        '為相對路徑': () => _.mapValues(names, (v) => `./${v}`),
        '未給(用預設之相對路徑)': () => ({}),
        '為絕對路徑': (fdA) => _.mapValues(names, (v) => path.join(fdA, v)),
    }, (genOpt, name) => {

        it(`test cwd: 資料夾${name}而呼叫後改變工作目錄時, 預設之下載、新增、變更、刪除與待刪標記皆於呼叫當下之資料夾, 所切換到者不變`, function() {
            let fdA = path.join(fdRoot, name, 'a')
            let fdB = path.join(fdRoot, name, 'b')
            fs.rmSync(path.join(fdRoot, name), { recursive: true, force: true })
            write(fdA, ['114115', '114117'], '1.1')
            write(fdB, ['114115', '114117', '114118'], '9.9') //同名項目而內容不同
            let before = snap(fdB)

            //115變更, 116新增, 117不在清單內而刪除
            let opt = { ...genOpt(fdA), timeToleranceRemove: 3600000 }
            let r = spawnSync(process.execPath, [fpChild, fdA, fdB, JSON.stringify(opt), JSON.stringify([[116, '2.2'], [115, '3.3']])], { windowsHide: true, encoding: 'utf8', timeout: 60000 })
            assert.equal(r.status, 0, r.stderr)
            assert.deepEqual(JSON.parse(r.stdout), { result: resOf({ add: ['114116'], modify: ['114115'], remove: ['114117'] }), errors: [] })

            assert.deepEqual(snap(fdB), before, '呼叫後所切換到之資料夾不得改變')
            let fds = _.mapValues(names, (v) => path.join(fdA, v))
            assert.deepEqual(fs.readdirSync(fds.fdDwAttime).sort(), ['114115.json', '114116.json'])
            assert.deepEqual(readCurrent(fds.fdDwCurrent), { 114115: '3.3', 114116: '2.2' })
            assert.deepEqual(readTree(fds.fdResult), treeOfPics('114115', '114116'))
            assert.deepEqual(readTree(fds.fdResultTemp), [])
            assert.equal(fs.readdirSync(fds.fdTagRemove).length, 1)
        })

    })

})
