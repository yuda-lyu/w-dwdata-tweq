//本模組供預設funAdd與funModify以「先成功、後替換」更新結果資料夾: 新內容先於暫存資料夾產出, 全部成功後才以改名替換目標資料夾, 任一步失敗時目標資料夾之既有內容不變
//拋出之錯誤皆為固定訊息(原錯誤帶系統錯誤碼者另設於code); funBuild拋出之錯誤原樣拋出
import fs from 'fs'
import path from 'path'
import fsCopyFolder from 'wsemi/src/fsCopyFolder.mjs'
import fsDeleteFolder from 'wsemi/src/fsDeleteFolder.mjs'
import fsRenameFolderSafe from 'wsemi/src/fsRenameFolderSafe.mjs'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'
import getResultKind from './getResultKind.mjs'


//makeFolder, 資料夾不存在時建立(含上層), 已為資料夾(含指向資料夾之連結)者視為成功
let makeFolder = (fd, msg) => {
    try {
        fs.mkdirSync(fd, { recursive: true })
    }
    catch (err) {
        chkFsResult({ error: err }, msg)
    }
}


//makeTempFolder, 於fdParent內建立名稱唯一之暫存資料夾
let makeTempFolder = (fdParent, prefix, msg) => {
    makeFolder(fdParent, msg)
    let fd = null
    try {
        fd = fs.mkdtempSync(`${fdParent}/${prefix}`)
    }
    catch (err) {
        chkFsResult({ error: err }, msg)
    }
    return fd
}


//chkTarget, 目標須為實體資料夾或不存在(getResultKind判定, 判不出者其拋錯), 為檔案或連結(含掛載點型junction)者不替換亦不跟隨連結
let chkTarget = (fd) => {
    if (getResultKind(fd) === 'other') {
        throw new Error('failed to create result folder')
    }
}


//swapFolder, 以fdNew替換fd: fd存在時先改名移至fdOld, 再把fdNew改名為fd, 後者失敗時把fdOld移回原處; 回傳wsemi之結果物件, 移回亦失敗時另帶lost為true(此時舊內容僅存於fdOld)
//三次改名各於遇占用(資料夾內有檔案被開著等, EPERM、EBUSY、EACCES)時重試至多3次(fsRenameFolderSafe, 同步等待合計約0.3秒); 仍失敗才算該步失敗, 其他錯誤(如跨磁碟之EXDEV)不重試
//fd之種類判不出者getResultKind拋錯, 不改名(當成不存在會直接改名而覆蓋)
let swapFolder = (fdNew, fd, fdOld) => {

    //kind
    let kind = getResultKind(fd)

    //check, 產出新內容期間fd已成為檔案或連結者不改名
    if (kind === 'other') {
        return { error: 'invalid fd: must be a folder or not exist' }
    }

    //hasOld
    let hasOld = kind === 'folder'

    //舊內容移開
    if (hasOld) {
        let r = fsRenameFolderSafe(fd, fdOld)
        if (r.error) {
            return r
        }
    }

    //新內容就位
    let r = fsRenameFolderSafe(fdNew, fd)
    if (r.error && hasOld) {
        let rBack = fsRenameFolderSafe(fdOld, fd)
        if (rBack.error) {
            return { error: rBack.error, lost: true }
        }
    }

    return r
}


//renewFolder, 於fdTemp內之暫存資料夾呼叫funBuild(fdNew)產出新內容, 成功後以其替換fd
let renewFolder = async(fd, fdTemp, funBuild) => {

    //上層資料夾(fdResult)須存在或可建立
    makeFolder(path.dirname(fd), 'failed to create result folder')

    //check, 下載前先確認目標可替換
    chkTarget(fd)

    //fdTemps, 本次建立之暫存資料夾, 結束時清除; fdKeep為仍存放舊內容(移回失敗)而不得清除者
    let fdTemps = []
    let fdKeep = ''

    try {

        //fdWork
        let fdWork = makeTempFolder(fdTemp, 'tmp-', 'failed to create temp folder')
        fdTemps.push(fdWork)

        //fdNew
        let fdNew = `${fdWork}/new`
        makeFolder(fdNew, 'failed to create temp folder')

        //funBuild
        await funBuild(fdNew)

        //swap, 舊內容暫存於fdHold/old
        let swap = (fdSrc, fdHold) => {
            let r = swapFolder(fdSrc, fd, `${fdHold}/old`)
            if (r.lost) {
                fdKeep = fdHold
            }
            return r
        }
        let r = swap(fdNew, fdWork)

        //check, fdTemp與fd位於不同磁碟或掛載點而無法改名時, 先把新內容複製至fd旁之暫存資料夾, 再於同一磁碟內替換
        if (r.error && !r.lost && r.error.code === 'EXDEV') {
            let fdSide = makeTempFolder(path.dirname(fd), '.tmp-', 'failed to replace result folder')
            fdTemps.push(fdSide)
            chkFsResult(fsCopyFolder(fdNew, `${fdSide}/new`), 'failed to replace result folder')
            r = swap(`${fdSide}/new`, fdSide)
        }

        chkFsResult(r, r.lost ? 'failed to restore result folder' : 'failed to replace result folder')

    }
    finally {
        fdTemps.forEach((v) => {
            if (v !== fdKeep) {
                fsDeleteFolder(v) //清除失敗時暫存資料夾遺留, 不影響本項結果(新內容已就位或舊內容原樣), 故不檢查回傳
            }
        })
    }

}


export default renewFolder
