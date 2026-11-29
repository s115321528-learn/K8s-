# 故障排除

## setup 失敗

先在 CMD 執行 `docker version`、`kind version`、`kubectl version --client`、`node --version`。Docker 要有 Server 資訊且使用 Linux containers。網路需能連 GitHub、Docker Hub、registry.k8s.io；下載失敗會停止，不會假裝完成。

若 Node 顯示低於 22，安裝新版並重開 CMD。教學應用不需要 npm install；Node 標準函式庫即可。

若 shop-lab 已存在但沒有 `.runtime\owned-cluster`，工具會保護既有環境。先確認是誰建立、是否仍需要。只在確定這是可丟棄的同名教學叢集後才執行 `kind delete cluster --name shop-lab` 再 setup；不要刪其他叢集，也不要自行偽造 ownership marker。

kind 建立中途失敗可能留下部分容器。`kind get clusters`、`docker ps -a` 與 setup 錯誤訊息可協助診斷。若使用自訂 `KIND_NODE_IMAGE`，該組合不屬於預設版本的驗證範圍。

## 網頁開不起來 / API 503

確認 start CMD 持續開啟，網址為 `http://127.0.0.1:8765/`。8765 是本機網站，18080 是專屬 gateway port-forward，兩者都必須可用。不要把服務暴露到 0.0.0.0。

```cmd
k.cmd -n shop-lab get pods,svc
k.cmd -n shop-lab logs deployment/gateway --tail=30
k.cmd -n shop-lab get endpointslices
```

reset 會重建 gateway，port-forward 自動重試可能需要幾秒。確認 Ready 後重新載入網頁。若 18080 已被其他程式占用，先識別擁有者，不要隨意終止所有 kubectl。

## HPA 顯示 unknown 或沒擴展

```cmd
k.cmd -n kube-system get pods -l k8s-app=metrics-server
k.cmd -n kube-system logs deployment/metrics-server --tail=40
k.cmd -n shop-lab top pods
k.cmd -n shop-lab describe hpa product
k.cmd -n shop-lab logs deployment/load-product --tail=10
```

Metrics 剛啟動要等待採樣。先確認真實負載 sent 持續增加、active=true、錯誤率合理；15 分鐘過後產生器會停止送請求。若 ScalingLimited True 且 max=2，才修復上限。若 Pod Pending，查 scheduler，不是繼續無限制加 maxReplicas。

## VPA 沒有推薦或沒有更新

```cmd
k.cmd -n shop-lab describe vpa order
k.cmd -n kube-system get deployment vpa-recommender vpa-updater vpa-admission-controller
k.cmd -n kube-system logs deployment/vpa-recommender --tail=30
k.cmd -n kube-system logs deployment/vpa-updater --tail=30
k.cmd -n kube-system logs deployment/vpa-admission-controller --tail=30
k.cmd -n shop-lab get pdb
```

確認 Metrics 有資料、負載指向 order、Off/ Recreate 模式、推薦與現有 requests 的差距、PDB 與可用副本。不要手動填 VPA status。看新 Pod 的 resources，不是只看 Deployment template。

VPA 1.5.1 在本次 Kubernetes 1.37 的 updater 日誌可能對 control-plane static Pods 的 Node owner 記錄 `unhandled targetRef ... Node`。本次實測 order 的推薦與重建仍成功；不能把所有錯誤都忽略，若 order 沒有更新仍須檢查其相關事件。

## 容量事故不是 Insufficient cpu

先停止其他負載並等待 HPA 回落，再重建事故。檢查 `.runtime\campaign.json` 的 request / replicas 與實際 Node allocated resources。其他學生手動變更、Pod 啟動時的 CPU、VPA 持續調整可能讓估算與排程時點不同。以 FailedScheduling 事件為準。

若看到 Insufficient memory，先檢查 Docker RAM、其他本機叢集與 Node allocated memory。若 reserve worker NotReady，uncordon 不會修復節點健康。

## drain 卡住

讀取 PodDisruptionBudget、Pending 與節點容量。保留事件證據；不要用 `--disable-eviction` 或 `--force` 掩蓋問題。若只是回到課堂起點，使用 reset。

## GitHub clone 被拒絕

這個 repo 是 private。教師要先授予學生帳號 read 權限，或由教師另行決定公開；本次實作沒有修改 repo 的可見性或學生權限。
