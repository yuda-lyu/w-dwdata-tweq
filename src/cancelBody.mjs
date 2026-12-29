//cancelBody, 取消不讀取之回應本文(如非2xx之回應), 使連線即時釋放而不待記憶體回收或逾時; 沒有本文或取消失敗者忽略
let cancelBody = async(res) => {
    try {
        await res.body?.cancel()
    }
    catch (err) {}
}


export default cancelBody
