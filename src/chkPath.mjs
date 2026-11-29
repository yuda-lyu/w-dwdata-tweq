//本模組為工作資料夾與結果資料夾路徑之檢查, 只比字面路徑(以path.resolve後之path.relative判定, 不跟隨連結, 不比字串前綴); 拒絕訊息為固定詞彙, 不回顯路徑與主鍵值
import path from 'path'


//msgOverlap, 工作資料夾相同或互相包含時之固定訊息
let msgOverlap = `invalid working folders: they must not be the same or contain one another`


//msgName, 主鍵值不能作為單一檔案或資料夾名稱時之固定訊息
let msgName = `invalid primary key value: must be a single file or folder name`


//msgInside, 組出之結果資料夾未嚴格位於fdResult內時之固定訊息
let msgInside = `invalid primary key value: result folder must be strictly inside fdResult`


//isEntry, 名稱是否為單一檔名或資料夾名(各平台): 非空字串、非'.'與'..'、不含'/'、反斜線與NUL
let isEntry = (name) => {
    return typeof name === 'string' && name !== '' && name !== '.' && name !== '..' && name.indexOf('/') < 0 && name.indexOf('\\') < 0 && name.indexOf('\0') < 0
}


//isLocalEntry, 主鍵值字串能否作為本機之單一項目名稱: 同isEntry, Windows另不得含冒號(冒號於Windows檔名中另有語意); platform預設為執行平台, 供測試指定
let isLocalEntry = (name, platform = process.platform) => {
    return isEntry(name) && (platform !== 'win32' || name.indexOf(':') < 0)
}


//isInside, fp是否嚴格位於資料夾fd之內(不含fd本身)
let isInside = (fd, fp) => {
    let rel = path.relative(path.resolve(fd), path.resolve(fp))
    return rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel)
}


//isSame, a與b是否為同一路徑
let isSame = (a, b) => {
    return path.relative(path.resolve(a), path.resolve(b)) === ''
}


//hasOverlap, 各資料夾是否有任兩個相同或互相包含
let hasOverlap = (fds) => {
    return fds.some((a, i) => {
        return fds.some((b, j) => {
            return i !== j && (isSame(a, b) || isInside(a, b))
        })
    })
}


//isItemName, 主鍵值字串化後可否作為資料夾fd內之單一項目名稱(通過isLocalEntry且<fd>/<名稱>嚴格位於fd內, 口徑同getFdItem)
let isItemName = (fd, id, platform = process.platform) => {
    let name = String(id)
    return isLocalEntry(name, platform) && isInside(fd, `${fd}/${name}`)
}


//getFdItem, 以主鍵值組出該項之結果資料夾fdResult/<主鍵值>, 主鍵值字串化後須通過isLocalEntry, 組出之路徑另須嚴格位於fdResult內, 不符者拋錯
let getFdItem = (fdResult, id, platform = process.platform) => {

    //name
    let name = String(id)

    //check
    if (!isLocalEntry(name, platform)) {
        throw new Error(msgName)
    }

    //fd
    let fd = `${fdResult}/${name}`

    //check, 名稱檢查之外再核對組出之路徑(如fdResult為磁碟機相對路徑'C:'時, 組出之路徑落在磁碟根目錄)
    if (!isInside(fdResult, fd)) {
        throw new Error(msgInside)
    }

    return fd
}


let chkPath = {
    msgOverlap,
    msgName,
    msgInside,
    isEntry,
    isLocalEntry,
    isInside,
    isSame,
    hasOverlap,
    isItemName,
    getFdItem,
}


export default chkPath
