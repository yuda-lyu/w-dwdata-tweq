//本模組判定結果資料夾位置之項目種類, 供預設funRemove、funAdd與funModify於刪除或替換前判定
//不存在、是實體資料夾、不是實體資料夾、判不出四者須分開: 判不出者不得當成另外三者而繼續刪除、建立或改名
import fs from 'fs'
import fsIsFolderCore from 'wsemi/src/fsIsFolderCore.mjs'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'


//msgCheck, 判不出時之固定訊息
let msgCheck = 'failed to check result folder'


//isMissing, 查詢錯誤是否代表該路徑沒有項目(上層非資料夾時Windows回ENOENT, 其他平台回ENOTDIR)
let isMissing = (err) => {
    return err.code === 'ENOENT' || err.code === 'ENOTDIR'
}


//getResultKind, 回傳'none'(不存在)、'folder'(實體資料夾)或'other'(存在而非實體資料夾: 檔案、符號連結、junction含掛載點型者)
//查詢失敗而判不出者拋固定訊息之錯誤(原錯誤帶系統錯誤碼者設於code)
let getResultKind = (fd) => {

    //存在與否以lstat判定(不跟隨連結, 目標已不存在之連結亦為存在)
    try {
        fs.lstatSync(fd)
    }
    catch (err) {
        if (isMissing(err)) {
            return 'none'
        }
        chkFsResult({ error: err }, msgCheck)
    }

    //fail, 型別查詢中拋出之錯誤: wsemi之fsIsFolder於查詢失敗時一律回false(與「不是資料夾」同值), 故以其Core注入記錄錯誤之fs以分辨
    let fail = null
    let watch = (name, fun) => {
        return (...args) => {
            try {
                return fun(...args)
            }
            catch (err) {
                fail = { name, err }
                throw err
            }
        }
    }

    //isFolder
    let isFolder = fsIsFolderCore(fd, {
        fs: {
            statSync: fs.statSync, //Core要求提供, 未給followLink時不呼叫
            lstatSync: watch('lstat', (...args) => fs.lstatSync(...args)),
            realpathSync: watch('realpath', (...args) => fs.realpathSync.native(...args)),
            readdirSync: watch('readdir', (...args) => fs.readdirSync(...args)),
        },
    })
    if (isFolder) {
        return 'folder'
    }

    //check
    if (fail !== null) {
        if (!isMissing(fail.err)) {
            chkFsResult({ error: fail.err }, msgCheck)
        }
        if (fail.name === 'lstat') {
            return 'none' //兩次查詢之間項目已消失; 其他查詢回不存在者(項目仍在而所指之處不存在)仍屬非實體資料夾
        }
    }

    return 'other'
}


export default getResultKind
