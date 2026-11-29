# CH15 · SHOP OPS Advanced Lab

學生扮演購物節維運工程師：使用購物網站感受服務狀態，從即時 Dashboard 蒐集證據，再用 kubectl 修復。應用程式與 Kubernetes 設定全部提供，不需要學生寫網站。

> HPA、VPA、Metrics Server、HTTP 負載與排程器皆真實執行。CA 是 kind 預建節點容量模擬。舊對話的 ZIP 未取得，本版本依需求重新實作，並非已比對舊 ZIP 的修補版。

## Windows CMD 快速開始

先安裝並啟動 Docker Desktop（Linux containers / WSL2）、Git、Node.js 22 以上、kubectl 與 kind。建議 Docker 至少 4 CPU / 8 GB RAM；本次實測主機配置與結果見 [測試紀錄](docs/TEST-REPORT.md)。其他叢集也會占用 RAM，請先確認剩餘資源。

repo 目前為私人，學生須先獲得 GitHub 存取權。PR 尚未合併時使用分支下載：

```cmd
git clone --branch feat/week15-shop-ops https://github.com/s115321528-learn/K8s-.git
cd K8s-\week15
setup.cmd
start.cmd
```

若分支已合併 main，可省略 `--branch feat/week15-shop-ops`。不要覆蓋自己的既有 checkout；已 clone 的同學先保存個人變更，再取得對應分支。

`setup.cmd` 第一次需連網下載官方映像及 manifests，可能需要數分鐘。它建立獨立 `shop-lab`，產生 `.runtime\kubeconfig`，不變更原先的全域 current-context。如果同名叢集已存在但不是這份 checkout 建立，會停止而不覆蓋。

`start.cmd` 保持開啟，另開瀏覽器：

| 頁面 | 網址 |
| --- | --- |
| 商品瀏覽、搜尋、購物車、模擬送單 | http://127.0.0.1:8765/ |
| 即時維運 Dashboard | http://127.0.0.1:8765/ops |
| 教師事故控制台 | http://127.0.0.1:8765/teacher |

教師貼上 start 視窗顯示的 Teacher token。學生另外開一個 CMD，進入 `week15` 執行：

```cmd
k.cmd -n shop-lab get pods -o wide
k.cmd -n shop-lab get hpa,vpa
k.cmd -n shop-lab top pods
```

`k.cmd` 就是固定 kubeconfig 與 context 的 kubectl 包裝，等同：

```cmd
kubectl --kubeconfig .runtime\kubeconfig --context kind-shop-lab -n shop-lab get pods
```

## 課堂文件

- [學生手冊：任務、證據與驗收](docs/STUDENT.md)
- [教師手冊：操作順序、提示與解答](docs/TEACHER.md)
- [設計理由、替代方案與取捨](docs/ARCHITECTURE.md)
- [測試與整合測試紀錄](docs/TEST-REPORT.md)
- [故障排除](docs/TROUBLESHOOTING.md)

## 重設、停止與移除

```cmd
reset.cmd
```

reset 會刪除並重建 **shop-lab namespace**，將 HPA 還原 2/2、VPA Off、停止負載並關閉第二台 Worker 排程。只用於本課堂環境，請勿將個人工作負載放進這個 namespace。start 視窗可保留，port-forward 會在 gateway 重建後重連；頁面重新整理即可。reset 不會刪除瀏覽器購物車，可在購物車逐項移除。

按 Ctrl+C 停止本機網站與它的 port-forward；叢集仍存在。先在教師頁選「結束購物節」，避免留下負載；負載也會在 15 分鐘後自動停止送請求。若完整課程已結束、確定不保留此實驗，才執行：

```cmd
kind delete cluster --name shop-lab
```

不會刪除 `kind` 或 `ca-lab`。重新執行 setup 可重建。

## 測試

```cmd
test.cmd
```

本機 API、價格計算、錯誤、認證、來源限制與容量演算法測試，不需 Docker。

開發者若要驗證前端 DOM 行為（搜尋、購物車、按鈕、送單與失敗恢復）：

```cmd
npm ci
frontend-test.cmd
```

jsdom 僅為開發測試依賴，學生 setup/start 不需要安裝。此測試會連到真實的本機 HTTP API，但不等同瀏覽器像素、排版或人工點擊驗證。

```cmd
integration-test.cmd
```

先完成 setup，並停止 start 視窗以釋放 18080。此測試會實際觸發事故、修改 HPA/VPA、開放/排空節點並 reset 兩次，請勿在授課途中執行。結果位於 `test-results\integration.json`，失敗會回傳非零結束碼。正式交付的固定證據存於 `docs/evidence/`。

## 版本與 API

- Node.js 主機 ≥22；容器 `node:22-bookworm-slim`。
- kind node `v1.37.0`，digest 固定於安裝程式；Metrics Server 0.8.1；VPA 1.5.1。
- `GET /api/products` 回傳商品及處理 Pod。
- `POST /api/orders`，例如 `{"items":[{"id":"headphones","quantity":2}]}`。價格由服務端計算，回傳 UUID、金額與 simulated 狀態。
- `GET /api/snapshot` 回傳附擷取時間的真實叢集資料，約每 5 秒更新。
- 不實作付款、庫存扣減、帳號、持久化訂單或正式交易冪等保證。
