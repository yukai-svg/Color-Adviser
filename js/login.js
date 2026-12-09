// js/login.js
document.addEventListener("DOMContentLoaded", () => {
    const loginCard = document.querySelector(".login-card");
    if (!loginCard) return;

    const usernameInput = loginCard.querySelector('input[type="text"]');
    const passwordInput = loginCard.querySelector('input[type="password"]');
    const submitBtn = loginCard.querySelector(".login-submit");

    // エラーメッセージ表示エリアを動的に追加
    const errorMsg = document.createElement("p");
    errorMsg.style.color = "#d32f2f";
    errorMsg.style.fontSize = "0.9rem";
    errorMsg.style.marginTop = "8px";
    errorMsg.style.display = "none";
    submitBtn.insertAdjacentElement("afterend", errorMsg);

    async function handleLogin() {
        const username = usernameInput ? usernameInput.value.trim() : "";
        const password = passwordInput ? passwordInput.value : "";

        if (!username || !password) {
            errorMsg.textContent = "ユーザID（ユーザー名）とパスワードを入力してください。";
            errorMsg.style.display = "block";
            return;
        }

        errorMsg.style.display = "none";
        submitBtn.disabled = true;
        submitBtn.textContent = "ログイン中...";

        try {
            const formData = new FormData();
            formData.append("username", username);
            formData.append("password", password);

            const res = await fetch(`${AUTH_API_BASE}/api/login`, {
                method: "POST",
                body: formData,
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.detail || "ログインに失敗しました。");
            }

            // ログイン成功：ユーザー情報とUI設定を保存してHOMEへ遷移
            localStorage.setItem("colorAdviserUser", JSON.stringify(data.user));
            window.location.href = "index.html";
        } catch (err) {
            errorMsg.textContent = err.message;
            errorMsg.style.display = "block";
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = "ログイン";
        }
    }

    submitBtn.addEventListener("click", (e) => {
        e.preventDefault();
        handleLogin();
    });

    // Enterキーでもログイン実行
    [usernameInput, passwordInput].forEach((input) => {
        if (!input) return;
        input.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                handleLogin();
            }
        });
    });
});