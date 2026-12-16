// main.js の1〜2行目をこの1行だけにする（isLocalLiveServer を使わない書き方）
const API_BASE_URL = ["5500", "5501", "3000"].includes(window.location.port) ? "http://127.0.0.1:8000" : "";

// 画面要素の取得
const uploadBoxEl = document.querySelector(".upload-box");
const uploadBtnEl = document.getElementById("uploadBtn");
const imageUploadEl = document.getElementById("imageUpload");

const uploadContentEl = document.getElementById("uploadContent");
const loadingContentEl = document.querySelector(".loading-content");
const paletteContentEl = document.querySelector(".palette-content");
const coloringContentEl = document.querySelector(".coloring-content");
const coloredResultContentEl = document.querySelector(".colored-result-content");

const colorPreviewEl = document.getElementById("colorPreview");
const colorCodeEl = document.getElementById("colorCode");
const mainColorInputEl = document.getElementById("mainColor");
const clearColorBtnEl = document.getElementById("clearColor");
const themeInputEl = document.querySelector('.form-row input[type="text"]:not(#colorCode)');

const decideBtnEl = document.querySelector(".decide-btn");
const generateBtnEl = document.querySelector(".generate-btn");
generateBtnEl.disabled = true;

const paletteBtnsEl = document.querySelectorAll(".palette-btn");

// 状態管理変数
let selectedFile = null;
let beforeImageDataUrl = null;
let generatedPalettes = null;
let selectedPaletteColors = null;



// タイムアウト付きfetchヘルパー（js/main.js の上部に追加）
async function fetchWithTimeout(url, options = {}, timeoutMs = 30000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, { ...options, signal: controller.signal });
    } catch (err) {
        if (err.name === "AbortError") {
            throw new Error("サーバーの応答がタイムアウトしました。時間をおいて再度お試しください。");
        }
        throw err;
    } finally {
        clearTimeout(timer);
    }
}


// 表示エリアの切り替えヘルパー
function showOnlySection(targetSection) {
    // 親の .upload-box が画像選択時に非表示になっている場合は再表示する
if (
    uploadBoxEl &&
    targetSection !== uploadContentEl &&
    targetSection !== coloredResultContentEl
) {
    uploadBoxEl.style.display = "block";
}
    [uploadContentEl, loadingContentEl, paletteContentEl, coloringContentEl, coloredResultContentEl].forEach((el) => {
        if (el) el.style.display = "none";
    });
    if (targetSection) targetSection.style.display = "block";
}

// 初期表示をアップロード画面に固定
showOnlySection(uploadContentEl);

// --------------------------------------------------
// 1. カラーピッカー操作
// --------------------------------------------------
function updateSelectedColor(hex) {
    const upperHex = hex.toUpperCase();
    if (colorCodeEl) colorCodeEl.value = upperHex;
    if (colorPreviewEl) colorPreviewEl.style.backgroundColor = upperHex;
}

if (colorCodeEl) colorCodeEl.value = "";
if (colorPreviewEl) colorPreviewEl.style.backgroundColor = "transparent";
if (mainColorInputEl) mainColorInputEl.value = "#FFFFFF";

// プレビュー枠またはテキスト欄クリックでカラーピッカーを開く
[colorPreviewEl, colorCodeEl].forEach((el) => {
    if (el && mainColorInputEl) {
        el.style.cursor = "pointer";
        el.addEventListener("click", () => {
            mainColorInputEl.click();
        });
    }
});

// カラーピッカーで色を選んだときにプレビューとコード欄へ反映する
if (mainColorInputEl) {
    mainColorInputEl.addEventListener("input", (e) => {
        updateSelectedColor(e.target.value);
    });
}

if (clearColorBtnEl && mainColorInputEl && colorCodeEl && colorPreviewEl) {
    clearColorBtnEl.addEventListener("click", () => {
        colorCodeEl.value = "";
        colorCodeEl.placeholder = "#FFFFFF";
        colorPreviewEl.style.backgroundColor = "transparent";
        mainColorInputEl.value = "#FFFFFF";
    });

}
const restartBtnEl =
    document.getElementById(
        "restartBtn"
    );

// --------------------------------------------------
// 2. 画像アップロード（クリック＆ドラッグ＆ドロップ）
// --------------------------------------------------
function handleFileSelected(file) {

    if (!file) return;

    selectedFile = file;

    const reader = new FileReader();
    reader.onload = (ev) => {
        beforeImageDataUrl = ev.target.result;

        if (uploadBoxEl) {
            uploadBoxEl.style.display = "none";
        }

        let imageArea = document.querySelector(".selected-image-area");
        if (!imageArea) {
            imageArea = document.createElement("div");
            imageArea.className = "selected-image-area";
            document.querySelector(".tool-section").insertBefore(
    imageArea,
    paletteContentEl
);
        }

        imageArea.innerHTML = `
            <div class="image-menu">⋮</div>
            <img src="${beforeImageDataUrl}" class="uploaded-image">
        `;
    };
    reader.readAsDataURL(file);
}

document.addEventListener("click", (e) => {
    if (e.target.classList.contains("image-menu") && imageUploadEl) {
        imageUploadEl.click();
    }
});

if (uploadBtnEl && imageUploadEl) {
    uploadBtnEl.addEventListener("click", () => {
        imageUploadEl.click();
    });
}

