// main.js の1〜2行目をこの1行だけにする（isLocalLiveServer を使わない書き方）
const API_BASE_URL = ["5500", "5501", "3000"].includes(window.location.port) ? "http://127.0.0.1:8000" : "";

function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    const div = document.createElement("div");
    div.textContent = String(str);
    return div.innerHTML;
}

// ==========================================
// 1. 履歴一覧画面（historylist.html）の処理
// ==========================================
async function initHistoryListPage() {
    const historyList = document.querySelector(".history-list");
    const emptyHistory = document.querySelector(".empty-history");
    if (!historyList) return;

    const filterAllBtn = document.getElementById("filterAllBtn");
    const filterSavedBtn = document.getElementById("filterSavedBtn");
    let isSavedOnlyMode = false;

    async function loadHistories(savedOnly = false) {
        isSavedOnlyMode = savedOnly;

        try {
            const userId = getCurrentUserId();
            const res = await fetch(`${API_BASE}/api/histories?user_id=${userId}&saved_only=${savedOnly}`);
            if (!res.ok) throw new Error("履歴一覧の取得に失敗");
            const data = await res.json();
            const histories = data.histories || [];

            // historylist.css に合わせたカード構造で描画
            // サムネイル・イメージ文・メインカラー・日時・お気に入り★を表示するカード構造
            historyList.innerHTML = histories.map((item) => {
                const isSaved = Boolean(item.save_flag);
                const thumbUrl = item.colored_image_path
                    ? `${API_BASE}${item.colored_image_path}`
                    : "";
                const themeLabel = item.theme_text && item.theme_text.trim() !== ""
                    ? escapeHtml(item.theme_text)
                    : "イメージ指定なし";
                const themeClass = item.theme_text && item.theme_text.trim() !== ""
                    ? "history-theme"
                    : "history-theme is-empty";
                const mainColor = item.main_color ? escapeHtml(item.main_color) : "";

                const colorBadgeHtml = mainColor
                    ? `<span class="history-color-badge">
                           <span class="history-color-dot" style="background:${mainColor};"></span>
                           ${mainColor}
                       </span>`
                    : "";

                const thumbHtml = thumbUrl
                    ? `<div class="history-thumb-wrap">
                           <img src="${thumbUrl}" alt="着色後サムネイル" class="history-thumb">
                       </div>`
                    : "";

                return `
                <div class="history-card" onclick="openHistory(${item.history_id})">
                    <div class="history-card-left">
                        ${thumbHtml}
                        <div class="history-card-info">
                            <div class="${themeClass}">${themeLabel}</div>
                            <div class="history-meta-row">
                                ${colorBadgeHtml}
                                <span class="history-date">${escapeHtml(item.used_at)}</span>
                            </div>
                        </div>
                    </div>
                    <button
                        type="button"
                        class="favorite-btn ${isSaved ? "active" : ""}"
                        data-id="${item.history_id}"
                        title="お気に入り切り替え"
                    >${isSaved ? "★" : "☆"}</button>
                </div>`;
            }).join("");

            // 0件なら .empty-history を表示、1件以上なら非表示
            if (emptyHistory) {
                const historyCards = historyList.querySelectorAll(".history-card");
                emptyHistory.style.display = historyCards.length > 0 ? "none" : "flex";
            }

            // ★/☆ お気に入りボタンのクリック処理（MariaDBの save_flag と連動）
            historyList.querySelectorAll(".favorite-btn").forEach((button) => {
                button.addEventListener("click", async (e) => {
                    e.stopPropagation();
                    const id = button.dataset.id;
                    const nextState = !button.classList.contains("active");

                    try {
                        const patchRes = await fetch(
                            `${API_BASE}/api/histories/${id}/save?save_flag=${nextState}`,
                            { method: "PATCH" }
                        );
                        if (!patchRes.ok) throw new Error("保存フラグ更新失敗");

                        // 「★ お気に入りのみ」表示中に星を外したら即座に一覧を再描画して除外
                        if (isSavedOnlyMode && !nextState) {
                            await loadHistories(true);
                        } else {
                            button.classList.toggle("active", nextState);
                            button.textContent = nextState ? "★" : "☆";
                        }
                    } catch (err) {
                        console.error(err);
                        alert("お気に入り状態の更新に失敗しました。");
                    }
                });
            });
        } catch (err) {
            console.error("履歴一覧の読み込みエラー:", err);
            if (emptyHistory) {
                emptyHistory.style.display = "flex";
            }
        }
    }

    // 「すべて表示」「★ お気に入りのみ」タブ切り替えイベント
    if (filterAllBtn && filterSavedBtn) {
        filterAllBtn.addEventListener("click", () => {
            filterAllBtn.classList.add("active");
            filterSavedBtn.classList.remove("active");
            loadHistories(false);
        });

        filterSavedBtn.addEventListener("click", () => {
            filterSavedBtn.classList.add("active");
            filterAllBtn.classList.remove("active");
            loadHistories(true);
        });
    }

    // 初回読み込み（すべて表示）
    await loadHistories(false);
}

