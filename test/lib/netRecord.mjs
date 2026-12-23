/**
 * 底層替身: 把原生fetch與TCP連線換成只記錄而不送出者, 供驗證守門(netGuard.mjs)之子行程使用
 *
 * 須以node之--import先於一切模組載入, 使守門所包之原函數即為此處之替身: 到達此處之請求即守門所放行者; 守門失效時亦只被記錄而不會真的外連
 */
import net from 'net'


//sent, 到達底層之請求網址與連線主機
let sent = { fetch: [], connect: [] }

let msgRecord = 'recorded by test'


globalThis.fetch = async(input) => {
    sent.fetch.push(String(input))
    throw new Error(msgRecord)
}

net.Socket.prototype.connect = function(...args) {
    let [a, b] = Array.isArray(args[0]) ? args[0] : args
    sent.connect.push(String(typeof a === 'object' ? a.host : b))
    process.nextTick(() => {
        this.destroy(new Error(msgRecord))
    })
    return this
}


export { sent, msgRecord }
