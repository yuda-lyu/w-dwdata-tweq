import './lib/netGuard.mjs'
import fs from 'fs'
import _ from 'lodash-es'
import assert from 'assert'
import { eq114115, eq114116 } from './lib/genEqs.mjs'
import { restoreAll, cleanRoot, initFolders, seedCurrent, readTree, funDownloadOf, run, resOf } from './lib/runTools.mjs'


//規格(sgud/rule/rulebook.md第1節R-WS-01; wsemi列舉函數之第2參數為opt, 未給opt.levelLimit即窮舉全部層級):
//預設funGetCurrent(src/readDataItems.mjs)僅列fdDwCurrent第1層之項目(opt.levelLimit為1), 其子資料夾內之檔案不列入
describe('levelLimit', function() {

    //fdRoot, 本檔測試資料夾
    let fdRoot = './test/_tmp/levelLimit'

    afterEach(restoreAll)

    after(function() {
        cleanRoot(fdRoot)
    })

    it('WDwdataTweq: 預設funGetCurrent只列fdDwCurrent第1層之數據檔, 其子資料夾內檔名與主鍵值相符之數據檔不列入', async () => {

        //前次數據: 第1層之114115.json, 與子資料夾stray及其內第2層之114116.json
        let fds = initFolders(`${fdRoot}/c1`)
        seedCurrent(fds, eq114115)
        fs.mkdirSync(`${fds.fdDwCurrent}/stray`)
        fs.writeFileSync(`${fds.fdDwCurrent}/stray/${eq114116.id}.json`, JSON.stringify(eq114116), 'utf8')

        let r = await run(fds, { funDownload: funDownloadOf(fds, eq114115, eq114116), funAdd: async() => {} })

        //numGetCurrent, funGetCurrent交出之項目數
        let numGetCurrent = _.get(_.find(r.evsAll, (v) => v.event === 'proc-callfun-getCurrent' && v.msg === 'done'), 'num')

        //spec: 只列第1層, 第2層之114116不得視為前次數據, 故判為新增; 全部成功後完全同步, 子資料夾不留
        assert.strict.deepEqual(numGetCurrent, 1)
        assert.strict.deepEqual(r.res, resOf({ add: [eq114116.id], same: 1 }))
        assert.strict.deepEqual(readTree(fds.fdDwCurrent), [`${eq114115.id}.json`, `${eq114116.id}.json`])
    })

})
