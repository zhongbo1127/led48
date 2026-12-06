"use strict";
const code = document.querySelector("#code");
const duty = document.querySelector("#duty");
function updatePulse() {
  const fraction = Number(duty.value) / 100;
  const peak = 60 * Number(code.value) / 128;
  const onLevel = 72 - 60 * (peak / 60);
  const period = 140;
  const path = [];
  if (fraction === 0 || peak === 0) path.push("M0 72H420");
  else if (fraction === 1) path.push("M0 " + onLevel + "H420");
  else {
    path.push("M0 72");
    for (let i = 0; i < 3; i += 1) {
      path.push("V" + onLevel, "H" + ((i + fraction) * period), "V72", "H" + ((i + 1) * period));
    }
  }
  document.querySelector("#wave-line").setAttribute("d", path.join(" "));
  document.querySelector("#code-val").value = code.value + " / 128";
  document.querySelector("#duty-val").value = duty.value + "%";
  document.querySelector("#peak").textContent = peak.toFixed(2) + " mA";
  document.querySelector("#avg").textContent = (peak * fraction).toFixed(2) + " mA";
}
code.addEventListener("input", updatePulse);
duty.addEventListener("input", updatePulse);
updatePulse();
