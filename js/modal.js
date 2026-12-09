const privacyModal =
    document.getElementById("privacyModal");

const termsModal =
    document.getElementById("termsModal");

document
    .getElementById("privacyLink")
    .addEventListener("click", (e) => {

        e.preventDefault();
        privacyModal.style.display = "flex";

    });

document
    .getElementById("termsLink")
    .addEventListener("click", (e) => {

        e.preventDefault();
        termsModal.style.display = "flex";

    });

document
    .getElementById("closePrivacy")
    .addEventListener("click", () => {

        privacyModal.style.display = "none";

    });

document
    .getElementById("closeTerms")
    .addEventListener("click", () => {

        termsModal.style.display = "none";

    });

window.addEventListener("click", (e) => {

    if (e.target === privacyModal) {
        privacyModal.style.display = "none";
    }

    if (e.target === termsModal) {
        termsModal.style.display = "none";
    }

});