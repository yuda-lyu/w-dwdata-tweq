import get from 'lodash-es/get.js'
import map from 'lodash-es/map.js'
import join from 'lodash-es/join.js'
import isday from 'wsemi/src/isday.mjs'
import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'
import cancelBody from './cancelBody.mjs'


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


/**
 * 下載台灣氣象署指定日期區間之地震數據
 *
 * 起訖日期於氣象署端皆為整日含括，故dayStart當日與dayEnd當日之地震數據皆會取得
 *
 * @param {String} dayStart 輸入數據開始日字串，需為'YYYY-MM-DD'格式之有效日期，如'2022-12-24'
 * @param {String} dayEnd 輸入數據結束日字串，需為'YYYY-MM-DD'格式之有效日期，如'2022-12-31'
 * @param {Object} [opt={}] 輸入設定物件，預設{}
 * @param {Boolean} [opt.useShowLog=true] 輸入下載失敗時是否輸出訊息至console布林值，非布林值視同預設，預設true
 * @returns {Promise} 回傳Promise，resolve回傳氣象署之原始數據物件，下載失敗時於console輸出一列固定訊息並回傳null。回應非2xx者為'can not download eqs, status[<HTTP狀態碼>]'；其他(連線失敗、逾時、回應非JSON等)為'can not download eqs (<錯誤類別> <錯誤代碼>)'(無可列之代碼者只有類別，逾時為DOMException)，不含原錯誤訊息與回應內容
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
let downloadEqs = async(dayStart, dayEnd, opt = {}) => {

    //check dayStart, isday須為'YYYY-MM-DD'格式且日期確實存在, 可擋下dayjs非嚴格解析之溢位(如'2022-02-30'會被解為2022-03-02)
    if (!isday(dayStart)) {
        throw new Error(`invalid dayStart: must be a valid day in YYYY-MM-DD`)
    }

    //check dayEnd
    if (!isday(dayEnd)) {
        throw new Error(`invalid dayEnd: must be a valid day in YYYY-MM-DD`)
    }

    //useShowLog
    let useShowLog = get(opt, 'useShowLog') !== false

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

    let r = null
    try {

        //fetch, 逾時訊號亦涵蓋回應本文之讀取
        let res = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: stringify(postData),
            signal: AbortSignal.timeout(TIMEOUT_MS),
        })

        //check, fetch於非2xx時不拋錯, 須自行檢查
        if (!res.ok) {
            await cancelBody(res)
            if (useShowLog) {
                console.log(`can not download eqs, status[${res.status}]`)
            }
            return null
        }

        r = await res.json()

    }
    catch (err) {
        //不印原錯誤物件: 回應非JSON時其訊息帶回應內容之片段, 連線錯誤帶對端位址
        if (useShowLog) {
            console.log(`can not download eqs ${getDiagBriefErr(err, { format: 'text', nested: ['cause'], types: ['DOMException'] })}`)
        }
    }

    return r
}


export default downloadEqs
