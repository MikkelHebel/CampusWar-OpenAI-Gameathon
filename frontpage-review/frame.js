// Keep the original clients on their usual JSON request and navigation paths.
document.documentElement.style.overflow = "hidden";
window.fetch = (path, options) => parent.campusWarReview.request(path, options);

document.addEventListener("click", (event) => {
  const link = event.target.closest("a");
  if (!link) return;
  const href = link.getAttribute("href");
  if (href === "#battle" || href === "#clans") {
    event.preventDefault();
    location.hash = href;
  } else if (href === "/") {
    event.preventDefault();
    location.hash = "battle";
    window.scrollTo(0, 0);
  } else if (href?.startsWith("/signin-with-chatgpt")) {
    event.preventDefault();
    document.querySelector("#review-sign-in").showModal();
  }
});
