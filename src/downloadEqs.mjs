import get from 'lodash-es/get.js'
import map from 'lodash-es/map.js'
import join from 'lodash-es/join.js'
import isday from 'wsemi/src/isday.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import genErr from 'wsemi/src/genErr.mjs'
import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'
import pm2resolve from 'wsemi/src/pm2resolve.mjs'


//TIMEOUT_MS, 單次請求之時限(ms), 含讀取回應本文
let TIMEOUT_MS = 60000


let stringify = (obj) => {

    let rs = map(obj, (value, key) => {
        // null or undefined 處理成空字串
        let v = value == null ? '' : value
        return `${encodeURIComponent(key)}=${encodeURIComponent(v)}`
    })

    let c = join(rs, '&')

    return c
}


//getJson, 使用nodejs內建fetch取得json數據, opt為fetch之設定; 失敗一律reject固定訊息之錯誤並設代碼code, 有HTTP回應而未讀得JSON者(含本文讀到一半斷線或逾時)另設狀態碼httpStatus; 網址、回應內容、原錯誤與其訊息皆不帶出
let getJson = async(url, opt = {}) => {

    //toErrNet, 連線與回應本文讀取之失敗: 逾時為E_TIMEOUT, 其餘取原錯誤或其cause之系統錯誤碼(如ENOTFOUND、ECONNREFUSED), 沒有者為E_NETWORK; extra為另附於錯誤之欄位
    let toErrNet = (err, extra = {}) => {
        if (get(err, 'name') === 'TimeoutError') {
            return genErr('E_TIMEOUT', 'failed to download data: timeout', extra)
        }
        let code = getDiagBriefErr(err, { nested: ['cause'] }).errCode
        return genErr(isestr(code) ? code : 'E_NETWORK', 'failed to download data: connection failed', extra)
    }

    //fetch, 逾時訊號亦涵蓋回應本文之讀取
    let res
    try {
        res = await fetch(url, { ...opt, signal: AbortSignal.timeout(TIMEOUT_MS) })
    }
    catch (err) {
        throw toErrNet(err)
    }

    //check, fetch於非2xx時不拋錯, 須自行偵測; 不讀取之本文須取消, 否則連線停在未讀完之狀態至回收為止; 不等待取消完成, 取消失敗不影響錯誤之回報
    if (!res.ok) {
        pm2resolve(() => res.body?.cancel())()
        throw genErr('E_HTTP', 'failed to download data: unexpected http status', { httpStatus: res.status })
    }

    //json, 內容不是JSON者為SyntaxError, 其餘為讀取回應本文之失敗
    try {
        return await res.json()
    }
    catch (err) {
        if (get(err, 'name') === 'SyntaxError') {
            throw genErr('E_RESPONSE', 'failed to download data: response is not valid json', { httpStatus: res.status })
        }
        throw toErrNet(err, { httpStatus: res.status })
    }
}


/**
 * 下載台灣氣象署指定日期區間之地震數據
 *
 * 起訖日期於氣象署端皆為整日含括，故dayStart當日與dayEnd當日之地震數據皆會取得
 *
 * @param {String} dayStart 輸入數據開始日字串，需為'YYYY-MM-DD'格式之有效日期，如'2022-12-24'
 * @param {String} dayEnd 輸入數據結束日字串，需為'YYYY-MM-DD'格式之有效日期，如'2022-12-31'
 * @returns {Promise} 回傳Promise，resolve回傳氣象署之原始數據物件；reject回傳Error，訊息為固定詞彙(不含網址、回應內容與原錯誤訊息)，代碼設於code：逾時60秒(含讀取回應本文)為'failed to download data: timeout'(E_TIMEOUT)、連線失敗為'failed to download data: connection failed'(系統錯誤碼或E_NETWORK)、HTTP狀態碼非2xx為'failed to download data: unexpected http status'(E_HTTP)、回應不是JSON為'failed to download data: response is not valid json'(E_RESPONSE)，已收到狀態碼者(後二者，與讀取回應本文時逾時或斷線者)另帶httpStatus。本函數不輸出至console
 * @example
 *
 * import downloadEqs from './src/downloadEqs.mjs'
 *
 * let v = await downloadEqs('2022-12-24', '2022-12-31')
 * console.log(v)
 * // {
 * //   ...
 * //   recordsTotal: 16721,
 * //   data: [ [ '2022122405175952184', '184   ', '2022-12-24 05:17:59', ... ] ]
 * // }
 *
 */
