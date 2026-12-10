const API_BASE_URL =
    "http://127.0.0.1:8000";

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
                const errData = await response.json();
                throw new Error(errData.detail || "彩色処理に失敗しました");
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

