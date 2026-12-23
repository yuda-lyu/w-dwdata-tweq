/**
 * 測試守門: 匯入本模組即使所在行程不能對外連線, 亦不能寫入套件根目錄之執行產物資料夾(<套件根>/_*)
 *
 * 每個測試檔與test/lib內會載入src者, 第一行須為匯入本模組(由unit-netGuard.test.mjs掃描); 子行程不繼承父行程之改寫, 須自行匯入
 *
 * why: 程式缺陷或變異使自訂之opt未被採用時, 會退回預設之下載函數(連到氣象署)與預設資料夾(./_dwAttime、./_result等, 為使用者之本機產物)
 *
 * 1. 連線: 改寫全域fetch, 只放行http://127.0.0.1與http://localhost(不能解析之網址原樣轉交, 由原fetch拒絕, 不會送出);
 *    另包net.Socket.prototype.connect為第二層, 使http、https、tls與轉址等不經全域fetch者亦只能連本機
 * 2. 寫檔: 改寫fs各寫入、建立、改名與刪除函數(同步、回呼與promises), 對象位於<套件根>/_*者拒絕, 其餘原樣轉交
 *
 * 錯誤皆為固定訊息, 不含網址與路徑; 測試內另行替換fetch或fs者, 所取得並復原之原函數即守門後之版本
 */
import fs from 'fs'
import net from 'net'
import path from 'path'
import { fileURLToPath } from 'url'
import { syncBuiltinESMExports } from 'module'


//fdPkg, 套件根目錄
let fdPkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')


//msgNet, msgWrite, 攔截時之固定訊息
let msgNet = 'network blocked by test'
let msgWrite = 'write to root artifact folder blocked by test'


//blocked, 本行程各類攔截次數
let blocked = { fetch: 0, connect: 0, write: 0 }


let hostsLocal = ['127.0.0.1', 'localhost']


//isAllowedUrl, 網址是否放行; 以解析後之主機名判定, 不以字首比對(http://127.0.0.1:1@host/之主機為host)
let isAllowedUrl = (input) => {
    let s = typeof input === 'object' && input !== null && typeof input.url === 'string' ? input.url : String(input)
    let u = null
    try {
        u = new URL(s)
    }
    catch (err) {
        return true //不能解析者fetch必拒絕而不送出
    }
    return u.protocol === 'http:' && hostsLocal.includes(u.hostname)
}


let fetchOri = globalThis.fetch
globalThis.fetch = (input, init) => {
    if (isAllowedUrl(input)) {
        return fetchOri(input, init)
    }
    blocked.fetch++
    return Promise.reject(new Error(msgNet))
}


//isLocalConnect, connect之引數是否為本機連線或具名管道; 引數形式為(options)、(path)、(port[, host])或node內部已正規化之陣列
let isLocalConnect = (args) => {
    let [a, b] = Array.isArray(args[0]) ? args[0] : args
    let host = ''
    if (typeof a === 'object' && a !== null) {
        if (typeof a.path === 'string' && a.path !== '') {
            return true
        }
        host = a.host
    }
    else if (typeof a === 'string' && !/^\d+$/.test(a)) {
        return true
    }
    else if (typeof b === 'string') {
        host = b
    }
    return !host || hostsLocal.includes(host) //未給主機者為localhost
}


let connectOri = net.Socket.prototype.connect
net.Socket.prototype.connect = function(...args) {
    if (isLocalConnect(args)) {
        return connectOri.apply(this, args)
    }
    blocked.connect++
    process.nextTick(() => {
        this.destroy(new Error(msgNet))
    })
    return this
}


//isRootArtifact, 路徑是否位於<套件根>/_*(含其本身); 檔案描述符等非路徑者為false
let isRootArtifact = (p) => {
    let s = p instanceof URL ? fileURLToPath(p) : (Buffer.isBuffer(p) ? p.toString() : p)
    if (typeof s !== 'string') {
        return false
    }
    let fp = path.resolve(s.replace(/^\\\\\?\\(?=[a-z]:)/i, '')) //去除\\?\前綴
    return path.relative(fdPkg, fp).startsWith('_')
}


//isWriteFlag, open之flags是否可寫入
let isWriteFlag = (flags) => {
    if (typeof flags === 'number') {
        return (flags & (fs.constants.O_WRONLY | fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_TRUNC)) !== 0
    }
    return typeof flags === 'string' && !['r', 'rs', 'sr'].includes(flags)
}


//kpWrite, 各寫入類函數中為寫入對象之引數位置, 函數名為回呼與promises之形式, 同步形式另加Sync
let kpWrite = {
    writeFile: [0],
    appendFile: [0],
    truncate: [0],
    mkdir: [0],
    mkdtemp: [0],
    rm: [0],
    rmdir: [0],
    unlink: [0],
    rename: [0, 1],
    copyFile: [1],
    cp: [1],
    symlink: [1],
    link: [1],
    chmod: [0],
    utimes: [0],
    open: [0],
    createWriteStream: [0],
}


//guardWrite, 以守門版本取代obj[name], 攔截時以funBlock處置
let guardWrite = (obj, name, inds, funBlock) => {
    let ori = obj[name]
    if (typeof ori !== 'function') {
        return
    }
    let isOpen = name.startsWith('open')
    let f = function(...args) {
        if (inds.some((i) => isRootArtifact(args[i])) && (!isOpen || isWriteFlag(args[1]))) {
            blocked.write++
            return funBlock(new Error(msgWrite), args)
        }
        return ori.apply(this, args)
    }
    Object.defineProperties(f, Object.getOwnPropertyDescriptors(ori))
    obj[name] = f
}


//各形式之攔截處置: 同步者拋錯, 回呼者以回呼交回, promises者reject
let blockSync = (err) => {
    throw err
}
let blockCallback = (err, args) => {
    let cb = args[args.length - 1]
    if (typeof cb !== 'function') {
        throw err
    }
    process.nextTick(cb, err)
}
let blockPromise = (err) => Promise.reject(err)


for (let [name, inds] of Object.entries(kpWrite)) {
    guardWrite(fs, `${name}Sync`, inds, blockSync)
    guardWrite(fs, name, inds, blockCallback)
    guardWrite(fs.promises, name, inds, blockPromise)
}
syncBuiltinESMExports()


export { fdPkg, msgNet, msgWrite, blocked, kpWrite, isAllowedUrl }
