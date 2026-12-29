import './lib/netGuard.mjs'
import fs from 'fs'
import path from 'path'
import sharp from 'sharp'
import assert from 'assert/strict'
import cropPic from '../src/cropPic.mjs'
import { restoreAll, cleanRoot, isUnder, mockFail, assertFixedErr } from './lib/runTools.mjs'


//規格(sgud/rule/rulebook.md第3節R-FSE-11): cropPic之讀檔、裁切與寫檔失敗時各拋固定訊息之錯誤(不帶路徑與原錯誤訊息, 讀寫檔之系統錯誤碼設於code); 寫檔為原子寫入, 失敗時既有之檔不變且不留暫存檔
describe('cropPic', function() {

    //fdRoot, 本檔測試資料夾
    let fdRoot = './test/_tmp/cropPic'

    let fpIn = `${fdRoot}/in.png`
    let fpOut = `${fdRoot}/out.png`

    beforeEach(async function() {
        fs.rmSync(fdRoot, { recursive: true, force: true })
        fs.mkdirSync(fdRoot, { recursive: true })
        await sharp({ create: { width: 40, height: 30, channels: 3, background: { r: 10, g: 200, b: 30 } } }).png().toFile(fpIn)
    })

    afterEach(restoreAll)

    after(function() {
        cleanRoot(fdRoot)
    })

    //errOf, 裁切失敗之錯誤物件, 未失敗者為null
    let errOf = () => cropPic(fpIn, fpOut, 5, 6, 20, 10).then(() => null, (err) => err)

    it('test cropPic: 裁切指定範圍存為新檔, 覆寫既有之檔, 不留其他檔', async function() {
        fs.writeFileSync(fpOut, 'old', 'utf8')
        await cropPic(fpIn, fpOut, 5, 6, 20, 10)
        let { width, height } = await sharp(fs.readFileSync(fpOut)).metadata()
        assert.deepEqual([width, height], [20, 10])
        assert.deepEqual(fs.readdirSync(fdRoot).sort(), ['in.png', 'out.png'])
    })

    it('test cropPic: 來源檔不存在時為固定訊息並帶code', async function() {
        fs.rmSync(fpIn)
        assertFixedErr([await errOf()], 'failed to read picture file', 'ENOENT', 'in.png')
        assert.deepEqual(fs.readdirSync(fdRoot), [])
    })

    it('test cropPic: 來源不是圖檔或尺寸小於裁切範圍時為固定訊息, 不寫檔', async function() {
        fs.writeFileSync(fpIn, 'not a picture', 'utf8')
        assertFixedErr([await errOf()], 'failed to crop picture', undefined, 'in.png')
        await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 1, g: 2, b: 3 } } }).png().toFile(fpIn)
        assertFixedErr([await errOf()], 'failed to crop picture', undefined, 'in.png')
        assert.deepEqual(fs.readdirSync(fdRoot), ['in.png'])
    })

    it('test cropPic: 寫檔失敗(磁碟滿)時為固定訊息並帶code, 既有之檔不變且不留暫存檔', async function() {
        fs.writeFileSync(fpOut, 'old', 'utf8')
        let m = mockFail('writeFileSync', (p) => isUnder(p, fdRoot) && path.basename(p).includes('out.png'), 'ENOSPC')
        let err = await errOf()
        assert.ok(m.hit() >= 1, '替身須實際被呼叫')
        m.restore()
        assertFixedErr([err], 'failed to write picture file', 'ENOSPC', 'out.png')
        assert.deepEqual(fs.readFileSync(fpOut, 'utf8'), 'old')
        assert.deepEqual(fs.readdirSync(fdRoot).sort(), ['in.png', 'out.png'])
    })

    it('test cropPic: 目的之上層資料夾不存在時為固定訊息, 不建立資料夾', async function() {
        let err = await cropPic(fpIn, `${fdRoot}/missing/out.png`, 5, 6, 20, 10).then(() => null, (e) => e)
        assertFixedErr([err], 'failed to write picture file', 'ENOENT', 'out.png')
        assert.deepEqual(fs.existsSync(`${fdRoot}/missing`), false)
    })

})
