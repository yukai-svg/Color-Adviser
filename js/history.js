const historyList = document.querySelector(".history-list");
const emptyHistory = document.querySelector(".empty-history");

if (historyList && emptyHistory) {
    const historyCards =
        historyList.querySelectorAll(".history-card");

    if (historyCards.length > 0) {
        emptyHistory.style.display = "none";
    } else {
        emptyHistory.style.display = "flex";
    }
}
document.querySelectorAll(".favorite-btn").forEach(button => {

    button.addEventListener("click", (e) => {

        e.stopPropagation();

        button.classList.toggle("active");

        if (button.classList.contains("active")) {
            button.textContent = "★";
        } else {
            button.textContent = "☆";
        }

    });

});
function openHistory(historyId) {

    window.location.href =
        `history.html?id=${historyId}`;

}
const params =
    new URLSearchParams(
        window.location.search
    );

const historyId =
    params.get("id");

console.log(historyId);
