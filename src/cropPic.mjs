import fs from 'fs'
import sharp from 'sharp'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'
import fsWriteBufferAtomic from 'wsemi/src/fsWriteBufferAtomic.mjs'


//cropPic, 自圖檔fpIn裁切指定範圍存為fpOut(上層資料夾須已存在), 讀檔、裁切與寫檔失敗時各拋固定訊息之錯誤(不帶路徑與原錯誤訊息, 讀寫檔之系統錯誤碼設於code)
let cropPic = async (fpIn, fpOut, left, top, width, height) => {

    //注意sharp須改使用buff處理, 否則會鎖死檔案
    // await sharp(fpIn, {
    //     animated: false, //設定非動畫
    // })
    //     .extract({ left, top, width, height })
    //     .toFile(fpOut)

    //buffIn
    let buffIn = null
    try {
        buffIn = fs.readFileSync(fpIn)
    }
    catch (err) {
        chkFsResult({ error: err }, 'failed to read picture file')
    }

    //輸入buffIn, 輸出buffOut
    let buffOut = null
    try {
        buffOut = await sharp(buffIn, {
            animated: false, //設定非動畫
        })
            .extract({ left, top, width, height })
            // .toFile(fpOut)
            .toBuffer()
    }
    catch (err) {
        throw new Error('failed to crop picture')
    }

    //writeFile, 原子寫入(同資料夾暫存檔再改名)
    chkFsResult(fsWriteBufferAtomic(fpOut, buffOut, { createParent: false }), 'failed to write picture file')

}


export default cropPic
