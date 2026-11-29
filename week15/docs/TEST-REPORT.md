# SHOP OPS 測試與整合紀錄

## 原始 ZIP 檢查

**未能審查舊 ZIP。** 前次 ChatGPT 對話僅提供 `sandbox:/mnt/data/CH15_SHOP_OPS_Advanced_Lab.zip` 舊連結，沒有可讀取的檔案；本機搜尋沒有找到，使用者也明確回覆「沒有」下載。已閱讀完整可取得的前次對話需求。本版為獨立重建，不宣稱沿用、審查或修復了不可取得的原始 ZIP。

## GitHub 權限與不覆蓋檢查

- repository：`s115321528-learn/K8s-`，目前為 private。
- 已由 GitHub API 確認 `push=true`、`admin=true`；沒有修改 repo 可見性或學生權限。
- 起點 main：`6c1f7c455c642811d1e0f0860c3dab473508f0a1`。
- 原本只有 README 與 week01–week05，沒有 week15；所有本次變更限定在新增的 week15。
- 分支：`feat/week15-shop-ops`；以 PR 供檢閱，不直接合併 main。

## 本機 API 測試

5/5 測試通過，包含多個正反案例：[原始紀錄](evidence/unit.log)。

1. 訂單空陣列、不存在商品、重複商品、負數/零/小數/字串/過量數量拒絕；前端傳入假價格不影響服務端計價。
2. 真實 HTTP 商品→gateway→訂單，6 筆並行訂單 UUID 不重複；健康檢查、統計、404、上游中斷 502。
3. 教師 token、Origin / Host 限制、未授權操作拒絕、快取與不可用資料不冒充零；真實 HTTP proxy。
4. CPU quantity、init container、sidecar、overhead 計算。
5. 容量模型可超過第一節點容量且讓預備節點承接，含小容量邊界。

## 前端 DOM 與 HTTP 測試

2/2 複合情境通過：[原始紀錄](evidence/frontend.log)。

- 實際執行交付的 HTML / JS：商品載入、中文搜尋、加入、數量修改、移除、總價、送單成功與清空購物車。
- 送單中鎖定操作；訂單 API 失敗保留購物車；商品 API 失敗顯示錯誤及重新載入按鈕。
- Dashboard 顯示 payload 的 Ready / Desired，不可用欄位顯示 `—` 與錯誤；教師按鈕未驗證時拒絕，正確 token 後成功。
- 使用 jsdom 26.1.0，真實本機 HTTP 服務；Dashboard 部分使用明確的測試 fixture，不列為真實叢集數據驗證。真實叢集驗證在下一節。

## 獨立 kind 整合測試

**7/7 通過。** 完整流程執行兩輪皆通過；此處保留更新後的第二輪證據。

時間（Asia/Taipei）：**2026-11-30 00:17:31–00:20:53**。JSON 原始時間使用 UTC。總長約 3 分 22 秒，此為本機實測，不是課堂時間保證。

環境：Windows、Node.js 24.19.0、kind 0.33.0、Kubernetes 1.37.0、Docker Engine 29.9.2、Docker Desktop 4.96.2。Docker 可見 16 CPU、約 11.5 GiB RAM；當時另有既有 kind 叢集。Metrics Server 0.8.1，VPA 1.5.1。應用容器採 Node.js 22 bookworm slim。

| 測試 | 實測證據 | 結果 |
| --- | --- | --- |
| Customer HTTP | 6 商品；鍵盤 2 件由 API 計價 4,980 元，模擬訂單成功 | PASS |
| 教師端點 | 無 token HTTP 403；正確 token 啟動真實 load-product | PASS |
| HPA | CPU utilization 273%，目標 50%；ScalingLimited=True / TooManyReplicas；放寬後 Ready 2→6 | PASS |
| 負載與 Dashboard | 擷取時 2,612 次 HTTP、0 錯誤；平均 113.20 ms，最近 500 次 P95 192.91 ms，active=true | PASS |
| VPA | 初始 CPU 100m / Memory 64Mi；取得真實推薦；Recreate 後出現新 UID、CPU 511m / Memory 250Mi，Deployment 仍 2 副本 | PASS |
| 容量 | 自動計算 campaign 每 Pod 7,269m、3 副本；產生 Insufficient cpu；uncordon 後有 Pod 在 worker2 Running | PASS |
| 回收 | 停止流量、移除 campaign、drain worker2，後續訂單仍成功（行動電源 790 元） | PASS |
| Reset 與隔離 | 連續兩次重設成功；HPA max=2、VPA Off、load-order=0；worker2 關閉排程；全域 current-context 仍 kind-ca-lab | PASS |

表格把 HPA 的負載數據另列展示，測試程式本身總計 7 個 step。VPA 初次觀察 target=163m，後續 admission 時為 511m，是不同時間的真實推薦變化；未宣稱兩個 Pod 同時完成替換，也未宣稱新 requests 必須等於先前擷取的推薦值。

[完整機器可讀證據](evidence/integration.json) 保存 HPA conditions、Pod UID 與 resources、排程事件及恢復節點；[執行紀錄](evidence/integration.log) 保存各階段 PASS。測試服務完成後 18080 / 18765 已釋放，負載停止；保留獨立 shop-lab baseline。

## 未完成驗證與已知限制

- 真實瀏覽器的畫面點擊、CSS 排版、窄視窗與視覺截圖 **未驗證**。Chrome browser connector 不可用；內嵌瀏覽器 attach timeout；Windows 視窗控制與啟動也未取得可控制的 Chrome。DOM 通過不等同像素/瀏覽器測試通過。
- 不同學生電腦的 CPU/RAM、Docker 版本、受限網路、其他 Kubernetes 版本未逐一驗證。教師需在教室環境預跑。
- 沒有測試真正雲端 CA / VM 建立刪除；本實驗刻意只做 kind 容量模擬。
- 沒有正式金流、庫存一致性、訂單持久化或多人權限管理的驗收。
- 沒有配置 GitHub Actions；此報告是本機實測，不是 CI 綠燈證明。
- VPA 1.5.1 updater 對 Kubernetes 1.37 control-plane static Pod 的 Node owner 有診斷警告，order 的推薦、updater 驅逐與 admission 改值已實測成功。詳見故障排除。

## 課前補驗收

教師用真實瀏覽器操作一次：商品搜尋→加購→改數量→移除→送單→看回執；教師頁啟動事故→Dashboard 更新；縮窄視窗檢查遮擋；重設後重新載入成功。不要用此清單的預期結果替代實測紀錄。
