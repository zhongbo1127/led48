"use strict";
const code = document.querySelector("#code");
const duty = document.querySelector("#duty");
let rangeScale = 1.0;

function updatePulse() {
  if (!code || !duty) return;
  const fraction = Number(duty.value) / 100;
  const fullScale = 60 * rangeScale;
  const peak = fullScale * Number(code.value) / 128;
  const onLevel = 76 - 62 * (peak / 60);
  const period = 140;
  const path = [];
  if (fraction === 0 || peak === 0) {
    path.push("M0 76H420");
  } else if (fraction === 1) {
    path.push("M0 " + onLevel.toFixed(1) + "H420");
  } else {
    path.push("M0 76");
    for (let i = 0; i < 3; i += 1) {
      path.push(
        "V" + onLevel.toFixed(1),
        "H" + ((i + fraction) * period).toFixed(1),
        "V76",
        "H" + ((i + 1) * period).toFixed(1)
      );
    }
  }
  const line = document.querySelector("#wave-line");
  if (line) line.setAttribute("d", path.join(" "));
  const codeVal = document.querySelector("#code-val");
  if (codeVal) codeVal.value = code.value + " / 128";
  const dutyVal = document.querySelector("#duty-val");
  if (dutyVal) dutyVal.value = duty.value + "%";
  const peakEl = document.querySelector("#peak");
  if (peakEl) peakEl.textContent = peak.toFixed(2) + " mA";
  const avgEl = document.querySelector("#avg");
  if (avgEl) avgEl.textContent = (peak * fraction).toFixed(2) + " mA";
}

if (code && duty) {
  code.addEventListener("input", updatePulse);
  duty.addEventListener("input", updatePulse);
  document.querySelectorAll(".range-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".range-pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      rangeScale = Number(btn.dataset.scale || "1");
      updatePulse();
    });
  });
  updatePulse();
}

// Architecture diagram tab switcher
const diagImg = document.querySelector("#diag-img");
const diagLink = document.querySelector("#diag-link");
const diagCap = document.querySelector("#diag-caption");
document.querySelectorAll(".diag-tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".diag-tab").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    if (diagImg) {
      diagImg.src = btn.dataset.src;
      diagImg.alt = btn.dataset.alt || "";
    }
    if (diagLink) diagLink.href = btn.dataset.src;
    if (diagCap) diagCap.textContent = btn.dataset.caption || "";
  });
});