if (imageUploadEl) {
    imageUploadEl.addEventListener("change", (e) => {
        handleFileSelected(e.target.files[0]);
    });
}

if (uploadBoxEl) {
    uploadBoxEl.addEventListener("dragover", (e) => {
        e.preventDefault();
        uploadBoxEl.style.borderColor = "#4F46E5";
    });
    uploadBoxEl.addEventListener("dragleave", () => {
        uploadBoxEl.style.borderColor = "";
    });
    uploadBoxEl.addEventListener("drop", (e) => {
        e.preventDefault();
        uploadBoxEl.style.borderColor = "";
        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
            handleFileSelected(e.dataTransfer.files[0]);
        }
    });
}

// --------------------------------------------------
// 3. 「確定」ボタン押下 → パレット計算API呼び出し (POST /api/palette)
// --------------------------------------------------
if (decideBtnEl) {
    decideBtnEl.addEventListener("click", async () => {
        const mainColor = (colorCodeEl && colorCodeEl.value) ? colorCodeEl.value : "#FF130A";
const imageArea =
    document.querySelector(
        ".selected-image-area"
    );

if (imageArea) {

    imageArea.style.display =
        "none";

}

generateBtnEl.disabled = true;

generateBtnEl.textContent =
    "パレット生成中...";

showOnlySection(
    loadingContentEl
);
    
  
        try {
            const formData = new FormData();
            formData.append("main_color", mainColor);
            if (selectedFile) {
                formData.append("image", selectedFile);
            }

            const response = await fetch(`${API_BASE_URL}/api/palette`, {
                method: "POST",
                body: formData,
            });

            if (!response.ok) {
                const errData = await response.json();
                throw new Error(errData.detail || "パレット生成に失敗しました");
            }

            const data = await response.json();
            generatedPalettes = data.palettes;

            if (data.processed_image) {
                beforeImageDataUrl = data.processed_image;
                const uploadedImgEl = document.querySelector(".uploaded-image");
                if (uploadedImgEl) {
                    uploadedImgEl.src = data.processed_image;
                }
            }

            // 最初の3つのパレットボタンに色を反映（0:補色, 1:類似色, 2:三色配色）
            const paletteKeys = ["complementary", "analogous", "triadic"];
            paletteBtnsEl.forEach((btn, idx) => {
                if (idx < 3) {
                    const key = paletteKeys[idx];
                    const colors = generatedPalettes[key] || [];
                    const boxes = btn.querySelectorAll(".color-box");
                    boxes.forEach((box, cIdx) => {
                        if (colors[cIdx]) {
                            box.style.backgroundColor = colors[cIdx];
                            box.title = colors[cIdx];
                        }
                    });
                    btn.dataset.paletteKey = key;
                } else {
                    // 4つ目：AIおまかせモード
                    btn.dataset.paletteKey = "ai_auto";
                }
            });

            // デフォルトで1つ目（補色パレット）を選択状態にする
        // デフォルトで1つ目（補色パレット）を選択状態にする
selectPaletteButton(0);

/* ローディング非表示 */
loadingContentEl.style.display =
    "none";

/* 画像再表示 */
if (imageArea) {

    imageArea.style.display =
        "block";

}
uploadBoxEl.style.display =
    "none";
/* パレット表示 */
paletteContentEl.style.display =
    "block";

/* 色を塗るボタン有効化 */
generateBtnEl.disabled =
    false;

generateBtnEl.textContent =
    "🎨 色を塗る";

        } catch (err) {
            alert(`エラー: ${err.message}`);
            if (selectedFile && uploadBoxEl) {
                uploadBoxEl.style.display = "none";
            } else {
                showOnlySection(uploadContentEl);
            }
        }
    });
}

// --------------------------------------------------
// 4. パレットボタンの選択処理（4つ目は「メインカラーのみ＋AIおまかせ」）
// --------------------------------------------------
function selectPaletteButton(index) {
    const paletteKeys = ["complementary", "analogous", "triadic", "ai_auto"];
    paletteBtnsEl.forEach((btn, idx) => {
        if (idx === index) {
            btn.style.outline = "3px solid #4F46E5";
            btn.style.backgroundColor = "#EEF2FF";
        } else {
            btn.style.outline = "none";
            btn.style.backgroundColor = "";
        }
    });

    const key = paletteKeys[index];
    if (key === "ai_auto") {
        // メインカラー1色だけを渡す（残りはバックエンドのAIがテーマから自動決定）
        const currentMain = (colorCodeEl && colorCodeEl.value) ? colorCodeEl.value : "#FF130A";
        selectedPaletteColors = [currentMain];
    } else if (generatedPalettes) {
        selectedPaletteColors = generatedPalettes[key];
    }
}

paletteBtnsEl.forEach((btn, idx) => {
    btn.addEventListener("click", () => {
        selectPaletteButton(idx);
    });
});

// --------------------------------------------------
// 5. 「🎨 色を塗る」ボタン押下 → 解説＆彩色API呼び出し (POST /api/colorize)
// --------------------------------------------------
const recolorBtnEl = document.getElementById("recolorBtn");
const cancelColoringBtnEl = document.getElementById("cancelColoringBtn");
let currentColorizeController = null;

