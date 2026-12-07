# w-dwdata-tweq 經驗

## 1. wsemi 列舉函數第 2 參數改為 opt(2026-11-26,Gitea #220)

- 舊寫法(第 2 參數為數字層數)於新版拋 `invalid opt: must be an object`;省略第 2 參數(舊預設 1 層)則靜默變窮舉。本庫唯一站點為預設 `funGetCurrent`,改為 `{ levelLimit: 1 }`,語意不變(只列第 1 層)。
- **層數之觀察須用 `fs.readFileSync` 替身**:該站點逐項 `JSON.parse(fs.readFileSync(path))` 而不濾除資料夾項目,第 1 層有子資料夾時,第 1 層列舉與窮舉列舉都於讀取該資料夾項目時失敗(EISDIR),只看結果分不出層數;替身只攔截 `fdDwCurrent` 之下之路徑、對資料夾回傳固定 JSON 使讀取不中斷,其餘委託原函數,測試後以 `mock.restore()` 還原。`src` 以 `fs.readFileSync(...)` 呼叫(非具名匯入),替身才攔得到。
- 修前版對 wsemi 1.9.80 之測試為紅(`invalid opt: must be an object`);取法:`git show HEAD:<檔>` 寫入 `./tmp/` 之鏡像根,以鏡像根為工作目錄跑 mocha。變異/修前鏡像根跑 mocha 建議加 `--exit`(失敗案可能使假伺服器未關而不退出)。

## 2. 依賴之逐項失敗行為改變使事件序列斷言轉紅(2026-11-28,Gitea #216)

- 排程器 1.0.77 起單項失敗不再取消本輪,`unit-srLog` 之 `funAdd` 拋錯序列與 console 計數轉紅(5 案)。期望值以暫存探測腳本在新依賴下實跑印出實際事件、`srLog` 與 console 後核對,不憑推論。
- 單項失敗後 console 不再有取消訊息,原本唯一斷言取消訊息輸出之案因此失去覆蓋:另以 `funDownload` 拋錯(仍取消本輪)補案,並讓 `useShowLog: false` 案兩種錯誤皆跑。
- 鑑別力:把舊版依賴以 `npm pack` 解到 `./tmp/` 之鏡像根(`node_modules` 只放舊版 builder 與排程器,其餘向上解析)跑改寫後之測試,斷言新行為之 6 案轉紅;另於鏡像根對依賴植入 `warn` 與取消訊息之變異,皆轉紅。

## 3. wsemi 檔案函數回傳 `{ error }` 與清空 `fdDwAttime`(2026-11-29)

- wsemi 檔案函數失敗時回 `{ error }` 而不拋錯,忽略回傳即把失敗項當成功。另一陷阱:`fsDeleteFolder` 以 `stat` 判存在,**目標已不存在之 junction 回 success**(「不存在」),要把「存在而非實體資料夾」判失敗須自行以 `fs.lstatSync` 判定(只有 `ENOENT` 視為不存在)。
- 改前 `fdResult/<id>` 為 junction 時,忽略建夾與清空之 `{ error }` 後仍下載,圖檔寫進連結目標且列成功。
- 清空 `fdDwAttime` 之前提(失敗、無數據之輪不同步)來自依賴:排程器以 `msgCancel` 標記取消,builder 於 `msgCancel` 非空時不同步。刪除防抖(`timeToleranceRemove`)不受清空影響:tag 之解除由排程器之 retake 依任務狀態夾進行,不讀 `fdDwCurrent`。
- 舊行為之另一後果:移出區間之項被 `funRemove` 刪掉結果,舊檔又同步回 `fdDwCurrent`,以相同內容重新出現時判為無變更,結果永不重建。
- 刪除防抖之測試:本輪新增之刪除 tag 可能被同一輪之 retake 立即解除(容許時長短時),故前幾輪給長容許時長、驗解除之輪給 1 ms。
- Windows 無開發者模式時建立檔案符號連結回 `EPERM`;junction 不需權限,資料夾連結之案用 junction。
- 變異以 `./tmp/` 之鏡像根(複製 `src`、`test/lib`、單一測試檔)跑,相依向上解析到本庫 `node_modules`;測試圖檔下載每項約 4 秒(`downloadFile` 每次嘗試後固定延遲 1 秒),變異批次以 4 行程並行約 5 分鐘。

## 4. 先成功後替換、資料夾與主鍵值檢查(2026-11-29)

- 整夾替換用「舊夾改名移開 → 新夾改名就位 → 失敗時移回」,逐檔覆寫無法保證失敗時舊結果不變。wsemi `fsRenameFolder` 會建立目的之上層夾,目的已存在即回 `error`;跨磁碟或掛載點之改名回 `EXDEV`,須改於目標旁複製後再改名。移回失敗時暫存之舊內容不得被清理步驟刪掉。
- Node 之 `fs` 於 Windows 以命名空間路徑呼叫系統,名稱尾端之點與空白照字面處理(實跑:此類名稱之改名、刪除皆只作用於同名項目)。
- `node:test` 之 `mock.method` 在同一方法疊加兩個替身時須反序還原;依建立順序還原會留下第一個替身(Node 24 實跑)。
- 新增一個有預設值的工作資料夾選項後,既有測試不傳該選項即會在工作目錄建出預設資料夾,須逐檔補傳並清除。
- 無提交之接續輪取修前版:以現行檔反向套用本輪改動重建,再以 `git diff --numstat --ignore-cr-at-eol` 對 HEAD 之增刪行數與前輪紀錄相符核對。
- 以外部值組本機路徑,名稱判定除分隔字元、`.`、`..`、NUL 外,Windows 另須排除冒號(NTFS 另有語意);判定函數以參數注入平台,非 Windows 之分支才能在 Windows 上驗到。選測試值前先以唯讀 `lstat` 在夾具上看各寫法實際指向何物,未指向任何項目之寫法不能證明「不作用到他項」。