let downloadEqs = async(dayStart, dayEnd) => {

    //check dayStart, isday須為'YYYY-MM-DD'格式且日期確實存在, 可擋下dayjs非嚴格解析之溢位(如'2022-02-30'會被解為2022-03-02)
    if (!isday(dayStart)) {
        throw new Error(`invalid dayStart: must be a valid day in YYYY-MM-DD`)
    }

    //check dayEnd
    if (!isday(dayEnd)) {
        throw new Error(`invalid dayEnd: must be a valid day in YYYY-MM-DD`)
    }

    let url = 'https://scweb.cwa.gov.tw/zh-tw/earthquake/ajaxhandler'

    //txtSDate, txtEDate, 氣象署端起訖日皆為整日含括, 故直接對應無須加減日
    let txtSDate = dayStart
    let txtEDate = dayEnd

    let postData = {
        'draw': 6, //DataTables的請求序號, 網頁使用時會自動遞增
        'columns[0][data]': 0,
        'columns[0][name]': 'EventNo',
        'columns[0][searchable]': false,
        'columns[0][orderable]': true,
        'columns[0][search][value]': '',
        'columns[0][search][regex]': false,
        'columns[1][data]': 1,
        'columns[1][name]': 'MaxIntensity',
        'columns[1][searchable]': true,
        'columns[1][orderable]': true,
        'columns[1][search][value]': '',
        'columns[1][search][regex]': false,
        'columns[2][data]': 2,
        'columns[2][name]': 'OriginTime',
        'columns[2][searchable]': true,
        'columns[2][orderable]': true,
        'columns[2][search][value]': '',
        'columns[2][search][regex]': false,
        'columns[3][data]': 3,
        'columns[3][name]': 'MagnitudeValue',
        'columns[3][searchable]': true,
        'columns[3][orderable]': true,
        'columns[3][search][value]': '',
        'columns[3][search][regex]': false,
        'columns[4][data]': 4,
        'columns[4][name]': 'Depth',
        'columns[4][searchable]': true,
        'columns[4][orderable]': true,
        'columns[4][search][value]': '',
        'columns[4][search][regex]': false,
        'columns[5][data]': 5,
        'columns[5][name]': 'Description',
        'columns[5][searchable]': true,
        'columns[5][orderable]': true,
        'columns[5][search][value]': '',
        'columns[5][search][regex]': false,
        'columns[6][data]': 6,
        'columns[6][name]': 'Description',
        'columns[6][searchable]': true,
        'columns[6][orderable]': true,
        'columns[6][search][value]': '',
        'columns[6][search][regex]': false,
        'order[0][column]': 2,
        'order[0][dir]': 'desc',
        'start': 0,
        'length': -1, //全部資料
        'search[value]': '',
        'search[regex]': false,
        'Search': '',
        txtSDate,
        txtEDate,
        'txtSscale': '',
        'txtEscale': '',
        'txtSdepth': '',
        'txtEdepth': '',
        'txtLonS': '',
        'txtLonE': '',
        'txtLatS': '',
        'txtLatE': '',
        'ddlCity': '',
        'ddlTown': '',
        'ddlCitySta': '',
        'ddlStation': '',
        'txtIntensityB': '',
        'txtIntensityE': '',
        'txtLon': '',
        'txtLat': '',
        'txtKM': '',
        'ddlStationName': '------',
        'cblEventNo': 'Y',
        'txtSDatePWS': '',
        'txtEDatePWS': '',
        'txtSscalePWS': '',
        'txtEscalePWS': '',
        'ddlMark': '',
    }

    let r = await getJson(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: stringify(postData),
    })

    return r
}


export default downloadEqs