// 入力フォーム（画像プレビュー・パレット・色/イメージ入力・色塗りボタン）の表示/非表示をまとめて切り替える関数
function setInputControlsVisible(visible) {
    const imageArea = document.querySelector(".selected-image-area");
    const formRow = document.querySelector(".form-row");
    const generateWrap = document.querySelector(".generate-wrap");

    if (imageArea) imageArea.style.display = visible ? "" : "none";
    if (paletteContentEl) paletteContentEl.style.display = visible ? "block" : "none";
    if (formRow) formRow.style.display = visible ? "" : "none";
    if (generateWrap) generateWrap.style.display = visible ? "" : "none";
}

// キャンセルボタン押下時の処理
if (cancelColoringBtnEl) {
    cancelColoringBtnEl.addEventListener("click", () => {
        if (currentColorizeController) {
            currentColorizeController.abort();
            currentColorizeController = null;
        }
    });
}

if (generateBtnEl) {
    generateBtnEl.addEventListener("click", async () => {
        if (!selectedFile) {
            alert("先に線画画像をアップロードしてください。");
            return;
        }

        // パレット未選択の場合でも、メインカラーが入っていれば「メインカラーのみ（AIおまかせ）」として自動進行
        let colorsToSend = selectedPaletteColors;
        if (!colorsToSend) {
            const currentMain = (colorCodeEl && colorCodeEl.value) ? colorCodeEl.value : null;
            if (!currentMain) {
                alert("先にメインカラーを選んでください。");
                return;
            }
            colorsToSend = [currentMain];
        }

        const themeText = themeInputEl ? themeInputEl.value.trim() : "";

        // 実行中は二重押し防止＆ローディング画面表示
        generateBtnEl.disabled = true;
        if (recolorBtnEl) recolorBtnEl.disabled = true;

        uploadBoxEl.style.display = "flex";
        setInputControlsVisible(false);
        showOnlySection(coloringContentEl);

        // 通信中断用の AbortController を生成
        currentColorizeController = new AbortController();

        try {
            const formData = new FormData();
            formData.append("image", selectedFile);
            formData.append("colors", JSON.stringify(colorsToSend));
            formData.append("theme", themeText);
            formData.append("user_id", String(getCurrentUserId()));

            const response = await fetch(`${API_BASE_URL}/api/colorize`, {
                method: "POST",
                body: formData,
                signal: currentColorizeController.signal,
            });

            if (!response.ok) {
                const errData = await response.json().catch(() => ({}));
                const message = errData.detail || "画像の処理中にエラーが発生しました。";
                showLineArtWarning(`⚠️ ${message}`);
                return;
            }

      const data = await response.json();

const beforeBox =
    coloredResultContentEl.querySelector(
        ".before-image .image-box"
    );

const afterBox =
    coloredResultContentEl.querySelector(
        ".after-image .image-box"
    );

if (beforeBox) {
    beforeBox.innerHTML = `
<img
    src="${beforeImageDataUrl}"
    crossorigin="anonymous"
    alt="着色前"
    style="
        width:100%;
        height:100%;
        object-fit:contain;
    ">
`;
}

if (afterBox) {
    afterBox.innerHTML = `
<img
    src="${data.colored_image}"
    crossorigin="anonymous"
    alt="着色後"
    style="
        width:100%;
        height:100%;
        object-fit:contain;
    ">
`;
}
            // 使用パレットの表示（1色のみの場合は1枠だけ色を表示し、残りは隠す）
            const usedBoxes = coloredResultContentEl.querySelectorAll(".selected-palette .color-box");
            usedBoxes.forEach((box, idx) => {
                if (data.used_colors[idx]) {
                    box.style.display = "inline-block";
                    box.style.backgroundColor = data.used_colors[idx];
                    box.title = data.used_colors[idx];
                } else {
                    box.style.display = "none";
                }
            });
const explanationEl = document.getElementById("aiExplanation");

if (explanationEl) {
    explanationEl.textContent = data.explanation;
}

// 結果画面に色覚サポート切り替えバーを表示（未生成時のみ作成）
let cvdBar = document.getElementById("resultCvdToggleBar");
if (!cvdBar && explanationEl) {
    cvdBar = document.createElement("div");
    cvdBar.id = "resultCvdToggleBar";
    cvdBar.style.cssText = "display:flex; gap:8px; justify-content:center; margin:14px 0;";
    cvdBar.innerHTML = `
        <button type="button" data-cvd="normal" style="padding:6px 14px; border-radius:20px; border:1px solid #ccc; cursor:pointer;">通常表示</button>
        <button type="button" data-cvd="p" style="padding:6px 14px; border-radius:20px; border:1px solid #ccc; cursor:pointer;">P型出力</button>
        <button type="button" data-cvd="d" style="padding:6px 14px; border-radius:20px; border:1px solid #ccc; cursor:pointer;">D型出力</button>
    `;
    explanationEl.insertAdjacentElement("beforebegin", cvdBar);

    cvdBar.querySelectorAll("button").forEach((btn) => {
        btn.addEventListener("click", () => {
            const mode = btn.dataset.cvd;
            document.body.classList.toggle("p-type-mode", mode === "p");
            document.body.classList.toggle("d-type-mode", mode === "d");

            // 1. 親要素（html や main, section 等）にかかっているフィルターをすべて解除
            document.querySelectorAll("*").forEach((node) => {
                const currentFilter = getComputedStyle(node).filter;
                if (currentFilter && currentFilter !== "none") {
                    node.style.setProperty("filter", "none", "important");
                }
            });

            // 2. 選択されたモードに応じて画像とパレット色枠だけにフィルターを適用
            const targets = document.querySelectorAll(
                ".after-image img, .selected-palette .color-box, .palette-btn .color-box"
            );
            targets.forEach((el) => {
                if (mode === "p") {
                    el.style.setProperty("filter", "url(#protanopia-filter)", "important");
                } else if (mode === "d") {
                    el.style.setProperty("filter", "url(#deuteranopia-filter)", "important");
                } else {
                    el.style.setProperty("filter", "none", "important");
                }
            });
        });
    });
}

/* ローディング用灰色ボックスを消す */
            uploadBoxEl.style.display = "none";

            // 結果表示とともに、下の入力コントロール（前回値が残った状態）も再表示する
            showOnlySection(coloredResultContentEl);
            setInputControlsVisible(true);
          const imageArea =
    document.querySelector(
        ".selected-image-area"
    );

if (imageArea) {
    imageArea.style.display =
        "none";
}

paletteContentEl.style.display =
    "none";

        } catch (err) {
           if (err.name === "AbortError") {

    uploadBoxEl.style.display = "none";

    if (coloringContentEl) {
        coloringContentEl.style.display = "none";
    }

    setInputControlsVisible(true);

} else {
                alert(`エラー: ${err.message}`);
                showOnlySection(paletteContentEl);
                setInputControlsVisible(true);
            }
        } finally {
            currentColorizeController = null;
            generateBtnEl.disabled = false;
            if (recolorBtnEl) recolorBtnEl.disabled = false;
        }
    });
}

