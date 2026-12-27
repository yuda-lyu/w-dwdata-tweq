//本模組為工作資料夾與結果資料夾路徑之檢查: 單一名稱用wsemi之isFileName判定, 嚴格位於資料夾內用wsemi之isPathInside判定(以path.relative分段, 不跟隨連結, 不比字串前綴); 拒絕訊息為固定詞彙, 不回顯路徑與主鍵值
import path from 'path'
import isFileName from 'wsemi/src/isFileName.mjs'
import isPathInside from 'wsemi/src/isPathInside.mjs'


//msgOverlap, 工作資料夾相同或互相包含時之固定訊息
let msgOverlap = `invalid working folders: they must not be the same or contain one another`


//msgUnreadable, 工作資料夾之實際位置無從判定(無權限、懸空連結等)時之固定訊息
let msgUnreadable = `invalid working folders: they must be paths whose real location can be read`


//msgName, 主鍵值不能作為單一檔案或資料夾名稱時之固定訊息
let msgName = `invalid primary key value: must be a single file or folder name`


//msgInside, 組出之結果資料夾未嚴格位於fdResult內時之固定訊息
let msgInside = `invalid primary key value: result folder must be strictly inside fdResult`


//以下各函數交isPathInside判定前先以path.resolve解析, 使路徑中經'..'消去之段(含NUL字元者)不影響判定


//isItemName, 主鍵值字串化後可否作為資料夾fd內之單一項目名稱(通過isFileName且<fd>/<名稱>嚴格位於fd內, 口徑同getFdItem)
//platform未給時由isFileName取執行平台(Windows另拒冒號、< > " | ? *與控制字元), 供測試指定
let isItemName = (fd, id, platform) => {
    let name = String(id)
    return isFileName(name, { platform }) && isPathInside(path.resolve(fd), path.resolve(`${fd}/${name}`))
}


//getFdItem, 以主鍵值組出該項之結果資料夾fdResult/<主鍵值>, 主鍵值字串化後須通過isFileName, 組出之路徑另須嚴格位於fdResult內, 不符者拋錯; platform同isItemName
//供刪除使用: 尾端點或空白與保留裝置名不另拒, 使既有之此類結果資料夾仍可刪除; 新增與變更用getFdItemNew
let getFdItem = (fdResult, id, platform) => {

    //name
    let name = String(id)

    //check
    if (!isFileName(name, { platform })) {
        throw new Error(msgName)
    }

    //fd
    let fd = `${fdResult}/${name}`

    //check, 名稱檢查之外再核對組出之路徑(如fdResult為磁碟機相對路徑'C:'時, 組出之路徑落在磁碟根目錄)
    if (!isPathInside(path.resolve(fdResult), path.resolve(fd))) {
        throw new Error(msgInside)
    }

    return fd
}


//getFdItemNew, 同getFdItem, 供新增與變更使用: Windows另拒尾端點或空白與保留裝置名(isFileName之win32Strict), 因wsemi之建立與改名函數不以此類名稱為目標,
//不先拒者會下載圖檔後才失敗, 且變更時舊內容已移至暫存資料夾而無法移回
let getFdItemNew = (fdResult, id, platform) => {

    //check
    if (!isFileName(String(id), { platform, win32Strict: true })) {
        throw new Error(msgName)
    }

    return getFdItem(fdResult, id, platform)
}


let chkPath = {
    msgOverlap,
    msgUnreadable,
    msgName,
    msgInside,
    isItemName,
    getFdItem,
    getFdItemNew,
}


export default chkPath