function openHistory(historyId) {
    window.location.href = `history.html?id=${historyId}`;
}

// ==========================================
// 2. 履歴詳細画面（history.html）の処理
// ==========================================
async function initHistoryDetailPage() {
    const detailContainer = document.querySelector(".history-detail");
    if (!detailContainer) return;

    const params = new URLSearchParams(window.location.search);
    const historyId = params.get("id");
    
    const userId = getCurrentUserId();
    const url = historyId
    ? `${API_BASE}/api/histories/${historyId}`
    : `${API_BASE}/api/histories?user_id=${userId}`;

    try {
        const res = await fetch(url);
        if (!res.ok) throw new Error("履歴詳細の取得に失敗");
        const data = await res.json();
        const item = historyId ? data : (data.histories && data.histories[0]);

        if (!item) {
            detailContainer.innerHTML = "<p>表示できる履歴がありません。</p>";
            return;
        }

        // 日時
        const dateEl = detailContainer.querySelector(".history-date");
        if (dateEl) dateEl.textContent = item.used_at;

        // 着色前・着色後の画像
        const imgs = detailContainer.querySelectorAll(".history-images img");
        if (imgs[0]) imgs[0].src = `${API_BASE}${item.original_image_path}`;
        if (imgs[1]) imgs[1].src = `${API_BASE}${item.colored_image_path}`;

        // メイン・サブ・アクセントカラー
        const colorsEl = detailContainer.querySelector(".history-colors");
        if (colorsEl) {
            const subHtml = item.sub_color
                ? `<div class="color-row"><span>サブカラー：${escapeHtml(item.sub_color)}</span><div class="color-chip" style="background:${escapeHtml(item.sub_color)}"></div></div>`
                : `<div class="color-row"><span>サブカラー：AIおまかせ</span></div>`;

            const accentHtml = item.accent_color
                ? `<div class="color-row"><span>アクセントカラー：${escapeHtml(item.accent_color)}</span><div class="color-chip" style="background:${escapeHtml(item.accent_color)}"></div></div>`
                : `<div class="color-row"><span>アクセントカラー：AIおまかせ</span></div>`;

            colorsEl.innerHTML = `
                <div class="color-row">
                    <span>メインカラー：${escapeHtml(item.main_color)}</span>
                    <div class="color-chip" style="background:${escapeHtml(item.main_color)}"></div>
                </div>
                ${subHtml}
                ${accentHtml}
            `;
        }

        // AI配色アドバイス
        const expEl = detailContainer.querySelector(".history-explanation p");
        if (expEl) {
            expEl.innerHTML = escapeHtml(item.explanation).replace(/\n/g, "<br>");
        }
    } catch (err) {
        console.error("履歴詳細の読み込みエラー:", err);
    }
}

document.addEventListener("DOMContentLoaded", () => {
    initHistoryListPage();
    initHistoryDetailPage();
});