// 結果画面の「🔄 塗りなおす」ボタン押下時の処理
if (recolorBtnEl && generateBtnEl) {
    recolorBtnEl.addEventListener("click", () => {
        if (generateBtnEl.disabled) return;

        if (uploadBoxEl) {
            uploadBoxEl.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        generateBtnEl.click();
    });
}

// --------------------------------------------------
// 6. ページトップへ戻るボタン
// --------------------------------------------------
const topBtnEl = document.getElementById("topBtn");
if (topBtnEl) {
    topBtnEl.addEventListener("click", () => {
        window.scrollTo({ top: 0, behavior: "smooth" });
    });
}
const privacyModal =
    document.getElementById("privacyModal");

const termsModal =
    document.getElementById("termsModal");

/* プライバシー */
document
    .getElementById("privacyLink")
    .addEventListener("click", (e) => {

        e.preventDefault();

        privacyModal.style.display =
            "flex";

    });

/* 利用規約 */
document
    .getElementById("termsLink")
    .addEventListener("click", (e) => {

        e.preventDefault();

        termsModal.style.display =
            "flex";

    });

/* プライバシー閉じる */
document
    .getElementById("closePrivacy")
    .addEventListener("click", () => {

        privacyModal.style.display =
            "none";

    });

/* 利用規約閉じる */
document
    .getElementById("closeTerms")
    .addEventListener("click", () => {

        termsModal.style.display =
            "none";

    });

/* モーダル外クリック */
window.addEventListener(
    "click",
    (e) => {

        if (e.target === privacyModal) {

            privacyModal.style.display =
                "none";

        }

        if (e.target === termsModal) {

            termsModal.style.display =
                "none";

        }

    }
);
if (restartBtnEl) {

    restartBtnEl.addEventListener(
        "click",
        () => {

            location.reload();

        }
    );

}

// --------------------------------------------------
// 7. 解説文のクリップボードコピー機能
// --------------------------------------------------
const copyExplanationBtnEl = document.getElementById("copyExplanationBtn");
const aiExplanationEl = document.getElementById("aiExplanation");

async function copyExplanationText() {
    if (!aiExplanationEl) return;
    const textToCopy = aiExplanationEl.textContent.trim();
    if (!textToCopy) return;

    try {
        await navigator.clipboard.writeText(textToCopy);
        if (copyExplanationBtnEl) {
            const originalLabel = copyExplanationBtnEl.textContent;
            copyExplanationBtnEl.textContent = "✅ コピーしました！";
            copyExplanationBtnEl.classList.add("copied");

            setTimeout(() => {
                copyExplanationBtnEl.textContent = originalLabel;
                copyExplanationBtnEl.classList.remove("copied");
            }, 2000);
        }
    } catch (err) {
        alert("クリップボードへのコピーに失敗しました。");
    }
}

if (copyExplanationBtnEl) {
    copyExplanationBtnEl.addEventListener("click", copyExplanationText);
}

if (aiExplanationEl) {
    aiExplanationEl.addEventListener("click", copyExplanationText);
}

// --------------------------------------------------
// 8. カラーパレットの各色クリックでHEXコードをクリップボードへコピー
// --------------------------------------------------

// rgb(r, g, b) 形式の文字列を #RRGGBB 形式に変換するヘルパー関数
function normalizeToHex(colorStr) {
    if (!colorStr) return "";
    const trimmed = colorStr.trim();
    if (trimmed.startsWith("#")) {
        return trimmed.toUpperCase();
    }
    const rgbMatch = trimmed.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
    if (rgbMatch) {
        const toHex = (n) => Number(n).toString(16).padStart(2, "0").toUpperCase();
        return `#${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`;
    }
    return trimmed.toUpperCase();
}

// コピー完了時に画面右下に一時表示する通知（トースト）
function showCopyToast(message) {
    let toast = document.getElementById("copyToast");
    if (!toast) {
        toast = document.createElement("div");
        toast.id = "copyToast";
        toast.className = "copy-toast";
        document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(toast._hideTimer);
    toast._hideTimer = setTimeout(() => {
        toast.classList.remove("show");
    }, 1800);
}

// パレット選択ボタン内の色ボックス、および結果画面の使用パレット色ボックスのクリックを監視
document.addEventListener("click", async (e) => {
    // クリックされた要素が .color-box か、パレット内の色スウォッチか判定
    const colorBox = e.target.closest(".color-box, .palette-color, .swatch");
    if (!colorBox) return;

    // 結果画面の使用パレット(.selected-palette内の.color-box)の場合は親ボタンの選択処理を邪魔しない
    // パレット選択ボタン(.palette-btn)内の色ボックスをクリックした場合は、パレット選択も同時に行いつつコピーする
    const rawColor =
        colorBox.dataset.color ||
        colorBox.getAttribute("title") ||
        colorBox.style.backgroundColor ||
        getComputedStyle(colorBox).backgroundColor;

    const hexCode = normalizeToHex(rawColor);
    if (!hexCode || hexCode === "TRANSPARENT" || hexCode === "RGBA(0, 0, 0, 0)") return;

    try {
        await navigator.clipboard.writeText(hexCode);
        showCopyToast(`📋 ${hexCode} をコピーしました！`);
    } catch (err) {
        console.error("HEXコードのコピーに失敗しました:", err);
    }
});

// --------------------------------------------------
// 9. ホバー時の元カラーコード表示 ＆ 画像スポイト機能（色覚サポート支援）
// --------------------------------------------------

// RGB値から人間にも分かりやすい大まかな色名を返すヘルパー（P型・D型支援用）
function getApproximateColorName(r, g, b) {
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const diff = max - min;

    if (max < 45) return "黒系";
    if (min > 215 && diff < 25) return "白系";
    if (diff < 25) return "グレー系";

    let hue = 0;
    if (max === r) {
        hue = ((g - b) / diff) % 6;
    } else if (max === g) {
        hue = (b - r) / diff + 2;
    } else {
        hue = (r - g) / diff + 4;
    }
    hue = Math.round(hue * 60);
    if (hue < 0) hue += 360;

    if (hue < 15 || hue >= 345) return "赤系";
    if (hue < 42) return "オレンジ系";
    if (hue < 70) return "黄系";
    if (hue < 160) return "緑系";
    if (hue < 200) return "水色系";
    if (hue < 255) return "青系";
    if (hue < 290) return "紫系";
    return "ピンク・マゼンタ系";
}

function rgbToHexAndLabel(r, g, b) {
    const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0").toUpperCase();
    const hex = `#${toHex(r)}${toHex(g)}${toHex(b)}`;
    const name = getApproximateColorName(r, g, b);
    return { hex, name };
}

// カーソル追従ツールチップ生成
const colorHoverTooltip = document.createElement("div");
colorHoverTooltip.id = "colorHoverTooltip";
colorHoverTooltip.style.cssText = `
    position: fixed;
    display: none;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    background: rgba(20, 20, 20, 0.92);
    color: #fff;
    border-radius: 8px;
    font-size: 13px;
    font-weight: bold;
    pointer-events: none;
    z-index: 99999;
    box-shadow: 0 4px 12px rgba(0,0,0,0.25);
`;
document.body.appendChild(colorHoverTooltip);

function showColorTooltip(x, y, hex, name) {
    // ツールチップ内の見本色だけはフィルターの影響を受けないよう元色を表示
    colorHoverTooltip.innerHTML = `
        <span style="display:inline-block; width:14px; height:14px; border-radius:3px; border:1px solid #fff; background:${hex}; filter:none !important;"></span>
        <span>${hex}（${name}）</span>
    `;
    colorHoverTooltip.style.left = `${x + 14}px`;
    colorHoverTooltip.style.top = `${y + 14}px`;
    colorHoverTooltip.style.display = "flex";
}

function hideColorTooltip() {
    colorHoverTooltip.style.display = "none";
}

// 画像から元ピクセル色を読み取るオフスクリーンCanvasキャッシュ
const imageCanvasCache = new WeakMap();

function getPixelColorFromImg(imgEl, clientX, clientY) {
    if (!imgEl || !imgEl.complete || !imgEl.naturalWidth) return null;

    const rect = imgEl.getBoundingClientRect();
    // object-fit: contain の余白を考慮して実描画領域を計算
    const imgRatio = imgEl.naturalWidth / imgEl.naturalHeight;
    const boxRatio = rect.width / rect.height;

    let renderWidth = rect.width;
    let renderHeight = rect.height;
    let offsetX = 0;
    let offsetY = 0;

    if (imgRatio > boxRatio) {
        renderHeight = rect.width / imgRatio;
        offsetY = (rect.height - renderHeight) / 2;
    } else {
        renderWidth = rect.height * imgRatio;
        offsetX = (rect.width - renderWidth) / 2;
    }

    const relX = clientX - rect.left - offsetX;
    const relY = clientY - rect.top - offsetY;

    if (relX < 0 || relY < 0 || relX > renderWidth || relY > renderHeight) {
        return null;
    }

    const px = Math.floor((relX / renderWidth) * imgEl.naturalWidth);
    const py = Math.floor((relY / renderHeight) * imgEl.naturalHeight);

    let cache = imageCanvasCache.get(imgEl);
    if (!cache || cache.src !== imgEl.src) {
        const canvas = document.createElement("canvas");
        canvas.width = imgEl.naturalWidth;
        canvas.height = imgEl.naturalHeight;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        try {
            ctx.drawImage(imgEl, 0, 0);
            cache = { src: imgEl.src, ctx };
            imageCanvasCache.set(imgEl, cache);
        } catch (err) {
            return null;
        }
    }

    try {
        const pixel = cache.ctx.getImageData(px, py, 1, 1).data;
        if (pixel[3] === 0) return null; // 透明部分
        return rgbToHexAndLabel(pixel[0], pixel[1], pixel[2]);
    } catch (err) {
        return null;
    }
}

// スポイトモード状態管理
let isEyedropperActive = false;

// メインカラー欄の横に「🖌️ スポイト」ボタンを自動追加
if (clearColorBtnEl && clearColorBtnEl.parentElement) {
    const eyedropperBtn = document.createElement("button");
    eyedropperBtn.type = "button";
    eyedropperBtn.id = "eyedropperBtn";
    eyedropperBtn.textContent = "🖌️ スポイト";
    eyedropperBtn.title = "画像やパレットをクリックして元の色を取得";
    eyedropperBtn.style.cssText = `
        margin-left: 6px;
        padding: 6px 12px;
        border-radius: 6px;
        border: 1px solid #888;
        background: #fff;
        cursor: pointer;
        font-weight: bold;
    `;
    clearColorBtnEl.insertAdjacentElement("afterend", eyedropperBtn);

    eyedropperBtn.addEventListener("click", () => {
        isEyedropperActive = !isEyedropperActive;
        eyedropperBtn.style.background = isEyedropperActive ? "#4F46E5" : "#fff";
        eyedropperBtn.style.color = isEyedropperActive ? "#fff" : "#000";
        eyedropperBtn.textContent = isEyedropperActive ? "🖌️ スポイト中（画像をクリック）" : "🖌️ スポイト";
        document.body.style.cursor = isEyedropperActive ? "crosshair" : "";
    });
}

// マウス移動時：パレット色枠・画像上の元カラーコード＆色名をツールチップ表示
// マウス移動時：パレット色枠・画像上の元カラーコード＆色名をツールチップ表示
document.addEventListener("mousemove", (e) => {
    // 1. パレットの色枠にホバーした場合
    const colorBox = e.target.closest(".color-box, .palette-color, .swatch");
    if (colorBox) {
        // ブラウザ標準の白いツールチップ（title属性）と被らないよう data-color に移して消す
        if (colorBox.hasAttribute("title")) {
            if (!colorBox.dataset.color) {
                colorBox.dataset.color = colorBox.getAttribute("title");
            }
            colorBox.removeAttribute("title");
        }
        // 親ボタン側にも title がついている場合は一緒に消す
        const parentBtn = colorBox.closest("button");
        if (parentBtn && parentBtn.hasAttribute("title")) {
            if (!colorBox.dataset.color) {
                colorBox.dataset.color = parentBtn.getAttribute("title");
            }
            parentBtn.removeAttribute("title");
        }

        const raw =
            colorBox.dataset.color ||
            colorBox.style.backgroundColor;
        const hex = normalizeToHex(raw);
        if (hex && hex.startsWith("#") && hex.length === 7) {
            const r = parseInt(hex.slice(1, 3), 16);
            const g = parseInt(hex.slice(3, 5), 16);
            const b = parseInt(hex.slice(5, 7), 16);
            showColorTooltip(e.clientX, e.clientY, hex, getApproximateColorName(r, g, b));
            return;
        }
    }

    // 2. 着色後画像・アップロード画像にホバーした場合
    const targetImg = e.target.closest(".after-image img, .before-image img, .uploaded-image");
    if (targetImg) {
        const colorInfo = getPixelColorFromImg(targetImg, e.clientX, e.clientY);
        if (colorInfo) {
            showColorTooltip(e.clientX, e.clientY, colorInfo.hex, colorInfo.name);
            return;
        }
    }

    hideColorTooltip();
});

// スポイトモード中にクリックした場所の元色をメインカラーへ反映
document.addEventListener("click", (e) => {
    if (!isEyedropperActive) return;
    if (e.target.id === "eyedropperBtn") return;

    let pickedHex = null;

    const targetImg = e.target.closest(".after-image img, .before-image img, .uploaded-image");
    if (targetImg) {
        const info = getPixelColorFromImg(targetImg, e.clientX, e.clientY);
        if (info) pickedHex = info.hex;
    }

    const colorBox = e.target.closest(".color-box, .palette-color, .swatch");
    if (!pickedHex && colorBox) {
        const raw = colorBox.dataset.color || colorBox.getAttribute("title") || colorBox.style.backgroundColor;
        const hex = normalizeToHex(raw);
        if (hex && hex.startsWith("#")) pickedHex = hex;
    }

    if (pickedHex) {
        e.preventDefault();
        e.stopPropagation();
        updateSelectedColor(pickedHex);
        if (mainColorInputEl) mainColorInputEl.value = pickedHex;

        navigator.clipboard?.writeText(pickedHex).catch(() => {});
        showCopyToast(`🖌️ ${pickedHex} を設定＆コピーしました（ペイントソフトに貼付可）`);

        // スポイトモード自動終了
        isEyedropperActive = false;
        const btn = document.getElementById("eyedropperBtn");
        if (btn) {
            btn.style.background = "#fff";
            btn.style.color = "#000";
            btn.textContent = "🖌️ スポイト";
        }
        document.body.style.cursor = "";
    }
}, true);


// 結果画面の使用パレットから「ペイントソフト用カラーチップ画像」をPNG出力する
function downloadPalettePng(colors) {
    if (!colors || colors.length === 0) return;
    const canvas = document.createElement("canvas");
    const chipW = 140;
    const chipH = 110;
    canvas.width = chipW * colors.length;
    canvas.height = chipH;
    const ctx = canvas.getContext("2d");

    colors.forEach((hex, i) => {
        const x = i * chipW;
        // 色見本エリア（フィルターなしの元色）
        ctx.fillStyle = hex;
        ctx.fillRect(x, 0, chipW, 72);

        // 下部にHEXコードと色名ラベルを描画
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(x, 72, chipW, 38);
        ctx.fillStyle = "#111111";
        ctx.font = "bold 13px sans-serif";
        ctx.textAlign = "center";

        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        const label = `${hex} (${getApproximateColorName(r, g, b)})`;
        ctx.fillText(label, x + chipW / 2, 95);
    });

    const link = document.createElement("a");
    link.download = "color_palette_guide.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
}

// --------------------------------------------------
// 10. 着色済み画像のアップロード検知＆警告コメント表示
// --------------------------------------------------

// 警告メッセージ表示エリアを生成（アップロードinputの直後に自動挿入）
// --------------------------------------------------
// 10. 着色済み画像のアップロード検知＆警告コメント表示（「色を塗る」ボタンの隣に表示）
// --------------------------------------------------

const lineArtWarningBox = document.createElement("span");
lineArtWarningBox.id = "lineArtWarningBox";
lineArtWarningBox.style.cssText = `
    display: none;
    margin-left: 12px;
    padding: 8px 12px;
    background: #FEF2F2;
    border: 1px solid #F87171;
    border-left: 4px solid #DC2626;
    color: #991B1B;
    border-radius: 6px;
    font-size: 13px;
    line-height: 1.4;
    font-weight: bold;
    text-align: left;
    vertical-align: middle;
    max-width: 380px;
`;

// 「色を塗る」ボタンを探して、そのすぐ右隣に配置する
const colorizeBtnEl = Array.from(document.querySelectorAll("button")).find((btn) =>
    (btn.textContent || "").includes("色を塗る")
);

if (colorizeBtnEl && colorizeBtnEl.parentElement) {
    // ボタンとメッセージを横並びにするためのラッパーを作成
    const wrapper = document.createElement("div");
    wrapper.style.cssText = `
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-wrap: wrap;
        gap: 8px;
    `;
    colorizeBtnEl.parentElement.insertBefore(wrapper, colorizeBtnEl);
    wrapper.appendChild(colorizeBtnEl);
    wrapper.appendChild(lineArtWarningBox);
} else {
    // 万が一ボタンが見つからない場合のフォールバック
    const fileInputElFallback = document.querySelector('input[type="file"]');
    if (fileInputElFallback && fileInputElFallback.parentElement) {
        fileInputElFallback.parentElement.insertAdjacentElement("afterend", lineArtWarningBox);
    }
}

function showLineArtWarning(message) {
    lineArtWarningBox.innerHTML = message;
    lineArtWarningBox.style.display = "inline-block";
}

function hideLineArtWarning() {
    lineArtWarningBox.style.display = "none";
    lineArtWarningBox.innerHTML = "";
}

// 画像ファイルが白黒線画（無彩色中心）かどうかを判定する関数
function checkIsMonochromeLineArt(file, maxColorRatio = 0.02) {
    return new Promise((resolve) => {
        const img = new Image();
        const url = URL.createObjectURL(file);

        img.onload = () => {
            const canvas = document.createElement("canvas");
            // 高速判定のため最大500pxに縮小してスキャン
            const scale = Math.min(1, 500 / Math.max(img.width, img.height));
            canvas.width = Math.max(1, Math.floor(img.width * scale));
            canvas.height = Math.max(1, Math.floor(img.height * scale));

            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            URL.revokeObjectURL(url);

            const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
            let opaqueCount = 0;
            let coloredCount = 0;

            for (let i = 0; i < data.length; i += 4) {
                const r = data[i];
                const g = data[i + 1];
                const b = data[i + 2];
                const a = data[i + 3];

                if (a <= 128) continue; // 透明ピクセルは除外
                opaqueCount++;

                const diff = Math.max(r, g, b) - Math.min(r, g, b);
                if (diff > 25) {
                    coloredCount++;
                }
            }

            if (opaqueCount === 0) {
                resolve({ ok: false, reason: "empty" });
                return;
            }

            const ratio = coloredCount / opaqueCount;
            resolve({
                ok: ratio <= maxColorRatio,
                reason: ratio <= maxColorRatio ? "ok" : "colored",
                ratio
            });
        };

        img.onerror = () => {
            URL.revokeObjectURL(url);
            resolve({ ok: true });
        };

        img.src = url;
    });
}

const fileInputEl = document.querySelector('input[type="file"]');

// ファイル選択時に即座にチェックしてコメントを表示
if (fileInputEl) {
    fileInputEl.addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file) {
            hideLineArtWarning();
            return;
        }

        const result = await checkIsMonochromeLineArt(file);
        if (!result.ok) {
            // 入力をリセットして誤送信を防ぐ
            fileInputEl.value = "";
            if (typeof selectedImageDataUrl !== "undefined") {
                selectedImageDataUrl = null;
            }

            const msg =
                result.reason === "empty"
                    ? "⚠️ 画像が空（すべて透明）のため読み込めません。線画画像を選択してください。"
                    : "⚠️ すでに色が塗られている画像は彩色できません。<br><span style='font-weight:normal; font-size:13px;'>白と黒の線画（塗り絵用の元画像）を選択してください。</span>";

            showLineArtWarning(msg);
            showCopyToast("⚠️ 着色済みの画像はアップロードできません");
            e.stopImmediatePropagation();
        } else {
            hideLineArtWarning();
        }
    }, true); // キャプチャフェーズで既存のchange処理より先に判定
}


