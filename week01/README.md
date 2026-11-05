# 第一週學習紀錄：Docker 與 Flask

本週學習範圍為「K8s 微服務管理入門」投影片第 1～22 頁。

## 本週學習目標

- 了解單體式架構與微服務架構
- 了解 DevOps
- 了解 Linux Container
- 認識 Namespace 與 Control Groups
- 使用 Docker 執行 Python
- 建立 Python Virtual Environment
- 安裝 Flask
- 建立簡單的 Flask Web Application
- 了解 Docker Port Mapping
- 使用 curl 測試 Flask 服務

---

## 一、單體式架構

單體式應用程式通常以單一 OS Process 執行。

其特點如下：

- 整個應用程式以一個整體執行。
- 修改其中一個功能，通常需要重新部署整個應用程式。
- 開發團隊完成程式後，再交給維運團隊部署。
- 硬體故障時，可能需要人工將應用程式移轉到其他伺服器。

當應用程式越來越大時，單體式架構會增加部署、維護與擴充的困難。

---

## 二、微服務架構

微服務會將大型應用程式拆分成多個較小的服務。

每個微服務可以個別：

- 開發
- 部署
- 更新
- 擴充

因此，修改某個服務時，不一定需要重新部署整個系統。

---

## 三、DevOps

DevOps 強調開發團隊也參與應用程式的部署、管理與維護。

開發團隊不只是負責撰寫程式，也需要了解：

- 程式如何部署
- 程式如何執行
- 程式如何監控
- 發生問題時如何處理

---

## 四、Linux Container

Linux Container 透過以下技術隔離應用程式：

### Namespace

Namespace 讓每個 Process 看到自己獨立的系統環境，例如：

- 檔案系統
- Process
- 網路介面
- Hostname

### Control Groups

Control Groups，也就是 cgroups，可以限制 Process 使用的資源，例如：

- CPU
- 記憶體
- 網路頻寬

---

## 五、Docker

Docker 可以將應用程式、函式庫與相依套件包裝成可攜式的 Container Image。

這可以降低不同電腦之間的環境差異，避免發生：

> 在我的電腦上可以執行，但換到另一台電腦就不能執行。

---

## 六、Docker Image Layers

Docker Image 是由多個 Layer 組成。

Layer 可以被不同 Image 共用，因此可以：

- 減少下載時間
- 減少儲存空間
- 重複使用相同的基礎環境

當 Container 執行時，Docker 會在 Image 上方建立一個可寫入的 Layer。

---

## 七、執行 Python Container

```bash
docker run --rm python:3 python3 -c "print('Hello'+' World')"
```
這個指令會：

使用 python:3 Image。
啟動一個 Container。
在 Container 中執行 Python。
印出 Hello World。
<img width="658" height="30" alt="Helloworld" src="https://github.com/user-attachments/assets/a22428c1-7944-48b4-8dfb-f3181ba0b95d" />

---

## 八、建立 Flask Container
```bash
docker run -it \--name="LAN_A_LANG" \-p 51528:5000 \--hostname="Solomon_Container" \python:3 /bin/bash
```
參數說明：
| 參數 | 說明 |
|---|---|
| `-i` | 保持標準輸入開啟 |
| `-t` | 配置虛擬終端機 |
| `--name` | 設定 Container 名稱 |
| `-p 53500:5000` | 將主機 51528 Port 對應到 Container 5000 Port |
| `--hostname` | 設定 Container 的主機名稱 |
| `python:3` | 使用 Python 3 Image |   
| `/bin/bash` | 啟動 Bash Shell |

如果已經建立的話 就直接輸入 
```bash
docker exec -it LAN_A_LANG /bin/bash
```
<img width="556" height="35" alt="進入docker" src="https://github.com/user-attachments/assets/45b674c3-ddb7-4d2a-9aab-1cf7150224e2" />

---

## 九、建立 Python 虛擬環境

進入 Container 後執行：
```bash
   python3 -m venv Flask
   source Flask/bin/activate
   pip list
   pip install flask
```
建立虛擬環境的目的是隔離 Python 套件，避免套件互相影響。
<img width="572" height="35" alt="進入虛擬主機" src="https://github.com/user-attachments/assets/1b032096-0ec4-4f56-96e2-ee4f374f06d7" />

---

## 十、建立 Flask 程式

本週的 Flask 程式位於： [index.py](index.py)
<img width="540" height="121" alt="建立index py" src="https://github.com/user-attachments/assets/9a385418-0495-4b5d-a604-c890a3de3729" />

---

## 十一、啟動 Flask
```bash
   flask --app index.py run --host 0.0.0.0
```
也可以使用：

```bash
   export FLASK_APP=index.py
   export FLASK_RUN_HOST=0.0.0.0
   flask run
```
* `export FLASK_APP=index.py`
  * **作用**：告訴 Flask 應用程式的進入點（Entry Point）是哪個檔案。
  * **說明**：指定 `index.py`，讓 Flask 知道執行程式時要載入這個檔案來處理網頁請求。

* `export FLASK_RUN_HOST=0.0.0.0`
  * **作用**：設定 Flask 伺服器要監聽的網路介面（IP 位址）。
  * **說明**：預設僅允許本機連線，設定為 `0.0.0.0` 能監聽所有對外介面，在使用 Docker Container 或虛擬機時能讓外部順利連線。

* `flask run`
  * **作用**：正式啟動 Flask 網頁伺服器。
  * **說明**：讀取前面的設定參數開始在背景運行，等待並處理使用者的請求。

 <img width="730" height="160" alt="flask" src="https://github.com/user-attachments/assets/24875881-c38e-4e41-ba0d-414967d0b552" />

---

## 十二、測試 Flask

在 NCNU 內部的其他終端機執行：

```bash
   curl http://docker2.ncnu.net:51528/
```
預期會看到類似： You've hit LAN_A_LANG_Container

<img width="557" height="55" alt="hit" src="https://github.com/user-attachments/assets/8e8bffd2-e742-4195-b1ce-8b0bcdfdf036" />

<img width="722" height="171" alt="host_respond" src="https://github.com/user-attachments/assets/39f24124-32fe-46d5-8dd7-b652c9d275e9" />

<img width="666" height="263" alt="image" src="https://github.com/user-attachments/assets/4ffd257e-32b1-40b1-aa50-fa7f63b5e743" />

* 其中： 主機 Port 51528
              ↓
      Container Port 5000


----
# 本週心得

本週學習到 Docker 可以將應用程式與執行環境包裝在一起，降低環境差異。

透過 Flask 實作，我了解到：

  Container 內的程式可以提供 Web Service。
  Flask 預設使用 Port 5000。
  Docker 可以透過 Port Mapping 讓外部連線。
  0.0.0.0 可以讓服務監聽所有網路介面。
