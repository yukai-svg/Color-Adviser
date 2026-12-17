const AUTH_API_BASE = ["5500", "5501", "3000"].includes(window.location.port) ? "http://127.0.0.1:8000" : "";

const FONT_SIZE_MAP = {
    0: "14px",
    1: "18px",
    2: "22px",
};

function getCurrentUser() {
    try {
        const raw = localStorage.getItem("colorAdviserUser");
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

function getCurrentUserId() {
    const user = getCurrentUser();
    return user && user.user_id ? user.user_id : 1;
}

// P型（1型色覚）・D型（2型色覚）シミュレーション用SVGフィルタをページに埋め込む
function ensureColorBlindFilters() {
    if (document.getElementById("color-blind-svg-filters")) return;

    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.id = "color-blind-svg-filters";
    svg.setAttribute("style", "position:absolute; width:0; height:0; pointer-events:none;");
    svg.innerHTML = `
        <defs>
            <!-- P型（1型色覚：Protanopia） -->
            <filter id="p-type-filter">
                <feColorMatrix type="matrix" values="
                    0.567, 0.433, 0.000, 0, 0
                    0.558, 0.442, 0.000, 0, 0
                    0.000, 0.242, 0.758, 0, 0
                    0,     0,     0,     1, 0"/>
            </filter>
            <!-- D型（2型色覚：Deuteranopia） -->
            <filter id="d-type-filter">
                <feColorMatrix type="matrix" values="
                    0.625, 0.375, 0.000, 0, 0
                    0.700, 0.300, 0.000, 0, 0
                    0.000, 0.300, 0.700, 0, 0
                    0,     0,     0,     1, 0"/>
            </filter>
        </defs>
    `;
    document.body.appendChild(svg);
}

// 全画面共通でヘッダーのアカウントバッジ用CSSを自動適用する
function ensureUserBadgeStyles() {
    if (document.getElementById("header-user-badge-styles")) return;

    const style = document.createElement("style");
    style.id = "header-user-badge-styles";
    style.textContent = `
        header nav {
            display: flex;
            align-items: center;
        }
        .user-badge {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 5px 14px 5px 6px;
            margin-right: 12px;
            border-radius: 999px;
            background: rgba(0, 0, 0, 0.08);
            color: #222;
            font-size: 0.85rem;
            font-weight: bold;
            line-height: 1;
        }
        .user-avatar {
            width: 28px;
            height: 28px;
            border-radius: 50%;
            background: #154f9b;
            color: #fff;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 0.8rem;
            font-weight: bold;
            flex-shrink: 0;
        }
        .user-name {
            max-width: 120px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .dark-mode .user-badge {
            background: rgba(255, 255, 255, 0.14);
            color: #fff;
        }
    `;
    document.head.appendChild(style);
}

function applyUserUiSettings(uiSettings) {
    if (!uiSettings) return;
    ensureColorBlindFilters();

    // 1. テーマ (true = light / false = dark)
    const isLightTheme = uiSettings.theme !== false;
    document.body.classList.toggle("dark-mode", !isLightTheme);
    localStorage.setItem("theme", isLightTheme ? "light" : "dark");

    // 2. フォントサイズ (0 = 14px, 1 = 18px, 2 = 22px)
    const px = FONT_SIZE_MAP[uiSettings.font_size] || "18px";
    document.documentElement.style.fontSize = px;
    localStorage.setItem("fontSize", px);

    // 3. P型出力・D型出力の適用
    const isP = Boolean(uiSettings.p_type_output);
    const isD = Boolean(uiSettings.d_type_output);
    document.body.classList.toggle("p-type-mode", isP);
    document.body.classList.toggle("d-type-mode", isD);

    if (isP) {
        document.documentElement.style.filter = "url(#p-type-filter)";
    } else if (isD) {
        document.documentElement.style.filter = "url(#d-type-filter)";
    } else {
        document.documentElement.style.filter = "none";
    }
}

// ログアウト処理
function logoutUser() {
    if (!confirm("ログアウトしますか？")) return;

    localStorage.removeItem("colorAdviserUser");
    localStorage.removeItem("theme");
    localStorage.removeItem("darkMode");
    localStorage.removeItem("fontSize");

    window.location.href = "login.html";
}

document.addEventListener("DOMContentLoaded", () => {
    const pathname = window.location.pathname;
    const isPublicPage =
        pathname.endsWith("login.html") ||
        pathname.endsWith("register.html") ||
        pathname.endsWith("index.html") ||
        pathname === "/";
    const user = getCurrentUser();

    // 履歴や設定などログイン必須ページは、未ログインならログイン画面へ誘導
    if (!user && !isPublicPage) {
        window.location.href = "login.html";
        return;
    }

    const nav = document.querySelector("header nav");

    if (user) {
        applyUserUiSettings(user.ui_settings);

        if (nav) {
            ensureUserBadgeStyles();

            // ヘッダーにユーザー名を表示（アバター＋バッジ形式）
            if (!document.getElementById("headerUserBadge")) {
                const badge = document.createElement("div");
                badge.id = "headerUserBadge";
                badge.className = "user-badge";

                const initial = (user.username || "?").trim().charAt(0).toUpperCase();
                badge.innerHTML = `
                    <span class="user-avatar">${initial}</span>
                    <span class="user-name">${user.username}</span>
                `;
                nav.prepend(badge);
            }

            // 既存の「ログイン」ボタンを探して「ログアウト」ボタンに書き換える
            const loginBtn = nav.querySelector('.login-btn, a[href*="login.html"]');
            if (loginBtn) {
                loginBtn.textContent = "ログアウト";
                loginBtn.href = "#";
                loginBtn.classList.add("logout-btn");
            } else if (!nav.querySelector(".logout-btn")) {
                // ログインボタンがないページ（settings.html等）はログアウトボタンを追加
                const logoutLink = document.createElement("a");
                logoutLink.href = "#";
                logoutLink.className = "logout-btn";
                logoutLink.textContent = "ログアウト";
                nav.appendChild(logoutLink);
            }
        }
    }

    // すべての「ログアウト」ボタンにクリック処理を紐づけ
    document.querySelectorAll(".logout-btn").forEach((btn) => {
        btn.addEventListener("click", (e) => {
            e.preventDefault();
            logoutUser();
        });
    });
});

// UI設定変更時にサーバー（7.1.4 UI設定テーブル）へ即時保存する関数
async function saveUserUiSettingToServer(partialSettings) {
    const user = getCurrentUser();
    if (!user) return;

    const updatedUi = { ...(user.ui_settings || {}), ...partialSettings };
    const updatedUser = { ...user, ui_settings: updatedUi };
    localStorage.setItem("colorAdviserUser", JSON.stringify(updatedUser));
    applyUserUiSettings(updatedUi);

    const params = new URLSearchParams();
    if (partialSettings.font_size !== undefined) params.set("font_size", String(partialSettings.font_size));
    if (partialSettings.theme !== undefined) params.set("theme", String(partialSettings.theme));
    if (partialSettings.p_type_output !== undefined) params.set("p_type_output", String(partialSettings.p_type_output));
    if (partialSettings.d_type_output !== undefined) params.set("d_type_output", String(partialSettings.d_type_output));

    try {
        await fetch(`${AUTH_API_BASE}/api/users/${user.user_id}/settings?${params.toString()}`, {
            method: "PATCH",
        });
    } catch (e) {
        console.error("UI設定の保存に失敗しました:", e);
    }
}