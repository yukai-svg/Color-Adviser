// js/register.js
document.addEventListener("DOMContentLoaded", () => {
    // フォームまたはカード要素を取得
    const container = document.querySelector(".register-card, .login-card, form, main");
    if (!container) return;

    const textInputs = container.querySelectorAll('input[type="text"]');
    const passwordInputs = container.querySelectorAll('input[type="password"]');
    const submitBtn = container.querySelector("button[type='submit'], .register-submit, .login-submit, button");

    if (!submitBtn) return;

    // エラーメッセージ表示エリア
    const errorMsg = document.createElement("p");
    errorMsg.style.color = "#d32f2f";
    errorMsg.style.fontSize = "0.9rem";
    errorMsg.style.marginTop = "8px";
    errorMsg.style.display = "none";
    submitBtn.insertAdjacentElement("afterend", errorMsg);

    async function handleRegister() {
        const username = textInputs[0] ? textInputs[0].value.trim() : "";
        const password = passwordInputs[0] ? passwordInputs[0].value : "";
        const confirmPassword = passwordInputs[1] ? passwordInputs[1].value : null;

        if (!username || !password) {
            errorMsg.textContent = "ユーザID（ユーザー名）とパスワードを入力してください。";
            errorMsg.style.display = "block";
            return;
        }
        if (password.length < 4) {
            errorMsg.textContent = "パスワードは4文字以上で入力してください。";
            errorMsg.style.display = "block";
            return;
        }
        if (confirmPassword !== null && password !== confirmPassword) {
            errorMsg.textContent = "確認用パスワードが一致しません。";
            errorMsg.style.display = "block";
            return;
        }

        errorMsg.style.display = "none";
        submitBtn.disabled = true;
        const originalText = submitBtn.textContent;
        submitBtn.textContent = "登録中...";

        try {
            const formData = new FormData();
            formData.append("username", username);
            formData.append("password", password);

            const res = await fetch(`${AUTH_API_BASE}/api/register`, {
                method: "POST",
                body: formData,
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.detail || "新規登録に失敗しました。");
            }

            // 登録成功：そのままログイン状態にしてHOMEへ移動
            localStorage.setItem("colorAdviserUser", JSON.stringify(data.user));
            alert("アカウント登録が完了しました！");
            window.location.href = "index.html";
        } catch (err) {
            errorMsg.textContent = err.message;
            errorMsg.style.display = "block";
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = originalText;
        }
    }

    submitBtn.addEventListener("click", (e) => {
        e.preventDefault();
        handleRegister();
    });

    [...textInputs, ...passwordInputs].forEach((input) => {
        input.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                handleRegister();
            }
        });
    });
});