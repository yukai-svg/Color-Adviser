// js/settings.js
const PX_BY_FONT_CODE = { 0: "14px", 1: "18px", 2: "22px" };

document.addEventListener("DOMContentLoaded", () => {
    const user = getCurrentUser();
    const root = document.documentElement;

    // フォーム要素
    const readonlyIdInput = document.querySelector('.setting-section input[readonly]');
    const usernameInput = document.querySelector('.setting-section input[type="text"]:not([readonly])');

    // 文字サイズ・テーマ・色覚サポート・履歴保存
    const smallBtn = document.getElementById("font-small");
    const mediumBtn = document.getElementById("font-medium");
    const largeBtn = document.getElementById("font-large");
    const lightBtn = document.getElementById("light-theme");
    const darkBtn = document.getElementById("dark-theme");
    const pTypeCheckbox = document.getElementById("pTypeOutput");
    const dTypeCheckbox = document.getElementById("dTypeOutput");
    const historySave = document.getElementById("historySave");

    // 保存・リセットボタン
    const saveBtn = document.querySelector(".button-area .save-btn");
    const resetBtn = document.querySelector(".button-area .reset-btn");

    // 選択状態（設計書 7.1.4準拠: font_size=0/1/2, theme=true:ライト/false:ダーク）
    let selectedFontSize = user?.ui_settings?.font_size ?? 1;
    let selectedTheme = user ? (user.ui_settings?.theme !== false) : (localStorage.getItem("theme") !== "dark");

    function setFontActive(button) {
        [smallBtn, mediumBtn, largeBtn].forEach((b) => b && b.classList.remove("active"));
        if (button) button.classList.add("active");
    }

    function applyFontPreview(code) {
        const px = PX_BY_FONT_CODE[code] || "18px";
        root.style.fontSize = px;
        localStorage.setItem("fontSize", px);
        if (code === 0) setFontActive(smallBtn);
        else if (code === 2) setFontActive(largeBtn);
        else setFontActive(mediumBtn);
    }

    function applyThemePreview(isLight) {
        document.body.classList.toggle("dark-mode", !isLight);
        if (lightBtn && darkBtn) {
            lightBtn.classList.toggle("active", isLight);
            darkBtn.classList.toggle("active", !isLight);
        }
        localStorage.setItem("theme", isLight ? "light" : "dark");
    }

    // ===== 初期値の画面反映 =====
    if (user) {
        if (readonlyIdInput) readonlyIdInput.value = String(user.user_id).padStart(6, "0");
        if (usernameInput) usernameInput.value = user.username;
        if (pTypeCheckbox) pTypeCheckbox.checked = Boolean(user.ui_settings?.p_type_output);
        if (dTypeCheckbox) dTypeCheckbox.checked = Boolean(user.ui_settings?.d_type_output);
    }
    applyFontPreview(selectedFontSize);
    applyThemePreview(selectedTheme);

    // P型・D型スイッチの切り替え時に即時プレビュー（どちらか一方のみON）
    if (pTypeCheckbox) {
        pTypeCheckbox.addEventListener("change", () => {
            if (pTypeCheckbox.checked && dTypeCheckbox) {
                dTypeCheckbox.checked = false;
            }
            applyUserUiSettings({
                font_size: selectedFontSize,
                theme: selectedTheme,
                p_type_output: pTypeCheckbox.checked,
                d_type_output: dTypeCheckbox ? dTypeCheckbox.checked : false,
            });
        });
    }
    if (dTypeCheckbox) {
        dTypeCheckbox.addEventListener("change", () => {
            if (dTypeCheckbox.checked && pTypeCheckbox) {
                pTypeCheckbox.checked = false;
            }
            applyUserUiSettings({
                font_size: selectedFontSize,
                theme: selectedTheme,
                p_type_output: pTypeCheckbox ? pTypeCheckbox.checked : false,
                d_type_output: dTypeCheckbox.checked,
            });
        });
    }

    // 生成履歴の自動保存スイッチ復元
    const savedHistory = localStorage.getItem("historySave");
    if (historySave) {
        if (savedHistory !== null) {
            historySave.checked = savedHistory === "true";
        }
        historySave.addEventListener("change", () => {
            localStorage.setItem("historySave", historySave.checked);
        });
    }

    // ===== 文字サイズボタン =====
    if (smallBtn) smallBtn.addEventListener("click", () => {
        selectedFontSize = 0;
        applyFontPreview(0);
    });
    if (mediumBtn) mediumBtn.addEventListener("click", () => {
        selectedFontSize = 1;
        applyFontPreview(1);
    });
    if (largeBtn) largeBtn.addEventListener("click", () => {
        selectedFontSize = 2;
        applyFontPreview(2);
    });

    // ===== カラーテーマボタン =====
    if (lightBtn) lightBtn.addEventListener("click", () => {
        selectedTheme = true;
        applyThemePreview(true);
    });
    if (darkBtn) darkBtn.addEventListener("click", () => {
        selectedTheme = false;
        applyThemePreview(false);
    });

    // ===== 「設定を保存」ボタン（DBへ保存） =====
    if (saveBtn) {
        saveBtn.addEventListener("click", async () => {
            if (!user) {
                alert("設定を保存しました。");
                return;
            }
            saveBtn.disabled = true;
            saveBtn.textContent = "保存中...";

            try {
                // ユーザー名が変更されていれば更新
                const newUsername = usernameInput ? usernameInput.value.trim() : user.username;
                if (newUsername && newUsername !== user.username) {
                    const formData = new FormData();
                    formData.append("username", newUsername);
                    const profileRes = await fetch(`${AUTH_API_BASE}/api/users/${user.user_id}/profile`, {
                        method: "PATCH",
                        body: formData,
                    });
                    const profileData = await profileRes.json();
                    if (!profileRes.ok) {
                        throw new Error(profileData.detail || "ユーザー名の更新に失敗しました。");
                    }
                    user.username = profileData.username;
                }

                // 7.1.4 UI設定テーブルを更新
                const nextUi = {
                    font_size: selectedFontSize,
                    theme: selectedTheme,
                    p_type_output: pTypeCheckbox ? pTypeCheckbox.checked : false,
                    d_type_output: dTypeCheckbox ? dTypeCheckbox.checked : false,
                };
                user.ui_settings = nextUi;
                await saveUserUiSettingToServer(nextUi);

                const badge = document.getElementById("headerUserBadge");
                if (badge) badge.textContent = `👤 ${user.username}`;

                alert("設定を保存しました！");
            } catch (err) {
                alert(err.message);
            } finally {
                saveBtn.disabled = false;
                saveBtn.textContent = "設定を保存";
            }
        });
    }

    // ===== 「初期設定に戻す」ボタン =====
    if (resetBtn) {
        resetBtn.addEventListener("click", async () => {
            if (!confirm("設定を初期状態に戻しますか？")) return;

            selectedFontSize = 1;
            selectedTheme = true;
            if (pTypeCheckbox) pTypeCheckbox.checked = false;
            if (dTypeCheckbox) dTypeCheckbox.checked = false;
            if (historySave) {
                historySave.checked = true;
                localStorage.setItem("historySave", "true");
            }

            applyFontPreview(1);
            applyThemePreview(true);

            if (user) {
                const defaultUi = {
                    font_size: 1,
                    theme: true,
                    p_type_output: false,
                    d_type_output: false,
                };
                user.ui_settings = defaultUi;
                await saveUserUiSettingToServer(defaultUi);
            }
            alert("初期設定に戻しました。");
        });
    }

    // ===== パスワード変更モーダル =====
    const modal = document.getElementById("passwordModal");
    const openModalBtn = document.getElementById("openModal");
    const passwordCancelBtn = document.getElementById("passwordCancel");
    const passwordSaveBtn = modal ? modal.querySelector(".save-btn") : null;
    const passwordInputs = modal ? modal.querySelectorAll('input[type="password"]') : [];

    if (openModalBtn && modal) {
        openModalBtn.addEventListener("click", () => {
            modal.style.display = "flex";
        });
    }
    if (passwordCancelBtn && modal) {
        passwordCancelBtn.addEventListener("click", () => {
            modal.style.display = "none";
            passwordInputs.forEach((i) => (i.value = ""));
        });
    }
    if (passwordSaveBtn) {
        passwordSaveBtn.addEventListener("click", async () => {
            const newPw = passwordInputs[0] ? passwordInputs[0].value : "";
            const confirmPw = passwordInputs[1] ? passwordInputs[1].value : "";

            if (newPw.length < 4) {
                alert("パスワードは4文字以上で入力してください。");
                return;
            }
            if (newPw !== confirmPw) {
                alert("確認用パスワードが一致しません。");
                return;
            }

            try {
                const formData = new FormData();
                formData.append("new_password", newPw);
                const res = await fetch(`${AUTH_API_BASE}/api/users/${user.user_id}/profile`, {
                    method: "PATCH",
                    body: formData,
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.detail || "パスワード変更に失敗しました。");

                alert("パスワードを変更しました。");
                modal.style.display = "none";
                passwordInputs.forEach((i) => (i.value = ""));
            } catch (err) {
                alert(err.message);
            }
        });
    }

    // ===== プライバシーポリシー・利用規約モーダル =====
    const privacyModal = document.getElementById("privacyModal");
    const termsModal = document.getElementById("termsModal");
    const privacyLink = document.getElementById("privacyLink");
    const termsLink = document.getElementById("termsLink");
    const closePrivacy = document.getElementById("closePrivacy");
    const closeTerms = document.getElementById("closeTerms");

    if (privacyLink && privacyModal) {
        privacyLink.addEventListener("click", (e) => {
            e.preventDefault();
            privacyModal.style.display = "flex";
        });
    }
    if (termsLink && termsModal) {
        termsLink.addEventListener("click", (e) => {
            e.preventDefault();
            termsModal.style.display = "flex";
        });
    }
    if (closePrivacy && privacyModal) {
        closePrivacy.addEventListener("click", () => {
            privacyModal.style.display = "none";
        });
    }
    if (closeTerms && termsModal) {
        closeTerms.addEventListener("click", () => {
            termsModal.style.display = "none";
        });
    }
    window.addEventListener("click", (e) => {
        if (privacyModal && e.target === privacyModal) privacyModal.style.display = "none";
        if (termsModal && e.target === termsModal) termsModal.style.display = "none";
    });
});

// ===== パスワード変更モーダルの処理 =====
document.addEventListener("DOMContentLoaded", () => {
    const passwordModal = document.getElementById("passwordModal");
    const openModalBtn = document.getElementById("openModal");
    const cancelBtn = document.getElementById("passwordCancel");
    const savePasswordBtn = document.getElementById("passwordSaveBtn");
    const newPasswordInput = document.getElementById("newPasswordInput");
    const confirmPasswordInput = document.getElementById("confirmPasswordInput");

    if (!passwordModal || !savePasswordBtn) return;

    // モーダルを開く（入力欄をクリア）
    openModalBtn?.addEventListener("click", () => {
        if (newPasswordInput) newPasswordInput.value = "";
        if (confirmPasswordInput) confirmPasswordInput.value = "";
        passwordModal.style.display = "flex";
    });

    // キャンセルで閉じる
    cancelBtn?.addEventListener("click", () => {
        passwordModal.style.display = "none";
    });

    // 「変更」ボタンでAPI送信
    savePasswordBtn.addEventListener("click", async () => {
        const newPassword = newPasswordInput?.value || "";
        const confirmPassword = confirmPasswordInput?.value || "";

        if (newPassword.length < 4) {
            alert("パスワードは4文字以上で入力してください。");
            return;
        }
        if (newPassword !== confirmPassword) {
            alert("確認用パスワードが一致しません。");
            return;
        }

        const userId = getCurrentUserId();
        const formData = new FormData();
        formData.append("new_password", newPassword);

        savePasswordBtn.disabled = true;
        try {
            const res = await fetch(`${AUTH_API_BASE}/api/users/${userId}/profile`, {
                method: "PATCH",
                body: formData,
            });
            const data = await res.json();

            if (!res.ok) {
                alert(data.detail || "パスワードの変更に失敗しました。");
                return;
            }

            alert("パスワードを変更しました！");
            passwordModal.style.display = "none";
            if (newPasswordInput) newPasswordInput.value = "";
            if (confirmPasswordInput) confirmPasswordInput.value = "";
        } catch (err) {
            console.error(err);
            alert("通信エラーが発生しました。");
        } finally {
            savePasswordBtn.disabled = false;
        }
    });
});