# 系統設計與實驗邊界

```text
Browser ── HTTP :8765 ── 本機 ops.mjs（網站 / 唯讀監控 / 教師事故）
                         │
                         ├─ kubectl port-forward :18080 → gateway Service
                         │                                 ├─ product Service → Product Pods → HPA
                         │                                 └─ order Service → Order Pods → VPA
                         └─ kubectl → kind-shop-lab API → Pods / Nodes / HPA / VPA / Metrics / Events

load-product / load-order Pods ── 真實 HTTP ── 各自的 ClusterIP Service
campaign Pods ── CPU requests ── Kubernetes Scheduler
```

## 重要設計決策

| 選擇 | 原因 | 替代方案與取捨 |
| --- | --- | --- |
| 商品 HPA、訂單 VPA 分開 | CPU utilization 的分母是 requests；避免兩個控制器對同一 Deployment 互相影響 | 同一服務使用 HPA + VPA 需改用獨立指標或設計控制策略，不適合本堂入門實驗 |
| Node.js 標準函式庫 | Windows 不需 Python 虛擬環境、npm install 或前端編譯；單一執行環境 | Flask / React 生態完整，但增加學生安裝與授課範圍 |
| 本機監控程式呼叫 kubectl | 沿用使用者已配置的本機實驗身份；不在叢集放置高權限 Dashboard | 叢集內 Dashboard + RBAC 更接近正式環境，需要另外教帳號與角色 |
| ClusterIP + port-forward | 不需要 Ingress / DNS，入口綁定 127.0.0.1 | NodePort 適合多人連線，但會增加網路與存取管理需求 |
| 獨立 kubeconfig | 所有寫入命令固定 kind-shop-lab，不切換原本 current-context | 使用全域 current-context 較簡短，但學生容易操作錯叢集 |
| HPA CPU 50%，2–2 初始上限 | 真實流量使 CPU 超標，學生先證明 ScalingLimited 再修復上限 | 固定 scale replicas 不會驗證 HPA 控制迴圈 |
| VPA Off → Recreate，RequestsOnly | 先觀察推薦，再比較 Pod UID 與 Requests；limits 保持上限 | Initial 不會主動驅逐既有 Pod；InPlace 模式涉及額外版本與功能門檻 |
| CA 使用預建 reserve worker | 用真實排程器驗證 CPU Requests 不足與排程恢復 | 真正 CA 需雲端節點群組與供應商；本實驗沒有雲端 CA controller，也沒有建立/銷毀 VM |
| 訂單不落資料庫 | 學生專注維運課程，不牽涉支付、持久化或個資 | 正式電商需要庫存交易、訂單持久化、冪等鍵、身份驗證與金流 |

## 真實資料與模擬內容

- 真實：HTTP 請求、商品與訂單 API、回應時間、錯誤次數、Pod CPU 使用量、HPA 決策、VPA 推薦與 admission mutation、scheduler FailedScheduling。
- 模擬：商品庫存/交易、PBKDF2 CPU 工作代表商品搜尋與訂單處理、預建 Worker 的容量加入/退出。
- 沒有假造任何監控數字。查詢失敗顯示不可用；舊畫面會標示可能過期。
- CPU Requests / Allocatable 與實際 CPU 使用量分開顯示。Requests 造成排程壓力，不需要真的消耗數顆 CPU。
- kind 多節點共享 Docker 主機資源。各節點看到的 allocatable 並不是獨立實體主機容量；不可拿本實驗推估正式環境性能。
- HPA scale-down stabilization 為 60 秒，VPA recommender/updater 每 10 秒觀察一次，皆為教學設定；等待時間仍取決於指標、推薦、PDB 與可用容量。
- dashboard 流量平均值是該 load Pod 啟動以來的平均；P95 是最近最多 500 次 HTTP 請求。曲線由每次真實採樣累積，重開網頁會清空。

## 本機安全與範圍

教師端點只接受固定事故名稱，需每次啟動生成的 token，檢查 Host / Origin；不提供執行任意命令的 API。此設計不是多人身份系統。學生若擁有電腦與 kubectl 權限，本來就能修改自己的實驗環境。

`.runtime/` 含 kubeconfig、教師金鑰與 VPA 自簽憑證，禁止上傳 GitHub。Metrics Server 的 `--kubelet-insecure-tls` 僅用於這個隔離 kind 實驗。VPA 憑證效期 365 天。安裝採固定版本官方 manifests，application image 使用非 root、唯讀根目錄並關閉 ServiceAccount token 掛載。

## 官方依據

- [HPA 官方文件](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/)
- [VPA 模式與限制](https://kubernetes.io/docs/concepts/workloads/autoscaling/vertical-pod-autoscale/)
- [固定 VPA 1.5.1 安裝來源](https://github.com/kubernetes/autoscaler/tree/vertical-pod-autoscaler-1.5.1/vertical-pod-autoscaler)
- [Metrics Server 0.8.1](https://github.com/kubernetes-sigs/metrics-server/releases/tag/v0.8.1)
- [kind 配置](https://kind.sigs.k8s.io/docs/user/configuration/)
