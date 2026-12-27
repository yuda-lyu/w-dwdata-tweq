# w-dwdata-tweq
A downloader for earthquake data from Taiwan CWA.

![language](https://img.shields.io/badge/language-JavaScript-orange.svg) 
[![npm version](http://img.shields.io/npm/v/w-dwdata-tweq.svg?style=flat)](https://npmjs.org/package/w-dwdata-tweq) 
[![license](https://img.shields.io/npm/l/w-dwdata-tweq.svg?style=flat)](https://npmjs.org/package/w-dwdata-tweq) 
[![npm download](https://img.shields.io/npm/dt/w-dwdata-tweq.svg)](https://npmjs.org/package/w-dwdata-tweq) 
[![npm download](https://img.shields.io/npm/dm/w-dwdata-tweq.svg)](https://npmjs.org/package/w-dwdata-tweq) 
[![jsdelivr download](https://img.shields.io/jsdelivr/npm/hm/w-dwdata-tweq.svg)](https://www.jsdelivr.com/package/npm/w-dwdata-tweq)

## 定位
下載指定日期區間之臺灣中央氣象署地震資料與圖檔

## 何時用 / 不適用
- 適用:依起訖日取得氣象署地震目錄(時間、規模、深度、位置、經緯度、最大震度),只處理新增、變更與刪除之項
- 適用:每筆地震要留存地震報告圖、震度圖、最大地動加速度圖與速度圖,並自報告圖裁出震度清單(預設 `funAdd`、`funModify`)
- 適用:以自訂之 `funAdd`、`funModify`、`funRemove` 把地震資料寫入自己的儲存
- 不適用:各測站之震度與 PGA 數值資料(本套件只下載其圖檔),請用 w-dwdata-tweqmp
- 不適用:以氣象署開放資料平臺之 API token 取得資料(本套件取自氣象署地震查詢網頁之介面),請用 w-dwdata-tweqod
- 不適用:地震波形(miniSEED)資料之解析,請用 w-data-mseed
- 不適用:刪除須延後確認者(偵測到缺漏之當輪即呼叫 `funRemove`,預設者即刪除該項之結果資料夾;`opt.timeToleranceRemove` 只延後移除觸發任務紀錄,見 w-data-scheduler 之 README〈何時用 / 不適用〉)

## API 一覽
<!-- wpt:api:start files=WDwdataTweq.mjs -->

| 名稱 | 參數 | 說明 |
| --- | --- | --- |
| WDwdataTweq | dayStart, dayEnd, [opt], [opt.keyId], [opt.fdTagRemove], [opt.fdDwAttime], [opt.fdDwCurrent], [opt.fdResult], [opt.fdResultTemp], [opt.fdTaskCpActualSrc], [opt.fdTaskCpSrc], [opt.srLog], [opt.useShowLog], [opt.funDownload], [opt.funGetCurrent], [opt.funAdd], [opt.funModify], [opt.funRemove], [opt.timeToleranceRemove] | 基於檔案之下載台灣氣象署地震數據與任務建構器 |

<!-- wpt:api:end -->

## Installation

### Using npm(ES6 module):
```alias
npm i w-dwdata-tweq
```

#### Example:
> **Link:** [[dev source code](https://github.com/yuda-lyu/w-dwdata-tweq/blob/master/g.mjs)]
```alias
import w from 'wsemi'
import WDwdataTweq from './src/WDwdataTweq.mjs'

//fdTagRemove
let fdTagRemove = `./_tagRemove`
w.fsCleanFolder(fdTagRemove)

//fdDwAttime
let fdDwAttime = `./_dwAttime`
w.fsCleanFolder(fdDwAttime)

//fdDwCurrent
let fdDwCurrent = `./_dwCurrent`
w.fsCleanFolder(fdDwCurrent)

//fdResult
let fdResult = `./_result`
w.fsCleanFolder(fdResult)

//fdResultTemp
let fdResultTemp = `./_resultTemp`
w.fsCleanFolder(fdResultTemp)

//fdTaskCpActualSrc
let fdTaskCpActualSrc = `./_taskCpActualSrc`
w.fsCleanFolder(fdTaskCpActualSrc)

//fdTaskCpSrc
let fdTaskCpSrc = `./_taskCpSrc`
w.fsCleanFolder(fdTaskCpSrc)

let dayStart = '2022-01-01'
let dayEnd = '2022-12-31'
let opt = {
    fdTagRemove,
    fdDwAttime,
    fdDwCurrent,
    fdResult,
    fdResultTemp,
    fdTaskCpActualSrc,
    fdTaskCpSrc,
    // srLog,
    // useShowLog,
    // funDownload,
    // funGetCurrent,
    // funRemove,
    // funAdd,
    // funModify,
}
let ev = await WDwdataTweq(dayStart, dayEnd, opt)
    .catch((err) => {
        console.log(err)
    })
ev.on('change', (msg) => {
    delete msg.type
    console.log('change', msg)
})
// change { event: 'start', msg: 'running...' }
// change { event: 'proc-callfun-afterStart', msg: 'start...' }
// change { event: 'proc-callfun-afterStart', msg: 'done' }
// change { event: 'proc-callfun-download', msg: 'start...' }
// change { event: 'proc-callfun-download', num: 2, msg: 'done' }
// change { event: 'proc-callfun-getCurrent', msg: 'start...' }
// change { event: 'proc-callfun-getCurrent', num: 0, msg: 'done' }
// change { event: 'proc-compare', msg: 'start...' }
// change { event: 'proc-compare', numRemove: 0, numAdd: 2, numModify: 0, numSame: 0, msg: 'done' }
// change { event: 'proc-add-callfun-add', id: '111001', msg: 'start...' }
// change { event: 'proc-add-callfun-add', id: '111001', msg: 'done' }
// change { event: 'proc-add-callfun-add', id: '111002', msg: 'start...' }
// change { event: 'proc-add-callfun-add', id: '111002', msg: 'done' }
// ...
```

## 用法
以 2 筆樣本取代自氣象署下載之清單,並自給 `funAdd`、`funModify` 取代下載圖檔(不連線).請於空資料夾執行:

```alias
import fs from 'fs'
import WDwdataTweq from 'w-dwdata-tweq/src/WDwdataTweq.mjs'

//eqs, 取代下載所得之地震清單
let eqs = [
    { id: '114115', time: '2025-08-21T16:37:47+08:00', ml: '5.1' },
    { id: '114116', time: '2025-08-22T14:06:15+08:00', ml: '5.4' },
]

//save, 取代預設之下載與裁切圖檔
let save = async(v) => {
    fs.mkdirSync(`./_result/${v.id}`, { recursive: true })
    fs.writeFileSync(`./_result/${v.id}/eq.txt`, `${v.time} ML${v.ml}`, 'utf8')
}

let opt = {
    //funDownload, 清除舊檔後將各項寫為fdDwAttime/<id>.json, 回傳清單
    funDownload: async() => {
        fs.rmSync('./_dwAttime', { recursive: true, force: true })
        fs.mkdirSync('./_dwAttime')
        for (let v of eqs) {
            fs.writeFileSync(`./_dwAttime/${v.id}.json`, JSON.stringify(v), 'utf8')
        }
        return eqs
    },
    funAdd: save,
    funModify: save,
}

let ev = await WDwdataTweq('2025-08-21', '2025-08-22', opt)
let res = await new Promise((resolve) => ev.on('end', resolve))

console.log(JSON.stringify(res))
// => {"success":{"add":["114115","114116"],"modify":[],"remove":[]},"failed":[],"msgCancel":""}

console.log(fs.readFileSync('./_result/114116/eq.txt', 'utf8'))
// => 2025-08-22T14:06:15+08:00 ML5.4
```

## Breaking changes

### More failures carry a `code`, and key values that Windows does not keep as written fail before anything is downloaded
Applies to the release after 1.0.125 (requires `wsemi` 1.9.128 or later). The messages are unchanged.

- **`code`**: failures that are not reported by the operating system itself now carry a `code` too, in the rejection of `WDwdataTweq` and in the `error` events: `ENOTDIR` when a file is where a folder is needed (`invalid <key>: can not be created or used as a folder`, `failed to create folder for pictures`), `EEXIST` when another program has created the result folder again while it is being replaced (`failed to restore result folder`), `ENOENT` when the folder of a picture does not exist, `EISDIR` when a folder is at the path of a picture (`failed to write file`). The console line of a failed picture download shows it too, for example `can not download file (Error EISDIR)`. Before: these errors had no `code`.
- **Working folders that cannot be read when the downloader is created** (`lstat` refused, for example `EACCES`): the promise returned by `WDwdataTweq` rejects with `invalid <key>: can not be created or used as a folder` and that `code`, and nothing is downloaded. Before: the downloader was created. This can also be a refusal that lasts only a moment: call `WDwdataTweq` again.
- **Key values that Windows does not keep as written** (reserved device names such as `CON` or `nul.txt`, and names ending with a dot or a space): on Windows the default `funAdd` and `funModify` report the item as failed with `invalid primary key value: must be a single file or folder name`, in every round, without downloading any picture; a result folder of that name that exists already stays as it is. The default `funRemove` still deletes such a folder, and the other items are processed as usual. Before: the result was written to a folder that most programs cannot open or delete.
- **Migration**: handle the rejection of `WDwdataTweq` and try again later; code that treats a missing `code` as a special case has to accept the codes above; on Windows, use key values that are not reserved names and do not end with a dot or a space.

### Replacing a result folder is retried while it is in use, and failed downloads print one fixed line
Applies to the release after 1.0.123.

- **Replacing `fdResult/<id>`** (default `funAdd` and `funModify`): each of the renames (moving the old folder away, putting the new one in place, moving the old one back) is tried up to 3 more times when it is refused because something in the folder is in use (`EPERM`, `EBUSY`, `EACCES`; for example a picture that is open in a viewer, or a virus scan), waiting about 0.3 seconds in total for each rename (the wait is synchronous). Before: the first refusal made the item fail, and a refusal while moving the old folder back left the old content in the temporary folder (`failed to restore result folder`). If a rename still fails, the result and the messages are the same as before.
- **Console output of a failed CWA query** (default `funDownload`): one line, `can not download eqs, status[<HTTP status>]` when the response is not 2xx, otherwise `can not download eqs (<error class> <error code>)`, such as `can not download eqs (TypeError ECONNREFUSED)`; a timeout is printed as `(DOMException)`, and the code is left out when there is none. Before: the original error object was printed, with its stack, the address of the server and, when the response was not JSON, a piece of the response. The round is canceled as before.
- **Console output of a failed picture download** (default `funAdd` and `funModify`): each failed try prints one line in the same form, `can not download file, status[<HTTP status>]` or `can not download file (<error class> <error code>)`, such as `can not download file (TypeError UND_ERR_SOCKET)` for a broken connection or `can not download file (Error ENOSPC)` when the file cannot be written because the disk is full. Before: the original error object was printed, with its stack, the status text of the response and the address of the server. The tries and the error of the failed item are the same as before.
- **Migration**: if you search the console output for the original error text, search for `can not download eqs` or `can not download file` instead.

### Invalid options are rejected instead of replaced by defaults, work folders are compared by their real location, and downloads time out
Applies to the release after 1.0.122 (with `wsemi` 1.9.123 or later).

- **Invalid option values are rejected** (`undefined` and `null` still mean "not given"). `opt` must be a plain object and only its own properties are read; a value on the prototype chain is no longer used.

  | Option | Before | Now rejects with |
  | --- | --- | --- |
  | `opt` not a plain object (array, function, string, `Map`, class instance...) | ignored | `invalid opt: must be a readable object` |
  | `timeToleranceRemove` not a non-negative integer or its numeric string | `'1h'`, `-1`, `3600000.5` silently became `0` (removal debounce off); `'0x10'` was read as 16 | `invalid opt.timeToleranceRemove: must be a non-negative integer` |
  | `keyId` not a non-blank string | replaced by `'id'` | `invalid opt.keyId: must be a non-empty string` |
  | a work folder not a non-blank string | replaced by the default folder in the working directory, which is then written to and emptied | `invalid opt.<folder>: must be a non-empty string`, `... must be a non-blank string` or `... must not contain a NUL character` |
  | `funDownload`, `funGetCurrent`, `funAdd`, `funModify`, `funRemove` not a function | the **default function ran instead** (the default `funRemove` deletes folders in `fdResult`; the default `funDownload` empties `fdDwAttime` and downloads) | `invalid opt.<name>: must be a function` |

  All checks run before any folder is created.
- **Messages of the required arguments**: `dayStart is not a valid day, must be YYYY-MM-DD` is now `invalid dayStart: must be a valid day in YYYY-MM-DD` (`dayEnd` likewise).
- **Work folders are compared by their real location** (junctions and symbolic links are followed; a folder that does not exist yet is resolved from its nearest existing parent). Two folders that reach the same place or contain one another through a link are now rejected with `invalid working folders: they must not be the same or contain one another`; a folder whose real location cannot be read (dangling link, no permission) is rejected with `invalid working folders: they must be paths whose real location can be read`. (This replaces the comparison "as written" described below.)
- **A work folder that cannot be created or is not a folder** now rejects with `invalid <folder>: can not be created or used as a folder` (the system error code, if any, is in `code`) instead of failing later.
- **Downloads time out**: the CWA query and every picture request are aborted after 60 seconds, including reading the body (before, a server that did not answer left the round unfinished forever). A picture is tried at most 3 times, 1 second apart, and there is no longer a 1 second wait after a success. It is written to a temporary file and renamed, so a failed write leaves no half file. The rejection is the error of the last attempt (no longer wrapped with a `Error: ` prefix).
- **Migration**: correct the option values that are now rejected, make sure that no work folder reaches another one through a link, and handle the rejection of the factory function.

### The `time` of downloaded items is Taiwan time (+08:00) on every host, and the CWA origin time is read strictly
Applies to the release after 1.0.104 (with `wsemi` 1.9.97 or later).

- **Before**: the default `funDownload` read the CWA origin time (Taiwan time) as the local time of the host, so `time` carried the offset of the host (`+00:00` on a UTC host, 8 hours off), and on a host with daylight saving time a time inside the skipped period was moved forward by the length of the jump (`timeTag` too). The time was read leniently: a date that does not exist rolled over (`2025-02-30` became `2025-03-02`), years 0000 to 0099 became 1900 to 1999, and an unreadable time gave `'Invalid Date'` in `time`, `timeTag` and the picture URLs.
- **After**: `time` is `YYYY-MM-DDTHH:mm:ss+08:00` and does not depend on the host time zone. The CWA time must be `YYYY-MM-DD HH:mm:ss` (a `T` separator and surrounding spaces are also accepted) and must exist in the calendar. Otherwise `time`, `timeTag` and `id` are `''` and the year and month parts of the picture URLs are empty.
  - With the default `keyId` (`'id'`), or another `keyId` taken from the time (`time`, `timeTag`), one such item cancels the whole round at the comparison stage, as an unreadable time did before (behavior of `w-data-scheduler`): `funAdd`, `funModify` and `funRemove` are not called and `fdDwCurrent` is not changed (`fdDwAttime` is rebuilt as usual, and the removal debounce still releases its expired tags). This repeats until the download no longer contains the item.
  - With a `keyId` that is not taken from the time (such as `tag`), the item is processed with empty time fields and picture URLs without year and month, so the default `funAdd` and `funModify` are expected to report it as failed.
  - Slash dates, fields without leading zeros, fractional seconds, a time zone suffix, date-only strings and numbers were accepted before and are not now.
- **Upgrade impact**: an item that is still in the download range and whose stored `time` differs from the new text, mostly because it ends with an offset other than `+08:00`, is processed by `funModify` (an item that fails is retried in the next round).
  - On a UTC host this is every item.
  - On an `Asia/Taipei` host only items of 1937-10 to 1945-09 and of the daylight saving summers of 1946 to 1961, 1974, 1975 and 1979 are affected (previously `+09:00`).

### Key values with characters Windows forbids fail per item, and `wsemi` 1.9.86 changes how some folders and task records are judged
Applies to the release after 1.0.95 (with `wsemi` 1.9.86, `w-dwdata-builder` 1.1.49 and `w-data-scheduler` 1.0.80 or later).

- **Key values on Windows**: the default `funDownload`, `funRemove`, `funAdd` and `funModify` now judge key values with `isFileName` of `wsemi`. On Windows a key value must also not contain `<`, `>`, `"`, `|`, `?`, `*` or a control character (U+0001 to U+001F). Such an item is handled like any other invalid key value: no file is written or removed with it, and `funRemove`, `funAdd` and `funModify` report it as failed; the round is not canceled.
  - **Before**: the default `funDownload` could not write such a data file and the whole round was canceled; the default `funRemove` treated such an item as removed; the default `funAdd` and `funModify` failed only after downloading the pictures.
  - Other platforms are unchanged. On Windows, trailing dots or spaces and reserved device names are still accepted.
- **Windows junctions that point to a volume GUID path** (for example a folder on which a volume is mounted) are now treated as links:
  - `fdResult/<id>` of this kind: the default `funAdd`, `funModify` and `funRemove` report the item as failed and leave the junction as it is. Before, `funAdd` and `funModify` replaced it with a real folder, and `funRemove` removed the junction.
  - `fdDwAttime` of this kind: the default `funDownload` cancels every round (`failed to clean fdDwAttime`).
  - `fdDwCurrent` of this kind: the default `funGetCurrent` cancels every round.
  - `fdTagRemove` of this kind (used when `timeToleranceRemove` is greater than 0): `funRemove` still runs, but the removal tags are never released and an `error` event is logged in every round.
- **Task state folders** (`fdTaskCpActualSrc`, `fdTaskCpSrc`): failures to read or write the task records are no longer ignored.
  - When such a folder cannot be created or used, the factory function now fails (since `w-data-scheduler` 1.0.80): it rejects with `invalid fdTaskCpSrc: can not be created or used as a folder` or `invalid fdTaskCpActualSrc: can not be created or used as a folder`, nothing is downloaded, no event object is returned and `fdDwCurrent` is not changed. Before, the items were listed as successful and nothing was reported.
  - A damaged record file (unreadable content, or not a JSON object) makes the affected items fail with `failed to update task state` until the file is repaired or removed. Before, such content other than `null` was treated as an empty record and overwritten.
- The `Error` of a failed file operation has no `code` when `wsemi` reports the failure without a system error code, for example for a link whose target is gone.
- **Migration**:
  - Do not use a mounted-volume folder itself as `fdDwAttime`, `fdDwCurrent`, `fdTagRemove` or `fdResult/<id>`; use a real folder inside it.
  - Make sure that the task state folders are usable folders and that their record files are intact, and handle the rejection of the factory function.

### The default functions report file operation errors, results are replaced only after success, work folders must not overlap, and the default `funDownload` empties `fdDwAttime`
Applies to the release after 1.0.93.

- **Before**: the default `funAdd`, `funModify` and `funRemove` ignored the `{ error }` returned by the `wsemi` file functions. A failed delete was reported as success and the result folder stayed forever; after a failed clean the pictures were downloaded anyway, so old files stayed; when `fdResult/<id>` was a junction, the pictures were written into its target. The default `funDownload` did not empty `fdDwAttime`: an item that left the download range was synchronized back into `fdDwCurrent`, was judged as removed again in later rounds (calling `funRemove` again), and when it came back with the same content it was judged as unchanged, so its result was not created again.
- **After**: a failed file operation throws an `Error` with a fixed message that contains no path and no original error text. `code` is set when the original error has a system error code such as `EPERM`.
  - `funRemove`, `funAdd`, `funModify`: the item emits an `error` event, is listed in `failed` and in the `warn` event `fail-items-stage-main`, is not applied to `fdDwCurrent`, and is processed again in the next round.
  - `funDownload`: the round is canceled (`msgCancel`) and `fdDwCurrent` is not changed.
- The default `funRemove` treats a missing `fdResult/<id>` as removed. If the path exists but is not a real folder (a file, a symbolic link or a junction, including a link whose target is gone), nothing is deleted and the item is reported as failed.
- The default `funAdd` and `funModify` download and crop the pictures in a temporary folder inside the new option `fdResultTemp` (default `./_resultTemp`), and replace `fdResult/<id>` only after every step succeeded. If downloading, cropping or replacing fails, the existing content of `fdResult/<id>` stays unchanged, the item is reported as failed and the temporary files are removed. After success the folder contains only the new files (before, the folder was emptied first, so a failed download lost the old files). If `fdResultTemp` is on another drive or mount point than `fdResult`, the new files are first copied to a temporary folder `fdResult/.tmp-*` and swapped from there. Only if both putting the new content in place and moving the old content back fail, the old content is kept in the temporary folder and the message is `failed to restore result folder`.
- The primary key value of an item is used as a file or folder name by the default `funDownload`, `funRemove`, `funAdd` and `funModify`: it must be a single name — not empty, not `.` or `..`, and without `/`, `\` or NUL; on Windows it must also not contain `:`. Otherwise no file is written or removed with that value: the default `funDownload` writes no data file for the item but keeps it in the list, and `funRemove`, `funAdd` and `funModify` report it as failed; the round is not canceled. Exception: a primary key value that is not a non-empty string or a finite number (for example `''`, `null`, `undefined` or `NaN`) cancels the round when the lists are compared (by `w-data-scheduler`), with `error at proc-compare`. It is not listed in `failed`, no item is processed and `fdDwCurrent` is not changed.
- The work folders `fdTagRemove`, `fdDwAttime`, `fdDwCurrent`, `fdResult`, `fdResultTemp`, `fdTaskCpActualSrc` and `fdTaskCpSrc` must be different and must not contain one another, otherwise the factory function rejects with `invalid working folders: they must not be the same or contain one another` and creates nothing. The paths are compared as written (after `path.resolve`); links are not resolved.
- The default `funDownload` empties `fdDwAttime` after the download and before writing the new files. An item that leaves the download range is removed once and disappears from `fdDwCurrent`; when it comes back, it is added again. A round with a failed or empty download still changes nothing in `fdDwCurrent`.
- Messages: `failed to create result folder`, `failed to check result folder`, `failed to create temp folder`, `failed to replace result folder`, `failed to restore result folder`, `failed to delete result folder`, `result folder is not a folder`, `failed to clean fdDwAttime`, `invalid primary key value: must be a single file or folder name`, `invalid primary key value: result folder must be strictly inside fdResult`.
- **Migration**:
  - With the default `funDownload`, everything in `fdDwAttime` is deleted in every round. Do not keep other files there.
  - Check that the work folders (including the new `fdResultTemp`) do not overlap. Keep `fdResultTemp` on the same drive as `fdResult`.
  - If you use the default functions with a custom `keyId` or a custom `funDownload`, make sure the key values are valid single names.
  - If `fdDwAttime` is a file, a symbolic link or a junction, every round is now canceled. Use a real folder. (Before, with a junction, a round in which every item succeeded already failed to synchronize into `fdDwCurrent`.)
  - If `fdResult/<id>` is a file, a symbolic link or a junction, the item is now reported as failed by the default `funAdd`, `funModify` and `funRemove`.
  - In the first round after the upgrade, items left in `fdDwCurrent` that are outside the download range are removed once more (`funRemove` must be safe to call again) and then disappear. Results already missing for items that left the range and came back are not created automatically: delete `fdDwCurrent/<id>.json` to have such an item added again.
  - A custom `funDownload` must remove its own outdated files from `fdDwAttime`.

### One failing item no longer cancels the round; only successful items go into `fdDwCurrent`
Applies to the release after 1.0.91 (with `w-dwdata-builder` 1.1.46 and `w-data-scheduler` 1.0.77 or later).

- **Before**: when `funAdd`, `funModify` or `funRemove` failed for one item, the rest of the round was canceled, and `fdDwCurrent` was still made an exact copy of `fdDwAttime`, so the failed and the skipped items were never processed again.
- **After**: the other items are processed as usual; a failed item is reported by the `error` event of its stage and by the `warn` event `fail-items-stage-main`. Only the successful items are applied to `fdDwCurrent` (an exact copy when every item succeeded; nothing when the round was canceled), so the failed items are compared and processed again in the next round. `funBeforeEnd` and the `end` listeners receive the result `{ success, failed, msgCancel }`.
- **Migration**: `funAdd`, `funModify` and `funRemove` must be safe to call again. See the Breaking changes of [w-dwdata-builder](https://github.com/yuda-lyu/w-dwdata-builder) for the details.

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-dwdata-tweq/global.html).
