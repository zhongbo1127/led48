"use strict";
const layoutViews = {
  floor: ["assets/die.svg", "Plan view of the expanded die",
    "Two rows of 24 current sinks flank the fixed digital window. The drawing uses placed module coordinates and the PCell locations inside each channel. Full-chip routing is open."],
  tap: ["assets/tap.png", "Native Virtuoso view of the complete high-voltage tap",
    "Complete sensing tap in Virtuoso, 155.595 × 235.475 µm. Three MIM capacitors sit above low-voltage load transistors, clear of the 20 V input device."],
  pair: ["assets/pair.png", "Native Virtuoso view of the interdigitated PMOS input pair",
    "Twelve two-finger PMOS units per side share source diffusion and well contacts. Standalone LVS matches the 48 physical gate fingers and six electrical nets."]
};

const dieButton = document.querySelector("#die-view");
dieButton.addEventListener("click", () => {
  const topView = document.querySelector("#die-stage").classList.toggle("flat");
  dieButton.setAttribute("aria-pressed", String(topView));
  dieButton.textContent = topView ? "Angled view" : "Top view";
});

document.querySelectorAll("[data-layout]").forEach(button => {
  button.addEventListener("click", () => {
    const [src, alt, caption] = layoutViews[button.dataset.layout];
    const img = document.querySelector("#layout-image");
    img.src = src;
    img.alt = alt;
    document.querySelector("#layout-link").href = src;
    document.querySelector("#layout-caption").textContent = caption;
    document.querySelectorAll("[data-layout]").forEach(tab => {
      tab.setAttribute("aria-pressed", String(tab === button));
    });
  });
});

const code = document.querySelector("#code");
const duty = document.querySelector("#duty");
function updatePulse() {
  const fraction = Number(duty.value) / 100;
  const peak = 60 * Number(code.value) / 128;
  const onLevel = 72 - 60 * (peak / 60);
  const period = 140;
  const path = ["M0 72"];
  for (let i = 0; i < 3; i += 1) {
    if (fraction > 0) path.push("V" + onLevel, "H" + ((i + fraction) * period));
    if (fraction < 1) path.push("V72", "H" + ((i + 1) * period));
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