## 5. 改用 wsemi 之共用判定(2026-11-29,R-FSE-08)

- wsemi `isPathInside` 對含 NUL 之路徑回 `false`;原自寫判定先 `path.resolve`,交給它之前亦須先解析,否則經 `..` 消去之 NUL 段使重疊檢查結果改變(新舊對拍抓到)。
- 掛載點型 junction 之測試夾具見 `test/lib/runTools.mjs` 之 `mkMountJunction`(僅 Windows、免系統管理員)。`lstat` 回報為資料夾,故既有只認符號連結之清理(`unlinkLink`)不會拆它,另以 `rmMountJunction` 拆除。
- 升版相依會經下層套件改變行為(任務紀錄讀寫失敗改為拋出、掛載點型 junction 視為連結),以新舊兩版鏡像根實跑同一情境才看得出;鏡像根以 `npm pack` 取舊版放於鏡像之 `node_modules`,下層套件亦複製進去才解析得到舊版。
- 新舊對照探測之夾具前提(「已占用某位置」)須在輸出中驗證:以案名前綴區分新舊而條件比對全名時,舊版那一輪沒有建出夾具,得到看似「舊版成功」之假結果。
- 斷言依賴行為之案(任務紀錄資料夾)隨依賴改契約而轉紅:依賴升版時先查 `sgud/rule/rulebook.md` 中標明依賴版本之條目(如 R-FSE-04)與其測試。驗舊依賴為紅時,鏡像根須同時放下層與中層套件之舊版,並印出實際解析到之版本。
- 探測結果寫成敘述時逐欄對照輸出:`end` 結果之 `success.remove` 有該項代表處理函數已執行,只有刪除 tag 未解除者不能寫成「該輪失敗」。

## 6. 地震時間改為不經主機時區解析(2026-12-03)

- `dayjs(timeRec, 'YYYY-MM-DD HH-mm:ss')` 未掛 `customParseFormat` 時格式參數被忽略,實為以主機本機時間寬鬆解析:非 UTC+8 主機之偏移錯、夏令空窗內之時刻被移動、不存在之日期溢位。臺灣時區主機之既有資料看不出此缺陷(輸出恰好正確)。
- 時區相依之測試以子行程跑:`spawnSync(process.execPath, [腳本], { env: { ...process.env, TZ } })`,並在子行程回報 `getTimezoneOffset()` 加斷言,確認 `TZ` 確實生效(否則各時區之案可能只是跑了主機時區)。
- 收嚴解析前,先以本機既有之下載資料逐筆核對新口徑(拒收筆數、`time` 與 `timeTag` 是否逐筆相同)。
- **無法判讀之項主鍵值為空字串,整輪在比對階段取消**(wsemi `ltdtDiffByKey` 要求非空字串),不是逐項失敗。推論「整批無法判讀會使既有項目全被判刪除」是錯的:改下游之前先以預設函數實跑整輪,看事件與 `end` 之 `msgCancel`。

## 7. wsemi 判定函數於查詢失敗時改回 `false`(2026-12-07,R-FSE-09)

- wsemi 1.9.105 起 `fsIsFile`、`fsIsFolder` 於 `lstat` 失敗時回 `false`(原拋原生錯誤)。以 try/catch 接其拋錯判「判不出」之寫法靜默失效:查詢失敗被當成「不是資料夾」,訊息變成建立失敗;`lstat` 與 `stat` 皆被拒時,替換步驟又把「不是」當成「不存在」而改名,Windows 之 `fs.renameSync(資料夾, 既有檔案)` 會成功蓋掉該檔。
- 下層把「拋錯」改成「回 `false`」時,不只找 try/catch:凡是回 `false` 之後接建立、改名、刪除之呼叫端都要重看。
- 要分出查詢失敗又不複製判定規則:`fsIsFolderCore(fd, { fs })` 注入「記錄拋錯後照拋」之 `fs`(`statSync`、`lstatSync` 必給;掛載點型 junction 之判定另用 `realpathSync.native` 與 `readdirSync`),回 `false` 後看記到什麼。Core 改為呼叫別的方法時此法會失效,由「核對目標實際位置」與「lstat與stat皆被拒」各案發現。
- 競態用 `test/lib/runTools.mjs` 之 `beforeCall(obj, name, f)`:在被測碼呼叫某 `fs` 方法之前改動真實檔案系統(例:兩次查詢之間項目消失)。`realpathSync.native` 是函數上之屬性,替身另以 `mockFailReal` 掛在該屬性。
