# Kubernetes 學習歷程｜K8s 微服務管理入門

> 課程：Managing Microservices using Kubernetes（K8s 微服務管理入門）  
> 授課教師：吳坤熹老師  
> 課程單位：資訊工程學系碩士班  
> 參考教材：Marko Lukša, *Kubernetes in Action*（另搭配課堂投影片）

## 專案目的
本儲存庫用來記錄從 Docker、Flask 到 Kubernetes 的學習過程。我希望除了學會操作指令，也能回答：
1. 為什麼需要容器和微服務？
2. Pod 與 Container、Node 的關係是什麼？
3. Pod 發生故障時，誰負責重啟 Container 或建立新的 Pod？
4. Service 如何讓客戶端找到持續變動的 Pod？
5. 如何透過實驗、截圖和日誌驗證自己的理解？

> **紀錄原則**：講義內容、實際完成、待實作項目分開標示。以下第 2–5 週的教學文件含「待驗證」實驗，完成實作後再補入真實輸出與截圖，不將預期結果冒充實測成果。

## 學習進度與成果導覽

| 週次 | 主題 | GitHub 紀錄狀態 | 代表成果 |
| --- | --- | --- | --- |
| [Week 01](week01/README.md) | Kubernetes 入門、Docker、Flask | ✅ 原有學習紀錄與截圖 | Docker 執行 Flask、Port Mapping |
| [Week 02](week02/README.md) | Dockerfile、Image、Minikube / kubectl | 🟡 教學與實作草稿；待補實測截圖 | 從 Image 到 Kubernetes Pod |
| [Week 03](week03/README.md) | Pod、共享網路與 Volume | 🟡 教學與實作草稿；待補實測截圖 | 同一 Pod 內的 localhost 與 emptyDir |
| [Week 04](week04/README.md) | Liveness Probe、ReplicaSet、Controllers | 🟡 教學與實作草稿；待補實測截圖 | 故障測試與自我修復 |
| [Week 05](week05/README.md) | Service、DNS、EndpointSlice、NodePort | 🟡 教學與實作草稿；待補實測截圖 | 用 Service 名稱存取多個 Pod |
| Week 06+ | Volumes、ConfigMaps、Deployments 等 | ⚪ 待依課程進度新增 | 尚未整理 |

### 核心觀念關聯
```text
Python/Flask 程式
    ↓ Dockerfile 打包
Container Image
    ↓ Kubernetes 執行
Pod（共享網路、可共享儲存）
    ↓ ReplicaSet 維持副本
多個 Pod（可能重建、IP 改變）
    ↓ Service + DNS + EndpointSlice
客戶端透過穩定名稱與入口存取應用
```

## 每週學習歷程的統一格式
每週 README 按照以下順序撰寫：
1. **學習目標**：本週想回答的問題。
2. **核心觀念**：用自己的話說明定義與彼此關係。
3. **環境與指令**：操作環境、YAML、指令與逐項說明。
4. **實作驗證**：預期輸出、實際輸出、截圖證據（不能混用）。
5. **問題排除**：遇到的錯誤、原因、修正方式。
6. **本週心得**：原本不懂什麼、實作後理解什麼、下週想驗證什麼。

## 本機環境準備（Windows PowerShell）
在電腦上確認 Docker Desktop 已啟動，且能執行：

```powershell
docker version
docker info
minikube version
kubectl version --client
kubectl config current-context
```

> 本機實驗優先使用 **minikube + Docker driver**。若課堂要求 kind，依課堂環境切換，避免將不同叢集的結果混在一起。

## 下一步：把教材變成可檢查的證據
- [ ] Week 02：執行 Docker build / run，記錄 docker images、curl 回應。
- [ ] Week 02：啟動 minikube，將 Image 載入、建立 Pod、port-forward 成功。
- [ ] Week 03：驗證同一 Pod 內 localhost 通訊、emptyDir 共享。
- [ ] Week 04：比較 liveness 造成的 **Container 重啟** 與 ReplicaSet 造成的 **Pod 重建**。
- [ ] Week 05：查看 Service、DNS 和 EndpointSlice，驗證連線成功。
- [ ] 各週將實際操作截圖上傳到 ```images/``` 目錄，並在 README 標上截圖說明與觀察。
- [ ] 將「待驗證」改為「已實測」時，補上執行日期與可核對的證據。

## 後續課程預定大綱
Week 06 Volumes；Week 07 ConfigMaps/Secrets；Week 08 Pod Metadata；Week 09 Deployments；Week 10 StatefulSets；其後依實際課程進度紀錄 Internals、Security、Resource Management、Scaling、Best Practices 與期末專題。不在未完成前標示為已學會。

## 課程評量（依原有學習紀錄）
- Exercise 作業：20%
- Participation 參與：30%
- Oral Presentation 口頭報告：30%
- Term Project 期末專題：20%

## 參考連結
- [Kubernetes 官方文件](https://kubernetes.io/docs/home/)
- [minikube 官方文件](https://minikube.sigs.k8s.io/docs/)
- [kind 官方文件](https://kind.sigs.k8s.io/)
- [Docker 官方文件](https://docs.docker.com/)