// --------------------------------------------------
// 11. 「色を塗る」ボタン押下時の強制ブロック＆AI彩色中断ガード
// --------------------------------------------------

// 現在画面にセットされている画像要素やDataURLから無彩色（線画）か再検証する関数
function validateCurrentImageBeforeColorize(maxColorRatio = 0.02) {
    return new Promise((resolve) => {
        // 画面上のアップロード済み画像要素、または保持しているDataURLを取得
        const previewImg = document.querySelector(
            ".before-image img, .uploaded-image, #previewImage, .drop-zone img"
        );
        const src =
            (previewImg && previewImg.src) ||
            (typeof selectedImageDataUrl !== "undefined" ? selectedImageDataUrl : null);

        // 画像がまだセットされていない場合は既存チェックに任せる
        if (!src) {
            resolve({ ok: true });
            return;
        }

        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
            try {
                const canvas = document.createElement("canvas");
                const scale = Math.min(1, 500 / Math.max(img.width, img.height));
                canvas.width = Math.max(1, Math.floor(img.width * scale));
                canvas.height = Math.max(1, Math.floor(img.height * scale));

                const ctx = canvas.getContext("2d", { willReadFrequently: true });
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

                const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
                let opaqueCount = 0;
                let coloredCount = 0;

                for (let i = 0; i < data.length; i += 4) {
                    const a = data[i + 3];
                    if (a <= 128) continue;
                    opaqueCount++;

                    const diff =
                        Math.max(data[i], data[i + 1], data[i + 2]) -
                        Math.min(data[i], data[i + 1], data[i + 2]);
                    if (diff > 25) {
                        coloredCount++;
                    }
                }

                if (opaqueCount === 0) {
                    resolve({ ok: false, reason: "empty" });
                    return;
                }

                const ratio = coloredCount / opaqueCount;
                resolve({
                    ok: ratio <= maxColorRatio,
                    reason: ratio <= maxColorRatio ? "ok" : "colored"
                });
            } catch (err) {
                // ピクセル読み取り不可時はバックエンド側の検証に任せる
                resolve({ ok: true });
            }
        };
        img.onerror = () => resolve({ ok: true });
        img.src = src;
    });
}

