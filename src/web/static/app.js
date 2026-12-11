// The only browser script: the date input and spot selector navigate.
document.addEventListener("DOMContentLoaded", () => {
  const date = document.getElementById("date");
  const spot = document.getElementById("spot");
  const go = () => {
    const params = new URLSearchParams(location.search);
    if (spot) spot.value ? params.set("spot", spot.value) : params.delete("spot");
    const q = params.toString();
    location.href = `/day/${date.value}${q ? `?${q}` : ""}`;
  };
  if (date) date.addEventListener("change", () => date.value && go());
  if (spot) spot.addEventListener("change", go);
});
