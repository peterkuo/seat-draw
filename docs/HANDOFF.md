# 交接紀錄：`seat-draw`（隨機排座位）

## 1. 目前版本與狀態
- **版本**：`v001`
- **發布狀態**：**待 GH 發布員**（已通過全套機械硬防線與獨立評審團 2.1 增量複驗 **96 / 100（0 P0 / 0 P1 / 0 P2）**，完成本機乾淨 `git commit`、Local `catalog.mjs` 登記、`R223` `knowledge-links` 宣告與 `audit.mjs` 建檔，依單線解耦規範不自行執行 `gh repo create`）。
- **公開清單 1 行介紹草稿**：支援自訂排欄、點擊設定走道與釘選固定座位、講台 180° 學生／教師雙視角、相鄰避開規則與 A4 乾淨列印的離線排座位工具。

## 2. 品質閘門與評審團 2.1 驗收實證
- **R219 測試範圍矩陣**：[tools/test-profile.json](../tools/test-profile.json)（`general` 雙端主力，21 項全確認）
- **產品故事與公開證據**：[docs/PRODUCT-STORY.md](PRODUCT-STORY.md)、[docs/KNOWLEDGE.md](KNOWLEDGE.md)
- **自動化硬防線**：
  - `node --test tools/verify.mjs tools/seat.test.mjs`：**25 / 25 PASS**
  - `node tools/state-test.mjs`：**PASS**（50 輪雙射守恆、釘選／走道與 `R263` 雙向對調避開最佳化）
  - `node ../webapp-kit/tools/stability-lint.mjs . --strict --print-report`：**0 error, 0 warning**（`R202` 列印隔離綠燈）
  - `node ../webapp-kit/tools/stability-smoke.mjs .`：**8 / 8 gates PASS**
  - 隔離 Chromium 多視窗與列印實拍（`1280×800`、`390×844`、`844×390`、`740×360`、`?lang=ar` RTL、`?lang=de`、A4 Print、`offline.html` `file://`）：**全數通過**
- **獨立評審團 2.1（Jury 2.1）審查歷程**：
  - 初審（`c79cf43a`）：91 / 100 → 修復 `SEAT-01`（手動切換走道／釘選即時重算相鄰避開衝突、優先挑選最低衝突空桌遷位、走道切回座位自動回填候補名單）、`SEAT-02`（繁中 CSV `排` 對稱標題與泰語聲調修正）、`SEAT-03`（橫向第 3 排捲動露頭暗示）。
  - 獨立增量複驗（`f4d0e793`）：**96 / 100（0 P0 / 0 P1 / 0 P2，准予放行出廠）**。

## 3. 下一步（交由常駐 GH 發布員）
1. 建立遠端儲存庫 `seat-draw` 並推送 `main`、啟用 GitHub Pages。
2. 執行線上 `pages-smoke` 並投遞 `directory-queue` 上架公開清單。