// 「色を塗る」ボタンを探して、クリックされた瞬間に最優先でチェック＆強制中断する
document.addEventListener(
    "click",
    async (e) => {
        const btn = e.target.closest("button");
        if (!btn) return;

        // ボタンの文字が「色を塗る」を含む場合のみ対象にする
        const label = (btn.textContent || "").trim();
        if (!label.includes("色を塗る")) return;

        // すでに検証通過済みの再クリックならそのまま通す
        if (btn.dataset.lineArtVerified === "true") {
            btn.dataset.lineArtVerified = "false";
            return;
        }

        // 一旦元の「色を塗る」処理を強制ストップ！
        e.preventDefault();
        e.stopImmediatePropagation();

        const result = await validateCurrentImageBeforeColorize();
        if (!result.ok) {
            const msg =
                result.reason === "empty"
                    ? "⚠️ AI彩色を中断しました：画像が空（すべて透明）です。白黒の線画を選択してください。"
                    : "⚠️ AI彩色を中断しました：すでに色が塗られている画像は彩色できません。<br><span style='font-weight:normal; font-size:13px;'>白と黒の線画（塗り絵用の元画像）をアップロードしてから「色を塗る」を押してください。</span>";

            showLineArtWarning(msg);
            if (typeof showCopyToast === "function") {
                showCopyToast("⚠️ 着色済み画像のためAI彩色を中断しました");
            }
            // 警告メッセージが見える位置までスクロール
            lineArtWarningBox.scrollIntoView({ behavior: "smooth", block: "center" });
            return;
        }

        // 白黒線画であることが確認できたら、警告を消して本来の「色を塗る」処理を実行
        hideLineArtWarning();
        btn.dataset.lineArtVerified = "true";
        btn.click();
    },
    true // キャプチャフェーズで既存のクリックイベントより先に割り込む
);
